const experimentService = require("../services/experiment.service");

async function listExperiments(req, res) {
  res.json(await experimentService.listExperiments(req.session));
}

async function getExperiment(req, res) {
  res.json(await experimentService.getExperiment(req.session, req.params.id));
}

async function createExperiment(req, res) {
  const b = req.body || {};

  const input = {
    name: b.name,
    trackingKey: String(b.trackingKey || "").trim(),
    owner: b.owner,
    hypothesis: b.hypothesis,
    datasourceId: b.datasourceId || null,
    assignmentQueryId: b.assignmentQueryId || null,
    hashAttribute: b.hashAttribute ? String(b.hashAttribute).trim() : undefined,
    featureId: b.featureId || null,
    linkPosition: b.linkPosition === "first" ? "first" : "last",
    variations: Array.isArray(b.variations)
      ? b.variations.map((v) => ({ name: v.name, value: v.value }))
      : [],
    weights: Array.isArray(b.weights) ? b.weights : undefined,
    coverage: b.coverage,
  };

  res.status(201).json(await experimentService.createExperiment(req.session, input));
}

async function updateExperiment(req, res) {
  const { name, hypothesis, description, owner, tags, hashAttribute } = req.body || {};

  res.json(
    await experimentService.updateExperiment(req.session, req.params.id, {
      name,
      hypothesis,
      description,
      owner,
      tags,
      hashAttribute,
    }),
  );
}

async function updateTraffic(req, res) {
  const { weights, coverage } = req.body || {};

  res.json(await experimentService.updateTraffic(req.session, req.params.id, { weights, coverage }));
}

async function archiveExperiment(req, res) {
  res.json(await experimentService.setArchived(req.session, req.params.id, req.body?.archived !== false));
}

async function startExperiment(req, res) {
  res.json(await experimentService.startExperiment(req.session, req.params.id));
}

async function stopExperiment(req, res) {
  const { results, winnerVariationId, releasedVariationId, reason } = req.body || {};

  res.json(
    await experimentService.stopExperiment(req.session, req.params.id, {
      results,
      winnerVariationId,
      releasedVariationId,
      reason,
    }),
  );
}

module.exports = {
  listExperiments,
  getExperiment,
  createExperiment,
  updateExperiment,
  updateTraffic,
  archiveExperiment,
  startExperiment,
  stopExperiment,
};
