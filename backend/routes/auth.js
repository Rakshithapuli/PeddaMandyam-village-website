const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const db = require("../../config/db");
const { JWT_SECRET, authenticate, authorize, getPermissionsForRole } = require("../middleware/auth");
const { logAudit } = require("../utils/audit");

const router = express.Router();
const ALLOWED_ROLES = ["super_admin", "admin", "secretary", "staff", "citizen"];

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "12h" }
  );
}

// POST /api/auth/register - self-registration for normal village users
router.post("/register", async (req, res) => {
  try {
    const full_name = String(req.body.full_name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const mobile = String(req.body.mobile || "").trim();
    const password = String(req.body.password || "");

    if (!full_name || !email || !password) {
      return res.status(400).json({ success: false, message: "Full name, email, and password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
    }

    const [existing] = await db.query(`SELECT id FROM users WHERE LOWER(email) = ?`, [email]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: "An account with this email already exists." });
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      `INSERT INTO users (full_name, email, mobile, password, role, is_active) VALUES (?, ?, ?, ?, 'citizen', 1)`,
      [full_name, email, mobile, hash]
    );

    const safeUser = { id: result.insertId, full_name, email, mobile, role: "citizen" };
    const token = signToken(safeUser);

    await logAudit({
      user: safeUser,
      action: "REGISTER",
      entity: "users",
      entityId: safeUser.id,
      summary: `Normal user ${full_name} (${email}) registered`
    });

    res.status(201).json({
      success: true,
      token,
      user: safeUser,
      permissions: getPermissionsForRole("citizen")
    });
  } catch (err) {
    console.error("Register error:", err.message);
    res.status(500).json({ success: false, message: "Unable to register right now." });
  }
});

// POST /api/auth/login
router.post("/login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");

    if (!email || !password) {
      return res.status(400).json({ success: false, message: "Email and password are required." });
    }

    const [rows] = await db.query(
      `SELECT id, full_name, email, mobile, password, role, is_active FROM users WHERE LOWER(email) = ? LIMIT 1`,
      [email]
    );

    if (rows.length === 0) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }

    const user = rows[0];
    if (!user.is_active) {
      return res.status(403).json({ success: false, message: "Your account has been deactivated. Contact the Super Admin." });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res.status(401).json({ success: false, message: "Invalid email or password." });
    }

    const safeUser = {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      mobile: user.mobile,
      role: user.role
    };

    const token = signToken(safeUser);
    await logAudit({
      user: safeUser,
      action: "LOGIN",
      entity: "users",
      entityId: user.id,
      summary: `${user.full_name} (${user.role}) signed in`
    });

    return res.json({
      success: true,
      token,
      user: safeUser,
      permissions: getPermissionsForRole(user.role)
    });
  } catch (err) {
    console.error("Login error:", err.message);
    return res.status(500).json({ success: false, message: "Unable to sign in right now." });
  }
});

// GET /api/auth/me
router.get("/me", authenticate, (req, res) => {
  res.json({
    success: true,
    user: req.user,
    permissions: req.permissions
  });
});

// GET /api/auth/users (Super Admin only)
router.get("/users", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const [rows] = await db.query(
      `SELECT id, full_name, email, mobile, role, is_active, created_at
       FROM users
       ORDER BY FIELD(role, 'super_admin', 'admin', 'secretary', 'staff', 'citizen'), created_at ASC`
    );
    res.json({ success: true, users: rows });
  } catch (err) {
    console.error("List users error:", err.message);
    res.status(500).json({ success: false, message: "Failed to load users." });
  }
});

