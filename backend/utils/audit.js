const db = require("../../config/db");

async function logAudit({ user, action, entity, entityId = null, summary = "" }) {
  try {
    await db.query(
      `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, summary)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        user ? user.id : null,
        user ? user.full_name : "System",
        user ? user.role : "system",
        action,
        entity,
        entityId,
        String(summary).slice(0, 255)
      ]
    );
  } catch (err) {
    console.error("Audit log warning:", err.message);
  }
}

module.exports = { logAudit };
