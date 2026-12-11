const MAX_ROWS = 2000;

function sslOption(mode) {
  if (mode === "insecure") return { rejectUnauthorized: false };

  if (mode === "verify") return { rejectUnauthorized: true };

  return undefined;
}

async function createPool(cfg) {
  const mysql = require("mysql2/promise");

  const pool = mysql.createPool({
    host: cfg.host,
    port: Number(cfg.port) || 3306,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    ssl: sslOption(cfg.ssl),
    connectionLimit: 5,
    connectTimeout: 8000,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
  });

  await pool.query("SELECT 1");

  return pool;
}

function stripComments(sql) {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|\s)--[^\n]*/g, " ")
    .replace(/(^|\s)#[^\n]*/g, " ")
    .trim();
}

function assertReadOnly(sql) {
  const clean = stripComments(sql).replace(/;\s*$/, "");

  if (!clean) throw new Error("Query vazia.");

  if (clean.includes(";")) throw new Error("Só uma instrução por vez.");

  const first = clean.split(/\s+/)[0].toUpperCase();

  if (!["SELECT", "WITH", "SHOW", "DESCRIBE", "DESC", "EXPLAIN"].includes(first)) {
    throw new Error("Somente SELECT, WITH, SHOW, DESCRIBE e EXPLAIN são permitidos.");
  }

  if (/\b(INTO\s+(OUTFILE|DUMPFILE)|FOR\s+UPDATE|LOCK\s+IN\s+SHARE\s+MODE)\b/i.test(clean)) {
    throw new Error("Cláusula não permitida em modo leitura.");
  }

  return clean;
}

async function readOnlyQuery(pool, sql, timeoutMs = 30000) {
  const clean = assertReadOnly(sql);

  const conn = await pool.getConnection();

  const started = Date.now();

  try {
    const first = clean.split(/\s+/)[0].toUpperCase();

    const tx = first === "SELECT" || first === "WITH";

    if (tx) await conn.query("START TRANSACTION READ ONLY");

    const [rows, fields] = await conn.query({ sql: clean, timeout: timeoutMs, rowsAsArray: false });

    if (tx) await conn.query("ROLLBACK");

    const list = Array.isArray(rows) ? rows : [rows];

    return {
      columns: (fields || []).map((f) => f.name),
      rows: list.slice(0, MAX_ROWS),
      truncated: list.length > MAX_ROWS,
      total: list.length,
      ms: Date.now() - started,
    };
  } catch (e) {
    try {
      await conn.query("ROLLBACK");
    } catch {}

    throw e;
  } finally {
    conn.release();
  }
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS experiment_viewed (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    timestamp DATETIME NOT NULL,
    experiment_id VARCHAR(255) NOT NULL,
    variation_id VARCHAR(64) NOT NULL,
    variation_index INT NOT NULL,
    feature_id VARCHAR(255) NULL,
    country VARCHAR(8) NULL,
    plan VARCHAR(32) NULL,
    simulated TINYINT(1) NOT NULL DEFAULT 1,
    run_id VARCHAR(64) NULL,
    INDEX idx_exp (experiment_id, variation_id),
    INDEX idx_user (user_id),
    INDEX idx_ts (timestamp)
  )`,
  `CREATE TABLE IF NOT EXISTS sim_users (
    user_id VARCHAR(64) PRIMARY KEY,
    created_at DATETIME NOT NULL,
    country VARCHAR(8) NULL,
    plan VARCHAR(32) NULL,
    run_id VARCHAR(64) NULL
  )`,
  `CREATE TABLE IF NOT EXISTS purchases (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    timestamp DATETIME NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    simulated TINYINT(1) NOT NULL DEFAULT 1,
    run_id VARCHAR(64) NULL,
    INDEX idx_user (user_id),
    INDEX idx_ts (timestamp)
  )`,
];

async function setupSchema(pool) {
  for (const s of SCHEMA) await pool.query(s);
}

async function insertSimulation(pool, rows) {
  const insert = async (sql, list) => {
    for (let i = 0; i < list.length; i += 500) await pool.query(sql, [list.slice(i, i + 500)]);
  };

  await insert("INSERT INTO sim_users (user_id, created_at, country, plan, run_id) VALUES ?", rows.users);

  await insert(
    "INSERT INTO experiment_viewed (user_id, timestamp, experiment_id, variation_id, variation_index, feature_id, country, plan, simulated, run_id) VALUES ?",
    rows.exposures,
  );

  await insert(
    "INSERT INTO purchases (user_id, timestamp, amount, simulated, run_id) VALUES ?",
    rows.purchases,
  );

  return { users: rows.users.length, exposures: rows.exposures.length, purchases: rows.purchases.length };
}

const PRESETS = [
  {
    name: "Exposições por experimento e variação",
    sql: `SELECT experiment_id, variation_id, COUNT(DISTINCT user_id) AS usuarios
FROM experiment_viewed
GROUP BY experiment_id, variation_id
ORDER BY experiment_id, variation_id`,
  },
  {
    name: "Conversão por variação (compras após exposição)",
    sql: `SELECT e.experiment_id, e.variation_id,
  COUNT(DISTINCT e.user_id) AS usuarios,
  COUNT(DISTINCT p.user_id) AS compradores,
  ROUND(100 * COUNT(DISTINCT p.user_id) / COUNT(DISTINCT e.user_id), 2) AS conversao_pct,
  ROUND(COALESCE(SUM(p.amount), 0), 2) AS receita
FROM experiment_viewed e
LEFT JOIN purchases p ON p.user_id = e.user_id AND p.timestamp >= e.timestamp
GROUP BY e.experiment_id, e.variation_id
ORDER BY e.experiment_id, e.variation_id`,
  },
  {
    name: "Exposições por dia",
    sql: `SELECT DATE(timestamp) AS dia, experiment_id, COUNT(*) AS exposicoes
FROM experiment_viewed
GROUP BY dia, experiment_id
ORDER BY dia DESC, experiment_id
LIMIT 200`,
  },
  {
    name: "Últimas exposições",
    sql: `SELECT * FROM experiment_viewed ORDER BY timestamp DESC LIMIT 100`,
  },
  {
    name: "Usuários simulados por país e plano",
    sql: `SELECT country, plan, COUNT(*) AS usuarios FROM sim_users GROUP BY country, plan ORDER BY usuarios DESC`,
  },
  { name: "Tabelas do banco", sql: `SHOW TABLES` },
];

module.exports = { createPool, readOnlyQuery, setupSchema, insertSimulation, assertReadOnly, PRESETS };
