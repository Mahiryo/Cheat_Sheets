const { httpFetch } = require("../http.client");

function createRemoteEngine({ name, label, url, timeoutMs, batchSize }) {
  async function post(path, body) {
    let res;

    try {
      res = await httpFetch(`${url}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        timeoutMs,
      });
    } catch (e) {
      throw Object.assign(
        new Error(`Motor ${label} indisponível em ${url}: ${e.cause?.message || e.message}`),
        { status: 502 },
      );
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok)
      throw Object.assign(new Error(`Motor ${label} respondeu ${res.status}: ${data.error || ""}`), {
        status: 502,
      });

    return data;
  }

  return {
    name,
    label,
    url,

    async health() {
      try {
        const res = await httpFetch(`${url}/health`, { timeoutMs: 3000 });

        const data = await res.json();

        return { ok: res.ok && data.ok !== false, ...data };
      } catch (e) {
        return { ok: false, error: e.cause?.message || e.message };
      }
    },

    async evaluate(payload, users) {
      const out = [];

      for (let i = 0; i < users.length; i += batchSize) {
        const batch = users.slice(i, i + batchSize);

        const data = await post("/evaluate", { payload, users: batch });

        if (!Array.isArray(data.results) || data.results.length !== batch.length) {
          throw Object.assign(
            new Error(
              `Motor ${label} devolveu ${data.results?.length ?? 0} resultados para ${batch.length} usuários.`,
            ),
            { status: 502 },
          );
        }

        out.push(...data.results);
      }

      return out;
    },
  };
}

module.exports = { createRemoteEngine };
