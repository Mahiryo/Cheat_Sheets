export const ROUTES = {
  getStatus: { method: "GET", path: "/api/status", growthbook: "—", desc: "Estado da sessão" },
  connect: {
    method: "POST",
    path: "/api/connect",
    growthbook: "GET /api/v1/environments",
    desc: "Valida a API key e conecta",
  },
  disconnect: {
    method: "POST",
    path: "/api/disconnect",
    growthbook: "—",
    desc: "Remove a key e o MySQL da sessão",
  },

  listEnvironments: {
    method: "GET",
    path: "/api/environments",
    growthbook: "GET /api/v1/environments",
    desc: "Lista ambientes",
  },
  listDataSources: {
    method: "GET",
    path: "/api/datasources",
    growthbook: "GET /api/v1/data-sources",
    desc: "Data sources e assignment queries",
  },
  listSdkConnections: {
    method: "GET",
    path: "/api/sdk-connections",
    growthbook: "GET /api/v1/sdk-connections",
    desc: "SDK connections (client keys)",
  },

  listFeatures: {
    method: "GET",
    path: "/api/features",
    growthbook: "GET /api/v2/features",
    desc: "Lista flags",
  },
  createFeature: {
    method: "POST",
    path: "/api/features",
    growthbook: "POST /api/v2/features",
    desc: "Cria flag (owner obrigatório, nasce desligada)",
  },
  exportSpec: {
    method: "GET",
    path: "/api/features/:id/spec",
    growthbook: "GET /api/v2/features/{id} (+ GET /api/v1/experiments)",
    desc: "Exporta a flag como JSON (formato do console)",
  },
  previewSpec: {
    method: "POST",
    path: "/api/features/spec/preview",
    growthbook: "GET /api/v2/features/{id} (só leitura)",
    desc: "Mostra o que a flag JSON vai criar/alterar",
  },
  applySpec: {
    method: "POST",
    path: "/api/features/spec/apply",
    growthbook: "POST /api/v2/features | POST /api/v2/features/{id} | POST /api/v2/features/{id}/toggle",
    desc: "Cria ou atualiza flag, regras e ambientes a partir do JSON",
  },
  getFeature: {
    method: "GET",
    path: "/api/features/:id",
    growthbook: "GET /api/v2/features/{id}",
    desc: "Lê uma flag (com regras)",
  },
  updateFeature: {
    method: "POST",
    path: "/api/features/:id",
    growthbook: "GET + POST /api/v2/features/{id} {description, owner, tags, defaultValue}",
    desc: "Edita dados da flag",
  },
  saveRules: {
    method: "PUT",
    path: "/api/features/:id/rules",
    growthbook: "GET + POST /api/v2/features/{id} {rules}",
    desc: "Salva a lista completa de regras (substitui)",
  },
  toggleFeature: {
    method: "POST",
    path: "/api/features/:id/toggle",
    growthbook: "POST /api/v2/features/{id}/toggle",
    desc: "Liga/desliga em um ambiente",
  },
  archiveFeature: {
    method: "POST",
    path: "/api/features/:id/archive",
    growthbook: "POST /api/v2/features/{id}/toggle + POST /api/v2/features/{id} {archived}",
    desc: "Arquiva (desliga tudo antes) ou desarquiva",
  },
  deleteFeature: {
    method: "DELETE",
    path: "/api/features/:id",
    growthbook: "GET + DELETE /api/v2/features/{id}",
    desc: "Exclui (só se arquivada)",
  },

  listExperiments: {
    method: "GET",
    path: "/api/experiments",
    growthbook: "GET /api/v1/experiments",
    desc: "Lista experimentos",
  },
  createExperiment: {
    method: "POST",
    path: "/api/experiments",
    growthbook: "POST /api/v1/experiments (+ POST /api/v2/features/{id} {rules} se vincular)",
    desc: "Cria experimento (pesos, cobertura)",
  },
  getExperiment: {
    method: "GET",
    path: "/api/experiments/:id",
    growthbook: "GET /api/v1/experiments/{id}",
    desc: "Lê um experimento",
  },
  updateExperiment: {
    method: "POST",
    path: "/api/experiments/:id",
    growthbook: "POST /api/v1/experiments/{id}",
    desc: "Edita nome, hipótese, owner, hash attribute",
  },
  updateTraffic: {
    method: "POST",
    path: "/api/experiments/:id/traffic",
    growthbook: "GET + POST /api/v1/experiments/{id} {phases}",
    desc: "Altera pesos e cobertura da fase atual",
  },
  archiveExperiment: {
    method: "POST",
    path: "/api/experiments/:id/archive",
    growthbook: "POST /api/v1/experiments/{id} {archived}",
    desc: "Arquiva ou desarquiva",
  },
  startExperiment: {
    method: "POST",
    path: "/api/experiments/:id/start",
    growthbook: "POST /api/v1/experiments/{id}/start",
    desc: "Inicia",
  },
  stopExperiment: {
    method: "POST",
    path: "/api/experiments/:id/stop",
    growthbook: "POST /api/v1/experiments/{id}/stop",
    desc: "Para (resultado, vencedora, rollout)",
  },

  enginesHealth: {
    method: "GET",
    path: "/api/engines/health",
    growthbook: "GET {motor}/health (java)",
    desc: "Estado dos motores de SDK",
  },
  evaluateUser: {
    method: "POST",
    path: "/api/sim/eval",
    growthbook: "GET {sdkHost}/api/features/{clientKey} → motor(es) node/java",
    desc: "Avalia um usuário em 1+ SDKs (comparação)",
  },
  runSimulation: {
    method: "POST",
    path: "/api/sim/run",
    growthbook: "GET {sdkHost}/api/features/{clientKey} → POST {motor}/evaluate",
    desc: "Simula N usuários novos no SDK escolhido",
  },

  connectMySQL: {
    method: "POST",
    path: "/api/db/connect",
    growthbook: "—",
    desc: "Conecta ao MySQL (só com DB_ENABLED=true)",
  },
  setupTables: { method: "POST", path: "/api/db/setup", growthbook: "—", desc: "Cria tabelas de simulação" },
  listPresets: { method: "GET", path: "/api/db/presets", growthbook: "—", desc: "Modelos de query" },
  runQuery: { method: "POST", path: "/api/db/query", growthbook: "—", desc: "Query somente leitura" },

  triagemHealth: {
    method: "GET",
    path: "/api/triagem/health",
    growthbook: "—",
    desc: "Estado da triagem Java (GrowthBook, MongoDB)",
  },
  triagemCliente: {
    method: "POST",
    path: "/api/triagem/cliente",
    growthbook: "—",
    desc: "Encaminha um cliente JSON",
  },
  triagemLote: {
    method: "POST",
    path: "/api/triagem/lote",
    growthbook: "—",
    desc: "Encaminha uma lista de clientes JSON",
  },
  colecaoListar: {
    method: "GET",
    path: "/api/triagem/colecao/clientes",
    growthbook: "—",
    desc: "Lê clientes da coleção MongoDB",
  },
  colecaoSalvar: {
    method: "POST",
    path: "/api/triagem/colecao/clientes",
    growthbook: "—",
    desc: "Grava clientes na coleção MongoDB",
  },
  colecaoProcessar: {
    method: "POST",
    path: "/api/triagem/colecao/processar",
    growthbook: "—",
    desc: "Encaminha os clientes da coleção MongoDB",
  },

  getLog: { method: "GET", path: "/api/log", growthbook: "—", desc: "Chamadas feitas ao GrowthBook" },
  clearLog: { method: "DELETE", path: "/api/log", growthbook: "—", desc: "Limpa o log" },
};

