const connectionService = require("../services/connection.service");
const sdkEngineService = require("../services/sdk-engine.service");

function getStatus(req, res) {
  res.json(connectionService.getStatus(req.session));
}

async function connect(req, res) {
  const { apiHost, apiKey, sdkHost, tlsVerify } = req.body || {};

  const result = await connectionService.connect(req.session, { apiHost, apiKey, sdkHost, tlsVerify });

  res.json({ ok: true, ...result });
}

async function disconnect(req, res) {
  await connectionService.disconnect(req.session);

  res.json({ ok: true });
}

async function enginesHealth(req, res) {
  res.json(await sdkEngineService.checkHealth());
}

module.exports = { getStatus, connect, disconnect, enginesHealth };
