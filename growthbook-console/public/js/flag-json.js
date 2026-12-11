import { Api } from "./api.js";
import { $, h, action, showMessage } from "./ui.js";
import { jsonEditor, SPEC_TEMPLATES, SPEC_HELP } from "./json-tools.js";
import { state } from "./state.js";
import { loadFeatures } from "./flags.js";

let editor;

let previewed = null;

function currentSpec() {
  const spec = editor.getJson();

  if (!spec || typeof spec !== "object" || Array.isArray(spec))
    throw new Error("A flag deve ser um objeto JSON.");

  return spec;
}

function setSpec(spec) {
  editor.setValue(JSON.stringify(spec, null, 2));

  previewed = null;

  $("#specResult").replaceChildren();
}

function renderResult(title, data, ok = true) {
  const box = $("#specResult");

  box.replaceChildren(
    h(
      "div",
      {},
      h("p", { class: ok ? "ok" : "err" }, title),
      h(
        "ul",
        {},
        (data.changes || []).map((c) => h("li", {}, c)),
      ),
      data.steps?.length
        ? h(
            "details",
            {},
            h("summary", {}, `${data.steps.length} chamada(s) à API do GrowthBook`),
            data.steps.map((s) =>
              h("div", {}, h("code", {}, s.endpoint), h("pre", {}, JSON.stringify(s.body, null, 2))),
            ),
          )
        : null,
    ),
  );
}

export async function openSpec(id) {
  const spec = await Api.exportSpec(id);

  setSpec(spec);

  $("#specFlag").value = id;

  $("#flagJson").open = true;

  $("#flagJson").scrollIntoView({ behavior: "smooth", block: "start" });

  showMessage(`Flag ${id} carregada como JSON.`, true);
}

function fillFlagSelect() {
  const sel = $("#specFlag");

  const current = sel.value;

  sel.replaceChildren(
    h("option", { value: "" }, "— carregar flag existente —"),
    ...state.features.filter((f) => !f.archived).map((f) => h("option", { value: f.id }, f.id)),
  );

  sel.value = current;
}

function applyTemplate(key) {
  const template = SPEC_TEMPLATES[key];

  if (!template) return;

  const spec = structuredClone(template.spec);

  if ("owner" in spec && !spec.owner) spec.owner = $("#fFlag")?.owner?.value || "";

  setSpec(spec);
}

async function handlePreview() {
  const spec = currentSpec();

  const result = await Api.previewSpec(spec);

  previewed = { text: editor.getValue(), dateUpdated: result.dateUpdated };

  renderResult(
    result.exists ? `Flag ${spec.id} existe: mudanças previstas` : `Flag ${spec.id} será criada`,
    result,
  );
}

async function handleApply() {
  const spec = currentSpec();

  if (!previewed || previewed.text !== editor.getValue()) {
    await handlePreview();

    showMessage("Confira a pré-visualização e clique em Aplicar de novo.", true);

    return;
  }

  const result = await Api.applySpec(spec, previewed.dateUpdated);

  previewed = null;

  renderResult(
    result.held
      ? `Aplicado, mas o GrowthBook reteve a alteração para APROVAÇÃO (HTTP 202).`
      : result.applied
        ? `Aplicado: ${result.applied} chamada(s) à API.`
        : "Nada a aplicar: a flag já está assim.",
    result,
    !result.held,
  );

  await loadFeatures();
}

export function initFlagJson() {
  editor = jsonEditor({ rows: 22, label: "Flag como JSON", onChange: () => {} });

  $("#specEditor").replaceChildren(editor);

  $("#specHelp").textContent = SPEC_HELP;

  const templates = $("#specTemplate");

  templates.replaceChildren(
    h("option", { value: "" }, "— modelo —"),
    ...Object.entries(SPEC_TEMPLATES).map(([k, t]) => h("option", { value: k }, t.label)),
  );

  templates.addEventListener("change", () => {
    applyTemplate(templates.value);

    templates.value = "";
  });

  $("#specFlag").addEventListener(
    "change",
    action(async () => {
      if ($("#specFlag").value) await openSpec($("#specFlag").value);
    }),
  );

  $("#bSpecPreview").addEventListener("click", action(handlePreview));

  $("#bSpecApply").addEventListener("click", action(handleApply));

  window.addEventListener("gb:features-loaded", fillFlagSelect);

  applyTemplate("roteamento");
}
