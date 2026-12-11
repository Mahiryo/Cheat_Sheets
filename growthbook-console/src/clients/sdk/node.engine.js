const { GrowthBook } = require("@growthbook/growthbook");
const pkg = require("@growthbook/growthbook/package.json");

function evaluateOne(payload, attributes) {
  const exposures = [];

  const seen = new Set();

  let currentFeature = null;

  const gb = new GrowthBook({
    attributes,
    trackingCallback: (experiment, result) => {
      if (seen.has(experiment.key)) return;

      seen.add(experiment.key);

      exposures.push({
        experimentKey: experiment.key,
        variationKey: String(result.key ?? result.variationId),
        variationIndex: result.variationId,
        variationName: result.name || "",
        featureId: currentFeature,
        value: result.value,
      });
    },
  });

  gb.initSync({ payload, streaming: false });

  const features = {};

  for (const key of Object.keys(payload.features || {})) {
    currentFeature = key;

    const r = gb.evalFeature(key);

    features[key] = {
      value: r.value ?? null,
      on: r.on,
      source: r.source,
      experiment: r.experiment?.key || null,
      variation: r.experimentResult ? String(r.experimentResult.key) : null,
    };
  }

  gb.destroy();

  return { features, exposures };
}

module.exports = {
  name: "node",
  label: "JavaScript (Node)",

  async health() {
    return { ok: true, sdk: "javascript", version: pkg.version };
  },
  async evaluate(payload, users) {
    return users.map((attributes) => evaluateOne(payload, attributes));
  },
};
