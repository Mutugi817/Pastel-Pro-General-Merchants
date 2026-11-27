import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { pool } from './pool.js';

/**
 * Development-only destructive reset. This drops every object in the public
 * schema of the configured database. Never point this command at production.
 */
async function initializeDatabase() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing destructive database initialization in production.');
  }
  const databaseName = new URL(process.env.DATABASE_URL).pathname.replace(/^\//, '');
  if (!databaseName || /prod(uction)?/i.test(databaseName)) {
    throw new Error(`Refusing to reset suspicious database name: ${databaseName || '(empty)'}`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    await client.query('GRANT ALL ON SCHEMA public TO CURRENT_USER;');
    const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
    await client.query(schema);
    await client.query('COMMIT');
    console.log(`[database] Destructive reset completed for ${databaseName}.`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

initializeDatabase().catch((error) => {
  console.error('[database] Initialization failed:', error);
  process.exitCode = 1;
});
