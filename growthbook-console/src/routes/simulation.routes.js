const { Router } = require("express");
const h = require("../utils/async-handler");
const c = require("../controllers/simulation.controller");
const connection = require("../controllers/connection.controller");

const router = Router();

router.get("/engines/health", h(connection.enginesHealth));

router.post("/sim/eval", h(c.evaluateUser));

router.post("/sim/run", h(c.runSimulation));

module.exports = router;
