-- Digilunar Booth cloud (Lunarbooth) — MySQL 8 schema
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL DEFAULT '',
  pass_hash VARCHAR(100) NOT NULL,
  role ENUM('admin','user') NOT NULL DEFAULT 'user',
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  device VARCHAR(120) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  last_used BIGINT NOT NULL,
  INDEX (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Synced objects: kind = 'template' | 'event'. ext_id = id used by the app.
CREATE TABLE IF NOT EXISTS items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  kind VARCHAR(20) NOT NULL,
  ext_id VARCHAR(190) NOT NULL,
  name VARCHAR(190) NOT NULL DEFAULT '',
  data LONGTEXT NULL,
  updated_at BIGINT NOT NULL DEFAULT 0,
  deleted TINYINT(1) NOT NULL DEFAULT 0,
  share_token VARCHAR(40) NULL UNIQUE,
  UNIQUE KEY uniq_item (user_id, kind, ext_id),
  INDEX (user_id, updated_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Photo sessions uploaded from the booth (files live on disk under storage/sessions/<id>/).
CREATE TABLE IF NOT EXISTS sessions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  ext_id VARCHAR(120) NOT NULL,
  token VARCHAR(40) NOT NULL UNIQUE,
  meta TEXT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE KEY uniq_session (item_id, ext_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (item_id) REFERENCES items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Subscription packages: limited by devices and server storage (prices in rupiah, set from the admin page).
CREATE TABLE IF NOT EXISTS plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  price INT UNSIGNED NOT NULL DEFAULT 0,
  period_days INT UNSIGNED NOT NULL DEFAULT 30,
  max_devices INT UNSIGNED NOT NULL DEFAULT 1,
  storage_mb INT UNSIGNED NOT NULL DEFAULT 1024,
  active TINYINT(1) NOT NULL DEFAULT 1,
  sort INT NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Devices signed in to an account (one browser / app install = one device). Removing one signs it out.
CREATE TABLE IF NOT EXISTS devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  device_key VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL DEFAULT '',
  first_seen BIGINT NOT NULL,
  last_seen BIGINT NOT NULL,
  UNIQUE KEY uniq_device (user_id, device_key),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Server-wide settings edited on the admin page (SMTP, support contact). Secrets are stored encrypted.
CREATE TABLE IF NOT EXISTS app_settings (
  k VARCHAR(60) PRIMARY KEY,
  v TEXT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- One-time links: password reset.
CREATE TABLE IF NOT EXISTS user_tokens (
  token_hash CHAR(64) PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  purpose VARCHAR(20) NOT NULL,
  expires_at BIGINT NOT NULL,
  INDEX (user_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Support tickets: a conversation between a user and the Lunarbooth team.
CREATE TABLE IF NOT EXISTS tickets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  subject VARCHAR(160) NOT NULL,
  category VARCHAR(30) NOT NULL DEFAULT 'lainnya',
  status ENUM('open','answered','closed') NOT NULL DEFAULT 'open',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  user_seen BIGINT NOT NULL DEFAULT 0,
  staff_seen BIGINT NOT NULL DEFAULT 0,
  INDEX (user_id, updated_at),
  INDEX (status, updated_at),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ticket_messages (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ticket_id INT UNSIGNED NOT NULL,
  author_id INT UNSIGNED NULL,
  staff TINYINT(1) NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  INDEX (ticket_id, created_at),
  FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Admin actions on user accounts (who looked at or changed what). Kept even after the user is deleted.
CREATE TABLE IF NOT EXISTS admin_log (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_id INT UNSIGNED NULL,
  admin_email VARCHAR(190) NOT NULL DEFAULT '',
  action VARCHAR(30) NOT NULL,
  target_id INT UNSIGNED NULL,
  target_email VARCHAR(190) NOT NULL DEFAULT '',
  detail VARCHAR(255) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  INDEX (created_at),
  INDEX (target_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Discount codes for package orders. kind percent: value 1-100; kind fixed: value in rupiah.
CREATE TABLE IF NOT EXISTS coupons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(40) NOT NULL UNIQUE,
  kind ENUM('percent','fixed') NOT NULL DEFAULT 'percent',
  value INT UNSIGNED NOT NULL DEFAULT 0,
  plan_id INT UNSIGNED NULL,
  max_uses INT UNSIGNED NOT NULL DEFAULT 0,
  used INT UNSIGNED NOT NULL DEFAULT 0,
  expires_at BIGINT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  note VARCHAR(190) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Package orders paid through the digilunar.com checkout. No FK to users: records stay after an account is deleted.
CREATE TABLE IF NOT EXISTS orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NULL,
  email VARCHAR(190) NOT NULL DEFAULT '',
  plan_id INT UNSIGNED NULL,
  plan_name VARCHAR(80) NOT NULL DEFAULT '',
  external_id VARCHAR(60) NOT NULL UNIQUE,
  list_price INT UNSIGNED NOT NULL DEFAULT 0,
  amount INT UNSIGNED NOT NULL DEFAULT 0,
  coupon_id INT UNSIGNED NULL,
  coupon_code VARCHAR(40) NOT NULL DEFAULT '',
  status ENUM('pending','paid','failed') NOT NULL DEFAULT 'pending',
  reference VARCHAR(120) NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  paid_at BIGINT NULL,
  INDEX (user_id),
  INDEX (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

