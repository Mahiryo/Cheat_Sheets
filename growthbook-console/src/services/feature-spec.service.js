const { badRequest, conflict } = require("../utils/http-error");
const featureService = require("./feature.service");

const VALUE_TYPES = ["boolean", "string", "number", "json"];

const KEY_PATTERN = /^[a-zA-Z0-9_.:|-]+$/;

const SPEC_KEYS = [
  "id",
  "valueType",
  "defaultValue",
  "description",
  "owner",
  "tags",
  "environments",
  "rules",
];

const COMMON_RULE_KEYS = ["type", "id", "description", "enabled", "condition", "environments"];

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function toApiValue(valueType, value, label) {
  if (value === undefined) throw badRequest(`${label}: valor ausente.`);

  if (valueType === "json") return featureService.checkValue("json", JSON.stringify(value), label);

  if (valueType === "boolean") {
    if (value === true || value === "true") return "true";

    if (value === false || value === "false") return "false";

    throw badRequest(`${label}: use true ou false.`);
  }

  if (valueType === "number") {
    if (typeof value === "number" && Number.isFinite(value)) return String(value);

    return featureService.checkValue("number", String(value), label);
  }

  if (typeof value !== "string") throw badRequest(`${label}: flag string espera texto entre aspas.`);

  return value;
}

