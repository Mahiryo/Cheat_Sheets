const env = process.env;

const bool = (v, d) => (v === undefined || v === "" ? d : !/^(0|false|no|off)$/i.test(String(v)));

const trimUrl = (v) => (v || "").trim().replace(/\/+$/, "");

const config = {
  server: {
    port: Number(env.PORT) || 8080,
    host: env.HOST || "127.0.0.1",
  },

  growthbook: {
    apiHost: trimUrl(env.GB_API_HOST) || "https://api.growthbook.io",
    apiKey: env.GB_SECRET_KEY || "",
    sdkHost: trimUrl(env.GB_SDK_HOST),
    tlsVerify: bool(env.GB_TLS_VERIFY, false),
  },

  db: {
    enabled: bool(env.DB_ENABLED, false),
    mysql: {
      host: env.MYSQL_HOST || "",
      port: env.MYSQL_PORT || "3306",
      user: env.MYSQL_USER || "",
      password: env.MYSQL_PASSWORD || "",
      database: env.MYSQL_DATABASE || "",
      ssl: env.MYSQL_SSL || "disabled",
    },
  },

  sdk: {
    defaultEngine: env.SDK_DEFAULT_ENGINE || "node",
    timeoutMs: Number(env.SDK_ENGINE_TIMEOUT_MS) || 60000,
    batchSize: Number(env.SDK_ENGINE_BATCH_SIZE) || 500,
    remote: {
      java: trimUrl(env.SDK_JAVA_URL),
    },
  },
};

config.db.hasEnvConnection = !!(config.db.mysql.host && config.db.mysql.user && config.db.mysql.database);

module.exports = config;
