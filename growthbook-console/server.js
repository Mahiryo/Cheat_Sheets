const config = require("./src/config");
const { createApp } = require("./src/app");
const { listEngines } = require("./src/services/sdk-engine.service");

createApp().listen(config.server.port, config.server.host, () => {
  console.log(`Console GrowthBook em http://${config.server.host}:${config.server.port}`);

  console.log(`MySQL: ${config.db.enabled ? "habilitado" : "desabilitado (DB_ENABLED=false)"}`);

  console.log(
    `Motores de SDK: ${listEngines()
      .map((e) => e.name + (e.url ? ` (${e.url})` : ""))
      .join(", ")}`,
  );

  if (!config.growthbook.tlsVerify)
    console.log("TLS sem verificação de certificado (padrão). Para verificar a cadeia: GB_TLS_VERIFY=true.");
});
