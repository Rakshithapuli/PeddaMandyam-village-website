const express = require("express");
const db = require("../../config/db");
const { authenticate, authorize } = require("../middleware/auth");
const { logAudit } = require("../utils/audit");

const router = express.Router();

const WORK_TYPES = [
  "CC Road",
  "BT Road",
  "Gravel / Metal Road",
  "Open Side Drain",
  "Covered RCC Drain",
  "Culvert / Cross Drainage",
  "Road & Drain Repair",
  "Other"
];

const EST_STATUSES = [
  "Draft",
  "Estimated",
  "Submitted for Sanction",
  "Sanctioned",
  "In Progress",
  "Completed"
];

function computeEstimation(body) {
  const lengthM = Math.max(0, Number(body.length_m) || 0);
  const widthM = Math.max(0, Number(body.width_m) || 0);
  const depthM = Math.max(0, Number(body.depth_m) || 0);
  const calcBasis = body.calc_basis === "area" ? "area" : "volume";
  const unitRate = Math.max(0, Number(body.unit_rate) || 0);
  const contingencyPct = Math.max(0, Math.min(100, Number(body.contingency_pct ?? 10) || 0));

  const areaSqm = Number((lengthM * widthM).toFixed(2));
  const volumeCum = Number((lengthM * widthM * depthM).toFixed(3));
  const billableQty = calcBasis === "area" ? areaSqm : volumeCum;
  const baseCost = Number((billableQty * unitRate).toFixed(2));
  const contingencyCost = Number(((baseCost * contingencyPct) / 100).toFixed(2));
  const totalCost = Number((baseCost + contingencyCost).toFixed(2));

  // Standard approximate M20 concrete mix material helper (dry vol factor 1.54, 1:1.5:3)
  const isConcrete = /cc|rcc|drain|culvert/i.test(String(body.work_type || ""));
  const cementBags = isConcrete && volumeCum > 0 ? Number((volumeCum * 8.0).toFixed(1)) : 0;
  const sandCum = isConcrete && volumeCum > 0 ? Number((volumeCum * 0.42).toFixed(2)) : 0;
  const aggregateCum = isConcrete && volumeCum > 0 ? Number((volumeCum * 0.84).toFixed(2)) : 0;

  return {
    length_m: lengthM,
    width_m: widthM,
    depth_m: depthM,
    area_sqm: areaSqm,
    volume_cum: volumeCum,
    calc_basis: calcBasis,
    unit_rate: unitRate,
    contingency_pct: contingencyPct,
    base_cost: baseCost,
    contingency_cost: contingencyCost,
    total_cost: totalCost,
    cement_bags: cementBags,
    sand_cum: sandCum,
    aggregate_cum: aggregateCum
  };
}

// All estimation routes are STRICTLY Super Admin only
router.use(authenticate, authorize("super_admin"));

