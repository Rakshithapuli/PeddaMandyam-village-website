const express = require("express");
const db = require("../../config/db");
const { authenticate, authorize } = require("../middleware/auth");
const { MODULE_MAP, validateAndSanitizeRecord, canAccessModule } = require("../config/modules");
const { logAudit } = require("../utils/audit");

const router = express.Router();

function parseRecordRow(row) {
  let parsedData = row.data;
  if (typeof parsedData === "string") {
    try {
      parsedData = JSON.parse(parsedData);
    } catch {
      parsedData = {};
    }
  }
  return {
    id: row.id,
    trackingCode: row.tracking_code || null,
    villageId: row.village_id,
    villageName: row.village_name,
    module: row.module_key,
    primaryLabel: row.primary_label,
    status: row.status,
    superAdminOnly: Boolean(row.super_admin_only),
    data: parsedData || {},
    createdBy: row.created_by_name || (row.tracking_code ? "Citizen Portal" : "—"),
    updatedBy: row.updated_by_name || (row.tracking_code ? "Citizen Portal" : "—"),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

async function getDynamicSchemeNames() {
  const [rows] = await db.query(`SELECT name FROM schemes_catalog WHERE is_active = 1`);
  return rows.map((r) => r.name);
}

// POST /api/records/report-portal-issue - any signed-in user can report a portal issue (only visible to Super Admin!)
router.post("/report-portal-issue", authenticate, async (req, res) => {
  try {
    const issueTitle = String(req.body.title || "").trim();
    const issueArea = String(req.body.area || "Other").trim();
    const priority = String(req.body.priority || "Medium").trim();
    const description = String(req.body.description || "").trim();
    const villageId = req.body.villageId ? Number(req.body.villageId) : null;

    if (!issueTitle || !description) {
      return res.status(400).json({ success: false, message: "Issue title and description are required." });
    }

    let targetVillageId = villageId;
    if (!targetVillageId) {
      const [[firstV]] = await db.query(`SELECT id FROM villages ORDER BY display_order ASC LIMIT 1`);
      targetVillageId = firstV.id;
    }

    const rawData = {
      "Issue title": issueTitle,
      "Issue area": issueArea,
      "Priority": priority,
      "Reported by": `${req.user.full_name} (${req.user.role})`,
      "Issue description": description,
      "Status": "Open",
      "Resolution notes": ""
    };

    const validated = validateAndSanitizeRecord("portal_issues", rawData, { userRole: "super_admin" });
    if (validated.error) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    const [result] = await db.query(
      `INSERT INTO module_records (village_id, module_key, primary_label, status, super_admin_only, data, created_by, updated_by)
       VALUES (?, 'portal_issues', ?, ?, 1, ?, ?, ?)`,
      [targetVillageId, validated.primaryLabel, validated.status, JSON.stringify(validated.data), req.user.id, req.user.id]
    );

    const yr = new Date().getFullYear();
    const code = `PI-${yr}-${String(result.insertId).padStart(4, "0")}`;
    await db.query(`UPDATE module_records SET tracking_code = ? WHERE id = ?`, [code, result.insertId]);

    await logAudit({
      user: req.user,
      action: "PORTAL_ISSUE",
      entity: "portal_issues",
      entityId: result.insertId,
      summary: `Reported portal issue ${code}: ${issueTitle}`
    });

    res.status(201).json({ success: true, trackingCode: code, message: `Portal issue ${code} sent to Super Admin.` });
  } catch (err) {
    console.error("Report portal issue error:", err.message);
    res.status(500).json({ success: false, message: "Failed to submit portal issue." });
  }
});

// GET /api/records?villageId=&module=&status=&search=&superOnly=
router.get("/", authenticate, async (req, res) => {
  try {
    const isSuperAdmin = req.user.role === "super_admin";
    const villageId = req.query.villageId ? Number(req.query.villageId) : null;
    const moduleKey = req.query.module ? String(req.query.module).trim() : null;
    const status = req.query.status ? String(req.query.status).trim() : null;
    const superOnlyParam = req.query.superOnly === "1" || req.query.superOnly === "true";
    const search = req.query.search ? String(req.query.search).trim().toLowerCase() : "";

    if (moduleKey) {
      if (!MODULE_MAP[moduleKey]) {
        return res.status(400).json({ success: false, message: `Unknown module "${moduleKey}".` });
      }
      if (!canAccessModule(req.user.role, moduleKey)) {
        return res.status(403).json({
          success: false,
          message: "Access restricted for your role."
        });
      }
    }

    const where = [];
    const params = [];

    if (!isSuperAdmin) {
      where.push("r.super_admin_only = 0");
      where.push("r.module_key != 'portal_issues'");
    } else if (superOnlyParam) {
      where.push("r.super_admin_only = 1");
    }

    if (villageId) {
      if (!Number.isInteger(villageId) || villageId <= 0) {
        return res.status(400).json({ success: false, message: "Invalid villageId." });
      }
      where.push("r.village_id = ?");
      params.push(villageId);
    }

    if (moduleKey) {
      where.push("r.module_key = ?");
      params.push(moduleKey);
    } else if (!req.permissions.canAccessRestricted) {
      where.push("r.module_key != 'students'");
    }

    if (status) {
      where.push("r.status = ?");
      params.push(status);
    }

    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [rows] = await db.query(
      `SELECT
        r.id, r.tracking_code, r.village_id, r.module_key, r.primary_label, r.status, r.super_admin_only, r.data,
        r.created_at, r.updated_at,
        v.name AS village_name,
        cu.full_name AS created_by_name,
        uu.full_name AS updated_by_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       LEFT JOIN users cu ON cu.id = r.created_by
       LEFT JOIN users uu ON uu.id = r.updated_by
       ${whereSql}
       ORDER BY r.updated_at DESC, r.id DESC
       LIMIT 500`,
      params
    );

    let records = rows.map(parseRecordRow);

    if (search) {
      records = records.filter((rec) => {
        const hay = [
          rec.trackingCode || "",
          rec.villageName,
          rec.primaryLabel,
          rec.status,
          ...Object.values(rec.data || {})
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(search);
      });
    }

    res.json({ success: true, records });
  } catch (err) {
    console.error("List records error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load records." });
  }
});

// POST /api/records (All authenticated roles can add records to modules they can access, including normal users adding resident/user data)
router.post("/", authenticate, authorize("super_admin", "admin", "secretary", "staff", "citizen"), async (req, res) => {
  try {
    const villageId = Number(req.body.villageId);
    const moduleKey = String(req.body.module || "").trim();
    const rawData = req.body.data || {};
    const superAdminOnlyFlag = Boolean(req.body.superAdminOnly);

    if (!Number.isInteger(villageId) || villageId <= 0) {
      return res.status(400).json({ success: false, message: "Please select a valid village." });
    }

    if (!MODULE_MAP[moduleKey]) {
      return res.status(400).json({ success: false, message: "Invalid module selected." });
    }

    if (!canAccessModule(req.user.role, moduleKey)) {
      return res.status(403).json({
        success: false,
        message: "You do not have permission to add records to this module."
      });
    }

    const [villageRows] = await db.query(`SELECT id, name FROM villages WHERE id = ? LIMIT 1`, [villageId]);
    if (villageRows.length === 0) {
      return res.status(404).json({ success: false, message: "Village not found." });
    }

    const dynamicSchemeNames = moduleKey === "schemes" ? await getDynamicSchemeNames() : null;
    const validated = validateAndSanitizeRecord(moduleKey, rawData, {
      dynamicSchemeNames,
      userRole: req.user.role,
      superAdminOnly: superAdminOnlyFlag
    });
    if (validated.error) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    const [result] = await db.query(
      `INSERT INTO module_records (village_id, module_key, primary_label, status, super_admin_only, data, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        villageId,
        moduleKey,
        validated.primaryLabel,
        validated.status,
        validated.isSuperAdminOnly ? 1 : 0,
        JSON.stringify(validated.data),
        req.user.id,
        req.user.id
      ]
    );

    if (moduleKey === "complaints" || moduleKey === "portal_issues") {
      const yr = new Date().getFullYear();
      const prefix = moduleKey === "portal_issues" ? "PI" : "PMD";
      const trackingCode = `${prefix}-${yr}-${String(result.insertId).padStart(4, "0")}`;
      await db.query(`UPDATE module_records SET tracking_code = ? WHERE id = ?`, [trackingCode, result.insertId]);
    }

    const [inserted] = await db.query(
      `SELECT
        r.id, r.tracking_code, r.village_id, r.module_key, r.primary_label, r.status, r.super_admin_only, r.data,
        r.created_at, r.updated_at,
        v.name AS village_name,
        cu.full_name AS created_by_name,
        uu.full_name AS updated_by_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       LEFT JOIN users cu ON cu.id = r.created_by
       LEFT JOIN users uu ON uu.id = r.updated_by
       WHERE r.id = ? LIMIT 1`,
      [result.insertId]
    );

    const record = parseRecordRow(inserted[0]);
    await logAudit({
      user: req.user,
      action: "CREATE_RECORD",
      entity: moduleKey,
      entityId: record.id,
      summary: `Added ${MODULE_MAP[moduleKey].title} in ${villageRows[0].name}: ${validated.primaryLabel}`
    });

    res.status(201).json({ success: true, record });
  } catch (err) {
    console.error("Create record error:", err.message);
    res.status(500).json({ success: false, message: "Failed to save record." });
  }
});

// PUT /api/records/:id
router.put("/:id", authenticate, authorize("super_admin", "admin", "secretary", "staff"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid record ID." });
    }

    const [existingRows] = await db.query(
      `SELECT r.*, v.name AS village_name FROM module_records r JOIN villages v ON v.id = r.village_id WHERE r.id = ? LIMIT 1`,
      [id]
    );
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: "Record not found." });
    }

    const existing = existingRows[0];
    if (existing.super_admin_only && req.user.role !== "super_admin") {
      return res.status(403).json({ success: false, message: "Only Super Admin can update this record." });
    }
    if (existing.module_key === "people" && req.user.role !== "super_admin") {
      return res.status(403).json({
        success: false,
        message: "Only Super Admin can update existing resident/user data records."
      });
    }
    if (!canAccessModule(req.user.role, existing.module_key)) {
      return res.status(403).json({
        success: false,
        message: "Access restricted for your role."
      });
    }

    const nextVillageId = req.body.villageId ? Number(req.body.villageId) : existing.village_id;
    const [villageRows] = await db.query(`SELECT id, name FROM villages WHERE id = ? LIMIT 1`, [nextVillageId]);
    if (villageRows.length === 0) {
      return res.status(404).json({ success: false, message: "Selected village not found." });
    }

    const dynamicSchemeNames = existing.module_key === "schemes" ? await getDynamicSchemeNames() : null;
    const validated = validateAndSanitizeRecord(existing.module_key, req.body.data || {}, {
      dynamicSchemeNames,
      userRole: req.user.role,
      superAdminOnly: req.body.superAdminOnly !== undefined ? Boolean(req.body.superAdminOnly) : Boolean(existing.super_admin_only)
    });
    if (validated.error) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    await db.query(
      `UPDATE module_records
       SET village_id = ?, primary_label = ?, status = ?, super_admin_only = ?, data = ?, updated_by = ?
       WHERE id = ?`,
      [
        nextVillageId,
        validated.primaryLabel,
        validated.status,
        validated.isSuperAdminOnly ? 1 : 0,
        JSON.stringify(validated.data),
        req.user.id,
        id
      ]
    );

    const [updatedRows] = await db.query(
      `SELECT
        r.id, r.tracking_code, r.village_id, r.module_key, r.primary_label, r.status, r.super_admin_only, r.data,
        r.created_at, r.updated_at,
        v.name AS village_name,
        cu.full_name AS created_by_name,
        uu.full_name AS updated_by_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       LEFT JOIN users cu ON cu.id = r.created_by
       LEFT JOIN users uu ON uu.id = r.updated_by
       WHERE r.id = ? LIMIT 1`,
      [id]
    );

    const record = parseRecordRow(updatedRows[0]);
    await logAudit({
      user: req.user,
      action: "UPDATE_RECORD",
      entity: existing.module_key,
      entityId: id,
      summary: `Updated ${MODULE_MAP[existing.module_key].title} (#${id}) in ${villageRows[0].name}`
    });

    res.json({ success: true, record });
  } catch (err) {
    console.error("Update record error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update record." });
  }
});

// DELETE /api/records/:id (Super Admin, Admin & Secretary; super_admin_only records require Super Admin)
router.delete("/:id", authenticate, authorize("super_admin", "admin", "secretary"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid record ID." });
    }

    const [existingRows] = await db.query(
      `SELECT r.id, r.module_key, r.super_admin_only, r.primary_label, v.name AS village_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       WHERE r.id = ? LIMIT 1`,
      [id]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: "Record not found." });
    }

    const existing = existingRows[0];
    if ((existing.super_admin_only || existing.module_key === "people") && req.user.role !== "super_admin") {
      return res.status(403).json({ success: false, message: "Only Super Admin can delete this record." });
    }

    await db.query(`DELETE FROM module_records WHERE id = ?`, [id]);

    await logAudit({
      user: req.user,
      action: "DELETE_RECORD",
      entity: existing.module_key,
      entityId: id,
      summary: `Deleted ${MODULE_MAP[existing.module_key]?.title || existing.module_key} (#${id}) in ${existing.village_name}`
    });

    res.json({ success: true, message: "Record deleted." });
  } catch (err) {
    console.error("Delete record error:", err.message);
    res.status(500).json({ success: false, message: "Failed to delete record." });
  }
});

module.exports = router;
