const { badRequest, notFound } = require("../utils/http-error");
const { checkValue } = require("./feature.service");

const RESULTS = ["dnf", "won", "lost", "inconclusive"];

const listExperiments = (session) => session.gb.listExperiments();

async function getExperiment(session, id) {
  const exp = await session.gb.getExperiment(id);

  if (!exp) throw notFound("Experimento não encontrado.");

  return exp;
}

function toFractions(weights, count) {
  if (!Array.isArray(weights) || weights.length !== count)
    throw badRequest(`Informe ${count} pesos (um por variação).`);

  const nums = weights.map(Number);

  if (nums.some((w) => !Number.isFinite(w) || w < 0 || w > 100))
    throw badRequest("Cada peso deve estar entre 0 e 100.");

  const sum = nums.reduce((a, b) => a + b, 0);

  if (Math.abs(sum - 100) > 0.01)
    throw badRequest(`Os pesos somam ${+sum.toFixed(2)}%; precisam somar 100%.`);

  const fr = nums.map((w) => Math.round((w / 100) * 10000) / 10000);

  fr[fr.length - 1] = Math.round((1 - fr.slice(0, -1).reduce((a, b) => a + b, 0)) * 10000) / 10000;

  return fr;
}

function toCoverage(percent) {
  const c = percent === undefined || percent === null || percent === "" ? 100 : Number(percent);

  if (!Number.isFinite(c) || c < 0 || c > 100) throw badRequest("Cobertura deve estar entre 0 e 100.");

  return c / 100;
}

function phaseWeights(phase, variations) {
  if (Array.isArray(phase.trafficSplit) && phase.trafficSplit.length) {
    return variations.map(
      (v) => phase.trafficSplit.find((t) => t.variationId === v.variationId)?.weight ?? 0,
    );
  }

  if (Array.isArray(phase.variationWeights) && phase.variationWeights.length === variations.length)
    return phase.variationWeights;

  return variations.map(() => 1 / variations.length);
}

function phaseForUpdate(phase, variations) {
  const out = {
    name: phase.name || "Main",
    dateStarted: phase.dateStarted || new Date().toISOString(),
    coverage: phase.coverage ?? 1,
    variationWeights: phaseWeights(phase, variations),
  };

  if (phase.dateEnded) out.dateEnded = phase.dateEnded;

  if (phase.reasonForStopping) out.reasonForStopping = phase.reasonForStopping;

  if (phase.seed) out.seed = phase.seed;

  const condition = phase.targetingCondition ?? phase.condition;

  if (condition) out.condition = condition;

  if (Array.isArray(phase.prerequisites) && phase.prerequisites.length)
    out.prerequisites = phase.prerequisites;

  if (Array.isArray(phase.savedGroupTargeting) && phase.savedGroupTargeting.length)
    out.savedGroupTargeting = phase.savedGroupTargeting;

  if (phase.namespace?.namespaceId) {
    out.namespace = { namespaceId: phase.namespace.namespaceId, enabled: !!phase.namespace.enabled };

    if (Array.isArray(phase.namespace.range)) out.namespace.range = phase.namespace.range;
  }

  return out;
}

async function linkToFeature(session, featureId, experiment, values, position) {
  const feature = await session.gb.getFeature(featureId);

  if (!feature) throw notFound(`Flag ${featureId} não encontrada.`);

  const rules = Array.isArray(feature.rules) ? feature.rules.slice() : [];

  const rule = {
    type: "experiment-ref",
    experimentId: experiment.id,
    allEnvironments: true,
    variations: (experiment.variations || []).map((v, i) => ({
      variationId: v.variationId,
      value: checkValue(feature.valueType, values[i] ?? "", `Variação ${i + 1}`),
    })),
  };

  if (position === "first") rules.unshift(rule);
  else rules.push(rule);

  return session.gb.updateFeature(featureId, { rules });
}

