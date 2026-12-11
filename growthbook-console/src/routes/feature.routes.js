const { Router } = require("express");
const h = require("../utils/async-handler");
const c = require("../controllers/feature.controller");

const router = Router();

router.get("/environments", h(c.listEnvironments));

router.get("/datasources", h(c.listDataSources));

router.get("/sdk-connections", h(c.listSdkConnections));

router.post("/features/spec/preview", h(c.previewSpec));

router.post("/features/spec/apply", h(c.applySpec));

router.get("/features/:id/spec", h(c.exportSpec));

router.get("/features", h(c.listFeatures));

router.post("/features", h(c.createFeature));

router.get("/features/:id", h(c.getFeature));

router.post("/features/:id", h(c.updateFeature));

router.put("/features/:id/rules", h(c.saveRules));

router.post("/features/:id/toggle", h(c.toggleFeature));

router.post("/features/:id/archive", h(c.archiveFeature));

router.delete("/features/:id", h(c.deleteFeature));

module.exports = router;
