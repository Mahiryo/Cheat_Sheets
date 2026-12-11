import { Api, describeRoute } from "./api.js";
import { $, $$, h, action, showMessage, table } from "./ui.js";
import { jsonEditor } from "./json-tools.js";
import { DEFAULT_TEMPLATE, TEMPLATE_HELP, generateClients, validateClients } from "./client-generator.js";

const editors = {};

const LOTE = 500;

function labelRoutes() {
  for (const el of $$("[data-route]")) {
    el.textContent = el.dataset.route
      .split(",")
      .map((n) => describeRoute(n.trim()))
      .join("   |   ");
  }
}

function kv(pairs) {
  return pairs.map(([k, v, cls]) =>
    h("div", {}, h("span", { class: "k" }, k), h("span", { class: cls || "v" }, v ?? "—")),
  );
}

async function loadHealth() {
  const box = $("#health");

  try {
    const s = await Api.triagemHealth();

    const m = s.mongo || {};

    box.replaceChildren(
      ...kv([
        ["Triagem", "operacional", "ok"],
        ["GrowthBook", s.growthbook, s.growthbook === "online" ? "ok" : "warn"],
        ["Configuração", s.configuracao],
        ["Atualizada em", s.atualizadoEm],
        ["Flag", s.flag],
        ["MongoDB", m.estado, m.estado === "online" ? "ok" : m.estado === "desabilitado" ? "muted" : "warn"],
        ...(m.database
          ? [
              [
                "Coleções",
                `${m.database}.${m.colecaoDecisoes} (decisões) · ${m.database}.${m.colecaoClientes} (clientes)`,
              ],
              ["Decisões gravadas", `${m.gravados} · na fila ${m.naFila} · descartadas ${m.descartados}`],
              ["Último erro", m.ultimoErro, m.ultimoErro ? "err" : "v"],
            ]
          : []),
      ]),
    );
  } catch (e) {
    box.replaceChildren(h("p", { class: "err" }, `Triagem indisponível: ${e.message}`));
  }
}

function setClients(list) {
  editors.clients.setValue(JSON.stringify(list, null, 2));

  updateCount();
}

function getClients() {
  const list = editors.clients.getJson();

  return validateClients(list);
}

function updateCount() {
  try {
    const list = JSON.parse(editors.clients.getValue() || "[]");

    $("#clientCount").textContent = Array.isArray(list) ? `(${list.length})` : "";
  } catch {
    $("#clientCount").textContent = "";
  }
}

function currentFilter() {
  const filter = editors.filter.getJson();

  if (filter !== undefined && (typeof filter !== "object" || Array.isArray(filter)))
    throw new Error("O filtro deve ser um objeto JSON.");

  return filter && Object.keys(filter).length ? filter : undefined;
}

function bar(label, n, total) {
  const pct = total ? Math.round((n / total) * 1000) / 10 : 0;

  return h(
    "div",
    { class: "bar-row" },
    h("span", { class: "k" }, label),
    h(
      "span",
      { class: "bar" },
      h("span", { class: `fill ${label === "HR" ? "hr" : ""}`, style: `width:${pct}%` }),
    ),
    h("span", { class: "v" }, `${n} (${pct}%)`),
  );
}

function renderSummary(s) {
  const total = s.count;

  $("#summary").replaceChildren(
    h(
      "p",
      {},
      h("b", {}, `${total} cliente(s)`),
      ` · fonte ${s.fonte} · aceitos ${s.aceitos} · `,
      h("span", { class: s.falhas ? "err" : "muted" }, `falhas ${s.falhas}`),
      s.lotes > 1 ? ` · ${s.lotes} lotes` : ` · lote ${s.lote || "—"}`,
    ),
    ...Object.entries(s.fornecedores).map(([k, n]) => bar(k, n, total)),
    h(
      "p",
      { class: "muted" },
      "Configuração usada: ",
      Object.entries(s.configuracoes || {})
        .map(([k, n]) => `${k} ${n}`)
        .join(" · "),
    ),
  );

  const rows = (s.amostra || []).map((r) => [
    h("code", {}, r.cliente_id),
    r.fornecedor,
    r.aceito ? "sim" : h("span", { class: "err" }, `não (${r.httpStatus})`),
    r.origemValor || "—",
    r.regra || "—",
    r.experimento ? `${r.experimento} / ${r.variacao}` : "—",
    `${r.latenciaFornecedorMs} ms`,
  ]);

  $("#sample").replaceChildren(
    ...table(
      ["Cliente", "Fornecedor", "Aceito", "Origem do valor", "Regra", "Experimento", "Latência"],
      rows,
      "Sem amostra.",
    ),
  );
}

