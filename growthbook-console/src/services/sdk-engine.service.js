const config = require("../config");
const nodeEngine = require("../clients/sdk/node.engine");
const { createRemoteEngine } = require("../clients/sdk/remote.engine");
const { badRequest } = require("../utils/http-error");

const LABELS = { java: "Java" };

const engines = { node: nodeEngine };

for (const [name, url] of Object.entries(config.sdk.remote)) {
  if (url) {
    engines[name] = createRemoteEngine({
      name,
      label: LABELS[name],
      url,
      timeoutMs: config.sdk.timeoutMs,
      batchSize: config.sdk.batchSize,
    });
  }
}

function listEngines() {
  return Object.values(engines).map((e) => ({
    name: e.name,
    label: e.label,
    url: e.url || null,
    default: e.name === getDefaultName(),
  }));
}

function getDefaultName() {
  return engines[config.sdk.defaultEngine] ? config.sdk.defaultEngine : "node";
}

function getEngine(name) {
  const key = name || getDefaultName();

  const engine = engines[key];

  if (!engine)
    throw badRequest(
      `Motor de SDK "${key}" não está configurado. Defina SDK_${key.toUpperCase()}_URL no .env.`,
    );

  return engine;
}

async function checkHealth() {
  const out = {};

  await Promise.all(
    Object.values(engines).map(async (e) => {
      out[e.name] = await e.health();
    }),
  );

  return out;
}

module.exports = { listEngines, getEngine, checkHealth };
