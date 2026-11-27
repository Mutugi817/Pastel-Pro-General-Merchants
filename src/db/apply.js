import 'dotenv/config';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from './pool.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Applies forward-only, idempotent database changes without deleting business data. */
async function applyMigrations() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const exists = await client.query("SELECT to_regclass('public.business_settings') AS table_name");
    if (!exists.rows[0].table_name) throw new Error('Application tables are missing. Run db:init only on a new development database, then db:seed.');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id VARCHAR(120) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    const migrationDirectory = path.join(here, 'migrations');
    const migrationFiles = (await readdir(migrationDirectory))
      .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
      .sort((a, b) => a.localeCompare(b, 'en'));
    let appliedCount = 0;
    for (const file of migrationFiles) {
      const migrationId = file.replace(/\.sql$/i, '');
      const applied = await client.query('SELECT 1 FROM schema_migrations WHERE id=$1', [migrationId]);
      if (applied.rowCount) continue;
      const sql = await readFile(path.join(migrationDirectory, file), 'utf8');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(id) VALUES($1)', [migrationId]);
      appliedCount += 1;
      console.log(`[database] Applied migration ${migrationId}.`);
    }
    if (!appliedCount) console.log('[database] Database is already up to date.');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

applyMigrations().catch((error) => {
  console.error('[database] Migration failed:', error);
  process.exitCode = 1;
});
