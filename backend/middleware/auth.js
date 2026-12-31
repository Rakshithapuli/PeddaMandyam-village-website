const jwt = require("jsonwebtoken");
const db = require("../../config/db");

const JWT_SECRET = process.env.JWT_SECRET || "peddamandyam_panchayat_jwt_secret_2026";

function getPermissionsForRole(role) {
  const isSuperAdmin = role === "super_admin";
  const isOfficial = isSuperAdmin || role === "admin" || role === "secretary";
  return {
    isSuperAdmin,
    canDeleteRecords: isOfficial,
    canAccessRestricted: isOfficial,
    canManageUsers: isSuperAdmin,
    canManageVillages: isSuperAdmin,
    canManageSchemesAndSite: isSuperAdmin,
    canAccessEstimations: isSuperAdmin,
    canAccessPortalIssues: isSuperAdmin,
    canUpdateResidentData: isSuperAdmin,
    canEditRegularRecords: isSuperAdmin || role === "admin" || role === "secretary" || role === "staff",
    canViewAudit: isOfficial
  };
}

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ success: false, message: "Authentication required. Please sign in." });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ success: false, message: "Missing access token." });
    }

    let payload;
    try {
      payload = jwt.verify(token, JWT_SECRET);
    } catch (err) {
      return res.status(401).json({ success: false, message: "Session expired or invalid token. Please sign in again." });
    }

    const [rows] = await db.query(
      `SELECT id, full_name, email, mobile, role, is_active FROM users WHERE id = ? LIMIT 1`,
      [payload.sub]
    );

    if (rows.length === 0 || !rows[0].is_active) {
      return res.status(401).json({ success: false, message: "Account is inactive or no longer exists." });
    }

    req.user = rows[0];
    req.permissions = getPermissionsForRole(rows[0].role);
    return next();
  } catch (err) {
    console.error("Auth middleware error:", err.message);
    return res.status(500).json({ success: false, message: "Authentication check failed." });
  }
}

function authorize(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Authentication required." });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(" or ")}.`
      });
    }
    return next();
  };
}

module.exports = {
  JWT_SECRET,
  authenticate,
  authorize,
  getPermissionsForRole
};