function merge(total, part) {
  if (!total)
    return {
      ...part,
      lotes: 1,
      configuracoes: { ...(part.configuracoes || {}) },
      fornecedores: { ...part.fornecedores },
    };

  total.count += part.count;

  total.aceitos += part.aceitos;

  total.falhas += part.falhas;

  total.lotes += 1;

  for (const [k, n] of Object.entries(part.fornecedores))
    total.fornecedores[k] = (total.fornecedores[k] || 0) + n;

  for (const [k, n] of Object.entries(part.configuracoes || {}))
    total.configuracoes[k] = (total.configuracoes[k] || 0) + n;

  total.amostra = [...total.amostra, ...part.amostra].slice(0, 50);

  return total;
}

async function sendClients() {
  const list = getClients();

  let total = null;

  for (let i = 0; i < list.length; i += LOTE) {
    const part = await Api.triagemLote(list.slice(i, i + LOTE));

    total = merge(total, part);

    renderSummary(total);
  }

  showMessage(`${list.length} cliente(s) encaminhado(s).`, true);

  loadHealth();
}

async function saveClients() {
  const list = getClients();

  let saved = 0;

  for (let i = 0; i < list.length; i += 1000) {
    const out = await Api.colecaoSalvar(list.slice(i, i + 1000));

    saved += out.inseridos;
  }

  showMessage(`${saved} cliente(s) gravado(s) na coleção MongoDB.`, true);
}

async function loadCollection() {
  const limit = Number($("#loadLimit").value);

  const out = await Api.colecaoListar(limit, currentFilter());

  setClients(out.clientes);

  $("#collectionTotal").textContent = `${out.clientes.length} carregado(s) de ${out.total} na coleção`;
}

async function processCollection() {
  const limit = Number($("#processLimit").value);

  const filter = currentFilter();

  if (!confirm(`Encaminhar até ${limit} cliente(s) da coleção${filter ? " (com filtro)" : ""} à triagem?`))
    return;

  const out = await Api.colecaoProcessar(filter, limit);

  renderSummary({ ...out, lotes: 1 });

  showMessage(`${out.count} cliente(s) da coleção encaminhado(s).`, true);

  loadHealth();
}

async function sendSingle() {
  const client = editors.single.getJson();

  if (!client || typeof client !== "object" || Array.isArray(client))
    throw new Error("O cliente deve ser um objeto JSON.");

  try {
    const out = await Api.triagemCliente(client);

    $("#singleResult").className = "";

    $("#singleResult").textContent = JSON.stringify(out, null, 2);
  } catch (e) {
    $("#singleResult").className = "err";

    $("#singleResult").textContent = e.data ? JSON.stringify(e.data, null, 2) : e.message;
  }

  loadHealth();
}

function generate() {
  const template = editors.template.getJson();

  const count = Number($("#genCount").value);

  const start = Number($("#genStart").value) || 1;

  setClients(generateClients(template, count, start));

  $("#genStart").value = start + count;

  showMessage(`${count} cliente(s) gerado(s). Revise e encaminhe ou salve.`, true);
}

function initSources() {
  $(".tabs").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-source]");

    if (!btn) return;

    $$(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));

    $$("[data-source-panel]").forEach((p) => (p.hidden = p.dataset.sourcePanel !== btn.dataset.source));
  });
}

function init() {
  labelRoutes();

  editors.template = jsonEditor({
    value: JSON.stringify(DEFAULT_TEMPLATE, null, 2),
    rows: 14,
    label: "Modelo",
  });

  editors.filter = jsonEditor({
    value: "",
    rows: 3,
    label: "Filtro",
    allowEmpty: true,
    placeholder: '{"segmento": "atacado"}',
  });

  editors.clients = jsonEditor({ value: "[]", rows: 16, label: "Clientes", onChange: updateCount });

  editors.single = jsonEditor({
    value: JSON.stringify(
      { cliente_id: "cli-teste-1", pais: "BR", plano: "ouro", vip: true, idade: 45 },
      null,
      2,
    ),
    rows: 8,
    label: "Cliente",
  });

  $("#templateEditor").replaceChildren(editors.template);

  $("#templateHelp").textContent = TEMPLATE_HELP;

  $("#filterEditor").replaceChildren(editors.filter);

  $("#clientsEditor").replaceChildren(editors.clients);

  $("#singleEditor").replaceChildren(editors.single);

  initSources();

  $("#bHealth").addEventListener("click", action(loadHealth));

  $("#bGenerate").addEventListener("click", action(generate));

  $("#bLoad").addEventListener("click", action(loadCollection));

  $("#bSend").addEventListener("click", action(sendClients));

  $("#bSave").addEventListener("click", action(saveClients));

  $("#bProcess").addEventListener("click", action(processCollection));

  $("#bSingle").addEventListener("click", action(sendSingle));

  generate();

  loadHealth();
}

init();
