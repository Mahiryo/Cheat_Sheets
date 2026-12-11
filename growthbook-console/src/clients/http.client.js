const { fetch, Agent } = require("undici");
const config = require("../config");

const insecureAgent = new Agent({ connect: { rejectUnauthorized: false } });

const secureAgent = new Agent();

function httpFetch(url, options = {}, tlsVerify = config.growthbook.tlsVerify) {
  const { timeoutMs, ...rest } = options;

  return fetch(url, {
    ...rest,
    dispatcher: tlsVerify ? secureAgent : insecureAgent,
    signal: rest.signal || (timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined),
  });
}

module.exports = { httpFetch };
