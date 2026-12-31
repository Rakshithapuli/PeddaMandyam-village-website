-- Peddamandyam Gram Panchayat Portal - MySQL Schema
-- Database: peddamandyam_panchayat

CREATE DATABASE IF NOT EXISTS peddamandyam_panchayat
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE peddamandyam_panchayat;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  mobile VARCHAR(15) NOT NULL DEFAULT '',
  password VARCHAR(255) NOT NULL,
  role ENUM('super_admin', 'admin', 'secretary', 'staff', 'citizen') NOT NULL DEFAULT 'staff',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS villages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(10) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL UNIQUE,
  display_order INT NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS site_settings (
  setting_key VARCHAR(80) PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_by INT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_settings_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
