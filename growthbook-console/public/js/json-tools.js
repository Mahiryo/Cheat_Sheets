import { h } from "./ui.js";

export const CLIENT_ATTRIBUTES = [
  "id",
  "cliente_id",
  "pais",
  "plano",
  "idade",
  "vip",
  "segmento",
  "canal",
  "uf",
  "renda",
];

const OPERATORS = [
  ["$eq", "="],
  ["$ne", "≠"],
  ["$gt", ">"],
  ["$gte", "≥"],
  ["$lt", "<"],
  ["$lte", "≤"],
  ["$in", "em (lista)"],
  ["$nin", "fora de (lista)"],
  ["$exists", "existe"],
  ["$regex", "regex"],
];

export function parseLoose(text) {
  const t = String(text).trim();

  if (t === "") return "";

  try {
    return JSON.parse(t);
  } catch {
    return t;
  }
}

function jsonError(text) {
  try {
    JSON.parse(text);

    return null;
  } catch (e) {
    return e.message;
  }
}

export function jsonEditor({
  value = "",
  rows = 6,
  onChange = () => {},
  label = "JSON",
  allowEmpty = false,
  placeholder = "",
}) {
  const area = h("textarea", { rows, spellcheck: "false", "aria-label": label, placeholder, class: "json" });

  area.value = value;

  const status = h("span", { class: "muted json-status" });

  const check = () => {
    const empty = area.value.trim() === "";

    const error = empty && allowEmpty ? null : jsonError(area.value);

    area.classList.toggle("invalid", !!error);

    status.className = error ? "err json-status" : "muted json-status";

    status.textContent = error ? `JSON inválido: ${error}` : empty ? "" : "JSON válido";

    return !error;
  };

  const format = h(
    "button",
    {
      type: "button",
      onclick: () => {
        if (!check() || area.value.trim() === "") return;

        area.value = JSON.stringify(JSON.parse(area.value), null, 2);

        onChange(area.value);
      },
    },
    "Formatar",
  );

  area.addEventListener("input", () => {
    check();

    onChange(area.value);
  });

  check();

  const wrap = h("div", { class: "json-editor" }, area, h("div", {}, format, " ", status));

  wrap.textarea = area;

  wrap.isValid = check;

  wrap.getValue = () => area.value;

  wrap.setValue = (v) => {
    area.value = v;

    check();
  };

  wrap.getJson = () => {
    if (!check()) throw new Error(`${label}: JSON inválido.`);

    return area.value.trim() === "" ? undefined : JSON.parse(area.value);
  };

  return wrap;
}

export function valueInput(valueType, value, onInput, label = "Valor") {
  if (valueType === "boolean") {
    const sel = h(
      "select",
      { "aria-label": label, onchange: (e) => onInput(e.target.value) },
      ["true", "false"].map((v) => h("option", { value: v }, v)),
    );

    sel.value = value === "true" ? "true" : "false";

    return sel;
  }

  if (valueType === "json") {
    let text = value ?? "";

    try {
      if (text.trim()) text = JSON.stringify(JSON.parse(text), null, 2);
    } catch {}

    const editor = jsonEditor({
      value: text,
      rows: Math.min(10, Math.max(3, text.split("\n").length)),
      label,
      onChange: onInput,
    });

    Object.defineProperty(editor, "value", { get: () => editor.getValue() });

    return editor;
  }

  return h("input", {
    "aria-label": label,
    value: value ?? "",
    size: 14,
    type: valueType === "number" ? "number" : "text",
    step: valueType === "number" ? "any" : null,
    oninput: (e) => onInput(e.target.value),
  });
}

