const { Router } = require("express");
const requireGrowthBook = require("../middlewares/require-growthbook");

const api = Router();

api.use(require("./connection.routes"));

api.use(require("./triagem.routes"));

api.use(requireGrowthBook);

api.use(require("./feature.routes"));

api.use(require("./experiment.routes"));

api.use(require("./simulation.routes"));

api.use(require("./data.routes"));

api.use((req, res) => res.status(404).json({ error: `Rota não encontrada: ${req.method} /api${req.path}` }));

module.exports = api;
