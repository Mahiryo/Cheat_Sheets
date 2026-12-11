package console;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import growthbook.sdk.java.GrowthBook;
import growthbook.sdk.java.callback.TrackingCallback;
import growthbook.sdk.java.model.Experiment;
import growthbook.sdk.java.model.ExperimentResult;
import growthbook.sdk.java.model.FeatureResult;
import growthbook.sdk.java.model.GBContext;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;

public class SdkSidecar {

  private static final Gson GSON = new GsonBuilder().serializeNulls().create();

  private static final String SDK_VERSION = System.getProperty("growthbook.sdk.version", "0.13.0");

  public static void main(String[] args) throws IOException {
    String host = env("HOST", "127.0.0.1");

    int port = Integer.parseInt(env("PORT", "8092"));

    HttpServer server = HttpServer.create(new InetSocketAddress(host, port), 0);

    server.createContext("/health", SdkSidecar::handleHealth);

    server.createContext("/evaluate", SdkSidecar::handleEvaluate);

    server.setExecutor(Executors.newFixedThreadPool(Math.max(2, Runtime.getRuntime().availableProcessors())));

    server.start();

    System.out.println("Motor Java (growthbook-sdk-java " + SDK_VERSION + ") em http://" + host + ":" + port);
  }

  private static void handleHealth(HttpExchange ex) throws IOException {
    JsonObject body = new JsonObject();

    body.addProperty("ok", true);

    body.addProperty("sdk", "java");

    body.addProperty("version", SDK_VERSION);

    send(ex, 200, body);
  }

  private static void handleEvaluate(HttpExchange ex) throws IOException {
    if (!"POST".equals(ex.getRequestMethod())) {
      send(ex, 405, error("use POST"));

      return;
    }

    try (InputStream in = ex.getRequestBody()) {
      JsonObject body = JsonParser.parseString(
        new String(in.readAllBytes(), StandardCharsets.UTF_8)
      ).getAsJsonObject();

      JsonObject payload =
        body.has("payload") && body.get("payload").isJsonObject()
          ? body.getAsJsonObject("payload")
          : new JsonObject();

      JsonArray users =
        body.has("users") && body.get("users").isJsonArray() ? body.getAsJsonArray("users") : new JsonArray();

      JsonArray results = new JsonArray();

      for (JsonElement user : users) {
        results.add(evaluateUser(payload, user.getAsJsonObject()));
      }

      JsonObject out = new JsonObject();

      out.add("results", results);

      send(ex, 200, out);
    } catch (Exception e) {
      send(ex, 500, error(e.getClass().getSimpleName() + ": " + e.getMessage()));
    }
  }

  static JsonObject evaluateUser(JsonObject payload, JsonObject attributes) {
    JsonObject featuresDef =
      payload.has("features") && payload.get("features").isJsonObject()
        ? payload.getAsJsonObject("features")
        : new JsonObject();

    JsonObject savedGroups =
      payload.has("savedGroups") && payload.get("savedGroups").isJsonObject()
        ? payload.getAsJsonObject("savedGroups")
        : null;

    JsonArray exposures = new JsonArray();

    Set<String> seen = new HashSet<>();

    String[] currentFeature = { null };

    TrackingCallback tracking = new TrackingCallback() {
      @Override
      public <T> void onTrack(Experiment<T> experiment, ExperimentResult<T> result) {
        if (!seen.add(experiment.getKey())) return;

        JsonObject e = new JsonObject();

        e.addProperty("experimentKey", experiment.getKey());

        e.addProperty(
          "variationKey",
          result.getKey() != null ? result.getKey() : String.valueOf(result.getVariationId())
        );

        e.addProperty("variationIndex", result.getVariationId());

        e.addProperty("variationName", result.getName() != null ? result.getName() : "");

        e.addProperty("featureId", currentFeature[0]);

        e.add("value", toJson(result.getValue()));

        exposures.add(e);
      }
    };

    GBContext context = GBContext.builder()
      .featuresJson(featuresDef.toString())
      .attributesJson(attributes.toString())
      .savedGroups(savedGroups)
      .trackingCallback(tracking)
      .build();

    GrowthBook gb = new GrowthBook(context);

    JsonObject features = new JsonObject();

    for (Map.Entry<String, JsonElement> entry : featuresDef.entrySet()) {
      String key = entry.getKey();

      currentFeature[0] = key;

      FeatureResult<Object> r = gb.evalFeature(key, Object.class);

      JsonObject f = new JsonObject();

      JsonElement value = toJson(r.getValue());

      f.add("value", value);

      f.addProperty("on", isTruthy(value));

      f.addProperty("source", r.getSource() != null ? r.getSource().toString() : null);

      f.addProperty("experiment", r.getExperiment() != null ? r.getExperiment().getKey() : null);

      f.addProperty("variation", r.getExperimentResult() != null ? r.getExperimentResult().getKey() : null);

      features.add(key, f);
    }

    JsonObject out = new JsonObject();

    out.add("features", features);

    out.add("exposures", exposures);

    return out;
  }

  private static JsonElement toJson(Object value) {
    if (value == null) return JsonNull.INSTANCE;

    if (value instanceof JsonElement) return (JsonElement) value;

    return GSON.toJsonTree(value);
  }

  private static boolean isTruthy(JsonElement v) {
    if (v == null || v.isJsonNull()) return false;

    if (v.isJsonPrimitive()) {
      var p = v.getAsJsonPrimitive();

      if (p.isBoolean()) return p.getAsBoolean();

      if (p.isNumber()) return p.getAsDouble() != 0;

      if (p.isString()) return !p.getAsString().isEmpty();
    }

    return true;
  }

  private static JsonObject error(String message) {
    JsonObject o = new JsonObject();

    o.addProperty("error", message);

    return o;
  }

  private static void send(HttpExchange ex, int status, JsonObject body) throws IOException {
    byte[] data = GSON.toJson(body).getBytes(StandardCharsets.UTF_8);

    ex.getResponseHeaders().set("Content-Type", "application/json");

    ex.sendResponseHeaders(status, data.length);

    try (OutputStream os = ex.getResponseBody()) {
      os.write(data);
    }
  }

  private static String env(String name, String fallback) {
    String v = System.getenv(name);

    return v == null || v.isEmpty() ? fallback : v;
  }
}
