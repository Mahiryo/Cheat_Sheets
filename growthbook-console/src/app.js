const path = require("path");
const express = require("express");
const session = require("./middlewares/session");
const errorHandler = require("./middlewares/error-handler");
const apiRoutes = require("./routes");

function createApp() {
  const app = express();

  app.use(express.json({ limit: "5mb" }));

  app.use(session);

  app.use(express.static(path.join(__dirname, "..", "public")));

  app.use("/api", apiRoutes);

  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
