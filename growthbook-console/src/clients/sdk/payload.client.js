const { GrowthBook, setPolyfills, configureCache } = require("@growthbook/growthbook");
const { httpFetch } = require("../http.client");

let currentTlsVerify = false;

setPolyfills({ fetch: (url, opts) => httpFetch(url, opts, currentTlsVerify) });

configureCache({ disableCache: true });

function defaultSdkHost(apiHost) {
  return /api\.growthbook\.io/.test(apiHost) ? "https://cdn.growthbook.io" : apiHost.replace(/\/+$/, "");
}

async function loadPayload({ sdkHost, clientKey, decryptionKey, tlsVerify }) {
  currentTlsVerify = tlsVerify;

  const gb = new GrowthBook({ apiHost: sdkHost, clientKey, decryptionKey, disableCache: true });

  try {
    const result = await gb.init({ timeout: 10000, streaming: false });

    if (result && result.success === false) {
      throw Object.assign(
        new Error(
          `Não foi possível baixar o payload do SDK (${result.source || ""} ${result.error?.message || ""}). Verifique client key e SDK host.`,
        ),
        { status: 502 },
      );
    }

    return gb.getDecryptedPayload();
  } finally {
    gb.destroy();
  }
}

module.exports = { loadPayload, defaultSdkHost };
