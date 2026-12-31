const express = require("express");
const db = require("../../config/db");
const { authenticate, authorize } = require("../middleware/auth");
const { MODULES, FIELDS, SUPER_ADMIN_COMPLAINT_CATEGORIES, canAccessModule } = require("../config/modules");
const { logAudit } = require("../utils/audit");

const router = express.Router();

// GET /api/villages/meta - dynamic module definitions & field schemas
router.get("/meta", authenticate, async (req, res) => {
  try {
    const isSuperAdmin = req.user.role === "super_admin";

    // Filter out superAdminOnly modules for non-super-admins
    const modules = MODULES.filter((m) => !m.superAdminOnly || isSuperAdmin).map((m) => ({
      ...m,
      locked: !canAccessModule(req.user.role, m.id)
    }));

    // Clone fields and inject dynamic schemes + filter super-admin complaint categories
    const fields = {};
    for (const [k, v] of Object.entries(FIELDS)) {
      fields[k] = v.map((f) => [...f]);
    }

    const [schemeRows] = await db.query(
      `SELECT name FROM schemes_catalog WHERE is_active = 1 ORDER BY display_order ASC, name ASC`
    );
    if (schemeRows.length > 0 && fields.schemes && fields.schemes[0]) {
      fields.schemes[0][2] = schemeRows.map((s) => s.name).join(" / ");
    }

    if (!isSuperAdmin && fields.complaints) {
      const catField = fields.complaints.find((f) => f[0] === "Complaint category");
      if (catField && catField[2]) {
        catField[2] = catField[2]
          .split(" / ")
          .filter((opt) => !SUPER_ADMIN_COMPLAINT_CATEGORIES.includes(opt))
          .join(" / ");
      }
    }

    res.json({ success: true, modules, fields });
  } catch (err) {
    console.error("Meta error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load portal metadata." });
  }
});

// GET /api/villages - all villages (22+) with live record counts
router.get("/", authenticate, async (req, res) => {
  try {
    const isSuperAdmin = req.user.role === "super_admin";
    const conditions = [];
    if (!req.permissions.canAccessRestricted) {
      conditions.push("r.module_key != 'students'");
    }
    if (!isSuperAdmin) {
      conditions.push("r.super_admin_only = 0");
      conditions.push("r.module_key != 'portal_issues'");
    }
    const extraJoin = conditions.length ? `AND ${conditions.join(" AND ")}` : "";

    const [rows] = await db.query(`
      SELECT
        v.id,
        v.code,
        v.name,
        v.display_order,
        COUNT(r.id) AS total_records,
        SUM(CASE WHEN r.module_key = 'complaints' AND r.status != 'Resolved' THEN 1 ELSE 0 END) AS open_complaints
      FROM villages v
      LEFT JOIN module_records r
        ON r.village_id = v.id ${extraJoin}
      GROUP BY v.id, v.code, v.name, v.display_order
      ORDER BY v.display_order ASC, v.id ASC
    `);

    res.json({
      success: true,
      villages: rows.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.name,
        display_order: row.display_order,
        total_records: Number(row.total_records || 0),
        open_complaints: Number(row.open_complaints || 0)
      }))
    });
  } catch (err) {
    console.error("List villages error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load villages." });
  }
});

// POST /api/villages - add a new village (Super Admin only)
router.post("/", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: "Village name is required." });
    }

    const [dup] = await db.query(`SELECT id FROM villages WHERE LOWER(name) = LOWER(?)`, [name]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: "A village with this name already exists." });
    }

    const [[maxRow]] = await db.query(`SELECT COALESCE(MAX(display_order), 0) AS max_order FROM villages`);
    const nextOrder = Number(req.body.display_order) || Number(maxRow.max_order) + 1;
    const code = String(req.body.code || `V${String(nextOrder).padStart(2, "0")}`).trim().toUpperCase();

    const [result] = await db.query(
      `INSERT INTO villages (code, name, display_order) VALUES (?, ?, ?)`,
      [code, name, nextOrder]
    );

    const village = { id: result.insertId, code, name, display_order: nextOrder };
    await logAudit({
      user: req.user,
      action: "CREATE_VILLAGE",
      entity: "villages",
      entityId: village.id,
      summary: `Added new village ${code} – ${name}`
    });

    res.status(201).json({ success: true, village });
  } catch (err) {
    console.error("Create village error:", err.message);
    res.status(500).json({ success: false, message: "Failed to add village." });
  }
});

