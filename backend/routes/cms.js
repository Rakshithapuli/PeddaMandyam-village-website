const express = require("express");
const db = require("../../config/db");
const { authenticate, authorize } = require("../middleware/auth");
const { DEFAULT_SITE_SETTINGS } = require("../config/modules");
const { logAudit } = require("../utils/audit");

const router = express.Router();

const ALLOWED_THEMES = ["pension", "education", "farmer", "women", "p4", "gsws"];

async function loadSiteSettings() {
  const [rows] = await db.query(`SELECT setting_key, setting_value FROM site_settings`);
  const settings = { ...DEFAULT_SITE_SETTINGS };
  for (const r of rows) {
    settings[r.setting_key] = r.setting_value;
  }
  return settings;
}

// GET /api/cms/public - live website settings & active portal schemes (read-only for all visitors)
router.get("/public", async (req, res) => {
  try {
    const settings = await loadSiteSettings();
    const [schemes] = await db.query(
      `SELECT id, name, short_desc, portal_url, icon, color_theme, show_on_portal, display_order
       FROM schemes_catalog
       WHERE is_active = 1
       ORDER BY display_order ASC, id ASC`
    );
    res.json({
      success: true,
      settings,
      schemes,
      portalSchemes: schemes.filter((s) => s.show_on_portal && s.portal_url)
    });
  } catch (err) {
    console.error("Public CMS error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load site configuration." });
  }
});

// ==================== SUPER ADMIN ONLY MANAGEMENT ====================

// GET /api/cms/settings
router.get("/settings", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const settings = await loadSiteSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to load settings." });
  }
});

// PUT /api/cms/settings
router.put("/settings", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const allowedKeys = Object.keys(DEFAULT_SITE_SETTINGS);
    const updates = req.body.settings || req.body || {};
    let changed = 0;

    for (const key of allowedKeys) {
      if (updates[key] !== undefined) {
        const val = String(updates[key]).trim();
        await db.query(
          `INSERT INTO site_settings (setting_key, setting_value, updated_by)
           VALUES (?, ?, ?)
           ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by)`,
          [key, val, req.user.id]
        );
        changed++;
      }
    }

    const settings = await loadSiteSettings();
    await logAudit({
      user: req.user,
      action: "UPDATE_SITE_SETTINGS",
      entity: "site_settings",
      summary: `Updated ${changed} website content setting(s)`
    });

    res.json({ success: true, settings });
  } catch (err) {
    console.error("Update site settings error:", err.message);
    res.status(500).json({ success: false, message: "Failed to save website settings." });
  }
});

// GET /api/cms/schemes (Super Admin - includes inactive)
router.get("/schemes", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT * FROM schemes_catalog ORDER BY display_order ASC, id ASC`
    );
    res.json({ success: true, schemes: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to load schemes." });
  }
});

// POST /api/cms/schemes (Super Admin - add new scheme)
router.post("/schemes", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const shortDesc = String(req.body.short_desc || "").trim();
    const portalUrl = String(req.body.portal_url || "").trim();
    const icon = String(req.body.icon || "🏛️").trim().slice(0, 12);
    const colorTheme = ALLOWED_THEMES.includes(req.body.color_theme) ? req.body.color_theme : "gsws";
    const showOnPortal = req.body.show_on_portal ? 1 : 0;
    const displayOrder = Number(req.body.display_order) || 50;

    if (!name || name.length < 2) {
      return res.status(400).json({ success: false, message: "Scheme name is required." });
    }
    if (portalUrl && !/^https?:\/\//i.test(portalUrl)) {
      return res.status(400).json({ success: false, message: "Portal URL must start with http:// or https://" });
    }

    const [dup] = await db.query(`SELECT id FROM schemes_catalog WHERE LOWER(name) = LOWER(?)`, [name]);
    if (dup.length > 0) {
      return res.status(409).json({ success: false, message: "A scheme with this name already exists." });
    }

    const [result] = await db.query(
      `INSERT INTO schemes_catalog (name, short_desc, portal_url, icon, color_theme, show_on_portal, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [name, shortDesc, portalUrl, icon, colorTheme, showOnPortal, displayOrder]
    );

    const [[scheme]] = await db.query(`SELECT * FROM schemes_catalog WHERE id = ?`, [result.insertId]);
    await logAudit({
      user: req.user,
      action: "CREATE_SCHEME",
      entity: "schemes_catalog",
      entityId: result.insertId,
      summary: `Added new scheme "${name}"`
    });

    res.status(201).json({ success: true, scheme });
  } catch (err) {
    console.error("Create scheme error:", err.message);
    res.status(500).json({ success: false, message: "Failed to add scheme." });
  }
});

// PUT /api/cms/schemes/:id (Super Admin - update scheme)
router.put("/schemes/:id", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existingRows] = await db.query(`SELECT * FROM schemes_catalog WHERE id = ? LIMIT 1`, [id]);
    if (existingRows.length === 0) {
      return res.status(404).json({ success: false, message: "Scheme not found." });
    }
    const ex = existingRows[0];

    const name = String(req.body.name ?? ex.name).trim();
    const shortDesc = String(req.body.short_desc ?? ex.short_desc).trim();
    const portalUrl = String(req.body.portal_url ?? ex.portal_url).trim();
    const icon = String(req.body.icon ?? ex.icon).trim().slice(0, 12);
    const colorTheme = ALLOWED_THEMES.includes(req.body.color_theme) ? req.body.color_theme : ex.color_theme;
    const showOnPortal = req.body.show_on_portal !== undefined ? (req.body.show_on_portal ? 1 : 0) : ex.show_on_portal;
    const isActive = req.body.is_active !== undefined ? (req.body.is_active ? 1 : 0) : ex.is_active;
    const displayOrder = req.body.display_order !== undefined ? Number(req.body.display_order) : ex.display_order;

    if (!name) return res.status(400).json({ success: false, message: "Scheme name is required." });
    if (portalUrl && !/^https?:\/\//i.test(portalUrl)) {
      return res.status(400).json({ success: false, message: "Portal URL must start with http:// or https://" });
    }

    await db.query(
      `UPDATE schemes_catalog
       SET name = ?, short_desc = ?, portal_url = ?, icon = ?, color_theme = ?, show_on_portal = ?, is_active = ?, display_order = ?
       WHERE id = ?`,
      [name, shortDesc, portalUrl, icon, colorTheme, showOnPortal, isActive, displayOrder, id]
    );

    const [[scheme]] = await db.query(`SELECT * FROM schemes_catalog WHERE id = ?`, [id]);
    await logAudit({
      user: req.user,
      action: "UPDATE_SCHEME",
      entity: "schemes_catalog",
      entityId: id,
      summary: `Updated scheme "${name}" (active=${isActive})`
    });

    res.json({ success: true, scheme });
  } catch (err) {
    console.error("Update scheme error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update scheme." });
  }
});

// DELETE /api/cms/schemes/:id (Super Admin)
router.delete("/schemes/:id", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const id = Number(req.params.id);
    const [existing] = await db.query(`SELECT name FROM schemes_catalog WHERE id = ?`, [id]);
    if (existing.length === 0) return res.status(404).json({ success: false, message: "Scheme not found." });
    await db.query(`DELETE FROM schemes_catalog WHERE id = ?`, [id]);
    await logAudit({
      user: req.user,
      action: "DELETE_SCHEME",
      entity: "schemes_catalog",
      entityId: id,
      summary: `Deleted scheme "${existing[0].name}"`
    });
    res.json({ success: true, message: "Scheme deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: "Failed to delete scheme." });
  }
});

module.exports = router;
