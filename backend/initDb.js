const path = require("path");
const bcrypt = require("bcryptjs");
require("dotenv").config({ path: path.resolve(__dirname, "../config/.env") });

const db = require("../config/db");
const { VILLAGES, DEFAULT_STREETLIGHT_SURVEY, DEFAULT_SCHEMES, DEFAULT_SITE_SETTINGS } = require("./config/modules");

const DEFAULT_USERS = [
  {
    full_name: "Super Administrator",
    email: "superadmin@peddamandyam.local",
    mobile: "9000000000",
    password: process.env.DEFAULT_SUPERADMIN_PASSWORD || "SuperAdmin@2026",
    role: "super_admin"
  },
  {
    full_name: "Panchayat Administrator",
    email: "admin@peddamandyam.local",
    mobile: "9000000001",
    password: process.env.DEFAULT_ADMIN_PASSWORD || "Admin@2026",
    role: "admin"
  },
  {
    full_name: "Panchayat Secretary",
    email: "secretary@peddamandyam.local",
    mobile: "9000000002",
    password: process.env.DEFAULT_SECRETARY_PASSWORD || "Secretary@2026",
    role: "secretary"
  },
  {
    full_name: "Village Secretariat Staff",
    email: "staff@peddamandyam.local",
    mobile: "9000000003",
    password: process.env.DEFAULT_STAFF_PASSWORD || "Staff@2026",
    role: "staff"
  },
  {
    full_name: "Normal Village User",
    email: "user@peddamandyam.local",
    mobile: "9000000004",
    password: process.env.DEFAULT_USER_PASSWORD || "User@2026",
    role: "citizen"
  }
];

async function ensureColumn(tableName, columnName, alterSql) {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (cols.length === 0) {
    await db.query(alterSql);
  }
}

