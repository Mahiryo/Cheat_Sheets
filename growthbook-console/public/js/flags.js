import { Api } from "./api.js";
import { $, h, action, showMessage, savedMessage, table, formatValue } from "./ui.js";
import { valueInput, conditionBuilder } from "./json-tools.js";
import { openSpec } from "./flag-json.js";
import { state } from "./state.js";

const isEnabled = (flag, env) =>
  !!(flag.environments?.[env]?.enabled ?? flag.environmentSettings?.[env]?.enabled);

const EDITABLE = ["force", "rollout", "experiment-ref"];

const pct = (fraction) => +(Number(fraction ?? 0) * 100).toFixed(2);

function ruleSummary(r) {
  const off = r.enabled === false ? " (desligada)" : "";

  const envs = r.allEnvironments === false ? ` [${(r.environments || []).join(", ")}]` : "";

  if (r.type === "force")
    return `forçar ${formatValue(r.value)}${r.condition ? " se condição" : ""}${envs}${off}`;

  if (r.type === "rollout") return `rollout ${formatValue(r.value)} ${pct(r.coverage)}%${envs}${off}`;

  if (r.type === "experiment-ref") {
    const exp = state.experiments.find((x) => x.id === r.experimentId);

    return `experimento ${exp ? exp.name : r.experimentId}${envs}${off}`;
  }

  return `${r.type}${envs}${off}`;
}

export async function loadFeatures() {
  state.features = await Api.listFeatures();

  renderFeatures();

  window.dispatchEvent(new Event("gb:features-loaded"));
}

const onToggle = (flag, env) =>
  action(async (e) => {
    const enabled = e.target.checked;

    try {
      const out = await Api.toggleFeature(flag.id, env, enabled);

      savedMessage(out, `${flag.id} ${enabled ? "ligada" : "desligada"} em ${env}.`);
    } catch (err) {
      e.target.checked = !enabled;

      throw err;
    }

    await loadFeatures();
  });

const onArchive = (flag) =>
  action(async () => {
    if (!confirm(`Arquivar "${flag.id}"? Ela será desligada em todos os ambientes.`)) return;

    await Api.archiveFeature(flag.id, true);

    if (editor.feature?.id === flag.id) closeEditor();

    showMessage("Arquivada. Agora pode ser excluída.", true);

    await loadFeatures();
  });

const onUnarchive = (flag) =>
  action(async () => {
    await Api.archiveFeature(flag.id, false);

    showMessage("Desarquivada.", true);

    await loadFeatures();
  });

const onDelete = (flag) =>
  action(async () => {
    const typed = prompt(`Excluir definitivamente "${flag.id}"? Digite a chave para confirmar:`);

    if (typed !== flag.id) return showMessage("Exclusão cancelada.");

    await Api.deleteFeature(flag.id, typed);

    showMessage("Flag excluída.", true);

    await loadFeatures();
  });

function renderFeatures() {
  const q = $("#qFlag").value.toLowerCase();

  const showArchived = $("#showArch").checked;

  const envs = state.environments;

  const list = state.features.filter(
    (f) =>
      (showArchived || !f.archived) &&
      (!q || `${f.id} ${f.owner || ""} ${f.description || ""}`.toLowerCase().includes(q)),
  );

  const rows = list.map((f) =>
    h(
      "tr",
      { class: f.archived ? "archived" : null },
      h("td", {}, h("code", {}, f.id), h("div", { class: "muted" }, f.description || "")),
      h("td", {}, f.owner || "—"),
      h("td", {}, `${f.valueType} · `, h("code", {}, formatValue(f.defaultValue))),
      h(
        "td",
        {},
        (f.rules || []).length
          ? (f.rules || []).map((r, i) => h("div", {}, `${i + 1}. ${ruleSummary(r)}`))
          : h("span", { class: "muted" }, "sem regras"),
      ),
      envs.map((env) =>
        h(
          "td",
          {},
          h(
            "label",
            {},
            h("input", {
              type: "checkbox",
              checked: isEnabled(f, env),
              disabled: f.archived,
              title: "toggleFeature",
              onchange: onToggle(f, env),
            }),
            isEnabled(f, env) ? " on" : " off",
          ),
        ),
      ),
      h("td", {}, f.archived ? "arquivada" : "ativa"),
      h(
        "td",
        {},
        f.archived
          ? [
              h("button", { title: "archiveFeature", onclick: onUnarchive(f) }, "Desarquivar"),
              " ",
              h("button", { title: "deleteFeature", onclick: onDelete(f) }, "Excluir"),
            ]
          : [
              h("button", { title: "getFeature", onclick: action(() => openEditor(f.id)) }, "Editar"),
              " ",
              h("button", { title: "exportSpec", onclick: action(() => openSpec(f.id)) }, "JSON"),
              " ",
              h("button", { title: "archiveFeature", onclick: onArchive(f) }, "Arquivar"),
            ],
      ),
    ),
  );

  $("#tFlags").replaceChildren(
    ...table(
      ["Chave", "Owner", "Tipo / padrão", "Regras (ordem de avaliação)", ...envs, "Status", "Ações"],
      rows,
      "Nenhuma flag.",
    ),
  );
}

