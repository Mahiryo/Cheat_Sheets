const config = require("../config");
const { GrowthBookAPI } = require("../clients/growthbook-api.client");
const { defaultSdkHost } = require("../clients/sdk/payload.client");
const { badRequest } = require("../utils/http-error");
const logService = require("./log.service");
const dataService = require("./data.service");
const sdkEngineService = require("./sdk-engine.service");

async function connect(session, input) {
  const apiHost = (input.apiHost || config.growthbook.apiHost).trim();

  const apiKey = (input.apiKey || config.growthbook.apiKey || "").trim();

  const tlsVerify = input.tlsVerify === undefined ? config.growthbook.tlsVerify : !!input.tlsVerify;

  if (!apiKey) throw badRequest("Informe a secret key (secret_...) ou defina GB_SECRET_KEY no .env.");

  const gb = new GrowthBookAPI({
    apiHost,
    apiKey,
    tlsVerify,
    onLog: (entry) => logService.record(session, entry),
  });

  const environments = await gb.listEnvironments();

  session.gb = gb;

  session.environments = environments;

  session.sdkHost = (input.sdkHost || config.growthbook.sdkHost || defaultSdkHost(apiHost)).trim();

  return { environments };
}

async function disconnect(session) {
  session.gb = null;

  session.environments = [];

  await dataService.disconnect(session);
}

function getStatus(session) {
  const apiHost = session.gb?.apiHost || config.growthbook.apiHost;

  const m = config.db.mysql;

  return {
    connected: !!session.gb,
    apiHost,
    tlsVerify: session.gb ? session.gb.tlsVerify : config.growthbook.tlsVerify,
    hasServerKey: !!config.growthbook.apiKey,
    environments: session.environments || [],
    sdkHost: session.sdkHost || config.growthbook.sdkHost || defaultSdkHost(apiHost),
    db: {
      enabled: dataService.isEnabled(),
      connection: dataService.describeConnection(session),
      defaults: dataService.isEnabled() ? { ...m, password: m.password ? "••••" : "" } : null,
    },
    engines: sdkEngineService.listEngines(),
  };
}

module.exports = { connect, disconnect, getStatus };