export const UNAUTHORIZED_EVENT = "gb:unauthorized";

async function call(name, params = {}, body) {
  const r = ROUTES[name];

  const query = params.query ? `?${new URLSearchParams(params.query)}` : "";

  const url = r.path.replace(":id", encodeURIComponent(params.id ?? "")) + query;

  const res = await fetch(url, {
    method: r.method,
    headers: body ? { "Content-Type": "application/json" } : {},
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));

  if (res.status === 401 && name !== "connect") {
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (!res.ok) {
    const details = data.details ? "\n" + JSON.stringify(data.details) : "";

    const error = new Error((data.error || `HTTP ${res.status}`) + details);

    error.status = res.status;

    error.data = data;

    throw error;
  }

  return data;
}

export const Api = {
  getStatus: () => call("getStatus"),
  connect: (body) => call("connect", {}, body),
  disconnect: () => call("disconnect", {}, {}),

  listEnvironments: () => call("listEnvironments"),
  listDataSources: () => call("listDataSources"),
  listSdkConnections: () => call("listSdkConnections"),

  listFeatures: () => call("listFeatures"),
  createFeature: (body) => call("createFeature", {}, body),
  getFeature: (id) => call("getFeature", { id }),
  exportSpec: (id) => call("exportSpec", { id }),
  previewSpec: (spec) => call("previewSpec", {}, { spec }),
  applySpec: (spec, expectedDateUpdated) => call("applySpec", {}, { spec, expectedDateUpdated }),
  updateFeature: (id, body) => call("updateFeature", { id }, body),
  saveRules: (id, rules, expectedDateUpdated) => call("saveRules", { id }, { rules, expectedDateUpdated }),
  toggleFeature: (id, environment, enabled) => call("toggleFeature", { id }, { environment, enabled }),
  archiveFeature: (id, archived) => call("archiveFeature", { id }, { archived }),
  deleteFeature: (id, confirm) => call("deleteFeature", { id }, { confirm }),

  listExperiments: () => call("listExperiments"),
  createExperiment: (body) => call("createExperiment", {}, body),
  getExperiment: (id) => call("getExperiment", { id }),
  updateExperiment: (id, body) => call("updateExperiment", { id }, body),
  updateTraffic: (id, weights, coverage) => call("updateTraffic", { id }, { weights, coverage }),
  archiveExperiment: (id, archived) => call("archiveExperiment", { id }, { archived }),
  startExperiment: (id) => call("startExperiment", { id }, {}),
  stopExperiment: (id, body) => call("stopExperiment", { id }, body),

  enginesHealth: () => call("enginesHealth"),
  evaluateUser: (body) => call("evaluateUser", {}, body),
  runSimulation: (body) => call("runSimulation", {}, body),

  connectMySQL: (body) => call("connectMySQL", {}, body),
  setupTables: () => call("setupTables", {}, {}),
  listPresets: () => call("listPresets"),
  runQuery: (sql) => call("runQuery", {}, { sql }),

  getLog: () => call("getLog"),
  clearLog: () => call("clearLog"),

  triagemHealth: () => call("triagemHealth"),
  triagemCliente: (cliente) => call("triagemCliente", {}, cliente),
  triagemLote: (clientes) => call("triagemLote", {}, { clientes }),
  colecaoListar: (limite, filtro) =>
    call("colecaoListar", { query: { limite, ...(filtro ? { filtro: JSON.stringify(filtro) } : {}) } }),
  colecaoSalvar: (clientes) => call("colecaoSalvar", {}, { clientes }),
  colecaoProcessar: (filtro, limite) => call("colecaoProcessar", {}, { filtro, limite }),
};

export function describeRoute(name) {
  const r = ROUTES[name];

  if (!r) return "";

  return `${r.method} ${r.path}` + (r.growthbook !== "—" ? `  →  ${r.growthbook}` : "");
}
