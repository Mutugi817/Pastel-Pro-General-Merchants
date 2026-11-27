import 'dotenv/config';
import { pool } from './pool.js';

/** Reports database connectivity and required Pastel Pro tables without modifying data. */
async function checkDatabase() {
  try {
    const result = await pool.query(`
      SELECT current_database() AS database,
             to_regclass('public.products') IS NOT NULL AS products_ready,
             to_regclass('public.business_settings') IS NOT NULL AS settings_ready,
             to_regclass('public.users') IS NOT NULL AS users_ready
    `);
    const state = result.rows[0];
    console.log(JSON.stringify(state, null, 2));
    if (!state.products_ready || !state.settings_ready || !state.users_ready) process.exitCode = 1;
  } catch (error) {
    console.error('[database] Connection check failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

checkDatabase();