// PUT /api/villages/:id - update/rename village (Super Admin only)
router.put("/:id", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const name = String(req.body.name || "").trim();
    const displayOrder = req.body.display_order !== undefined ? Number(req.body.display_order) : null;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid village ID." });
    }
    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: "Village name is required." });
    }

    const [existing] = await db.query(`SELECT * FROM villages WHERE id = ? LIMIT 1`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "Village not found." });
    }

    const [dup] = await db.query(`SELECT id FROM villages WHERE LOWER(name) = LOWER(?) AND id != ?`, [name, id]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: "Another village already has this name." });
    }

    const nextOrder = displayOrder && displayOrder > 0 ? displayOrder : existing[0].display_order;
    await db.query(`UPDATE villages SET name = ?, display_order = ? WHERE id = ?`, [name, nextOrder, id]);

    const [updated] = await db.query(`SELECT * FROM villages WHERE id = ? LIMIT 1`, [id]);
    await logAudit({
      user: req.user,
      action: "UPDATE_VILLAGE",
      entity: "villages",
      entityId: id,
      summary: `Updated village ${existing[0].name} → ${name}`
    });

    res.json({ success: true, village: updated[0] });
  } catch (err) {
    console.error("Update village error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update village." });
  }
});

// PUT /api/villages/:id/streetlights-summary - update streetlight counts for a village
router.put("/:id/streetlights-summary", authenticate, authorize("super_admin", "admin", "secretary", "staff"), async (req, res) => {
  try {
    const villageId = Number(req.params.id);
    const working = Math.max(0, Number(req.body.working_count) || 0);
    const notWorking = Math.max(0, Number(req.body.not_working_count) || 0);
    const newRequired = Math.max(0, Number(req.body.new_required_count) || 0);

    const [vRows] = await db.query(`SELECT id, name FROM villages WHERE id = ? LIMIT 1`, [villageId]);
    if (vRows.length === 0) return res.status(404).json({ success: false, message: "Village not found." });

    await db.query(
      `INSERT INTO village_streetlight_summary (village_id, working_count, not_working_count, new_required_count, updated_by)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         working_count = VALUES(working_count),
         not_working_count = VALUES(not_working_count),
         new_required_count = VALUES(new_required_count),
         updated_by = VALUES(updated_by)`,
      [villageId, working, notWorking, newRequired, req.user.id]
    );

    await logAudit({
      user: req.user,
      action: "UPDATE_STREETLIGHT_SUMMARY",
      entity: "village_streetlight_summary",
      entityId: villageId,
      summary: `Updated street lights for ${vRows[0].name}: Working=${working}, Not Working=${notWorking}, New Req=${newRequired}`
    });

    res.json({ success: true });
  } catch (err) {
    console.error("Update streetlight summary error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update streetlight summary." });
  }
});

