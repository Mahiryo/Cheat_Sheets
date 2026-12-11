const { Router } = require("express");
const h = require("../utils/async-handler");
const { httpFetch } = require("../clients/http.client");

const router = Router();

const url = (process.env.TRIAGEM_URL || "http://127.0.0.1:8093").replace(/\/+$/, "");

async function proxy(res, path, { method = "GET", body, timeoutMs = 3000 } = {}) {
  try {
    const response = await httpFetch(url + path, {
      method,
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
      timeoutMs,
    });

    const text = await response.text();

    let data;

    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text || `HTTP ${response.status}` };
    }

    res.status(response.status).json(data);
  } catch (e) {
    res.status(502).json({ error: "Serviço de triagem indisponível ou tempo limite excedido." });
  }
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

router.get(
  "/triagem/health",
  h(async (req, res) => proxy(res, "/health")),
);

router.post(
  "/triagem/cliente",
  h(async (req, res) => {
    if (!isObject(req.body)) return res.status(400).json({ error: "Envie o cliente como objeto JSON." });

    return proxy(res, "/triagem", { method: "POST", body: req.body, timeoutMs: 10000 });
  }),
);

router.post(
  "/triagem/simular",
  h(async (req, res) => {
    const count = Number(req.body?.count);

    if (!Number.isInteger(count) || count < 1 || count > 500)
      return res.status(400).json({ error: "Informe entre 1 e 500 usuarios." });

    return proxy(res, "/simular", { method: "POST", body: { count }, timeoutMs: 240000 });
  }),
);

router.post(
  "/triagem/lote",
  h(async (req, res) => {
    const clientes = req.body?.clientes;

    if (!Array.isArray(clientes) || clientes.length < 1 || clientes.length > 500)
      return res.status(400).json({ error: "Envie de 1 a 500 clientes em { clientes: [...] }." });

    return proxy(res, "/lote", { method: "POST", body: { clientes, fonte: "simulador" }, timeoutMs: 240000 });
  }),
);

router.get(
  "/triagem/colecao/clientes",
  h(async (req, res) => {
    const params = new URLSearchParams();

    if (req.query.limite) params.set("limite", String(req.query.limite));

    if (req.query.filtro) params.set("filtro", String(req.query.filtro));

    return proxy(res, `/colecao/clientes?${params}`, { timeoutMs: 15000 });
  }),
);

router.post(
  "/triagem/colecao/clientes",
  h(async (req, res) => {
    const clientes = req.body?.clientes;

    if (!Array.isArray(clientes) || !clientes.length)
      return res.status(400).json({ error: "Envie { clientes: [...] }." });

    return proxy(res, "/colecao/clientes", { method: "POST", body: { clientes }, timeoutMs: 60000 });
  }),
);

router.post(
  "/triagem/colecao/processar",
  h(async (req, res) => {
    const { filtro, limite } = req.body || {};

    if (filtro !== undefined && filtro !== null && !isObject(filtro))
      return res.status(400).json({ error: "filtro deve ser um objeto JSON." });

    return proxy(res, "/colecao/processar", { method: "POST", body: { filtro, limite }, timeoutMs: 600000 });
  }),
);

module.exports = router;
