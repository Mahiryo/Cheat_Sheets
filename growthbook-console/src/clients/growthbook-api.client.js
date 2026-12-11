const { httpFetch } = require("./http.client");

class GrowthBookApiError extends Error {
  constructor(status, body) {
    super((body && (body.message || body.error)) || `HTTP ${status}`);

    this.status = status;

    this.body = body;
  }
}

class GrowthBookAPI {
  constructor({ apiHost, apiKey, tlsVerify = false, onLog }) {
    this.apiHost = apiHost.replace(/\/+$/, "");

    this.apiKey = apiKey;

    this.tlsVerify = tlsVerify;

    this.onLog = onLog || (() => {});
  }

  async request(method, path, body) {
    const url = `${this.apiHost}/api${path}`;

    const started = Date.now();

    let res, data;

    try {
      res = await httpFetch(
        url,
        {
          method,
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: body === undefined ? undefined : JSON.stringify(body),
        },
        this.tlsVerify,
      );

      const text = await res.text();

      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }
    } catch (e) {
      const reason = e.cause?.message || e.message;

      this.onLog({ method, path, body, status: 0, ms: Date.now() - started, error: reason });

      throw new GrowthBookApiError(502, { message: `Falha de rede/TLS: ${reason}` });
    }

    this.onLog({ method, path, body, status: res.status, ms: Date.now() - started, response: data });

    if (!res.ok) throw new GrowthBookApiError(res.status, data);

    if (res.status === 202) return { held: true, ...data };

    return data;
  }

  async listAllPages(path, key) {
    const out = [];

    let offset = 0;

    for (let page = 0; page < 50; page++) {
      const sep = path.includes("?") ? "&" : "?";

      const d = await this.request("GET", `${path}${sep}limit=100&offset=${offset}`);

      out.push(...(d[key] || []));

      if (!d.hasMore) break;

      offset = d.nextOffset ?? offset + 100;
    }

    return out;
  }

  async listEnvironments() {
    const d = await this.request("GET", "/v1/environments");

    return d.environments || [];
  }

  listDataSources() {
    return this.listAllPages("/v1/data-sources", "dataSources");
  }

  listSdkConnections() {
    return this.listAllPages("/v1/sdk-connections", "connections");
  }

  listFeatures() {
    return this.listAllPages("/v2/features", "features");
  }

  async getFeature(id) {
    const d = await this.request("GET", `/v2/features/${encodeURIComponent(id)}`);

    return d.feature;
  }

  createFeature(body) {
    return this.request("POST", "/v2/features", body);
  }

  updateFeature(id, body) {
    return this.request("POST", `/v2/features/${encodeURIComponent(id)}`, body);
  }

  toggleFeature(id, environments, reason) {
    return this.request("POST", `/v2/features/${encodeURIComponent(id)}/toggle`, { environments, reason });
  }

  async archiveFeature(id, archived) {
    try {
      return await this.updateFeature(id, { archived });
    } catch (e) {
      if (e.status === 400 || e.status === 422) {
        return this.request("POST", `/v1/features/${encodeURIComponent(id)}`, { archived });
      }

      throw e;
    }
  }

  deleteFeature(id) {
    return this.request("DELETE", `/v2/features/${encodeURIComponent(id)}`);
  }

  listExperiments() {
    return this.listAllPages("/v1/experiments", "experiments");
  }

  async getExperiment(id) {
    const d = await this.request("GET", `/v1/experiments/${encodeURIComponent(id)}`);

    return d.experiment;
  }

  createExperiment(body) {
    return this.request("POST", "/v1/experiments", body);
  }

  updateExperiment(id, body) {
    return this.request("POST", `/v1/experiments/${encodeURIComponent(id)}`, body);
  }

  startExperiment(id) {
    return this.request("POST", `/v1/experiments/${encodeURIComponent(id)}/start`, {});
  }

  stopExperiment(id, body) {
    return this.request("POST", `/v1/experiments/${encodeURIComponent(id)}/stop`, body);
  }
}

module.exports = { GrowthBookAPI, GrowthBookApiError };
