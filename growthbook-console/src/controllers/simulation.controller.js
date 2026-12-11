const simulationService = require("../services/simulation.service");
const { badRequest } = require("../utils/http-error");

const splitList = (value, fallback) => {
  const list = String(value || "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

  return list.length ? list : fallback;
};

const parseJson = (value, field) => {
  if (value == null || value === "") return {};

  if (typeof value === "object") return value;

  try {
    return JSON.parse(value);
  } catch {
    throw badRequest(`${field} não é JSON válido.`);
  }
};

const readSdk = (b) => ({ clientKey: b.clientKey, sdkHost: b.sdkHost, decryptionKey: b.decryptionKey });

async function evaluateUser(req, res) {
  const b = req.body || {};

  const engines = Array.isArray(b.engines) ? b.engines : b.engine ? [b.engine] : [];

  res.json(
    await simulationService.evaluateUser(req.session, {
      sdk: readSdk(b),
      attributes: parseJson(b.attributes, "attributes"),
      engines,
    }),
  );
}

async function runSimulation(req, res) {
  const b = req.body || {};

  const input = {
    sdk: readSdk(b),
    engine: b.engine || undefined,
    count: Number(b.count) || 100,
    days: Math.max(0, Number(b.days) || 0),
    countries: splitList(b.countries, ["BR"]),
    plans: splitList(b.plans, ["free"]),
    extraAttributes: parseJson(b.extraAttributes, "Atributos extras"),
    conversion: b.conversion
      ? { base: Number(b.conversion.base) || 0, lift: Number(b.conversion.lift) || 0 }
      : null,
    writeDb: !!b.writeDb,
  };

  res.json(await simulationService.runSimulation(req.session, input));
}

module.exports = { evaluateUser, runSimulation };
