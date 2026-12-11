import { Api } from "./api.js";
import { $, $$, action, showMessage } from "./ui.js";
import { state } from "./state.js";

let onConnected = () => {};

export function showConnectScreen() {
  $("#gate").hidden = false;

  $("#main").hidden = true;
}

function describeDb(db) {
  if (!db.enabled) return "desativado (DB_ENABLED=false)";

  const c = db.connection;

  return c ? `${c.user}@${c.host}/${c.database} (ssl ${c.ssl}, via ${c.source})` : "não conectado";
}

export function showConsole(status) {
  $("#gate").hidden = true;

  $("#main").hidden = false;

  state.environments = status.environments.map((e) => e.id);

  state.engines = status.engines;

  state.dbEnabled = status.db.enabled;

  $("#sHost").textContent = status.apiHost;

  $("#sTls").textContent = status.tlsVerify ? "verificado" : "sem verificação";

  $("#sEnvs").textContent = state.environments.join(", ") || "—";

  $("#sDb").textContent = describeDb(status.db);

  $("#sEngines").textContent = status.engines.map((e) => e.label).join(", ");

  $("#sdkHost").value = status.sdkHost;

  for (const el of $$("[data-requires=db]")) el.hidden = !status.db.enabled;
}

export async function refreshStatus() {
  const status = await Api.getStatus();

  showConsole(status);

  return status;
}

function fillDefaults(status) {
  $("#cHost").value = status.apiHost;

  $("#cSdk").value = status.sdkHost;

  $("#cTls").checked = status.tlsVerify;

  $("#cHint").textContent = status.hasServerKey
    ? "Há uma GB_SECRET_KEY no servidor: deixe a key em branco para usá-la."
    : "";

  const d = status.db.defaults;

  if (!d) return;

  const f = $("#fDb");

  for (const k of ["host", "port", "user", "database"]) f[k].value = d[k] || "";

  f.ssl.value = d.ssl || "disabled";

  if (d.password) f.password.placeholder = "(do .env)";
}

async function handleConnect() {
  await Api.connect({
    apiHost: $("#cHost").value,
    apiKey: $("#cKey").value,
    sdkHost: $("#cSdk").value,
    tlsVerify: $("#cTls").checked,
  });

  $("#cKey").value = "";

  showMessage("Conectado.", true);

  await refreshStatus();

  onConnected();
}

async function handleDisconnect() {
  await Api.disconnect();

  showConnectScreen();
}

export async function initConnection(callback) {
  onConnected = callback;

  $("#fConnect").addEventListener("submit", action(handleConnect));

  $("#bDisc").addEventListener("click", action(handleDisconnect));

  const status = await Api.getStatus();

  fillDefaults(status);

  if (!status.connected) return showConnectScreen();

  showConsole(status);

  onConnected();
}
