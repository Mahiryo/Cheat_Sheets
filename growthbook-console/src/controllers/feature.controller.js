const featureService = require("../services/feature.service");
const specService = require("../services/feature-spec.service");
const { badRequest } = require("../utils/http-error");

async function listEnvironments(req, res) {
  res.json(await featureService.listEnvironments(req.session));
}

async function listDataSources(req, res) {
  res.json(await featureService.listDataSources(req.session));
}

async function listSdkConnections(req, res) {
  res.json(await featureService.listSdkConnections(req.session));
}

async function listFeatures(req, res) {
  res.json(await featureService.listFeatures(req.session));
}

async function createFeature(req, res) {
  const b = req.body || {};

  const input = {
    id: String(b.id || "").trim(),
    owner: b.owner,
    valueType: b.valueType,
    defaultValue: b.defaultValue,
    description: b.description,
    tags: b.tags,
    project: b.project,
    rule: b.rule || null,
  };

  res.status(201).json(await featureService.createFeature(req.session, input));
}

async function getFeature(req, res) {
  res.json(await featureService.getFeature(req.session, req.params.id));
}

async function updateFeature(req, res) {
  const { description, owner, tags, defaultValue, expectedDateUpdated } = req.body || {};

  res.json(
    await featureService.updateFeature(req.session, req.params.id, {
      description,
      owner,
      tags,
      defaultValue,
      expectedDateUpdated,
    }),
  );
}

async function saveRules(req, res) {
  const { rules, expectedDateUpdated } = req.body || {};

  res.json(await featureService.saveRules(req.session, req.params.id, { rules, expectedDateUpdated }));
}

async function toggleFeature(req, res) {
  const { environment, enabled, reason } = req.body || {};

  if (!environment) throw badRequest("Informe o ambiente.");

  if (typeof enabled !== "boolean") throw badRequest("enabled deve ser true ou false.");

  res.json(await featureService.toggleFeature(req.session, req.params.id, environment, enabled, reason));
}

async function archiveFeature(req, res) {
  const archived = req.body?.archived !== false;

  res.json(await featureService.setArchived(req.session, req.params.id, archived));
}

async function deleteFeature(req, res) {
  res.json(await featureService.deleteFeature(req.session, req.params.id, req.body?.confirm));
}

async function exportSpec(req, res) {
  res.json(await specService.exportSpec(req.session, req.params.id));
}

async function previewSpec(req, res) {
  res.json(await specService.preview(req.session, req.body?.spec));
}

async function applySpec(req, res) {
  res.json(await specService.apply(req.session, req.body?.spec, req.body?.expectedDateUpdated));
}

module.exports = {
  exportSpec,
  previewSpec,
  applySpec,
  listEnvironments,
  listDataSources,
  listSdkConnections,
  listFeatures,
  getFeature,
  createFeature,
  updateFeature,
  saveRules,
  toggleFeature,
  archiveFeature,
  deleteFeature,
};
