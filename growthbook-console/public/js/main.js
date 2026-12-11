import { UNAUTHORIZED_EVENT, describeRoute } from "./api.js";
import { $, $$, showMessage } from "./ui.js";
import { initConnection, showConnectScreen } from "./connection.js";
import { initFlags, loadFeatures } from "./flags.js";
import { initFlagJson } from "./flag-json.js";
import { initExperiments, loadExperiments, loadDataSources, fillFeatureSelect } from "./experiments.js";
import { initSimulation, loadSdkConnections, renderEngines } from "./simulation.js";
import { initData, loadPresets } from "./data.js";
import { state } from "./state.js";
import { initLog, loadLog, renderMethods } from "./log.js";

function initTabs() {
  $("nav").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tab]");

    if (!btn) return;

    $$("nav button").forEach((b) => b.setAttribute("aria-selected", String(b === btn)));

    $$("[data-panel]").forEach((p) => (p.hidden = p.dataset.panel !== btn.dataset.tab));

    if (btn.dataset.tab === "log") loadLog().catch((err) => showMessage(err.message));
  });
}

function labelRoutes() {
  for (const el of $$("[data-route]")) {
    el.textContent = el.dataset.route
      .split(",")
      .map((n) => describeRoute(n.trim()))
      .join("   |   ");
  }
}

function loadAll() {
  const report = (err) => showMessage(err.message);

  loadFeatures().catch(report);

  loadExperiments().catch(report);

  loadDataSources().catch(report);

  loadSdkConnections().catch(report);

  renderEngines();

  if (state.dbEnabled) loadPresets().catch(report);
}

window.addEventListener(UNAUTHORIZED_EVENT, showConnectScreen);

window.addEventListener("gb:features-loaded", fillFeatureSelect);

initTabs();

labelRoutes();

renderMethods();

initFlags();

initFlagJson();

initExperiments();

initSimulation();

initData();

initLog();

initConnection(loadAll).catch((err) => showMessage(err.message));
