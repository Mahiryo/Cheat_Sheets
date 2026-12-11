import { Api } from "./api.js";
import { $, h, action, showMessage, savedMessage, table, formatValue } from "./ui.js";
import { state } from "./state.js";
import { loadFeatures } from "./flags.js";

const pct = (fraction) => +(Number(fraction ?? 0) * 100).toFixed(2);

function currentWeights(exp) {
  const vars = exp.variations || [];

  const phase = (exp.phases || []).at(-1);

  if (!phase) return vars.map(() => 1 / (vars.length || 1));

  if (Array.isArray(phase.trafficSplit) && phase.trafficSplit.length) {
    return vars.map((v) => phase.trafficSplit.find((t) => t.variationId === v.variationId)?.weight ?? 0);
  }

  if (Array.isArray(phase.variationWeights)) return phase.variationWeights;

  return vars.map(() => 1 / (vars.length || 1));
}

export async function loadExperiments() {
  state.experiments = await Api.listExperiments();

  renderExperiments();

  window.dispatchEvent(new Event("gb:experiments-loaded"));
}

export async function loadDataSources() {
  state.dataSources = await Api.listDataSources();

  const ds = state.dataSources;

  $("#eDs").replaceChildren(
    h("option", { value: "" }, "— sem data source —"),
    ...ds.map((d) => h("option", { value: d.id }, `${d.name} (${d.type || ""})`)),
  );

  fillAssignmentQueries();
}

function fillAssignmentQueries() {
  const ds = state.dataSources.find((x) => x.id === $("#eDs").value);

  const queries = ds?.assignmentQueries || [];

  $("#eAq").replaceChildren(
    ...(queries.length
      ? queries.map((q) => h("option", { value: q.id }, q.name))
      : [h("option", { value: "" }, "—")]),
  );
}

export function fillFeatureSelect() {
  const sel = $("#eFlag");

  const current = sel.value;

  sel.replaceChildren(
    h("option", { value: "" }, "— nenhuma —"),
    ...state.features.filter((f) => !f.archived).map((f) => h("option", { value: f.id }, f.id)),
  );

  sel.value = current;

  if (!$("#tVars").rows.length) resetVariations();
}

const onStart = (exp) =>
  action(async () => {
    await Api.startExperiment(exp.id);

    showMessage("Experimento iniciado.", true);

    await loadExperiments();
  });

const onArchive = (exp, archived) =>
  action(async () => {
    if (archived && !confirm(`Arquivar "${exp.name}"?`)) return;

    const out = await Api.archiveExperiment(exp.id, archived);

    savedMessage(out, archived ? "Experimento arquivado." : "Experimento desarquivado.");

    await loadExperiments();
  });

function stopControls(exp) {
  const variations = exp.variations || [];

  const results = h(
    "select",
    { "aria-label": "Resultado" },
    ["inconclusive", "won", "lost", "dnf"].map((v) => h("option", { value: v }, v)),
  );

  const winner = h(
    "select",
    { "aria-label": "Vencedora" },
    h("option", { value: "" }, "vencedora: —"),
    variations.map((v) => h("option", { value: v.variationId }, v.name || v.key)),
  );

  const release = h("input", { type: "checkbox" });

  const onStop = action(async () => {
    const body = { results: results.value };

    if (winner.value) body.winnerVariationId = winner.value;

    if (release.checked) {
      if (!winner.value) throw new Error("Escolha a variação vencedora para liberar.");

      body.releasedVariationId = winner.value;
    }

    await Api.stopExperiment(exp.id, body);

    showMessage("Experimento parado.", true);

    await loadExperiments();
  });

  return h(
    "span",
    {},
    results,
    " ",
    winner,
    " ",
    h("label", {}, release, " liberar vencedora (rollout temporário)"),
    " ",
    h("button", { title: "stopExperiment", onclick: onStop }, "Parar"),
  );
}

