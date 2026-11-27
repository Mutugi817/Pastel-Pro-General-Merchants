import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

const databaseUrl = String(process.env.DATABASE_URL || '').trim();
if (databaseUrl && (!/^postgres(?:ql)?:\/\//i.test(databaseUrl) || databaseUrl.includes('\\://'))) {
  throw new Error('DATABASE_URL must be a plain PostgreSQL URL such as postgresql://user:password@localhost:5432/pastel_pro_merchants. Remove Markdown link syntax and any backslash before ://.');
}

/** Shared PostgreSQL connection pool for all feature modules. */
export const pool = new Pool({
  connectionString: databaseUrl || undefined,
  max: 12,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000
});

pool.on('error', (error) => {
  console.error('[database] Unexpected idle-client error:', error.message);
});