function conditionToRows(condition) {
  if (!condition || !String(condition).trim()) return [];

  let parsed;

  try {
    parsed = JSON.parse(condition);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  const rows = [];

  for (const [attr, test] of Object.entries(parsed)) {
    if (attr.startsWith("$")) return null;

    if (test === null || typeof test !== "object" || Array.isArray(test)) {
      rows.push({ attr, op: "$eq", value: test });

      continue;
    }

    for (const [op, value] of Object.entries(test)) {
      if (!OPERATORS.some(([o]) => o === op)) return null;

      rows.push({ attr, op, value });
    }
  }

  return rows;
}

function rowsToCondition(rows) {
  const out = {};

  for (const { attr, op, value } of rows) {
    if (!attr.trim()) continue;

    const key = attr.trim();

    if (op === "$eq" && !(key in out)) {
      out[key] = value;

      continue;
    }

    const current = out[key];

    const ops =
      current && typeof current === "object" && !Array.isArray(current)
        ? current
        : current === undefined
          ? {}
          : { $eq: current };

    ops[op] = value;

    out[key] = ops;
  }

  return Object.keys(out).length ? JSON.stringify(out) : "";
}

function valueText(op, value) {
  if (value === undefined) return "";

  if (op === "$in" || op === "$nin")
    return Array.isArray(value)
      ? value.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(", ")
      : String(value);

  return typeof value === "string" ? value : JSON.stringify(value);
}

function textToValue(op, text) {
  if (op === "$in" || op === "$nin")
    return String(text)
      .split(",")
      .map((s) => parseLoose(s))
      .filter((v) => v !== "");

  if (op === "$exists") return String(text).trim() !== "false";

  if (op === "$regex") return String(text);

  return parseLoose(text);
}

let datalistCounter = 0;

export function conditionBuilder(condition, onChange, attributes = CLIENT_ATTRIBUTES) {
  const listId = `attrs-${++datalistCounter}`;

  const datalist = h(
    "datalist",
    { id: listId },
    attributes.map((a) => h("option", { value: a })),
  );

  const rowsBox = h("div", { class: "cond-rows" });

  const preview = h("code", { class: "muted" });

  const raw = h("input", {
    size: 50,
    placeholder: '{"pais":"BR","idade":{"$gte":18}}',
    "aria-label": "Condição JSON",
  });

  const rawBox = h("div", { hidden: true }, "Condição avançada (JSON): ", raw);

  const wrap = h("div", { class: "cond" });

  let rows = conditionToRows(condition);

  let advanced = rows === null;

  raw.value = condition || "";

  const emit = () => {
    const text = advanced ? raw.value.trim() : rowsToCondition(rows);

    preview.textContent = text ? text : "sem condição: vale para todos";

    onChange(text);
  };

  const renderRows = () => {
    rowsBox.replaceChildren(
      ...rows.map((row, i) => {
        const op = h(
          "select",
          {
            "aria-label": "Operador",
            onchange: (e) => {
              row.op = e.target.value;

              row.value = textToValue(row.op, val.value);

              emit();
            },
          },
          OPERATORS.map(([o, t]) => h("option", { value: o }, t)),
        );

        op.value = row.op;

        const val = h("input", {
          size: 16,
          value: valueText(row.op, row.value),
          placeholder: "valor",
          "aria-label": "Valor",
          oninput: (e) => {
            row.value = textToValue(row.op, e.target.value);

            emit();
          },
        });

        return h(
          "div",
          {},
          h("input", {
            size: 12,
            list: listId,
            value: row.attr,
            placeholder: "atributo",
            "aria-label": "Atributo",
            oninput: (e) => {
              row.attr = e.target.value;

              emit();
            },
          }),
          " ",
          op,
          " ",
          val,
          " ",
          h(
            "button",
            {
              type: "button",
              onclick: () => {
                rows.splice(i, 1);

                renderRows();

                emit();
              },
            },
            "×",
          ),
        );
      }),
    );
  };

  const toggle = h("button", { type: "button" }, "");

  const setMode = (adv) => {
    if (!adv) {
      const parsed = conditionToRows(raw.value);

      if (parsed === null)
        throw new Error("Essa condição usa recursos avançados ($or, $and, aninhamento...). Edite como JSON.");

      rows = parsed;

      renderRows();
    } else {
      raw.value = rowsToCondition(rows);
    }

    advanced = adv;

    rawBox.hidden = !adv;

    rowsBox.hidden = adv;

    add.hidden = adv;

    toggle.textContent = adv ? "Usar construtor" : "Editar como JSON";

    emit();
  };

  toggle.addEventListener("click", () => {
    try {
      setMode(!advanced);
    } catch (e) {
      preview.textContent = e.message;
    }
  });

  raw.addEventListener("input", emit);

  const add = h(
    "button",
    {
      type: "button",
      onclick: () => {
        rows.push({ attr: "", op: "$eq", value: "" });

        renderRows();
      },
    },
    "+ condição",
  );

  wrap.append(
    datalist,
    h(
      "div",
      {},
      h("b", {}, "Condição "),
      add,
      " ",
      toggle,
      " ",
      h("span", { class: "muted" }, "(todas precisam ser verdadeiras)"),
    ),
    rowsBox,
    rawBox,
    h("div", {}, preview),
  );

  if (!advanced) renderRows();

  rawBox.hidden = !advanced;

  rowsBox.hidden = advanced;

  add.hidden = advanced;

  toggle.textContent = advanced ? "Usar construtor" : "Editar como JSON";

  preview.textContent = condition ? condition : "sem condição: vale para todos";

  return wrap;
}

export const SPEC_TEMPLATES = {
  roteamento: {
    label: "Roteamento IBM/HR (VIP → HR, rollout 10%)",
    spec: {
      id: "fornecedor-triagem",
      valueType: "string",
      defaultValue: "IBM",
      description: "Roteamento de clientes entre IBM e HR",
      owner: "",
      tags: ["triagem"],
      environments: { production: true },
      rules: [
        { type: "force", description: "VIP sempre HR", value: "HR", condition: { vip: true } },
        {
          type: "rollout",
          description: "10% dos demais para HR",
          value: "HR",
          percent: 10,
          hashAttribute: "id",
        },
      ],
    },
  },
  killSwitch: {
    label: "Kill switch (boolean, ligado só em dev)",
    spec: {
      id: "nova-funcionalidade",
      valueType: "boolean",
      defaultValue: false,
      description: "Liga/desliga a nova funcionalidade",
      owner: "",
      tags: [],
      environments: { production: false, dev: true },
      rules: [{ type: "force", value: true, condition: { plano: { $in: ["ouro", "platina"] } } }],
    },
  },
  configJson: {
    label: "Configuração JSON por segmento",
    spec: {
      id: "config-atendimento",
      valueType: "json",
      defaultValue: { timeoutMs: 3000, tentativas: 1, fila: "padrao" },
      description: "Parâmetros de atendimento por segmento",
      owner: "",
      tags: ["config"],
      environments: { production: true },
      rules: [
        {
          type: "force",
          description: "Atacado: fila dedicada",
          value: { timeoutMs: 5000, tentativas: 3, fila: "atacado" },
          condition: { segmento: "atacado" },
        },
        {
          type: "rollout",
          description: "Teste gradual de timeout menor",
          value: { timeoutMs: 2000, tentativas: 2, fila: "padrao" },
          percent: 25,
          hashAttribute: "id",
        },
      ],
    },
  },
  experimento: {
    label: "Flag ligada a um experimento",
    spec: {
      id: "fornecedor-triagem",
      valueType: "string",
      defaultValue: "IBM",
      owner: "",
      environments: { production: true },
      rules: [{ type: "experiment", experiment: "ibm-hr", values: { IBM: "IBM", HR: "HR" } }],
    },
  },
  vazio: {
    label: "Em branco",
    spec: {
      id: "",
      valueType: "boolean",
      defaultValue: false,
      description: "",
      owner: "",
      tags: [],
      environments: {},
      rules: [],
    },
  },
};

export const SPEC_HELP = `{
  "id": "chave-da-flag",
  "valueType": "boolean | string | number | json",
  "defaultValue": <valor nativo: true, "IBM", 10, {"a": 1}>,
  "description": "...", "owner": "email", "tags": ["..."],
  "environments": { "production": true, "dev": false },
  "rules": [
    { "type": "force", "value": <valor>, "condition": {"vip": true}, "environments": ["production"] },
    { "type": "rollout", "value": <valor>, "percent": 30, "hashAttribute": "id" },
    { "type": "experiment", "experiment": "<id ou tracking key>", "values": {"<variação>": <valor>} },
    { "type": "raw", "rule": { ...regra no formato da API... } }
  ]
}
Regras: a primeira que casar vence. "enabled": false desativa uma regra. Omitir "rules" mantém as regras atuais.`;
