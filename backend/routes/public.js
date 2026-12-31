const express = require("express");
const db = require("../../config/db");
const { validateAndSanitizeRecord } = require("../config/modules");
const { logAudit } = require("../utils/audit");

const router = express.Router();

// GET /api/public/overview - safe public village list & aggregate dashboard counts
router.get("/overview", async (req, res) => {
  try {
    const [villages] = await db.query(
      `SELECT id, code, name, display_order FROM villages ORDER BY display_order ASC, id ASC`
    );

    const [[counts]] = await db.query(`
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN status = 'In Progress' THEN 1 ELSE 0 END) AS in_progress,
        SUM(CASE WHEN status = 'Resolved' THEN 1 ELSE 0 END) AS resolved
      FROM module_records
      WHERE module_key = 'complaints' AND super_admin_only = 0
    `);

    const [modRows] = await db.query(`
      SELECT module_key, COUNT(*) AS cnt
      FROM module_records
      WHERE super_admin_only = 0 AND module_key != 'portal_issues'
      GROUP BY module_key
    `);
    const byMod = {};
    for (const r of modRows) byMod[r.module_key] = Number(r.cnt || 0);

    const [[slSum]] = await db.query(`
      SELECT
        COALESCE(SUM(working_count), 0) AS working,
        COALESCE(SUM(not_working_count), 0) AS not_working,
        COALESCE(SUM(new_required_count), 0) AS new_required
      FROM village_streetlight_summary
    `);

    const [[motorsWorkingRow]] = await db.query(
      `SELECT COUNT(*) AS cnt FROM module_records WHERE module_key = 'motors' AND status = 'Working'`
    );
    const [[lightsWorkingRecRow]] = await db.query(
      `SELECT COUNT(*) AS cnt FROM module_records WHERE module_key = 'lights' AND status = 'Working'`
    );

    const welfareKeys = ["schemes", "pensions", "education", "farmers", "women", "housing", "health", "ration", "p4"];
    const welfareTotal = welfareKeys.reduce((acc, k) => acc + (byMod[k] || 0), 0);
    const slWorking = Number(slSum.working || 0) + Number(lightsWorkingRecRow.cnt || 0);
    const slTotal = Number(slSum.working || 0) + Number(slSum.not_working || 0) + Number(slSum.new_required || 0) + (byMod.lights || 0);

    res.json({
      success: true,
      villages,
      summary: {
        villages: villages.length,
        voters: byMod.people || 0,
        totalComplaints: Number(counts.total || 0),
        pendingComplaints: Number(counts.pending || 0) + Number(counts.in_progress || 0),
        inProgressComplaints: Number(counts.in_progress || 0),
        resolvedComplaints: Number(counts.resolved || 0),
        streetLightsTotal: slTotal,
        streetLightsWorking: slWorking,
        streetLightsNewRequired: Number(slSum.new_required || 0),
        schemes: welfareTotal,
        motors: byMod.motors || 0,
        motorsWorking: Number(motorsWorkingRow.cnt || 0),
        students: byMod.students || 0
      }
    });
  } catch (err) {
    console.error("Public overview error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load public overview." });
  }
});

