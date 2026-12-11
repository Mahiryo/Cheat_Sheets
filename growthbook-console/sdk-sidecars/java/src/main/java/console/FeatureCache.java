package console;

import com.google.gson.*;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

final class FeatureCache {

  record Snapshot(String features, JsonObject groups, String source, String updatedAt) {}

  private final AtomicReference<Snapshot> active = new AtomicReference<>(
    new Snapshot("{}", null, "contingencia", null)
  );

  private final Path file = Path.of(env("GB_SNAPSHOT", "data/features.json"));

  private final String url = env("GB_FEATURES_URL", "");

  private final ScheduledExecutorService worker = Executors.newSingleThreadScheduledExecutor();

  private final HttpClient http = Tls.client(Duration.ofSeconds(2));

  volatile String sync = "aguardando";

  FeatureCache() {
    try {
      if (Files.exists(file)) active.set(parse(Files.readString(file), "snapshot"));
    } catch (Exception e) {
      System.err.println("Snapshot ignorado: " + e.getMessage());
    }
  }

  Snapshot get() {
    return active.get();
  }

  void start() {
    if (url.isBlank()) {
      sync = "desabilitado";

      return;
    }

    long seconds = Math.max(1, Long.parseLong(env("GB_POLL_SECONDS", "10")));

    worker.scheduleWithFixedDelay(this::refresh, 0, seconds, TimeUnit.SECONDS);
  }

  private void refresh() {
    try {
      var request = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(3)).GET().build();

      var response = http.send(request, HttpResponse.BodyHandlers.ofString());

      if (response.statusCode() != 200) throw new IllegalStateException("HTTP " + response.statusCode());

      Snapshot next = parse(response.body(), "growthbook");

      Path target = file.toAbsolutePath();

      Files.createDirectories(target.getParent());

      Path temp = Files.createTempFile(target.getParent(), "features-", ".tmp");

      try {
        Files.writeString(temp, response.body());

        Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
      } finally {
        Files.deleteIfExists(temp);
      }

      active.set(next);

      sync = "online";
    } catch (Exception e) {
      sync = "offline";

      System.err.println("Sincronizacao falhou; mantendo cache: " + e.getClass().getSimpleName());
    }
  }

  private Snapshot parse(String raw, String source) throws Exception {
    JsonObject payload = JsonParser.parseString(raw).getAsJsonObject();

    if (
      !payload.has("features") || !payload.get("features").isJsonObject()
    ) throw new IllegalArgumentException("Payload sem features em texto claro");

    if (payload.has("status") && payload.get("status").getAsInt() != 200) throw new IllegalArgumentException(
      "Status do payload invalido"
    );

    JsonObject features = payload.getAsJsonObject("features");

    for (var entry : features.entrySet()) {
      if (!entry.getValue().isJsonObject()) throw new IllegalArgumentException("Feature invalida");
    }

    JsonObject groups =
      payload.has("savedGroups") && payload.get("savedGroups").isJsonObject()
        ? payload.getAsJsonObject("savedGroups")
        : null;

    String updated = source.equals("snapshot")
      ? Files.getLastModifiedTime(file).toInstant().toString()
      : Instant.now().toString();

    return new Snapshot(features.toString(), groups, source, updated);
  }

  static String env(String key, String fallback) {
    String value = System.getenv(key);

    return value == null || value.isBlank() ? fallback : value;
  }
}
