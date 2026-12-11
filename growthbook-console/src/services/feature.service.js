const { badRequest, notFound, conflict } = require("../utils/http-error");

const KEY_PATTERN = /^[a-zA-Z0-9_.:|-]+$/;

const RULE_TYPES_EDITABLE = ["force", "rollout", "experiment-ref"];

const splitTags = (t) => {
  if (t === undefined || t === null) return undefined;

  const list = Array.isArray(t) ? t : String(t).split(",");

  return list.map((x) => String(x).trim()).filter(Boolean);
};

async function listEnvironments(session) {
  session.environments = await session.gb.listEnvironments();

  return session.environments;
}

const listDataSources = (session) => session.gb.listDataSources();

const listSdkConnections = (session) => session.gb.listSdkConnections();

function checkValue(valueType, raw, label) {
  const v = raw === undefined || raw === null ? "" : typeof raw === "string" ? raw : JSON.stringify(raw);

  if (valueType === "boolean" && v !== "true" && v !== "false")
    throw badRequest(`${label}: use true ou false.`);

  if (valueType === "number" && (v.trim() === "" || !Number.isFinite(Number(v))))
    throw badRequest(`${label}: precisa ser número.`);

  if (valueType === "json") {
    try {
      JSON.parse(v);
    } catch {
      throw badRequest(`${label}: JSON inválido.`);
    }
  }

  return v;
}