// GET /api/villages/stats - live Panchayat-wide KPIs
router.get("/stats", authenticate, async (req, res) => {
  try {
    const isSuperAdmin = req.user.role === "super_admin";
    const whereParts = [];
    if (!req.permissions.canAccessRestricted) {
      whereParts.push("module_key != 'students'");
    }
    if (!isSuperAdmin) {
      whereParts.push("super_admin_only = 0");
      whereParts.push("module_key != 'portal_issues'");
    }
    const whereSql = whereParts.length ? `WHERE ${whereParts.join(" AND ")}` : "";

    const [[villageCountRow]] = await db.query(`SELECT COUNT(*) AS count FROM villages`);
    const [moduleCounts] = await db.query(`
      SELECT module_key, COUNT(*) AS count
      FROM module_records
      ${whereSql}
      GROUP BY module_key
    `);

    const byModule = {};
    for (const row of moduleCounts) {
      byModule[row.module_key] = Number(row.count || 0);
    }

    const superFilter = isSuperAdmin ? "" : "AND super_admin_only = 0";
    const [[openComplaintsRow]] = await db.query(
      `SELECT COUNT(*) AS count FROM module_records WHERE module_key = 'complaints' ${superFilter} AND status != 'Resolved'`
    );
    const [[faultyLightsRow]] = await db.query(
      `SELECT COUNT(*) AS count FROM module_records WHERE module_key = 'lights' AND status IN ('Not working', 'Repair required')`
    );
    const [[workingLightsRow]] = await db.query(
      `SELECT COUNT(*) AS count FROM module_records WHERE module_key = 'lights' AND status = 'Working'`
    );
    const [[workingMotorsRow]] = await db.query(
      `SELECT COUNT(*) AS count FROM module_records WHERE module_key = 'motors' AND status = 'Working'`
    );
    const [[slSum]] = await db.query(`
      SELECT
        COALESCE(SUM(working_count), 0) AS working,
        COALESCE(SUM(not_working_count), 0) AS not_working,
        COALESCE(SUM(new_required_count), 0) AS new_required
      FROM village_streetlight_summary
    `);

    const welfareKeys = ["schemes", "pensions", "education", "farmers", "women", "housing", "health", "ration", "p4"];
    const welfareTotal = welfareKeys.reduce((acc, k) => acc + (byModule[k] || 0), 0);
    const totalRecords = Object.values(byModule).reduce((acc, n) => acc + n, 0);
    const streetLightsWorking = Number(slSum.working || 0) + Number(workingLightsRow.count || 0);
    const streetLightsTotal = Number(slSum.working || 0) + Number(slSum.not_working || 0) + Number(slSum.new_required || 0) + (byModule.lights || 0);

    let superAdminStats = null;
    if (isSuperAdmin) {
      const [[estRow]] = await db.query(
        `SELECT COUNT(*) AS count, COALESCE(SUM(total_cost), 0) AS total_budget FROM road_drainage_estimations`
      );
      const [[portalIssueRow]] = await db.query(
        `SELECT COUNT(*) AS count FROM module_records WHERE (module_key = 'portal_issues' OR super_admin_only = 1) AND status NOT IN ('Resolved', 'Fixed', 'Closed')`
      );
      superAdminStats = {
        estimationsCount: Number(estRow.count || 0),
        estimationsBudget: Number(estRow.total_budget || 0),
        openPortalIssues: Number(portalIssueRow.count || 0)
      };
    }

    let recentActivity = [];
    if (req.permissions.canViewAudit) {
      const [logs] = await db.query(
        `SELECT id, user_name, user_role, action, entity, summary, created_at
         FROM audit_logs
         ORDER BY created_at DESC
         LIMIT 12`
      );
      recentActivity = logs;
    }

    res.json({
      success: true,
      stats: {
        villages: Number(villageCountRow.count || 0),
        totalRecords,
        voters: byModule.people || 0,
        students: byModule.students || 0,
        complaints: byModule.complaints || 0,
        openComplaints: Number(openComplaintsRow.count || 0),
        lights: streetLightsTotal,
        workingLights: streetLightsWorking,
        newLightsRequired: Number(slSum.new_required || 0),
        faultyLights: Number(faultyLightsRow.count || 0) + Number(slSum.not_working || 0),
        motors: byModule.motors || 0,
        workingMotors: Number(workingMotorsRow.count || 0),
        schemes: byModule.schemes || 0,
        welfareTotal,
        byModule,
        superAdmin: superAdminStats
      },
      recentActivity
    });
  } catch (err) {
    console.error("Stats error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load dashboard statistics." });
  }
});

module.exports = router;