// GET /api/estimations
router.get("/", async (req, res) => {
  try {
    const villageId = req.query.villageId ? Number(req.query.villageId) : null;
    const workType = req.query.workType ? String(req.query.workType).trim() : null;
    const status = req.query.status ? String(req.query.status).trim() : null;

    const where = [];
    const params = [];
    if (villageId) { where.push("e.village_id = ?"); params.push(villageId); }
    if (workType) { where.push("e.work_type = ?"); params.push(workType); }
    if (status) { where.push("e.status = ?"); params.push(status); }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

    const [rows] = await db.query(
      `SELECT e.*, v.name AS village_name, u.full_name AS updated_by_name
       FROM road_drainage_estimations e
       JOIN villages v ON v.id = e.village_id
       LEFT JOIN users u ON u.id = e.updated_by
       ${whereSql}
       ORDER BY e.updated_at DESC, e.id DESC`,
      params
    );

    // Fetch related Roads/Drainage complaints (including super-admin-only ones)
    const [relatedIssues] = await db.query(
      `SELECT r.id, r.tracking_code, r.status, r.super_admin_only, r.data, r.updated_at, v.name AS village_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       WHERE r.module_key = 'complaints'
         AND (
           JSON_UNQUOTE(JSON_EXTRACT(r.data, '$."Complaint category"')) IN ('Road', 'drainage', 'Roads & Drainage Estimation Issue (Super Admin)')
         )
       ORDER BY r.updated_at DESC
       LIMIT 100`
    );

    const parsedIssues = relatedIssues.map((row) => {
      let d = row.data;
      if (typeof d === "string") { try { d = JSON.parse(d); } catch { d = {}; } }
      return {
        id: row.id,
        trackingCode: row.tracking_code,
        villageName: row.village_name,
        category: d["Complaint category"] || "",
        complainant: d["Complainant name"] || "",
        details: d["Complaint details"] || "",
        status: row.status,
        superAdminOnly: Boolean(row.super_admin_only),
        updatedAt: row.updated_at
      };
    });

    const summary = {
      count: rows.length,
      totalLengthM: Number(rows.reduce((a, r) => a + Number(r.length_m || 0), 0).toFixed(2)),
      totalAreaSqm: Number(rows.reduce((a, r) => a + Number(r.area_sqm || 0), 0).toFixed(2)),
      totalVolumeCum: Number(rows.reduce((a, r) => a + Number(r.volume_cum || 0), 0).toFixed(3)),
      totalEstimatedCost: Number(rows.reduce((a, r) => a + Number(r.total_cost || 0), 0).toFixed(2))
    };

    res.json({
      success: true,
      workTypes: WORK_TYPES,
      statuses: EST_STATUSES,
      summary,
      estimations: rows,
      relatedIssues: parsedIssues
    });
  } catch (err) {
    console.error("List estimations error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load road/drainage estimations." });
  }
});