function renderExperiments() {
  const status = $("#eStatus").value;

  const list = state.experiments.filter((x) => !status || x.status === status);

  const rows = list.map((x) => {
    const weights = currentWeights(x);

    const phase = (x.phases || []).at(-1);

    const edit = h("button", { title: "getExperiment", onclick: action(() => openEditor(x.id)) }, "Editar");

    const lifecycle = x.archived
      ? h("button", { title: "archiveExperiment", onclick: onArchive(x, false) }, "Desarquivar")
      : x.status === "draft"
        ? [
            h("button", { title: "startExperiment", onclick: onStart(x) }, "Iniciar"),
            " ",
            h("button", { title: "archiveExperiment", onclick: onArchive(x, true) }, "Arquivar"),
          ]
        : x.status === "running"
          ? stopControls(x)
          : h("button", { title: "archiveExperiment", onclick: onArchive(x, true) }, "Arquivar");

    return h(
      "tr",
      { class: x.archived ? "archived" : null },
      h("td", {}, x.name, h("div", { class: "muted" }, h("code", {}, x.trackingKey || ""), " · ", x.id)),
      h("td", {}, x.owner || "—"),
      h("td", {}, x.status + (x.archived ? " (arquivado)" : "")),
      h(
        "td",
        {},
        (x.variations || []).map((v, i) => h("div", {}, `${v.key}: ${v.name} — ${pct(weights[i])}%`)),
        h(
          "div",
          { class: "muted" },
          `cobertura ${pct(phase?.coverage ?? 1)}% · hash ${x.hashAttribute || "id"}`,
        ),
      ),
      h("td", {}, (x.linkedFeatures || []).join(", ") || "—"),
      h("td", {}, x.archived ? null : edit, " ", lifecycle),
    );
  });

  $("#tExps").replaceChildren(
    ...table(
      ["Nome / key", "Owner", "Status", "Variações · pesos", "Flags", "Ações"],
      rows,
      "Nenhum experimento.",
    ),
  );
}

let editing = null;

async function openEditor(id) {
  const exp = await Api.getExperiment(id);

  editing = exp;

  $("#expEditor").hidden = false;

  $("#exTitle").textContent = `${exp.name} (${exp.status})`;

  const meta = $("#fExpMeta");

  const original = {
    name: exp.name || "",
    owner: exp.ownerEmail || exp.owner || "",
    hashAttribute: exp.hashAttribute || "id",
    tags: (exp.tags || []).join(", "),
    hypothesis: exp.hypothesis || "",
  };

  for (const [k, v] of Object.entries(original)) meta[k].value = v;

  meta.onsubmit = action(async () => {
    const changed = Object.fromEntries(
      Object.keys(original)
        .map((k) => [k, meta[k].value])
        .filter(([k, v]) => v !== original[k]),
    );

    if (!Object.keys(changed).length) return showMessage("Nada mudou.", true);

    if (
      changed.hashAttribute &&
      exp.status === "running" &&
      !confirm("Trocar o hash attribute com o experimento rodando reatribui os usuários. Continuar?")
    )
      return;

    const out = await Api.updateExperiment(exp.id, changed);

    savedMessage(out, "Dados do experimento salvos.");

    await loadExperiments();

    await openEditor(exp.id);
  });

  const weights = currentWeights(exp);

  const inputs = (exp.variations || []).map((v, i) =>
    h("input", {
      type: "number",
      min: 0,
      max: 100,
      step: "0.1",
      value: pct(weights[i]),
      "aria-label": `Peso ${v.name}`,
      oninput: showSum,
    }),
  );

  $("#exWeights").replaceChildren(
    ...(exp.variations || []).map((v, i) => h("label", {}, `${v.name || v.key} % `, inputs[i])),
  );

  const traffic = $("#fExpTraffic");

  traffic.coverage.value = pct((exp.phases || []).at(-1)?.coverage ?? 1);

  $("#exWarn").textContent =
    exp.status === "running"
      ? "Experimento rodando: mudar pesos ou cobertura reatribui parte dos usuários (sem sticky bucketing)."
      : "";

  function showSum() {
    const sum = inputs.reduce((a, el) => a + Number(el.value || 0), 0);

    $("#exSum").textContent = `soma dos pesos: ${+sum.toFixed(2)}%`;

    $("#exSum").className = Math.abs(sum - 100) > 0.01 ? "err" : "muted";
  }

  showSum();

  traffic.onsubmit = action(async () => {
    if (exp.status === "running" && !confirm("Alterar o tráfego de um experimento em andamento?")) return;

    const out = await Api.updateTraffic(
      exp.id,
      inputs.map((el) => Number(el.value)),
      Number(traffic.coverage.value),
    );

    savedMessage(out, "Pesos e cobertura salvos. Os SDKs recebem a mudança no próximo polling.");

    await loadExperiments();

    await openEditor(exp.id);
  });

  $("#expEditor").scrollIntoView({ behavior: "smooth", block: "start" });
}

