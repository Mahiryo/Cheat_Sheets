const { Router } = require("express");
const h = require("../utils/async-handler");
const c = require("../controllers/experiment.controller");

const router = Router();

router.get("/experiments", h(c.listExperiments));

router.post("/experiments", h(c.createExperiment));

router.get("/experiments/:id", h(c.getExperiment));

router.post("/experiments/:id", h(c.updateExperiment));

router.post("/experiments/:id/traffic", h(c.updateTraffic));

router.post("/experiments/:id/archive", h(c.archiveExperiment));

router.post("/experiments/:id/start", h(c.startExperiment));

router.post("/experiments/:id/stop", h(c.stopExperiment));

module.exports = router;