// POST /api/estimations
router.post("/", async (req, res) => {
  try {
    const villageId = Number(req.body.village_id);
    const workType = String(req.body.work_type || "CC Road").trim();
    const workTitle = String(req.body.work_title || "").trim();
    const locationDetails = String(req.body.location_details || "").trim();
    const relatedCode = String(req.body.related_complaint_code || "").trim();
    const status = EST_STATUSES.includes(req.body.status) ? req.body.status : "Estimated";
    const remarks = String(req.body.remarks || "").trim();

    if (!Number.isInteger(villageId) || villageId <= 0) {
      return res.status(400).json({ success: false, message: "Please select a village." });
    }
    if (!workTitle) {
      return res.status(400).json({ success: false, message: "Work title is required." });
    }

    const [vRows] = await db.query(`SELECT id, name FROM villages WHERE id = ? LIMIT 1`, [villageId]);
    if (vRows.length === 0) {
      return res.status(404).json({ success: false, message: "Village not found." });
    }

    const calc = computeEstimation({ ...req.body, work_type: workType });

    const [result] = await db.query(
      `INSERT INTO road_drainage_estimations (
        village_id, work_type, work_title, location_details,
        length_m, width_m, depth_m, area_sqm, volume_cum,
        calc_basis, unit_rate, contingency_pct, base_cost, contingency_cost, total_cost,
        cement_bags, sand_cum, aggregate_cum, related_complaint_code, status, remarks,
        created_by, updated_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        villageId, workType, workTitle, locationDetails,
        calc.length_m, calc.width_m, calc.depth_m, calc.area_sqm, calc.volume_cum,
        calc.calc_basis, calc.unit_rate, calc.contingency_pct, calc.base_cost, calc.contingency_cost, calc.total_cost,
        calc.cement_bags, calc.sand_cum, calc.aggregate_cum, relatedCode, status, remarks,
        req.user.id, req.user.id
      ]
    );

    const estCode = `EST-${new Date().getFullYear()}-${String(result.insertId).padStart(4, "0")}`;
    await db.query(`UPDATE road_drainage_estimations SET estimate_code = ? WHERE id = ?`, [estCode, result.insertId]);

    const [[created]] = await db.query(
      `SELECT e.*, v.name AS village_name FROM road_drainage_estimations e JOIN villages v ON v.id = e.village_id WHERE e.id = ?`,
      [result.insertId]
    );

    await logAudit({
      user: req.user,
      action: "CREATE_ESTIMATION",
      entity: "road_drainage_estimations",
      entityId: result.insertId,
      summary: `Created ${estCode} (${workType}) in ${vRows[0].name}: ₹${calc.total_cost}`
    });

    res.status(201).json({ success: true, estimation: created });
  } catch (err) {
    console.error("Create estimation error:", err.message);
    res.status(500).json({ success: false, message: "Failed to save estimation." });
  }
});

// PUT /api/estimations/:id
router.put("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ success: false, message: "Invalid estimation ID." });
    }

    const [existingRows] = await db.query(`SELECT * FROM road_drainage_estimations WHERE id = ? LIMIT 1`, [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: "Estimation not found." });
    }

    const villageId = Number(req.body.village_id || existingRows[0].village_id);
    const workType = String(req.body.work_type || existingRows[0].work_type).trim();
    const workTitle = String(req.body.work_title || existingRows[0].work_title).trim();
    const locationDetails = String(req.body.location_details ?? existingRows[0].location_details).trim();
    const relatedCode = String(req.body.related_complaint_code ?? existingRows[0].related_complaint_code).trim();
    const status = EST_STATUSES.includes(req.body.status) ? req.body.status : existingRows[0].status;
    const remarks = String(req.body.remarks ?? existingRows[0].remarks ?? "").trim();

    const calc = computeEstimation({ ...existingRows[0], ...req.body, work_type: workType });

    await db.query(
      `UPDATE road_drainage_estimations SET
        village_id = ?, work_type = ?, work_title = ?, location_details = ?,
        length_m = ?, width_m = ?, depth_m = ?, area_sqm = ?, volume_cum = ?,
        calc_basis = ?, unit_rate = ?, contingency_pct = ?, base_cost = ?, contingency_cost = ?, total_cost = ?,
        cement_bags = ?, sand_cum = ?, aggregate_cum = ?, related_complaint_code = ?, status = ?, remarks = ?,
        updated_by = ?
       WHERE id = ?`,
      [
        villageId, workType, workTitle, locationDetails,
        calc.length_m, calc.width_m, calc.depth_m, calc.area_sqm, calc.volume_cum,
        calc.calc_basis, calc.unit_rate, calc.contingency_pct, calc.base_cost, calc.contingency_cost, calc.total_cost,
        calc.cement_bags, calc.sand_cum, calc.aggregate_cum, relatedCode, status, remarks,
        req.user.id, id
      ]
    );

    const [[updated]] = await db.query(
      `SELECT e.*, v.name AS village_name FROM road_drainage_estimations e JOIN villages v ON v.id = e.village_id WHERE e.id = ?`,
      [id]
    );

    await logAudit({
      user: req.user,
      action: "UPDATE_ESTIMATION",
      entity: "road_drainage_estimations",
      entityId: id,
      summary: `Updated ${updated.estimate_code} (${workTitle}): ₹${calc.total_cost}`
    });

    res.json({ success: true, estimation: updated });
  } catch (err) {
    console.error("Update estimation error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update estimation." });
  }
});

// DELETE /api/estimations/:id
router.delete("/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.query(`SELECT estimate_code, work_title FROM road_drainage_estimations WHERE id = ?`, [id]);
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "Estimation not found." });
    }
    await db.query(`DELETE FROM road_drainage_estimations WHERE id = ?`, [id]);
    await logAudit({
      user: req.user,
      action: "DELETE_ESTIMATION",
      entity: "road_drainage_estimations",
      entityId: id,
      summary: `Deleted estimation ${existing[0].estimate_code} (${existing[0].work_title})`
    });
    res.json({ success: true, message: "Estimation deleted." });
  } catch (err) {
    console.error("Delete estimation error:", err.message);
    res.status(500).json({ success: false, message: "Failed to delete estimation." });
  }
});

module.exports = router;
