const { Router } = require("express");
const config = require("../config");
const h = require("../utils/async-handler");
const c = require("../controllers/data.controller");

const router = Router();

if (config.db.enabled) {
  router.post("/db/connect", h(c.connectMySQL));

  router.post("/db/setup", h(c.setupTables));

  router.get("/db/presets", c.listPresets);

  router.post("/db/query", h(c.runQuery));
} else {
  router.all(/^\/db\//, (req, res) =>
    res.status(404).json({ error: "MySQL desativado (DB_ENABLED=false)." }),
  );
}

router.get("/log", c.getLog);

router.delete("/log", c.clearLog);

module.exports = router;
