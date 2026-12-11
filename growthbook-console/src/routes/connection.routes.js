const { Router } = require("express");
const h = require("../utils/async-handler");
const c = require("../controllers/connection.controller");

const router = Router();

router.get("/status", c.getStatus);

router.post("/connect", h(c.connect));

router.post("/disconnect", h(c.disconnect));

module.exports = router;
