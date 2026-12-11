import { Api, ROUTES } from "./api.js";
import { $, h, action, table } from "./ui.js";

export async function loadLog() {
  const log = await Api.getLog();

  const rows = log.map((l) =>
    h(
      "tr",
      {},
      h("td", {}, new Date(l.t).toLocaleString("pt-BR")),
      h("td", {}, h("code", {}, `${l.method} /api${l.path}`)),
      h(
        "td",
        { class: l.status >= 200 && l.status < 300 ? "ok" : "err" },
        l.status || "falha",
        ` · ${l.ms} ms`,
      ),
      h(
        "td",
        {},
        h(
          "details",
          {},
          h("summary", {}, "ver"),
          h("pre", {}, JSON.stringify({ body: l.body, response: l.response, error: l.error }, null, 2)),
        ),
      ),
    ),
  );

  $("#tLog").replaceChildren(
    ...table(["Quando", "Requisição ao GrowthBook", "Status", "Detalhes"], rows, "Nenhuma chamada ainda."),
  );
}

async function handleClear() {
  await Api.clearLog();

  await loadLog();
}

export function renderMethods() {
  const rows = Object.entries(ROUTES).map(([name, r]) => [
    h("code", {}, `Api.${name}()`),
    h("code", {}, `${r.method} ${r.path}`),
    h("code", {}, r.growthbook),
    r.desc,
  ]);

  $("#tMethods").replaceChildren(
    ...table(
      [
        "Front (public/js/api.js)",
        "Rota → Controller → Service (src/)",
        "Chamada externa (src/clients)",
        "O que faz",
      ],
      rows,
    ),
  );
}

export function initLog() {
  $("#bLog").addEventListener("click", action(loadLog));

  $("#bLogClr").addEventListener("click", action(handleClear));
}