function checkCondition(condition, label) {
  if (condition === undefined || condition === null || String(condition).trim() === "") return undefined;

  const text = String(condition).trim();

  let parsed;

  try {
    parsed = JSON.parse(text);
  } catch {
    throw badRequest(`${label}: condição não é JSON válido.`);
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw badRequest(`${label}: condição deve ser um objeto JSON.`);

  return text;
}

function normalizeRule(rule, index, valueType, envIds) {
  const label = `Regra ${index + 1}`;

  if (!rule || typeof rule !== "object") throw badRequest(`${label}: formato inválido.`);

  if (!RULE_TYPES_EDITABLE.includes(rule.type)) return rule;

  const out = { ...rule };

  if (out.enabled !== undefined) out.enabled = out.enabled !== false;

  if (out.description !== undefined) out.description = String(out.description);

  const condition = checkCondition(out.condition, label);

  if (condition) out.condition = condition;
  else delete out.condition;

  if (out.allEnvironments === false) {
    const list = Array.isArray(out.environments) ? out.environments.map(String) : [];

    if (!list.length) throw badRequest(`${label}: escolha ao menos um ambiente ou marque "todos".`);

    const unknown = list.filter((e) => envIds.length && !envIds.includes(e));

    if (unknown.length) throw badRequest(`${label}: ambiente desconhecido: ${unknown.join(", ")}.`);

    out.environments = list;
  } else {
    out.allEnvironments = true;

    delete out.environments;
  }

  if (out.type === "force") {
    out.value = checkValue(valueType, out.value, `${label} (valor)`);
  } else if (out.type === "rollout") {
    out.value = checkValue(valueType, out.value, `${label} (valor)`);

    const coverage = Number(out.coverage);

    if (!Number.isFinite(coverage) || coverage < 0 || coverage > 1)
      throw badRequest(`${label}: cobertura deve estar entre 0 e 1 (0% a 100%).`);

    out.coverage = coverage;

    out.hashAttribute = String(out.hashAttribute || "id").trim() || "id";
  } else if (out.type === "experiment-ref") {
    if (!out.experimentId) throw badRequest(`${label}: escolha o experimento.`);

    if (!Array.isArray(out.variations) || out.variations.length < 2)
      throw badRequest(`${label}: o experimento precisa de 2+ variações.`);

    out.variations = out.variations.map((v, i) => {
      if (!v?.variationId) throw badRequest(`${label}: variação ${i + 1} sem variationId.`);

      return {
        ...v,
        variationId: String(v.variationId),
        value: checkValue(valueType, v.value, `${label} (variação ${i + 1})`),
      };
    });
  }

  return out;
}

async function loadEditable(session, id, expectedDateUpdated) {
  const feature = await session.gb.getFeature(id);

  if (!feature) throw notFound("Flag não encontrada.");

  if (feature.archived) throw conflict("Flag arquivada não pode ser editada. Desarquive antes.");

  if (
    expectedDateUpdated &&
    feature.dateUpdated &&
    String(feature.dateUpdated) !== String(expectedDateUpdated)
  ) {
    throw conflict(
      "A flag foi alterada por outra pessoa/processo desde que você a abriu. Reabra o editor e refaça a alteração.",
    );
  }

  return feature;
}

const listFeatures = (session) => session.gb.listFeatures();

async function getFeature(session, id) {
  const feature = await session.gb.getFeature(id);

  if (!feature) throw notFound("Flag não encontrada.");

  return feature;
}

function toApiRule(rule, valueType) {
  if (!rule) return null;

  if (rule.type === "force")
    return normalizeRule({ type: "force", value: rule.value, condition: rule.condition }, 0, valueType, []);

  if (rule.type === "rollout") {
    return normalizeRule(
      {
        type: "rollout",
        value: rule.value,
        coverage: Number(rule.coverage) / 100,
        hashAttribute: rule.hashAttribute || "id",
      },
      0,
      valueType,
      [],
    );
  }

  throw badRequest(`Tipo de regra desconhecido: ${rule.type}`);
}

async function createFeature(session, input) {
  if (!input.id || !KEY_PATTERN.test(input.id))
    throw badRequest("Chave inválida (use letras, números, - _ . : |).");

  if (!input.owner || !String(input.owner).trim()) throw badRequest("Owner é obrigatório.");

  const valueType = input.valueType || "boolean";

  if (!["boolean", "string", "number", "json"].includes(valueType)) throw badRequest("Tipo inválido.");

  const rule = toApiRule(input.rule, valueType);

  return session.gb.createFeature({
    id: input.id,
    owner: String(input.owner).trim(),
    valueType,
    defaultValue: checkValue(
      valueType,
      input.defaultValue ?? (valueType === "boolean" ? "false" : ""),
      "Valor padrão",
    ),
    description: input.description || "",
    tags: splitTags(input.tags),
    project: input.project || undefined,
    environments: Object.fromEntries(session.environments.map((e) => [e.id, { enabled: false }])),
    rules: rule ? [rule] : [],
  });
}

async function updateFeature(session, id, input) {
  const feature = await loadEditable(session, id, input.expectedDateUpdated);

  const body = {};

  if (input.description !== undefined) body.description = String(input.description);

  if (input.owner !== undefined) {
    if (!String(input.owner).trim()) throw badRequest("Owner é obrigatório.");

    body.owner = String(input.owner).trim();
  }

  if (input.tags !== undefined) body.tags = splitTags(input.tags);

  if (input.defaultValue !== undefined)
    body.defaultValue = checkValue(feature.valueType, input.defaultValue, "Valor padrão");

  if (!Object.keys(body).length) throw badRequest("Nada para alterar.");

  return session.gb.updateFeature(id, body);
}

async function saveRules(session, id, input) {
  if (!Array.isArray(input.rules)) throw badRequest("Envie a lista completa de regras (rules: []).");

  if (input.rules.length > 100) throw badRequest("Máximo de 100 regras.");

  const feature = await loadEditable(session, id, input.expectedDateUpdated);

  const envIds = (session.environments || []).map((e) => e.id);

  const rules = input.rules.map((r, i) => normalizeRule(r, i, feature.valueType, envIds));

  return session.gb.updateFeature(id, { rules });
}

async function toggleFeature(session, id, environment, enabled, reason) {
  if (!session.environments.some((e) => e.id === environment))
    throw badRequest(`Ambiente desconhecido: ${environment}`);

  if (enabled) {
    const feature = await session.gb.getFeature(id);

    if (feature?.archived) throw conflict("Flag arquivada não pode ser ligada. Desarquive antes.");
  }

  return session.gb.toggleFeature(id, { [environment]: !!enabled }, reason || "Console GrowthBook");
}

async function setArchived(session, id, archived) {
  if (archived) {
    const allOff = Object.fromEntries(session.environments.map((e) => [e.id, false]));

    await session.gb.toggleFeature(id, allOff, "Arquivando via Console").catch(() => null);
  }

  return session.gb.archiveFeature(id, archived);
}

async function deleteFeature(session, id, confirmation) {
  const feature = await session.gb.getFeature(id);

  if (!feature) throw notFound("Flag não encontrada.");

  if (!feature.archived) throw conflict("Arquive a flag antes de excluir.");

  if (confirmation !== id) throw badRequest("Confirme digitando a chave da flag.");

  return session.gb.deleteFeature(id);
}

module.exports = {
  listEnvironments,
  listDataSources,
  listSdkConnections,
  listFeatures,
  getFeature,
  createFeature,
  updateFeature,
  saveRules,
  toggleFeature,
  setArchived,
  deleteFeature,

  normalizeRule,
  checkValue,
};
