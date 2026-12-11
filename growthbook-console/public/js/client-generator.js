export const DEFAULT_TEMPLATE = {
  cliente_id: "cli-{seq}",
  pais: ["BR", "AR", "CL"],
  plano: { $pesos: { bronze: 60, prata: 30, ouro: 10 } },
  segmento: { $pesos: { varejo: 80, atacado: 20 } },
  canal: ["app", "web", "loja"],
  idade: { $min: 18, $max: 80 },
  renda: { $min: 1500, $max: 25000, $decimais: 2 },
  vip: { $chance: 10 },
};

export const TEMPLATE_HELP = `Cada campo do modelo vira um atributo do cliente (o SDK usa todos nas condições das regras):
  "texto"                       valor fixo; {seq} = número sequencial, {uuid} = id aleatório
  ["A", "B", "C"]               sorteia um item
  {"$pesos": {"A": 70, "B": 30}} sorteia com pesos
  {"$min": 18, "$max": 80}      inteiro no intervalo (com "$decimais": 2 vira decimal)
  {"$chance": 10}               true em 10% dos clientes
  {"$fixo": [1, 2]}             valor literal (para listas/objetos fixos)
  {"campo": ...}                objeto aninhado, gerado campo a campo
cliente_id é obrigatório e deve ser único (use {seq} ou {uuid}).`;

const uuid = () =>
  globalThis.crypto?.randomUUID
    ? globalThis.crypto.randomUUID()
    : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;

        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function pickWeighted(weights, path) {
  const entries = Object.entries(weights);

  if (!entries.length) throw new Error(`${path}: $pesos vazio.`);

  const total = entries.reduce((sum, [, w]) => {
    if (typeof w !== "number" || w < 0) throw new Error(`${path}: pesos devem ser números >= 0.`);

    return sum + w;
  }, 0);

  if (total <= 0) throw new Error(`${path}: a soma dos pesos deve ser maior que zero.`);

  let r = Math.random() * total;

  for (const [value, w] of entries) {
    r -= w;

    if (r < 0) return value;
  }

  return entries.at(-1)[0];
}

function generateValue(spec, seq, path) {
  if (typeof spec === "string") return spec.replaceAll("{seq}", String(seq)).replaceAll("{uuid}", uuid());

  if (Array.isArray(spec)) {
    if (!spec.length) throw new Error(`${path}: lista vazia.`);

    return generateValue(spec[Math.floor(Math.random() * spec.length)], seq, path);
  }

  if (!isObject(spec)) return spec;

  if ("$fixo" in spec) return structuredClone(spec.$fixo);

  if ("$pesos" in spec) {
    if (!isObject(spec.$pesos)) throw new Error(`${path}: $pesos deve ser um objeto {"valor": peso}.`);

    return parseKey(pickWeighted(spec.$pesos, path));
  }

  if ("$chance" in spec) {
    const chance = Number(spec.$chance);

    if (!Number.isFinite(chance) || chance < 0 || chance > 100)
      throw new Error(`${path}: $chance deve estar entre 0 e 100.`);

    return Math.random() * 100 < chance;
  }

  if ("$min" in spec || "$max" in spec) {
    const min = Number(spec.$min ?? 0);

    const max = Number(spec.$max ?? min);

    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min)
      throw new Error(`${path}: $min/$max inválidos.`);

    const decimals = Number(spec.$decimais ?? 0);

    if (decimals > 0) return Number((min + Math.random() * (max - min)).toFixed(decimals));

    return Math.floor(min + Math.random() * (max - min + 1));
  }

  const unknown = Object.keys(spec).filter((k) => k.startsWith("$"));

  if (unknown.length) throw new Error(`${path}: diretiva desconhecida ${unknown.join(", ")}.`);

  const out = {};

  for (const [k, v] of Object.entries(spec)) out[k] = generateValue(v, seq, `${path}.${k}`);

  return out;
}

function parseKey(key) {
  if (key === "true") return true;

  if (key === "false") return false;

  if (key !== "" && !Number.isNaN(Number(key))) return Number(key);

  return key;
}

export function generateClients(template, count, start = 1) {
  if (!isObject(template)) throw new Error("O modelo deve ser um objeto JSON.");

  if (!("cliente_id" in template)) throw new Error("O modelo precisa do campo cliente_id.");

  if (!Number.isInteger(count) || count < 1 || count > 5000)
    throw new Error("Quantidade deve estar entre 1 e 5000.");

  const clients = [];

  const ids = new Set();

  for (let i = 0; i < count; i++) {
    const client = generateValue(template, start + i, "modelo");

    client.cliente_id = String(client.cliente_id ?? "");

    if (!client.cliente_id) throw new Error("cliente_id gerado vazio.");

    if (ids.has(client.cliente_id))
      throw new Error(`cliente_id repetido (${client.cliente_id}): use {seq} ou {uuid}.`);

    ids.add(client.cliente_id);

    clients.push(client);
  }

  return clients;
}

export function validateClients(list) {
  if (!Array.isArray(list)) throw new Error("Os clientes devem ser uma lista JSON: [ {...}, {...} ].");

  if (!list.length) throw new Error("A lista de clientes está vazia.");

  list.forEach((c, i) => {
    if (!isObject(c)) throw new Error(`Cliente ${i + 1}: deve ser um objeto.`);

    if (c.cliente_id === undefined || c.cliente_id === null || String(c.cliente_id).trim() === "")
      throw new Error(`Cliente ${i + 1}: falta cliente_id.`);
  });

  return list;
}