function fromApiValue(valueType, value) {
  if (value === undefined || value === null) return value;

  const text = typeof value === "string" ? value : JSON.stringify(value);

  if (valueType === "string") return text;

  if (valueType === "boolean") return text === "true";

  if (valueType === "number") return Number(text);

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function checkKeys(object, allowed, label) {
  const extra = Object.keys(object).filter((k) => !allowed.includes(k));

  if (extra.length)
    throw badRequest(
      `${label}: campo(s) desconhecido(s): ${extra.join(", ")}. Permitidos: ${allowed.join(", ")}.`,
    );
}

function findExperiment(experiments, ref, label) {
  const exp = experiments.find((x) => x.id === ref || x.trackingKey === ref);

  if (!exp)
    throw badRequest(`${label}: experimento "${ref}" não encontrado (use o id exp_... ou a tracking key).`);

  return exp;
}

function ruleToApi(rule, index, valueType, experiments, envIds) {
  const label = `Regra ${index + 1}`;

  if (!isObject(rule)) throw badRequest(`${label}: deve ser um objeto.`);

  if (rule.type === "raw") {
    checkKeys(rule, ["type", "rule"], label);

    if (!isObject(rule.rule)) throw badRequest(`${label}: "raw" exige { "rule": {...} } no formato da API.`);

    return rule.rule;
  }

  const out = { type: rule.type };

  if (rule.id) out.id = String(rule.id);

  if (rule.description !== undefined) out.description = String(rule.description);

  out.enabled = rule.enabled !== false;

  if (rule.condition !== undefined && rule.condition !== null) {
    if (!isObject(rule.condition))
      throw badRequest(`${label}: condition deve ser um objeto JSON, ex.: {"pais": "BR"}.`);

    if (Object.keys(rule.condition).length) out.condition = JSON.stringify(rule.condition);
  }

  if (rule.environments !== undefined) {
    if (!Array.isArray(rule.environments) || !rule.environments.length)
      throw badRequest(`${label}: environments deve ser uma lista não vazia (ou omita para todos).`);

    const unknown = rule.environments.filter((e) => envIds.length && !envIds.includes(e));

    if (unknown.length) throw badRequest(`${label}: ambiente desconhecido: ${unknown.join(", ")}.`);

    out.allEnvironments = false;

    out.environments = rule.environments.map(String);
  } else {
    out.allEnvironments = true;
  }

  if (rule.type === "force") {
    checkKeys(rule, [...COMMON_RULE_KEYS, "value"], label);

    out.value = toApiValue(valueType, rule.value, `${label} (value)`);

    return out;
  }

  if (rule.type === "rollout") {
    checkKeys(rule, [...COMMON_RULE_KEYS, "value", "percent", "hashAttribute"], label);

    const percent = Number(rule.percent);

    if (!Number.isFinite(percent) || percent < 0 || percent > 100)
      throw badRequest(`${label}: percent deve estar entre 0 e 100.`);

    out.value = toApiValue(valueType, rule.value, `${label} (value)`);

    out.coverage = Math.round(percent * 100) / 10000;

    out.hashAttribute = String(rule.hashAttribute || "id");

    return out;
  }

  if (rule.type === "experiment") {
    checkKeys(rule, [...COMMON_RULE_KEYS, "experiment", "values"], label);

    if (!rule.experiment) throw badRequest(`${label}: informe "experiment" (id ou tracking key).`);

    const exp = findExperiment(experiments, String(rule.experiment), label);

    const variations = exp.variations || [];

    out.type = "experiment-ref";

    out.experimentId = exp.id;

    out.variations = variations.map((v, i) => {
      let value;

      if (Array.isArray(rule.values)) value = rule.values[i];
      else if (isObject(rule.values))
        value = rule.values[v.name] ?? rule.values[v.key] ?? rule.values[v.variationId];

      if (value === undefined)
        throw badRequest(`${label}: falta o valor da variação "${v.name || v.key}" em values.`);

      return {
        variationId: v.variationId,
        value: toApiValue(valueType, value, `${label} (${v.name || v.key})`),
      };
    });

    return out;
  }

  throw badRequest(`${label}: type deve ser force, rollout, experiment ou raw.`);
}

function ruleToSpec(rule, valueType, experiments) {
  const common = {};

  if (rule.id) common.id = rule.id;

  if (rule.description) common.description = rule.description;

  if (rule.enabled === false) common.enabled = false;

  if (rule.condition) {
    try {
      common.condition = JSON.parse(rule.condition);
    } catch {
      return { type: "raw", rule };
    }
  }

  if (rule.allEnvironments === false) common.environments = rule.environments || [];

  const extras = ["savedGroupTargeting", "prerequisites", "scheduleRules", "savedGroups"].filter(
    (k) => Array.isArray(rule[k]) && rule[k].length,
  );

  if (extras.length) return { type: "raw", rule };

  if (rule.type === "force") return { type: "force", value: fromApiValue(valueType, rule.value), ...common };

  if (rule.type === "rollout") {
    return {
      type: "rollout",
      value: fromApiValue(valueType, rule.value),
      percent: Math.round(Number(rule.coverage ?? 0) * 10000) / 100,
      hashAttribute: rule.hashAttribute || "id",
      ...common,
    };
  }

  if (rule.type === "experiment-ref") {
    const exp = experiments.find((x) => x.id === rule.experimentId);

    const values = {};

    for (const v of rule.variations || []) {
      const meta = exp?.variations?.find((x) => x.variationId === v.variationId);

      values[meta?.name || meta?.key || v.variationId] = fromApiValue(valueType, v.value);
    }

    return { type: "experiment", experiment: exp?.trackingKey || rule.experimentId, values, ...common };
  }

  return { type: "raw", rule };
}

function featureToSpec(feature, experiments) {
  const environments = {};

  for (const [env, settings] of Object.entries(feature.environments || {}))
    environments[env] = !!settings?.enabled;

  return {
    id: feature.id,
    valueType: feature.valueType,
    defaultValue: fromApiValue(feature.valueType, feature.defaultValue),
    description: feature.description || "",
    owner: feature.ownerEmail || feature.owner || "",
    tags: feature.tags || [],
    environments,
    rules: (feature.rules || []).map((r) => ruleToSpec(r, feature.valueType, experiments)),
  };
}

async function loadFeature(session, id) {
  try {
    return await session.gb.getFeature(id);
  } catch (e) {
    if (e.status === 404) return null;

    throw e;
  }
}

async function exportSpec(session, id) {
  const feature = await featureService.getFeature(session, id);

  const experiments = await session.gb.listExperiments();

  return featureToSpec(feature, experiments);
}

function sameJson(a, b) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

async function plan(session, spec) {
  if (!isObject(spec)) throw badRequest("Envie a flag como objeto JSON.");

  checkKeys(spec, SPEC_KEYS, "Flag");

  if (!spec.id || !KEY_PATTERN.test(spec.id))
    throw badRequest("id inválido (use letras, números, - _ . : |).");

  const envIds = (session.environments || []).map((e) => e.id);

  if (spec.environments !== undefined) {
    if (!isObject(spec.environments))
      throw badRequest('environments deve ser um objeto, ex.: {"production": true}.');

    for (const [env, on] of Object.entries(spec.environments)) {
      if (envIds.length && !envIds.includes(env)) throw badRequest(`Ambiente desconhecido: ${env}.`);

      if (typeof on !== "boolean") throw badRequest(`environments.${env} deve ser true ou false.`);
    }
  }

  if (spec.rules !== undefined && !Array.isArray(spec.rules)) throw badRequest("rules deve ser uma lista.");

  if (spec.tags !== undefined && !Array.isArray(spec.tags))
    throw badRequest('tags deve ser uma lista, ex.: ["poc"].');

  const current = await loadFeature(session, spec.id);

  const valueType = spec.valueType || current?.valueType;

  if (!VALUE_TYPES.includes(valueType)) throw badRequest(`valueType deve ser ${VALUE_TYPES.join(", ")}.`);

  if (current && current.valueType !== valueType) {
    throw conflict(
      `A flag já existe com valueType "${current.valueType}"; o GrowthBook não permite trocar o tipo.`,
    );
  }

  if (current?.archived) throw conflict("A flag existe e está arquivada. Desarquive antes de aplicar.");

  const needsExperiments =
    (spec.rules || []).some((r) => r?.type === "experiment") ||
    (current?.rules || []).some((r) => r?.type === "experiment-ref");

  const experiments = needsExperiments ? await session.gb.listExperiments() : [];

  const rules =
    spec.rules === undefined
      ? undefined
      : spec.rules.map((r, i) => ruleToApi(r, i, valueType, experiments, envIds));

  const normalizedRules = rules?.map((r, i) => featureService.normalizeRule(r, i, valueType, envIds));

  const defaultValue =
    spec.defaultValue === undefined ? undefined : toApiValue(valueType, spec.defaultValue, "defaultValue");

  const steps = [];

  const changes = [];

  if (!current) {
    if (!spec.owner || !String(spec.owner).trim()) throw badRequest("owner é obrigatório para criar a flag.");

    if (defaultValue === undefined) throw badRequest("defaultValue é obrigatório para criar a flag.");

    const body = {
      id: spec.id,
      owner: String(spec.owner).trim(),
      valueType,
      defaultValue,
      description: spec.description || "",
      tags: spec.tags || [],
      environments: Object.fromEntries(envIds.map((e) => [e, { enabled: !!spec.environments?.[e] }])),
      rules: normalizedRules || [],
    };

    steps.push({ action: "criar", endpoint: "POST /api/v2/features", body });

    changes.push(`criar flag ${spec.id} (${valueType}) com ${body.rules.length} regra(s)`);

    for (const [env, on] of Object.entries(spec.environments || {})) if (on) changes.push(`ligada em ${env}`);

    return { exists: false, steps, changes, current: null };
  }

  const body = {};

  if (spec.description !== undefined && spec.description !== (current.description || "")) {
    body.description = String(spec.description);

    changes.push("descrição");
  }

  const currentOwner = current.ownerEmail || current.owner || "";

  if (spec.owner !== undefined && String(spec.owner).trim() && String(spec.owner).trim() !== currentOwner) {
    body.owner = String(spec.owner).trim();

    changes.push(`owner: ${currentOwner || "—"} → ${body.owner}`);
  }

  if (spec.tags !== undefined && !sameJson(spec.tags, current.tags || [])) {
    body.tags = spec.tags.map(String);

    changes.push(`tags: ${(current.tags || []).join(", ") || "—"} → ${body.tags.join(", ") || "—"}`);
  }

  if (defaultValue !== undefined && defaultValue !== String(current.defaultValue)) {
    body.defaultValue = defaultValue;

    changes.push(`defaultValue: ${current.defaultValue} → ${defaultValue}`);
  }

  if (normalizedRules !== undefined) {
    const canon = (list) =>
      list.map((r) => {
        const { id, ...rest } = ruleToSpec(r, valueType, experiments);

        return rest;
      });

    if (!sameJson(canon(normalizedRules), canon(current.rules || []))) {
      body.rules = normalizedRules;

      changes.push(`regras: ${(current.rules || []).length} → ${normalizedRules.length} (lista substituída)`);
    }
  }

  if (Object.keys(body).length)
    steps.push({ action: "atualizar", endpoint: `POST /api/v2/features/${spec.id}`, body });

  const toggles = {};

  for (const [env, on] of Object.entries(spec.environments || {})) {
    if (!!current.environments?.[env]?.enabled !== on) {
      toggles[env] = on;

      changes.push(`${on ? "ligar" : "desligar"} em ${env}`);
    }
  }

  if (Object.keys(toggles).length) {
    steps.push({
      action: "ligar/desligar",
      endpoint: `POST /api/v2/features/${spec.id}/toggle`,
      body: { environments: toggles },
    });
  }

  return { exists: true, steps, changes, current: { dateUpdated: current.dateUpdated } };
}

async function preview(session, spec) {
  const p = await plan(session, spec);

  return {
    exists: p.exists,
    dateUpdated: p.current?.dateUpdated || null,
    changes: p.changes.length ? p.changes : ["nenhuma mudança"],
    steps: p.steps,
  };
}

async function apply(session, spec, expectedDateUpdated) {
  const p = await plan(session, spec);

  if (
    p.exists &&
    expectedDateUpdated &&
    p.current.dateUpdated &&
    String(p.current.dateUpdated) !== String(expectedDateUpdated)
  ) {
    throw conflict("A flag mudou desde a pré-visualização. Pré-visualize de novo antes de aplicar.");
  }

  const results = [];

  for (const step of p.steps) {
    if (step.action === "criar") results.push(await session.gb.createFeature(step.body));
    else if (step.action === "atualizar") results.push(await session.gb.updateFeature(spec.id, step.body));
    else
      results.push(
        await session.gb.toggleFeature(spec.id, step.body.environments, "Aplicado via JSON no console"),
      );
  }

  return {
    exists: p.exists,
    changes: p.changes.length ? p.changes : ["nenhuma mudança"],
    held: results.some((r) => r?.held),
    applied: p.steps.length,
  };
}

module.exports = { exportSpec, preview, apply, featureToSpec, ruleToApi };