// GET /api/public/streetlights-summary - 22-village street light summary sheet
router.get("/streetlights-summary", async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT
        v.id AS village_id, v.code, v.name AS village_name, v.display_order,
        COALESCE(s.working_count, 0) AS working_count,
        COALESCE(s.not_working_count, 0) AS not_working_count,
        COALESCE(s.new_required_count, 0) AS new_required_count
      FROM villages v
      LEFT JOIN village_streetlight_summary s ON s.village_id = v.id
      ORDER BY v.display_order ASC, v.id ASC
    `);
    const totals = rows.reduce(
      (acc, r) => ({
        working: acc.working + Number(r.working_count || 0),
        not_working: acc.not_working + Number(r.not_working_count || 0),
        new_required: acc.new_required + Number(r.new_required_count || 0)
      }),
      { working: 0, not_working: 0, new_required: 0 }
    );
    res.json({ success: true, rows, totals });
  } catch (err) {
    console.error("Streetlight summary error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load streetlight summary." });
  }
});

// POST /api/public/complaints - submit citizen grievance without login
router.post("/complaints", async (req, res) => {
  try {
    const villageId = Number(req.body.villageId);
    const complainantName = String(req.body.complainantName || "").trim();
    const contactNumber = String(req.body.contactNumber || "").trim();
    const category = String(req.body.category || "Road").trim();
    const details = String(req.body.details || "").trim();

    if (!Number.isInteger(villageId) || villageId <= 0) {
      return res.status(400).json({ success: false, message: "Please select your village." });
    }
    if (!complainantName || complainantName.length < 2) {
      return res.status(400).json({ success: false, message: "Please enter your name." });
    }
    if (!details || details.length < 5) {
      return res.status(400).json({ success: false, message: "Please describe the complaint in at least 5 characters." });
    }
    if (contactNumber && !/^[0-9+\-\s]{7,15}$/.test(contactNumber)) {
      return res.status(400).json({ success: false, message: "Please enter a valid contact number." });
    }

    const [villageRows] = await db.query(`SELECT id, name FROM villages WHERE id = ? LIMIT 1`, [villageId]);
    if (villageRows.length === 0) {
      return res.status(404).json({ success: false, message: "Selected village not found." });
    }

    const rawData = {
      "Complainant name": complainantName,
      "Contact number": contactNumber,
      "Complaint category": category,
      "Complaint details": details,
      "Status": "Pending",
      "Assigned officer": "Awaiting assignment"
    };

    const validated = validateAndSanitizeRecord("complaints", rawData);
    if (validated.error) {
      return res.status(400).json({ success: false, message: validated.error });
    }

    const [result] = await db.query(
      `INSERT INTO module_records (village_id, module_key, primary_label, status, data)
       VALUES (?, 'complaints', ?, ?, ?)`,
      [villageId, validated.primaryLabel, validated.status, JSON.stringify(validated.data)]
    );

    const year = new Date().getFullYear();
    const trackingCode = `PMD-${year}-${String(result.insertId).padStart(4, "0")}`;
    await db.query(`UPDATE module_records SET tracking_code = ? WHERE id = ?`, [trackingCode, result.insertId]);

    await logAudit({
      user: { id: null, full_name: complainantName, role: "citizen" },
      action: "CITIZEN_COMPLAINT",
      entity: "complaints",
      entityId: result.insertId,
      summary: `Public complaint ${trackingCode} submitted for ${villageRows[0].name} (${category})`
    });

    res.status(201).json({
      success: true,
      trackingCode,
      complaint: {
        trackingCode,
        villageName: villageRows[0].name,
        complainantName,
        category,
        details,
        status: "Pending",
        assignedOfficer: "Awaiting assignment",
        createdAt: new Date().toISOString()
      }
    });
  } catch (err) {
    console.error("Public complaint submit error:", err.message);
    res.status(500).json({ success: false, message: "Unable to submit complaint right now." });
  }
});

// GET /api/public/complaints/track?code=PMD-2026-0001
router.get("/complaints/track", async (req, res) => {
  try {
    const code = String(req.query.code || "").trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ success: false, message: "Please enter a complaint tracking code (e.g., PMD-2026-0001)." });
    }

    const [rows] = await db.query(
      `SELECT
        r.id, r.tracking_code, r.status, r.data, r.created_at, r.updated_at,
        v.name AS village_name
       FROM module_records r
       JOIN villages v ON v.id = r.village_id
       WHERE r.module_key = 'complaints' AND r.super_admin_only = 0 AND UPPER(r.tracking_code) = ?
       LIMIT 1`,
      [code]
    );

    if (rows.length === 0) {
      return res.status(404).json({ success: false, message: `No complaint found with tracking code "${code}".` });
    }

    const row = rows[0];
    let parsed = row.data;
    if (typeof parsed === "string") {
      try { parsed = JSON.parse(parsed); } catch { parsed = {}; }
    }

    res.json({
      success: true,
      complaint: {
        trackingCode: row.tracking_code,
        villageName: row.village_name,
        complainantName: parsed["Complainant name"] || "Citizen",
        category: parsed["Complaint category"] || "other",
        details: parsed["Complaint details"] || "",
        status: row.status || parsed["Status"] || "Pending",
        assignedOfficer: parsed["Assigned officer"] || "Awaiting assignment",
        createdAt: row.created_at,
        updatedAt: row.updated_at
      }
    });
  } catch (err) {
    console.error("Track complaint error:", err.message);
    res.status(500).json({ success: false, message: "Unable to track complaint right now." });
  }
});

module.exports = router;
