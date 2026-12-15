import { Pool } from 'pg';
import logger from './logger.js';

const {
  DB_HOST = '127.0.0.1',
  DB_USER = 'tdrive',
  DB_PASSWORD = 'localdev',
  DB_NAME = 'telegram_drive',
  DB_PORT = '5432',
  DB_SSL = 'false',
} = process.env;

logger.info('Configuring PostgreSQL connection pool');
logger.info(`  DB_HOST: ${DB_HOST}`);
logger.info(`  DB_USER: ${DB_USER}`);
logger.info(`  DB_NAME: ${DB_NAME}`);
logger.info(`  DB_PORT: ${DB_PORT}`);
logger.info(`  DB_PASSWORD: ${DB_PASSWORD ? '[SET]' : '[NOT SET]'}`);

const pool = new Pool({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  ssl: DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  max: 10,
});

logger.info('Connection pool created');

(async () => {
  try {
    const res = await pool.query('SELECT 1 AS result');
    logger.info(`✅ Database connection test SUCCESS: ${res.rows[0].result}`);
  } catch (err) {
    logger.error('❌ Database connection test FAILED');
    logger.error('   Error message:', err.message);
  }
})();

// MIGRATION-FIX: convert MySQL `?` placeholders to PostgreSQL `$n`
// Callers keep using `?`; this adapter rewrites them in order.
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

export async function query(sql, params = []) {
  const res = await pool.query(toPg(sql), params);
  return res.rows;
}

export async function get(sql, params = []) {
  const res = await pool.query(toPg(sql), params);
  return res.rows[0] || null;
}

export async function run(sql, params = []) {
  let finalSql = sql;
  const trimmed = sql.trim().toUpperCase();
  // Auto-append RETURNING id to INSERTs so callers keep getting insertId.
  if (trimmed.startsWith('INSERT') && !trimmed.includes('RETURNING')) {
    finalSql = sql.replace(/;?\s*$/, '') + ' RETURNING id';
  }
  const res = await pool.query(toPg(finalSql), params);
  return {
    affectedRows: res.rowCount,
    insertId: res.rows?.[0]?.id ?? null,
  };
}

export async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback({
      query: async (sql, params = []) => (await client.query(toPg(sql), params)).rows,
      get:   async (sql, params = []) => (await client.query(toPg(sql), params)).rows[0] || null,
      run:   async (sql, params = []) => {
        let fs = sql;
        const t = sql.trim().toUpperCase();
        if (t.startsWith('INSERT') && !t.includes('RETURNING')) {
          fs = sql.replace(/;?\s*$/, '') + ' RETURNING id';
        }
        const r = await client.query(toPg(fs), params);
        return { affectedRows: r.rowCount, insertId: r.rows?.[0]?.id ?? null };
      },
    });
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

// MIGRATION-FIX (A12): PostgreSQL does not support multi-statement prepared
// queries. Replaced schema split(';') with a hardcoded DDL array.
// Schema converted from MySQL to PostgreSQL:
//   INT AUTO_INCREMENT PRIMARY KEY   -> SERIAL PRIMARY KEY
//   DATETIME                         -> TIMESTAMP
//   TINYINT(1)                       -> BOOLEAN
//   LONGTEXT                         -> TEXT
//   ENGINE=InnoDB DEFAULT CHARSET... -> removed (PG has no equivalent)
//   VARCHAR / BIGINT / TEXT          -> preserved as-is
const DDL = [
  `CREATE TABLE IF NOT EXISTS sessions (
    id SERIAL PRIMARY KEY,
    user_phone VARCHAR(20) NOT NULL UNIQUE,
    session_string TEXT NOT NULL,
    api_id INTEGER NOT NULL,
    api_hash VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE TABLE IF NOT EXISTS items (
    id SERIAL PRIMARY KEY,
    telegram_message_id INTEGER,
    telegram_document_id VARCHAR(255),
    name VARCHAR(255) NOT NULL,
    size BIGINT DEFAULT 0,
    mime_type VARCHAR(255) DEFAULT 'application/octet-stream',
    is_folder BOOLEAN NOT NULL DEFAULT FALSE,
    parent_id INTEGER REFERENCES items(id) ON DELETE SET NULL,
    owner_phone VARCHAR(20) NOT NULL,
    access_hash VARCHAR(255),
    file_reference TEXT,
    dc_id INTEGER,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,

  `CREATE INDEX IF NOT EXISTS idx_items_parent ON items(parent_id)`,
  `CREATE INDEX IF NOT EXISTS idx_items_owner ON items(owner_phone)`,

  `CREATE TABLE IF NOT EXISTS shares (
    id SERIAL PRIMARY KEY,
    item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    token VARCHAR(64) NOT NULL UNIQUE,
    expires_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
];

export async function testDatabaseConnection() {
  logger.info('Testing database connection...');
  try {
    const res = await pool.query('SELECT 1 AS result');
    logger.info(`  Test query successful: SELECT 1 => ${res.rows[0]?.result}`);
    logger.info('Database connection successful');
    return true;
  } catch (err) {
    logger.error('Database connection FAILED');
    logger.error(`  Error message: ${err.message}`);
    return false;
  }
}

export async function initializeDatabase() {
  logger.info('Initializing PostgreSQL schema...');
  for (const stmt of DDL) {
    await pool.query(stmt);
  }
  logger.info('PostgreSQL schema initialized successfully');
}

export default { pool, query, get, run, transaction, initializeDatabase, testDatabaseConnection };