function addVariationRow(name = "", value = "", weight = "") {
  const tr = h(
    "tr",
    {},
    h("td", {}, h("input", { placeholder: "nome", value: name, "aria-label": "Nome da variação" })),
    h("td", {}, h("input", { placeholder: "valor da flag", value, "aria-label": "Valor da flag" })),
    h(
      "td",
      {},
      h("input", {
        type: "number",
        min: 0,
        max: 100,
        step: "0.1",
        value: weight,
        "aria-label": "Peso %",
        oninput: showVarSum,
        size: 5,
      }),
      " %",
    ),
    h(
      "td",
      {},
      h(
        "button",
        {
          type: "button",
          onclick: () => {
            if ($("#tVars").rows.length > 2) {
              tr.remove();

              evenWeights();
            }
          },
        },
        "remover",
      ),
    ),
  );

  $("#tVars").append(tr);
}

function evenWeights() {
  const rows = [...$("#tVars").rows];

  const each = Math.floor((100 / rows.length) * 10) / 10;

  rows.forEach((r, i) => {
    r.querySelectorAll("input")[2].value =
      i === rows.length - 1 ? +(100 - each * (rows.length - 1)).toFixed(1) : each;
  });

  showVarSum();
}

function showVarSum() {
  const sum = [...$("#tVars").rows].reduce(
    (a, r) => a + Number(r.querySelectorAll("input")[2].value || 0),
    0,
  );

  $("#varSum").textContent = `soma dos pesos: ${+sum.toFixed(2)}%`;

  $("#varSum").className = Math.abs(sum - 100) > 0.01 ? "err" : "muted";
}

function resetVariations() {
  $("#tVars").replaceChildren();

  const flag = state.features.find((x) => x.id === $("#eFlag").value);

  const isBool = !flag || flag.valueType === "boolean";

  addVariationRow("Controle", isBool ? "false" : formatValue(flag.defaultValue));

  addVariationRow("Variante", isBool ? "true" : "");

  evenWeights();
}

async function handleCreate(e) {
  const f = e.target;

  const rows = [...$("#tVars").rows].map((r) => r.querySelectorAll("input"));

  const variations = rows.map(([name, value]) => ({ name: name.value, value: value.value }));

  const weights = rows.map((inputs) => Number(inputs[2].value));

  const out = await Api.createExperiment({
    name: f.name.value,
    trackingKey: f.trackingKey.value.trim(),
    owner: f.owner.value,
    hypothesis: f.hypothesis.value,
    datasourceId: f.datasourceId.value,
    assignmentQueryId: f.datasourceId.value ? f.assignmentQueryId.value : "",
    hashAttribute: f.hashAttribute.value.trim() || "id",
    featureId: f.featureId.value,
    linkPosition: f.linkPosition.value,
    coverage: Number(f.coverage.value),
    weights,
    variations,
  });

  if (out.link?.error) showMessage(out.link.error);
  else
    showMessage(
      `Experimento criado${f.featureId.value ? " e vinculado à flag " + f.featureId.value : ""} (rascunho). Inicie quando quiser.`,
      true,
    );

  f.name.value = "";

  f.trackingKey.value = "";

  await Promise.all([loadExperiments(), loadFeatures()]);
}

export function initExperiments() {
  $("#eStatus").addEventListener("change", renderExperiments);

  $("#bExps").addEventListener("click", action(loadExperiments));

  $("#eDs").addEventListener("change", fillAssignmentQueries);

  $("#bAddVar").addEventListener("click", () => {
    addVariationRow(`Variante ${$("#tVars").rows.length}`, "");

    evenWeights();
  });

  $("#eFlag").addEventListener("change", () => {
    resetVariations();

    if ($("#eFlag").value && !$("#fExp").trackingKey.value) $("#fExp").trackingKey.value = $("#eFlag").value;
  });

  $("#fExp").addEventListener("submit", action(handleCreate));

  $("#bCloseExp").addEventListener("click", () => {
    editing = null;

    $("#expEditor").hidden = true;
  });
}