// POST /api/auth/users (Super Admin only)
router.post("/users", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const full_name = String(req.body.full_name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const mobile = String(req.body.mobile || "").trim();
    const password = String(req.body.password || "");
    const role = String(req.body.role || "staff").trim().toLowerCase();

    if (!full_name || !email || !password) {
      return res.status(400).json({ success: false, message: "Full name, email, and password are required." });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
    }
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ success: false, message: "Invalid role selected." });
    }

    const [existing] = await db.query(`SELECT id FROM users WHERE LOWER(email) = ?`, [email]);
    if (existing.length > 0) {
      return res.status(409).json({ success: false, message: "A user with this email already exists." });
    }

    const hash = await bcrypt.hash(password, 10);
    const [result] = await db.query(
      `INSERT INTO users (full_name, email, mobile, password, role, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
      [full_name, email, mobile, hash, role]
    );

    const created = { id: result.insertId, full_name, email, mobile, role, is_active: 1 };
    await logAudit({
      user: req.user,
      action: "CREATE_USER",
      entity: "users",
      entityId: created.id,
      summary: `Created ${role} account for ${full_name} (${email})`
    });

    res.status(201).json({ success: true, user: created });
  } catch (err) {
    console.error("Create user error:", err.message);
    res.status(500).json({ success: false, message: "Failed to create user." });
  }
});

// PATCH /api/auth/users/:id (Super Admin only - full update of user data)
router.patch("/users/:id", authenticate, authorize("super_admin"), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isInteger(targetId) || targetId <= 0) {
      return res.status(400).json({ success: false, message: "Invalid user ID." });
    }

    const [existing] = await db.query(
      `SELECT id, full_name, email, mobile, role, is_active FROM users WHERE id = ? LIMIT 1`,
      [targetId]
    );
    if (existing.length === 0) {
      return res.status(404).json({ success: false, message: "User not found." });
    }

    const updates = [];
    const params = [];

    if (req.body.full_name !== undefined) {
      const name = String(req.body.full_name || "").trim();
      if (!name) return res.status(400).json({ success: false, message: "Full name cannot be empty." });
      updates.push("full_name = ?");
      params.push(name);
    }

    if (req.body.email !== undefined) {
      const email = String(req.body.email || "").trim().toLowerCase();
      if (!email) return res.status(400).json({ success: false, message: "Email cannot be empty." });
      const [dup] = await db.query(`SELECT id FROM users WHERE LOWER(email) = ? AND id != ?`, [email, targetId]);
      if (dup.length > 0) return res.status(409).json({ success: false, message: "Email is already used by another account." });
      updates.push("email = ?");
      params.push(email);
    }

    if (req.body.mobile !== undefined) {
      updates.push("mobile = ?");
      params.push(String(req.body.mobile || "").trim());
    }

    if (req.body.role !== undefined) {
      const nextRole = String(req.body.role).trim().toLowerCase();
      if (!ALLOWED_ROLES.includes(nextRole)) {
        return res.status(400).json({ success: false, message: "Invalid role." });
      }
      if (targetId === req.user.id && nextRole !== "super_admin") {
        return res.status(400).json({ success: false, message: "You cannot demote your own Super Admin account." });
      }
      updates.push("role = ?");
      params.push(nextRole);
    }

    if (req.body.is_active !== undefined) {
      const activeFlag = req.body.is_active ? 1 : 0;
      if (targetId === req.user.id && activeFlag === 0) {
        return res.status(400).json({ success: false, message: "You cannot deactivate your own account." });
      }
      updates.push("is_active = ?");
      params.push(activeFlag);
    }

    if (req.body.password) {
      const pwd = String(req.body.password);
      if (pwd.length < 6) {
        return res.status(400).json({ success: false, message: "Password must be at least 6 characters." });
      }
      const hash = await bcrypt.hash(pwd, 10);
      updates.push("password = ?");
      params.push(hash);
    }

    if (updates.length === 0) {
      return res.status(400).json({ success: false, message: "No valid fields to update." });
    }

    params.push(targetId);
    await db.query(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, params);

    const [updatedRows] = await db.query(
      `SELECT id, full_name, email, mobile, role, is_active, created_at FROM users WHERE id = ?`,
      [targetId]
    );

    await logAudit({
      user: req.user,
      action: "UPDATE_USER",
      entity: "users",
      entityId: targetId,
      summary: `Updated user ${updatedRows[0].full_name} (${updatedRows[0].email}, role=${updatedRows[0].role})`
    });

    res.json({ success: true, user: updatedRows[0] });
  } catch (err) {
    console.error("Update user error:", err.message);
    res.status(500).json({ success: false, message: "Failed to update user." });
  }
});

module.exports = router;
