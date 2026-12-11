import { Api } from "./api.js";
import { $, h, action, table } from "./ui.js";
import { state } from "./state.js";

export async function loadSdkConnections() {
  state.sdkConnections = await Api.listSdkConnections();

  const list = state.sdkConnections;

  $("#sdkConn").replaceChildren(
    ...(list.length
      ? list.map((c) => h("option", { value: c.id }, `${c.name} · ${c.environment || ""} · ${c.key}`))
      : [h("option", { value: "" }, "nenhuma SDK connection")]),
  );
}

export function renderEngines() {
  const engines = state.engines || [];

  $("#simEngine").replaceChildren(
    ...engines.map((e) => h("option", { value: e.name, selected: e.default }, e.label)),
  );

  $("#evalEngines").replaceChildren(
    ...engines.map((e) =>
      h(
        "label",
        {},
        h("input", { type: "checkbox", name: "engine", value: e.name, checked: true }),
        " ",
        e.label,
      ),
    ),
  );
}

async function handleHealth() {
  const health = await Api.enginesHealth();

  const rows = (state.engines || []).map((e) => {
    const s = health[e.name] || {};

    return [e.label, e.url || "embutido", s.ok ? "ok" : "indisponível", s.version || s.error || ""];
  });

  $("#engineHealth").replaceChildren(
    h("table", {}, ...table(["Motor", "Endereço", "Estado", "Versão / erro"], rows)),
  );
}

function sdkParams() {
  const c = state.sdkConnections.find((x) => x.id === $("#sdkConn").value);

  if (!c) throw new Error("Escolha uma SDK connection (ou crie uma no GrowthBook).");

  return {
    clientKey: c.key,
    sdkHost: $("#sdkHost").value,
    decryptionKey: $("#sdkDec").value || c.encryptionKey || undefined,
  };
}

async function handleRun(e) {
  const f = e.target;

  $("#simOut").textContent = "Simulando…";

  const r = await Api.runSimulation({
    ...sdkParams(),
    engine: f.engine.value,
    count: f.count.value,
    days: f.days.value,
    countries: f.countries.value,
    plans: f.plans.value,
    extraAttributes: f.extraAttributes.value.trim() || undefined,
    conversion: f.conv.checked ? { base: f.base.value, lift: f.lift.value } : null,
    writeDb: state.dbEnabled && f.writeDb.checked,
  });

  const rows = [];

  for (const [exp, variations] of Object.entries(r.summary)) {
    for (const [key, v] of Object.entries(variations)) {
      rows.push([
        exp,
        `${key}${v.name ? " (" + v.name + ")" : ""}`,
        v.users,
        ((100 * v.users) / r.count).toFixed(1) + "%",
        f.conv.checked ? `${v.buyers} (${v.users ? ((100 * v.buyers) / v.users).toFixed(2) : 0}%)` : "—",
      ]);
    }
  }

  const written = r.written
    ? `Gravado no MySQL: ${r.written.users} usuários, ${r.written.exposures} exposições, ${r.written.purchases} compras.`
    : "Não gravado no banco.";

  $("#simOut").replaceChildren(
    h(
      "p",
      {},
      `${r.runId} · motor ${r.engine} (${r.evalMs} ms): ${r.count} usuários novos, ${r.inAnyExperiment} exposições, ${r.featuresInPayload} flags no payload. ${written}`,
    ),
    rows.length
      ? h("table", {}, ...table(["Experimento", "Variação", "Usuários", "% do total", "Compras"], rows))
      : h(
          "p",
          { class: "err" },
          "Nenhum usuário entrou em experimento. Verifique se há experimento rodando, flag ligada no ambiente desta SDK connection e targeting compatível.",
        ),
    h(
      "details",
      {},
      h("summary", {}, "Amostra de usuários"),
      h("pre", {}, JSON.stringify(r.sample, null, 2)),
    ),
  );
}

async function handleEvaluate(e) {
  let attributes;

  try {
    attributes = JSON.parse(e.target.attrs.value);
  } catch {
    throw new Error("Atributos não são JSON válido.");
  }

  const engines = [...e.target.querySelectorAll("input[name=engine]:checked")].map((x) => x.value);

  if (!engines.length) throw new Error("Marque pelo menos um SDK.");

  const r = await Api.evaluateUser({ ...sdkParams(), attributes, engines });

  const names = Object.keys(r.engines);

  const errors = names
    .filter((n) => r.engines[n].error)
    .map((n) => h("p", { class: "err" }, `${n}: ${r.engines[n].error}`));

  const ok = names.filter((n) => !r.engines[n].error);

  const keys = [...new Set(ok.flatMap((n) => Object.keys(r.engines[n].features || {})))];

  const rows = keys.map((key) => {
    const cells = ok.map((n) => r.engines[n].features[key]);

    const shown = cells.map((v) =>
      v
        ? `${JSON.stringify(v.value)}${v.experiment ? ` · ${v.experiment}/${v.variation}` : ""} (${v.source})`
        : "—",
    );

    const same = new Set(cells.map((v) => JSON.stringify([v?.value, v?.variation]))).size <= 1;

    return [key, ...shown, ok.length > 1 ? (same ? "igual" : h("b", { class: "err" }, "DIVERGE")) : ""];
  });

  $("#evalOut").replaceChildren(
    ...errors,
    h(
      "table",
      {},
      ...table(["Flag", ...ok, ok.length > 1 ? "Comparação" : ""], rows, "Nenhuma flag no payload."),
    ),
  );
}

export function initSimulation() {
  $("#bSdk").addEventListener("click", action(loadSdkConnections));

  $("#bHealth").addEventListener("click", action(handleHealth));

  $("#fSim").addEventListener("submit", action(handleRun));

  $("#fEval").addEventListener("submit", action(handleEvaluate));
}
