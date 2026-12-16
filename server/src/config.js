// Loads server/.env (simple KEY=VALUE parser, no dependency).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envFile = path.join(root, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

const env = (k, d = '') => process.env[k] ?? d;

export const config = {
  root,
  port: Number(env('PORT', '3210')),
  host: env('HOST', '127.0.0.1'),
  publicUrl: env('PUBLIC_URL', 'http://localhost:3210').replace(/\/$/, ''),
  db: {
    host: env('DB_HOST', '127.0.0.1'),
    port: Number(env('DB_PORT', '3306')),
    database: env('DB_NAME', 'lunarbooth'),
    user: env('DB_USER', 'lunarbooth'),
    password: env('DB_PASSWORD', ''),
  },
  storage: path.resolve(env('STORAGE_DIR', path.join(root, 'storage'))),
  registrationClosed: env('REGISTRATION', 'open').toLowerCase() === 'closed',
  // digilunar.com store (Duitku checkout). Both keys come from Admin > Integrasi there.
  payment: {
    url: env('PAYMENT_URL', 'https://digilunar.com').replace(/\/$/, ''),
    apiKey: env('PAYMENT_API_KEY'),
    secret: env('PAYMENT_SECRET'),
  },
  maxJson: 8 * 1024 * 1024,
  maxFile: 80 * 1024 * 1024,
  tokenDays: 180,
};
