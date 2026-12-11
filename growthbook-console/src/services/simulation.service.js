const crypto = require("crypto");
const { loadPayload } = require("../clients/sdk/payload.client");
const sdkEngineService = require("./sdk-engine.service");
const dataService = require("./data.service");
const { badRequest } = require("../utils/http-error");

const MAX_USERS = 50000;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const toSqlDate = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");

async function fetchPayload(session, sdk) {
  if (!sdk?.clientKey) throw badRequest("Escolha uma SDK connection.");

  return loadPayload({
    sdkHost: (sdk.sdkHost || session.sdkHost).trim(),
    clientKey: sdk.clientKey,
    decryptionKey: sdk.decryptionKey || undefined,
    tlsVerify: session.gb.tlsVerify,
  });
}

async function evaluateUser(session, { sdk, attributes, engines }) {
  const payload = await fetchPayload(session, sdk);

  const names = engines?.length ? engines : [undefined];

  const out = {};

  await Promise.all(
    names.map(async (name) => {
      const engine = sdkEngineService.getEngine(name);

      try {
        const [result] = await engine.evaluate(payload, [attributes]);

        out[engine.name] = result;
      } catch (e) {
        out[engine.name] = { error: e.message };
      }
    }),
  );

  return { engines: out };
}

function generateUsers({ count, days, countries, plans, extraAttributes }) {
  const now = Date.now();

  return Array.from({ length: count }, () => {
    const id = "sim_" + crypto.randomUUID();

    return {
      attributes: { id, country: pick(countries), plan: pick(plans), ...extraAttributes },
      createdAt: now - Math.floor(Math.random() * days * 86400000),
    };
  });
}

async function runSimulation(session, input) {
  const count = Math.max(1, Math.min(MAX_USERS, Number(input.count) || 100));

  if (input.writeDb && !dataService.isEnabled())
    throw badRequest("MySQL desativado (DB_ENABLED=false): não é possível gravar.");

  const engine = sdkEngineService.getEngine(input.engine);

  const payload = await fetchPayload(session, input.sdk);

  const users = generateUsers({ ...input, count });

  const started = Date.now();

  const results = await engine.evaluate(
    payload,
    users.map((u) => u.attributes),
  );

  const evalMs = Date.now() - started;

  const runId = "run_" + Date.now().toString(36);

  const now = Date.now();

  const summary = {};

  const rows = { users: [], exposures: [], purchases: [] };

  const sample = [];

  users.forEach((u, i) => {
    const { attributes, createdAt } = u;

    const { exposures = [], features = {} } = results[i] || {};

    const ts = toSqlDate(createdAt);

    rows.users.push([attributes.id, ts, attributes.country, attributes.plan, runId]);

    let bought = false;

    for (const ex of exposures) {
      rows.exposures.push([
        attributes.id,
        ts,
        ex.experimentKey,
        ex.variationKey,
        ex.variationIndex,
        ex.featureId,
        attributes.country,
        attributes.plan,
        1,
        runId,
      ]);

      const s = ((summary[ex.experimentKey] ||= {})[ex.variationKey] ||= {
        name: ex.variationName,
        users: 0,
        buyers: 0,
      });

      s.users++;

      if (input.conversion && !bought) {
        const rate =
          (input.conversion.base / 100) * (ex.variationIndex > 0 ? 1 + input.conversion.lift / 100 : 1);

        if (Math.random() < rate) {
          bought = true;

          s.buyers++;

          const purchaseTs = Math.min(now, createdAt + Math.floor(Math.random() * 3 * 86400000));

          rows.purchases.push([
            attributes.id,
            toSqlDate(purchaseTs),
            (20 + Math.random() * 280).toFixed(2),
            1,
            runId,
          ]);
        }
      }
    }

    if (sample.length < 10) sample.push({ attributes, exposures, features });
  });

  const written = input.writeDb ? await dataService.saveSimulation(session, rows) : null;

  return {
    runId,
    engine: engine.name,
    evalMs,
    count,
    featuresInPayload: Object.keys(payload.features || {}).length,
    inAnyExperiment: rows.exposures.length,
    summary,
    sample,
    written,
  };
}

module.exports = { evaluateUser, runSimulation };
