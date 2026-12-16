import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  ...config.db,
  connectionLimit: 10,
  charset: 'utf8mb4',
  supportBigNumbers: true,
  bigNumberStrings: false,
});

export async function q(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}
export async function one(sql, params = []) {
  return (await q(sql, params))[0] || null;
}

/** Creates tables if missing (idempotent). */
export async function migrate() {
  const sql = fs.readFileSync(path.join(config.root, 'schema.sql'), 'utf8');
  for (const stmt of sql.split(/;\s*$/m).map((s) => s.replace(/^\s*--.*$/gm, '').trim()).filter(Boolean)) {
    await pool.query(stmt);
  }
  // columns added after the first release (MySQL 8 has no ADD COLUMN IF NOT EXISTS)
  const addCol = async (table, col, def) => {
    const has = await one('SELECT 1 AS x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, col]);
    if (!has) await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN ${col} ${def}`);
  };
  await addCol('users', 'plan_id', 'INT UNSIGNED NULL');
  await addCol('users', 'plan_until', 'BIGINT NULL');
  await addCol('users', 'storage_bytes', 'BIGINT NOT NULL DEFAULT 0');
  await addCol('users', 'disabled', 'TINYINT(1) NOT NULL DEFAULT 0');
  await addCol('users', 'note', "VARCHAR(255) NOT NULL DEFAULT ''");
  await addCol('auth_tokens', 'device_id', 'INT UNSIGNED NULL');
  await addCol('users', 'totp_secret', 'VARCHAR(255) NULL');
  await addCol('users', 'totp_pending', 'VARCHAR(255) NULL');
  await addCol('users', 'backup_codes', 'TEXT NULL');
  await addCol('users', 'pass_changed_at', 'BIGINT NULL');
  // orders.status gained 'failed' after the first release
  await pool.query("ALTER TABLE orders MODIFY status ENUM('pending','paid','failed') NOT NULL DEFAULT 'pending'");
  await addCol('plans', 'product_id', 'INT UNSIGNED NULL');
  await addCol('plans', 'max_events', 'INT UNSIGNED NOT NULL DEFAULT 0');
  await addCol('plans', 'description', "VARCHAR(255) NOT NULL DEFAULT ''");
  await addCol('users', 'inactive_stage', 'TINYINT NOT NULL DEFAULT 0');
  await addCol('users', 'inactive_warned_at', 'BIGINT NULL');
  // starter packages (only when the table is empty; edit them on the admin page)
  if (!(await one('SELECT id FROM plans LIMIT 1'))) {
    const t = Date.now();
    await pool.query(`INSERT INTO plans (code, name, price, period_days, max_devices, storage_mb, sort, created_at) VALUES
      ('trial','Trial',0,14,1,1024,0,${t}), ('basic','Basic',0,30,2,1024,1,${t}), ('pro','Pro',0,30,5,1024,2,${t})`);
  }
}