const editor = { feature: null, rules: [], dirty: false };

async function openEditor(id) {
  const feature = await Api.getFeature(id);

  editor.feature = feature;

  editor.rules = structuredClone(feature.rules || []);

  editor.dirty = false;

  $("#flagEditor").hidden = false;

  renderMeta();

  renderRules();

  $("#flagEditor").scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeEditor() {
  editor.feature = null;

  editor.rules = [];

  editor.dirty = false;

  $("#flagEditor").hidden = true;
}

function markDirty() {
  editor.dirty = true;

  $("#rulesDirty").textContent = "Alterações não salvas.";
}

function renderMeta() {
  const f = editor.feature;

  $("#edTitle").textContent = `${f.id} (${f.valueType})`;

  const form = $("#fFlagMeta");

  const original = {
    description: f.description || "",
    owner: f.ownerEmail || f.owner || "",
    tags: (f.tags || []).join(", "),
    defaultValue: typeof f.defaultValue === "string" ? f.defaultValue : JSON.stringify(f.defaultValue),
  };

  form.description.value = original.description;

  form.owner.value = original.owner;

  form.tags.value = original.tags;

  const input = valueInput(f.valueType, original.defaultValue, () => {}, "Valor padrão");

  $("#edDefault").replaceChildren(input);

  form.onsubmit = action(async () => {
    const current = {
      description: form.description.value,
      owner: form.owner.value.trim(),
      tags: form.tags.value,
      defaultValue: input.value,
    };

    const changed = Object.fromEntries(Object.entries(current).filter(([k, v]) => v !== original[k]));

    if (!Object.keys(changed).length) return showMessage("Nada mudou.", true);

    const out = await Api.updateFeature(f.id, { ...changed, expectedDateUpdated: f.dateUpdated });

    savedMessage(out, `Dados de ${f.id} salvos.`);

    await loadFeatures();

    await openEditor(f.id);
  });
}

function newRule(type) {
  const vt = editor.feature.valueType;

  const sample = { boolean: "true", number: "1", json: "{}", string: "" }[vt] ?? "";

  if (type === "force") return { type, value: sample, enabled: true, allEnvironments: true };

  if (type === "rollout")
    return { type, value: sample, coverage: 0.1, hashAttribute: "id", enabled: true, allEnvironments: true };

  const exp = state.experiments.find((x) => !x.archived);

  return {
    type: "experiment-ref",
    experimentId: exp?.id || "",
    enabled: true,
    allEnvironments: true,
    variations: variationsFor(exp),
  };
}

function variationsFor(exp, previous = []) {
  return (exp?.variations || []).map((v, i) => ({
    variationId: v.variationId,
    value: previous.find((p) => p.variationId === v.variationId)?.value ?? "",
    _name: v.name || v.key || `Variação ${i}`,
  }));
}

const field = (label, control) => h("label", {}, `${label} `, control);

function renderRule(rule, i) {
  const vt = editor.feature.valueType;

  const n = editor.rules.length;

  const move = (delta) => () => {
    const j = i + delta;

    if (j < 0 || j >= n) return;

    [editor.rules[i], editor.rules[j]] = [editor.rules[j], editor.rules[i]];

    markDirty();

    renderRules();
  };

  const remove = () => {
    if (!confirm(`Remover a regra ${i + 1}?`)) return;

    editor.rules.splice(i, 1);

    markDirty();

    renderRules();
  };

  const set =
    (key, rerender = false) =>
    (value) => {
      rule[key] = value;

      markDirty();

      if (rerender) renderRules();
    };

  const header = h(
    "div",
    {},
    h("b", {}, `Regra ${i + 1}`),
    " ",
    EDITABLE.includes(rule.type)
      ? (() => {
          const sel = h(
            "select",
            {
              "aria-label": "Tipo da regra",
              onchange: (e) => {
                editor.rules[i] = {
                  ...newRule(e.target.value),
                  id: rule.id,
                  description: rule.description,
                  condition: rule.condition,
                  enabled: rule.enabled,
                  allEnvironments: rule.allEnvironments,
                  environments: rule.environments,
                };

                markDirty();

                renderRules();
              },
            },
            [
              ["force", "forçar valor"],
              ["rollout", "rollout %"],
              ["experiment-ref", "experimento"],
            ].map(([v, t]) => h("option", { value: v }, t)),
          );

          sel.value = rule.type;

          return sel;
        })()
      : h("code", {}, rule.type),
    " ",
    h(
      "label",
      {},
      h("input", {
        type: "checkbox",
        checked: rule.enabled !== false,
        onchange: (e) => set("enabled", true)(e.target.checked),
      }),
      " ativa",
    ),
    " ",
    h(
      "button",
      { type: "button", disabled: i === 0, onclick: move(-1), title: "Subir (avaliada antes)" },
      "↑",
    ),
    h("button", { type: "button", disabled: i === n - 1, onclick: move(1), title: "Descer" }, "↓"),
    " ",
    h("button", { type: "button", onclick: remove }, "Remover"),
    rule.id ? h("span", { class: "muted" }, ` ${rule.id}`) : h("span", { class: "muted" }, " (nova)"),
  );

  if (!EDITABLE.includes(rule.type)) {
    return h(
      "div",
      { class: "rule" },
      header,
      h(
        "p",
        { class: "muted" },
        "Tipo gerenciado pelo painel do GrowthBook. É mantido como está; aqui só dá para mover ou remover.",
      ),
      h("pre", {}, JSON.stringify(rule, null, 2)),
    );
  }

  const body = [];

  body.push(
    field(
      "Descrição",
      h("input", {
        value: rule.description || "",
        size: 30,
        oninput: (e) => set("description")(e.target.value),
      }),
    ),
  );

  if (rule.type === "force" || rule.type === "rollout") {
    body.push(field("Valor", valueInput(vt, rule.value, set("value"))));
  }

  if (rule.type === "rollout") {
    body.push(
      field(
        "Cobertura %",
        h("input", {
          type: "number",
          min: 0,
          max: 100,
          step: "0.1",
          value: pct(rule.coverage),
          oninput: (e) => set("coverage")(Number(e.target.value) / 100),
        }),
      ),
    );

    body.push(
      field(
        "Hash attribute",
        h("input", {
          value: rule.hashAttribute || "id",
          size: 10,
          oninput: (e) => set("hashAttribute")(e.target.value),
        }),
      ),
    );
  }

  if (rule.type === "experiment-ref") {
    const options = state.experiments.filter((x) => !x.archived || x.id === rule.experimentId);

    const sel = h(
      "select",
      {
        "aria-label": "Experimento",
        onchange: (e) => {
          const exp = state.experiments.find((x) => x.id === e.target.value);

          rule.experimentId = e.target.value;

          rule.variations = variationsFor(exp, rule.variations);

          markDirty();

          renderRules();
        },
      },
      h("option", { value: "" }, "— escolha —"),
      options.map((x) => h("option", { value: x.id }, `${x.name} (${x.status})`)),
    );

    sel.value = rule.experimentId || "";

    body.push(field("Experimento", sel));

    const exp = state.experiments.find((x) => x.id === rule.experimentId);

    if (rule.experimentId && !exp)
      body.push(h("span", { class: "muted" }, ` ${rule.experimentId} (não listado)`));

    const vars = (rule.variations || []).map((v, k) => {
      const name =
        v._name || exp?.variations?.find((x) => x.variationId === v.variationId)?.name || v.variationId;

      return field(
        `${name} →`,
        valueInput(
          vt,
          v.value,
          (val) => {
            v.value = val;

            markDirty();
          },
          `Valor da variação ${name}`,
        ),
      );
    });

    body.push(
      h(
        "div",
        {},
        h(
          "span",
          { class: "muted" },
          "Valor da flag em cada variação (pesos e cobertura ficam no experimento): ",
        ),
        vars,
      ),
    );
  }

  body.push(
    conditionBuilder(rule.condition || "", (text) => {
      rule.condition = text;

      markDirty();
    }),
  );

  const allEnv = rule.allEnvironments !== false;

  const envBoxes = allEnv
    ? []
    : state.environments.map((env) =>
        h(
          "label",
          {},
          h("input", {
            type: "checkbox",
            checked: (rule.environments || []).includes(env),
            onchange: (e) => {
              const list = new Set(rule.environments || []);

              if (e.target.checked) list.add(env);
              else list.delete(env);

              rule.environments = [...list];

              markDirty();
            },
          }),
          ` ${env}`,
        ),
      );

  body.push(
    h(
      "div",
      {},
      "Ambientes: ",
      h(
        "label",
        {},
        h("input", {
          type: "checkbox",
          checked: allEnv,
          onchange: (e) => {
            rule.allEnvironments = e.target.checked;

            if (!e.target.checked && !(rule.environments || []).length)
              rule.environments = [...state.environments];

            markDirty();

            renderRules();
          },
        }),
        " todos",
      ),
      " ",
      envBoxes,
    ),
  );

  return h(
    "div",
    { class: "rule" + (rule.enabled === false ? " archived" : "") },
    header,
    h("div", {}, body),
  );
}

function renderRules() {
  const list = editor.rules.length
    ? editor.rules.map(renderRule)
    : [
        h(
          "p",
          { class: "muted" },
          "Sem regras: todos recebem o valor padrão (quando a flag está ligada no ambiente).",
        ),
      ];

  $("#edRules").replaceChildren(...list);

  if (!editor.dirty) $("#rulesDirty").textContent = "";
}

const cleanRules = (rules) =>
  JSON.parse(JSON.stringify(rules, (k, v) => (k.startsWith("_") ? undefined : v)));

async function handleSaveRules() {
  const f = editor.feature;

  const out = await Api.saveRules(f.id, cleanRules(editor.rules), f.dateUpdated);

  savedMessage(out, `Regras de ${f.id} salvas e publicadas.`);

  await loadFeatures();

  await openEditor(f.id);
}

function onTypeChange(e) {
  const defaults = {
    boolean: ["false", "true"],
    string: ["", "variante"],
    number: ["0", "1"],
    json: ["{}", "{}"],
  }[e.target.value];

  const f = $("#fFlag");

  f.defaultValue.value = defaults[0];

  f.ruleValue.value = defaults[1];
}

function readRule(f) {
  if (f.ruleType.value === "force") {
    let condition;

    if (f.condition.value.trim()) {
      try {
        JSON.parse(f.condition.value);
      } catch {
        throw new Error("Condição não é JSON válido.");
      }

      condition = f.condition.value.trim();
    }

    return { type: "force", value: f.ruleValue.value, condition };
  }

  if (f.ruleType.value === "rollout") {
    return {
      type: "rollout",
      value: f.ruleValue.value,
      coverage: Number(f.coverage.value),
      hashAttribute: f.hashAttribute.value.trim() || "id",
    };
  }

  return null;
}

async function handleCreate(e) {
  const f = e.target;

  await Api.createFeature({
    id: f.id.value.trim(),
    owner: f.owner.value,
    valueType: f.valueType.value,
    defaultValue: f.defaultValue.value,
    description: f.description.value,
    tags: f.tags.value,
    project: f.project.value.trim(),
    rule: readRule(f),
  });

  showMessage(`Flag ${f.id.value} criada (desligada). Ligue no ambiente desejado na tabela.`, true);

  f.id.value = "";

  f.description.value = "";

  await loadFeatures();
}

export function initFlags() {
  $("#qFlag").addEventListener("input", renderFeatures);

  $("#showArch").addEventListener("change", renderFeatures);

  $("#bFlags").addEventListener("click", action(loadFeatures));

  $("#fFlag").valueType.addEventListener("change", onTypeChange);

  $("#fFlag").addEventListener("submit", action(handleCreate));

  for (const btn of document.querySelectorAll("[data-add-rule]")) {
    btn.addEventListener("click", () => {
      editor.rules.push(newRule(btn.dataset.addRule));

      markDirty();

      renderRules();
    });
  }

  $("#bSaveRules").addEventListener("click", action(handleSaveRules));

  $("#bDiscardRules").addEventListener(
    "click",
    action(async () => {
      if (editor.dirty && !confirm("Descartar alterações não salvas?")) return;

      await openEditor(editor.feature.id);
    }),
  );

  $("#bEditorJson").addEventListener(
    "click",
    action(() => openSpec(editor.feature.id)),
  );

  $("#bCloseEditor").addEventListener("click", () => {
    if (editor.dirty && !confirm("Fechar sem salvar as regras?")) return;

    closeEditor();
  });

  window.addEventListener("gb:experiments-loaded", () => {
    if (state.features.length) renderFeatures();

    if (editor.feature) renderRules();
  });
}
