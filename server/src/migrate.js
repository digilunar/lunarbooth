import { migrate, pool } from './db.js';

try {
  await migrate();
  console.log('Database siap.');
} catch (err) {
  console.error('Migrasi gagal:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
