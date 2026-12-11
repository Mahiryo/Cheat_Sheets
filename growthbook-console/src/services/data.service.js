const config = require("../config");
const { badRequest } = require("../utils/http-error");

let envPool = null;

const repo = () => require("../repositories/mysql.repository");

function isEnabled() {
  return config.db.enabled;
}

function assertEnabled() {
  if (!isEnabled()) throw Object.assign(new Error("MySQL desativado (DB_ENABLED=false)."), { status: 404 });
}

async function getPool(session) {
  assertEnabled();

  if (session.db?.pool) return session.db.pool;

  if (config.db.hasEnvConnection) {
    if (!envPool) envPool = await repo().createPool(config.db.mysql);

    return envPool;
  }

  throw badRequest("Conecte o MySQL na aba Dados ou defina MYSQL_HOST, MYSQL_USER e MYSQL_DATABASE no .env.");
}

function describeConnection(session) {
  if (!isEnabled()) return null;

  if (session.db?.pool) return { ...session.db.config, password: undefined, source: "formulário" };

  if (config.db.hasEnvConnection) return { ...config.db.mysql, password: undefined, source: ".env" };

  return null;
}

async function connect(session, input) {
  assertEnabled();

  const m = config.db.mysql;

  const cfg = {
    host: input.host || m.host,
    port: input.port || m.port,
    user: input.user || m.user,
    password: input.password || m.password,
    database: input.database || m.database,
    ssl: input.ssl || m.ssl,
  };

  if (session.db?.pool) await session.db.pool.end().catch(() => {});

  session.db = null;

  const pool = await repo().createPool(cfg);

  session.db = { pool, config: cfg };

  return describeConnection(session);
}

async function disconnect(session) {
  if (session.db?.pool) await session.db.pool.end().catch(() => {});

  session.db = null;
}

async function setupTables(session) {
  await repo().setupSchema(await getPool(session));
}

function listPresets() {
  assertEnabled();

  return repo().PRESETS;
}

async function runQuery(session, sql) {
  const pool = await getPool(session);

  return repo().readOnlyQuery(pool, sql);
}

async function saveSimulation(session, rows) {
  const pool = await getPool(session);

  await repo().setupSchema(pool);

  return repo().insertSimulation(pool, rows);
}

module.exports = {
  isEnabled,
  describeConnection,
  connect,
  disconnect,
  setupTables,
  listPresets,
  runQuery,
  saveSimulation,
};
