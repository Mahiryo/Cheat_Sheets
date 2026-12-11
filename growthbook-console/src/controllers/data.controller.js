const dataService = require("../services/data.service");
const logService = require("../services/log.service");
const { badRequest } = require("../utils/http-error");

async function connectMySQL(req, res) {
  const { host, port, user, password, database, ssl } = req.body || {};

  if (ssl && !["disabled", "insecure", "verify"].includes(ssl))
    throw badRequest("ssl deve ser disabled, insecure ou verify.");

  res.json({
    ok: true,
    connection: await dataService.connect(req.session, { host, port, user, password, database, ssl }),
  });
}

async function setupTables(req, res) {
  await dataService.setupTables(req.session);

  res.json({ ok: true });
}

function listPresets(req, res) {
  res.json(dataService.listPresets());
}

async function runQuery(req, res) {
  const sql = String(req.body?.sql || "");

  if (!sql.trim()) throw badRequest("Query vazia.");

  try {
    res.json(await dataService.runQuery(req.session, sql));
  } catch (e) {
    throw Object.assign(e, { status: e.status || 400 });
  }
}

function getLog(req, res) {
  res.json(logService.list(req.session));
}

function clearLog(req, res) {
  logService.clear(req.session);

  res.json({ ok: true });
}

module.exports = { connectMySQL, setupTables, listPresets, runQuery, getLog, clearLog };
