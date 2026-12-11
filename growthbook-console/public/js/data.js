import { Api } from "./api.js";
import { $, h, action, showMessage } from "./ui.js";
import { state } from "./state.js";
import { refreshStatus } from "./connection.js";

async function handleConnect(e) {
  const f = e.target;

  await Api.connectMySQL({
    host: f.host.value,
    port: f.port.value,
    user: f.user.value,
    password: f.password.value,
    database: f.database.value,
    ssl: f.ssl.value,
  });

  f.password.value = "";

  showMessage("MySQL conectado.", true);

  await refreshStatus();
}

async function handleSetup() {
  await Api.setupTables();

  showMessage("Tabelas criadas/confirmadas.", true);
}

export async function loadPresets() {
  const presets = await Api.listPresets();

  const sel = $("#presets");

  sel.replaceChildren(
    h("option", { value: "" }, "— escolher —"),
    ...presets.map((p, i) => h("option", { value: i }, p.name)),
  );

  sel.onchange = () => {
    if (sel.value !== "") $("#sql").value = presets[sel.value].sql;
  };
}

async function handleRunQuery() {
  $("#qInfo").textContent = "Executando…";

  let r;

  try {
    r = await Api.runQuery($("#sql").value);
  } catch (err) {
    $("#qInfo").textContent = "";

    throw err;
  }

  state.lastQueryResult = r;

  $("#qInfo").textContent = `${r.total} linha(s) em ${r.ms} ms${r.truncated ? " (mostrando 2000)" : ""}`;

  const cols = r.columns.length ? r.columns : Object.keys(r.rows[0] || {});

  const cell = (v) => (v == null ? "NULL" : typeof v === "object" ? JSON.stringify(v) : v);

  $("#tRes").replaceChildren(
    h(
      "tr",
      {},
      cols.map((c) => h("th", {}, c)),
    ),
    ...r.rows.map((row) =>
      h(
        "tr",
        {},
        cols.map((c) => h("td", {}, cell(row[c]))),
      ),
    ),
  );
}

async function handleCopyCsv() {
  const r = state.lastQueryResult;

  if (!r) throw new Error("Rode uma query primeiro.");

  const cols = r.columns.length ? r.columns : Object.keys(r.rows[0] || {});

  const q = (v) => {
    const s = v == null ? "" : String(v);

    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  await navigator.clipboard.writeText(
    [cols.join(","), ...r.rows.map((row) => cols.map((c) => q(row[c])).join(","))].join("\n"),
  );

  showMessage("CSV copiado.", true);
}

export function initData() {
  const run = action(handleRunQuery);

  $("#fDb").addEventListener("submit", action(handleConnect));

  $("#bSetup").addEventListener("click", action(handleSetup));

  $("#bRun").addEventListener("click", run);

  $("#sql").addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) run(e);
  });

  $("#bCsv").addEventListener("click", action(handleCopyCsv));
}