async function createExperiment(session, input) {
  if (!input.name || !input.trackingKey) throw badRequest("Nome e tracking key são obrigatórios.");

  if (!input.owner) throw badRequest("Owner é obrigatório.");

  if (input.datasourceId && !input.assignmentQueryId)
    throw badRequest("Com data source, escolha também a assignment query.");

  if (!Array.isArray(input.variations) || input.variations.length < 2)
    throw badRequest("Mínimo de 2 variações.");

  if (input.featureId) {
    const feature = await session.gb.getFeature(input.featureId);

    if (!feature) throw notFound(`Flag ${input.featureId} não encontrada.`);

    if (feature.archived) throw badRequest("Não é possível vincular a uma flag arquivada.");

    input.variations.forEach((v, i) => checkValue(feature.valueType, v.value, `Variação ${i + 1}`));
  }

  const body = {
    trackingKey: input.trackingKey,
    name: input.name,
    owner: input.owner,
    hypothesis: input.hypothesis || undefined,
    hashAttribute: input.hashAttribute || "id",
    variations: input.variations.map((v, i) => ({ key: String(i), name: v.name || `Variação ${i}` })),
  };

  if (input.datasourceId) {
    body.datasourceId = input.datasourceId;

    body.assignmentQueryId = input.assignmentQueryId;
  }

  if (input.weights !== undefined || input.coverage !== undefined) {
    const weights = input.weights ?? input.variations.map(() => 100 / input.variations.length);

    body.phases = [
      {
        name: "Main",
        dateStarted: new Date().toISOString(),
        coverage: toCoverage(input.coverage),
        variationWeights: toFractions(weights, input.variations.length),
      },
    ];
  }

  const created = await session.gb.createExperiment(body);

  let link = null;

  if (input.featureId && created.experiment) {
    try {
      link = await linkToFeature(
        session,
        input.featureId,
        created.experiment,
        input.variations.map((v) => v.value),
        input.linkPosition,
      );
    } catch (e) {
      link = { error: `Experimento criado, mas não foi possível vincular à flag: ${e.message}` };
    }
  }

  return { ...created, link };
}

async function updateExperiment(session, id, input) {
  const body = {};

  for (const k of ["name", "hypothesis", "description", "owner", "hashAttribute"]) {
    if (input[k] !== undefined) body[k] = String(input[k]);
  }

  if (body.name !== undefined && !body.name.trim()) throw badRequest("Nome é obrigatório.");

  if (body.owner !== undefined && !body.owner.trim()) throw badRequest("Owner é obrigatório.");

  if (body.hashAttribute !== undefined && !body.hashAttribute.trim())
    throw badRequest("Hash attribute é obrigatório.");

  if (input.tags !== undefined)
    body.tags = String(input.tags)
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

  if (!Object.keys(body).length) throw badRequest("Nada para alterar.");

  return session.gb.updateExperiment(id, body);
}

async function updateTraffic(session, id, input) {
  const exp = await getExperiment(session, id);

  const variations = exp.variations || [];

  if (variations.length < 2) throw badRequest("Experimento sem variações.");

  const weights = toFractions(input.weights, variations.length);

  const coverage = toCoverage(input.coverage);

  const phases = (exp.phases || []).map((p) => phaseForUpdate(p, variations));

  if (!phases.length)
    phases.push({ name: "Main", dateStarted: new Date().toISOString(), coverage, variationWeights: weights });

  const last = phases[phases.length - 1];

  last.coverage = coverage;

  last.variationWeights = weights;

  return session.gb.updateExperiment(id, { phases });
}

const setArchived = (session, id, archived) => session.gb.updateExperiment(id, { archived: !!archived });

const startExperiment = (session, id) => session.gb.startExperiment(id);

async function stopExperiment(session, id, input) {
  if (!RESULTS.includes(input.results)) throw badRequest(`Resultado deve ser um de: ${RESULTS.join(", ")}.`);

  const body = { results: input.results };

  if (input.winnerVariationId) body.winnerVariationId = input.winnerVariationId;

  if (input.releasedVariationId) {
    body.releasedVariationId = input.releasedVariationId;

    body.enableTemporaryRollout = true;
  }

  if (input.reason) body.reason = input.reason;

  return session.gb.stopExperiment(id, body);
}

module.exports = {
  listExperiments,
  getExperiment,
  createExperiment,
  updateExperiment,
  updateTraffic,
  setArchived,
  startExperiment,
  stopExperiment,
  toFractions,
  phaseForUpdate,
};