async function initDatabase() {
  // 1. Users table with super_admin role
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      full_name VARCHAR(150) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      mobile VARCHAR(15) NOT NULL DEFAULT '',
      password VARCHAR(255) NOT NULL,
      role ENUM('super_admin', 'admin', 'secretary', 'staff', 'citizen') NOT NULL DEFAULT 'staff',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await db.query(`
    ALTER TABLE users
    MODIFY COLUMN role ENUM('super_admin', 'admin', 'secretary', 'staff', 'citizen') NOT NULL DEFAULT 'staff'
  `);

  await ensureColumn(
    "users",
    "is_active",
    `ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER role`
  );

  // 2. Villages table
  await db.query(`
    CREATE TABLE IF NOT EXISTS villages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      code VARCHAR(10) NOT NULL UNIQUE,
      name VARCHAR(150) NOT NULL UNIQUE,
      display_order INT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 3. Module records table
  await db.query(`
    CREATE TABLE IF NOT EXISTS module_records (
      id INT AUTO_INCREMENT PRIMARY KEY,
      tracking_code VARCHAR(32) NULL UNIQUE,
      village_id INT NOT NULL,
      module_key VARCHAR(32) NOT NULL,
      primary_label VARCHAR(255) NOT NULL DEFAULT '',
      status VARCHAR(100) NOT NULL DEFAULT '',
      super_admin_only TINYINT(1) NOT NULL DEFAULT 0,
      data JSON NOT NULL,
      created_by INT NULL,
      updated_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_village_module (village_id, module_key),
      INDEX idx_module_status (module_key, status),
      INDEX idx_super_only (super_admin_only),
      INDEX idx_created_at (created_at),
      CONSTRAINT fk_records_village FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE,
      CONSTRAINT fk_records_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_records_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await ensureColumn(
    "module_records",
    "tracking_code",
    `ALTER TABLE module_records ADD COLUMN tracking_code VARCHAR(32) NULL UNIQUE AFTER id`
  );
  await ensureColumn(
    "module_records",
    "super_admin_only",
    `ALTER TABLE module_records ADD COLUMN super_admin_only TINYINT(1) NOT NULL DEFAULT 0 AFTER status`
  );

  // Backfill tracking codes for complaints
  const [missingCodes] = await db.query(
    `SELECT id, created_at FROM module_records WHERE module_key = 'complaints' AND tracking_code IS NULL`
  );
  for (const row of missingCodes) {
    const yr = new Date(row.created_at || Date.now()).getFullYear();
    const code = `PMD-${yr}-${String(row.id).padStart(4, "0")}`;
    await db.query(`UPDATE module_records SET tracking_code = ? WHERE id = ?`, [code, row.id]);
  }

  // 4. Roads & Drainage Measurements, Estimations & Calculations (Super Admin Only)
  await db.query(`
    CREATE TABLE IF NOT EXISTS road_drainage_estimations (
      id INT AUTO_INCREMENT PRIMARY KEY,
      estimate_code VARCHAR(32) NULL UNIQUE,
      village_id INT NOT NULL,
      work_type VARCHAR(80) NOT NULL,
      work_title VARCHAR(255) NOT NULL,
      location_details VARCHAR(255) NOT NULL DEFAULT '',
      length_m DECIMAL(10,2) NOT NULL DEFAULT 0,
      width_m DECIMAL(10,2) NOT NULL DEFAULT 0,
      depth_m DECIMAL(10,2) NOT NULL DEFAULT 0,
      area_sqm DECIMAL(12,2) NOT NULL DEFAULT 0,
      volume_cum DECIMAL(12,3) NOT NULL DEFAULT 0,
      calc_basis ENUM('volume', 'area') NOT NULL DEFAULT 'volume',
      unit_rate DECIMAL(12,2) NOT NULL DEFAULT 0,
      contingency_pct DECIMAL(5,2) NOT NULL DEFAULT 10.00,
      base_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
      contingency_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
      total_cost DECIMAL(14,2) NOT NULL DEFAULT 0,
      cement_bags DECIMAL(10,1) NOT NULL DEFAULT 0,
      sand_cum DECIMAL(10,2) NOT NULL DEFAULT 0,
      aggregate_cum DECIMAL(10,2) NOT NULL DEFAULT 0,
      related_complaint_code VARCHAR(32) NOT NULL DEFAULT '',
      status VARCHAR(60) NOT NULL DEFAULT 'Draft',
      remarks TEXT,
      created_by INT NULL,
      updated_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_est_village (village_id),
      INDEX idx_est_status (status),
      CONSTRAINT fk_est_village FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE,
      CONSTRAINT fk_est_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
      CONSTRAINT fk_est_updated_by FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 5. Dynamic Schemes Catalog (Super Admin Managed)
  await db.query(`
    CREATE TABLE IF NOT EXISTS schemes_catalog (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(150) NOT NULL UNIQUE,
      short_desc VARCHAR(255) NOT NULL DEFAULT '',
      portal_url VARCHAR(500) NOT NULL DEFAULT '',
      icon VARCHAR(16) NOT NULL DEFAULT '🏛️',
      color_theme VARCHAR(32) NOT NULL DEFAULT 'gsws',
      show_on_portal TINYINT(1) NOT NULL DEFAULT 1,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      display_order INT NOT NULL DEFAULT 100,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 6. Dynamic Site Settings CMS (Super Admin Managed)
  await db.query(`
    CREATE TABLE IF NOT EXISTS site_settings (
      setting_key VARCHAR(80) PRIMARY KEY,
      setting_value TEXT NOT NULL,
      updated_by INT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 7. Streetlight Village Survey Summary table (matches 22-village survey sheet)
  await db.query(`
    CREATE TABLE IF NOT EXISTS village_streetlight_summary (
      village_id INT PRIMARY KEY,
      working_count INT NOT NULL DEFAULT 0,
      not_working_count INT NOT NULL DEFAULT 0,
      new_required_count INT NOT NULL DEFAULT 0,
      updated_by INT NULL,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_sl_village FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE,
      CONSTRAINT fk_sl_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // 8. Audit logs table
  await db.query(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NULL,
      user_name VARCHAR(150) NOT NULL DEFAULT '',
      user_role VARCHAR(32) NOT NULL DEFAULT '',
      action VARCHAR(50) NOT NULL,
      entity VARCHAR(50) NOT NULL,
      entity_id INT NULL,
      summary VARCHAR(255) NOT NULL DEFAULT '',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_audit_created (created_at),
      CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  // Seed & enforce exact 1..22 village order (Chakali Street = #8, Vidyanagar = #12)
  for (let i = 0; i < VILLAGES.length; i++) {
    const vName = VILLAGES[i];
    const order = i + 1;
    const tempCode = `TMP_${order}`;
    const [existingV] = await db.query(`SELECT id FROM villages WHERE name = ? LIMIT 1`, [vName]);
    if (existingV.length === 0) {
      await db.query(
        `INSERT INTO villages (code, name, display_order) VALUES (?, ?, ?)`,
        [tempCode, vName, order]
      );
    } else {
      await db.query(
        `UPDATE villages SET code = ?, display_order = ? WHERE id = ?`,
        [tempCode, order, existingV[0].id]
      );
    }
  }
  for (let i = 0; i < VILLAGES.length; i++) {
    const code = `V${String(i + 1).padStart(2, "0")}`;
    await db.query(`UPDATE villages SET code = ? WHERE name = ?`, [code, VILLAGES[i]]);
  }

  // Seed streetlight summary counts idempotently
  const [allVillages] = await db.query(`SELECT id, name FROM villages`);
  for (const v of allVillages) {
    const def = DEFAULT_STREETLIGHT_SURVEY[v.name] || { working: 0, not_working: 0, new_required: 0 };
    await db.query(
      `INSERT IGNORE INTO village_streetlight_summary (village_id, working_count, not_working_count, new_required_count)
       VALUES (?, ?, ?, ?)`,
      [v.id, def.working, def.not_working, def.new_required]
    );
  }

  // Seed default schemes catalog idempotently
  for (const sc of DEFAULT_SCHEMES) {
    await db.query(
      `INSERT IGNORE INTO schemes_catalog (name, short_desc, portal_url, icon, color_theme, show_on_portal, is_active, display_order)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [sc.name, sc.short_desc, sc.portal_url, sc.icon, sc.color_theme, sc.show_on_portal, sc.display_order]
    );
  }

  // Seed default site settings idempotently
  for (const [key, val] of Object.entries(DEFAULT_SITE_SETTINGS)) {
    await db.query(
      `INSERT IGNORE INTO site_settings (setting_key, setting_value) VALUES (?, ?)`,
      [key, val]
    );
  }

  // Seed default accounts (Super Admin, Admin, Secretary, Staff, Normal User)
  for (const u of DEFAULT_USERS) {
    const [existing] = await db.query(`SELECT id FROM users WHERE email = ?`, [u.email]);
    if (existing.length === 0) {
      const hash = await bcrypt.hash(u.password, 10);
      await db.query(
        `INSERT INTO users (full_name, email, mobile, password, role, is_active) VALUES (?, ?, ?, ?, ?, 1)`,
        [u.full_name, u.email, u.mobile, hash, u.role]
      );
    }
  }
}

if (require.main === module) {
  initDatabase()
    .then(() => {
      console.log("Peddamandyam Panchayat database initialized and seeded (22 villages + Super Admin CMS).");
      process.exit(0);
    })
    .catch((err) => {
      console.error("Database initialization failed:", err);
      process.exit(1);
    });
}

module.exports = { initDatabase };
