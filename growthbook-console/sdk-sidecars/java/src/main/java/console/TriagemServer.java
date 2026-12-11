package console;

import static console.FeatureCache.env;

import com.google.gson.*;
import com.sun.net.httpserver.*;
import growthbook.sdk.java.GrowthBook;
import growthbook.sdk.java.model.GBContext;
import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import org.bson.Document;

public final class TriagemServer {

  private static final Gson JSON = new GsonBuilder().serializeNulls().create();

  private static final String FLAG = env("GB_ROUTING_FLAG", "fornecedor-triagem");

  private static final String IBM = env("IBM_URL", "http://127.0.0.1:8094/atender");

  private static final String HR = env("HR_URL", "http://127.0.0.1:8095/atender");

  private static final HttpClient HTTP = Tls.client(Duration.ofSeconds(2));

  private static final FeatureCache CACHE = new FeatureCache();

  private static final MongoSink MONGO = new MongoSink();

  private static final Semaphore BATCH = new Semaphore(1);

  private static final int MAX_BATCH = 500;

  private static final int MAX_COLLECTION = 5000;

  private static final int MAX_ATTRIBUTES = 100;

  static final class Invalid extends RuntimeException {

    Invalid(String message) {
      super(message);
    }
  }

  public static void main(String[] args) throws IOException {
    System.setProperty("org.slf4j.simpleLogger.log.org.mongodb.driver", "warn");

    int port = Integer.parseInt(env("TRIAGEM_PORT", "8093"));

    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);

    server.setExecutor(Executors.newFixedThreadPool(8));

    server.createContext("/health", ex -> send(ex, 200, health()));

    server.createContext("/triagem", ex -> handle(ex, "POST", 65_536, TriagemServer::single));

    server.createContext("/simular", ex -> handle(ex, "POST", 65_536, TriagemServer::simulate));

    server.createContext("/lote", ex -> handle(ex, "POST", 4_194_304, TriagemServer::batch));

    server.createContext("/colecao/clientes", TriagemServer::collectionClients);

    server.createContext("/colecao/processar", ex ->
      handle(ex, "POST", 65_536, TriagemServer::processCollection)
    );

    MONGO.start();

    server.start();

    CACHE.start();

    System.out.println("Triagem: http://127.0.0.1:" + port);

    System.out.println(
      Tls.VERIFY ? "TLS: cadeia de certificados verificada" : "TLS: sem verificacao de certificado (padrao)"
    );

    System.out.println(
      MONGO.enabled() ? "MongoDB: gravando decisoes" : "MongoDB: desabilitado (sem MONGO_URI)"
    );
  }

  private static Map<String, Object> health() {
    var snapshot = CACHE.get();

    Map<String, Object> result = new LinkedHashMap<>();

    result.put("ok", true);

    result.put("growthbook", CACHE.sync);

    result.put("configuracao", snapshot.source());

    result.put("atualizadoEm", snapshot.updatedAt());

    result.put("flag", FLAG);

    result.put("mongo", MONGO.status());

    return result;
  }

  static JsonObject client(JsonElement element) {
    if (element == null || !element.isJsonObject()) throw new Invalid("Cliente deve ser um objeto JSON");

    JsonObject input = element.getAsJsonObject().deepCopy();

    input.remove("_id");

    JsonElement idElement = input.get("cliente_id");

    if (idElement == null || !idElement.isJsonPrimitive()) throw new Invalid(
      "cliente_id obrigatorio (texto ou numero)"
    );

    String id = idElement.getAsString().trim();

    if (id.isEmpty() || id.length() > 128) throw new Invalid("cliente_id deve ter de 1 a 128 caracteres");

    if (input.size() > MAX_ATTRIBUTES) throw new Invalid(
      "Cliente com mais de " + MAX_ATTRIBUTES + " atributos"
    );

    input.addProperty("cliente_id", id);

    if (!input.has("id")) input.addProperty("id", id);

    return input;
  }

  private static Map<String, Object> route(JsonObject client, String source, String batchId) {
    var snapshot = CACHE.get();

    String id = client.get("cliente_id").getAsString();

    String provider = "IBM";

    String reason = "contingencia";

    String experiment = null;

    String variation = null;

    String ruleId = null;

    String valueSource = null;

    Object flagValue = null;

    try {
      var context = GBContext.builder()
        .featuresJson(snapshot.features())
        .attributesJson(client.toString())
        .savedGroups(snapshot.groups())
        .build();

      var result = new GrowthBook(context).evalFeature(FLAG, Object.class);

      Object value = result.getValue();

      if (value instanceof JsonPrimitive p && p.isString()) value = p.getAsString();

      flagValue = value instanceof JsonElement e ? e.toString() : value;

      valueSource = result.getSource() == null ? null : result.getSource().toString();

      ruleId = result.getRuleId() == null || result.getRuleId().isEmpty() ? null : result.getRuleId();

      if ("IBM".equals(value) || "HR".equals(value)) {
        provider = (String) value;

        reason = snapshot.source();

        if (result.getExperiment() != null) experiment = result.getExperiment().getKey();

        if (result.getExperimentResult() != null) variation = result.getExperimentResult().getKey();
      }
    } catch (Exception e) {
      reason = "erro_avaliacao";
    }

    long start = System.nanoTime();

    boolean accepted = false;

    int status = 0;

    try {
      var request = HttpRequest.newBuilder(URI.create(provider.equals("HR") ? HR : IBM))
        .timeout(Duration.ofSeconds(3))
        .header("Content-Type", "application/json")
        .POST(HttpRequest.BodyPublishers.ofString(client.toString()))
        .build();

      var response = HTTP.send(request, HttpResponse.BodyHandlers.discarding());

      status = response.statusCode();

      accepted = status >= 200 && status < 300;
    } catch (Exception e) {
      if (e instanceof InterruptedException) Thread.currentThread().interrupt();
    }

    long latency = (System.nanoTime() - start) / 1_000_000;

    Map<String, Object> result = new LinkedHashMap<>();

    result.put("cliente_id", id);

    result.put("fornecedor", provider);

    result.put("aceito", accepted);

    result.put("httpStatus", status);

    result.put("latenciaFornecedorMs", latency);

    result.put("configuracao", reason);

    result.put("valorFlag", flagValue);

    result.put("origemValor", valueSource);

    result.put("regra", ruleId);

    result.put("experimento", experiment);

    result.put("variacao", variation);

    result.put("fonte", source);

    if (batchId != null) result.put("lote", batchId);

    record(client, result);

    return result;
  }

  private static void record(JsonObject client, Map<String, Object> result) {
    if (!MONGO.enabled()) return;

    Document event = new Document("ts", new Date());

    result.forEach(event::append);

    event.append("flag", FLAG);

    event.append("cliente", Document.parse(client.toString()));

    MONGO.record(event);
  }

  private static Object single(JsonElement body) {
    return route(client(body), "api", null);
  }

  private static Object simulate(JsonElement body) {
    int count = intField(body.getAsJsonObject(), "count", -1);

    if (count < 1 || count > MAX_BATCH) throw new Invalid("count deve estar entre 1 e " + MAX_BATCH);

    List<JsonObject> clients = new ArrayList<>();

    for (int i = 0; i < count; i++) {
      JsonObject c = new JsonObject();

      c.addProperty("cliente_id", "sim_" + UUID.randomUUID());

      clients.add(client(c));
    }

    return runBatch(clients, "simulador");
  }

  private static Object batch(JsonElement body) {
    JsonObject input = body.getAsJsonObject();

    JsonElement list = input.get("clientes");

    if (list == null || !list.isJsonArray()) throw new Invalid("Envie { \"clientes\": [ {...}, ... ] }");

    JsonArray array = list.getAsJsonArray();

    if (array.isEmpty() || array.size() > MAX_BATCH) throw new Invalid(
      "Envie de 1 a " + MAX_BATCH + " clientes"
    );

    List<JsonObject> clients = new ArrayList<>();

    for (int i = 0; i < array.size(); i++) clients.add(clientAt(array, i));

    String source = input.has("fonte") ? input.get("fonte").getAsString() : "simulador";

    if (!List.of("simulador", "api", "colecao").contains(source)) throw new Invalid("fonte invalida");

    return runBatch(clients, source);
  }

  private static Object processCollection(JsonElement body) {
    JsonObject input = body.getAsJsonObject();

    int limit = intField(input, "limite", 500);

    if (limit < 1 || limit > MAX_COLLECTION) throw new Invalid(
      "limite deve estar entre 1 e " + MAX_COLLECTION
    );

    Document filter = filterOf(input);

    List<JsonObject> clients = new ArrayList<>();

    for (Document doc : MONGO.findClients(filter, limit)) {
      try {
        clients.add(client(JsonParser.parseString(doc.toJson())));
      } catch (Invalid e) {
        throw new Invalid("Documento " + doc.get("_id") + " na colecao: " + e.getMessage());
      }
    }

    if (clients.isEmpty()) throw new Invalid("Nenhum cliente na colecao para esse filtro");

    return runBatch(clients, "colecao");
  }

  private static void collectionClients(HttpExchange ex) throws IOException {
    try {
      if (ex.getRequestMethod().equals("GET")) {
        Map<String, String> query = query(ex.getRequestURI());

        int limit = parseInt(query.getOrDefault("limite", "20"), "limite");

        if (limit < 1 || limit > 200) throw new Invalid("limite deve estar entre 1 e 200");

        Document filter = query.containsKey("filtro") ? parseFilter(query.get("filtro")) : new Document();

        List<Object> list = new ArrayList<>();

        for (Document doc : MONGO.findClients(filter, limit)) {
          JsonObject json = JsonParser.parseString(doc.toJson()).getAsJsonObject();

          json.remove("_id");

          list.add(json);
        }

        send(ex, 200, Map.of("total", MONGO.countClients(filter), "clientes", list));

        return;
      }

      if (!ex.getRequestMethod().equals("POST")) {
        send(ex, 405, Map.of("error", "Use GET ou POST"));

        return;
      }

      JsonObject input = readJson(ex, 4_194_304).getAsJsonObject();

      JsonElement list = input.get("clientes");

      if (list == null || !list.isJsonArray()) throw new Invalid("Envie { \"clientes\": [ {...}, ... ] }");

      JsonArray array = list.getAsJsonArray();

      if (array.isEmpty() || array.size() > MAX_COLLECTION) throw new Invalid(
        "Envie de 1 a " + MAX_COLLECTION + " clientes"
      );

      List<Document> docs = new ArrayList<>();

      for (int i = 0; i < array.size(); i++) docs.add(Document.parse(clientAt(array, i).toString()));

      send(ex, 201, Map.of("inseridos", MONGO.insertClients(docs)));
    } catch (Invalid | IllegalStateException | JsonParseException e) {
      send(ex, 400, Map.of("error", e.getMessage()));
    } catch (Exception e) {
      send(ex, 502, Map.of("error", "MongoDB: " + e.getClass().getSimpleName() + ": " + e.getMessage()));
    }
  }

  private static Object runBatch(List<JsonObject> clients, String source) {
    if (!BATCH.tryAcquire()) throw new Busy();

    String batchId = UUID.randomUUID().toString();

    try {
      var result = new ArrayList<Map<String, Object>>();

      try (var pool = Executors.newFixedThreadPool(8)) {
        var tasks = new ArrayList<Callable<Map<String, Object>>>();

        for (JsonObject c : clients) tasks.add(() -> route(c, source, batchId));

        for (var future : pool.invokeAll(tasks)) result.add(future.get());
      }

      Map<String, Integer> providers = new LinkedHashMap<>(Map.of("IBM", 0, "HR", 0));

      Map<String, Integer> configs = new TreeMap<>();

      int accepted = 0;

      for (var r : result) {
        providers.merge((String) r.get("fornecedor"), 1, Integer::sum);

        configs.merge((String) r.get("configuracao"), 1, Integer::sum);

        if (Boolean.TRUE.equals(r.get("aceito"))) accepted++;
      }

      Map<String, Object> summary = new LinkedHashMap<>();

      summary.put("lote", batchId);

      summary.put("fonte", source);

      summary.put("count", clients.size());

      summary.put("fornecedores", providers);

      summary.put("configuracoes", configs);

      summary.put("aceitos", accepted);

      summary.put("falhas", clients.size() - accepted);

      summary.put("amostra", result.subList(0, Math.min(10, result.size())));

      summary.put("estado", health());

      return summary;
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();

      throw new IllegalStateException("Lote interrompido");
    } catch (java.util.concurrent.ExecutionException e) {
      throw new IllegalStateException("Falha no lote: " + e.getCause());
    } finally {
      BATCH.release();
    }
  }

  static final class Busy extends RuntimeException {}

  @FunctionalInterface
  interface Handler {
    Object apply(JsonElement body) throws Exception;
  }

  private static void handle(
    HttpExchange ex,
    String method,
    int maxBytes,
    Handler handler
  ) throws IOException {
    if (!ex.getRequestMethod().equals(method)) {
      send(ex, 405, Map.of("error", "Use " + method));

      return;
    }

    try {
      Object result = handler.apply(readJson(ex, maxBytes));

      int status = result instanceof Map<?, ?> m && Boolean.FALSE.equals(m.get("aceito")) ? 502 : 200;

      send(ex, status, result);
    } catch (Busy e) {
      send(ex, 429, Map.of("error", "Outro lote em andamento"));
    } catch (Invalid | JsonParseException | IllegalStateException e) {
      send(ex, 400, Map.of("error", String.valueOf(e.getMessage())));
    } catch (Exception e) {
      send(ex, 502, Map.of("error", e.getClass().getSimpleName() + ": " + e.getMessage()));
    }
  }

  private static JsonElement readJson(HttpExchange ex, int maxBytes) throws IOException {
    byte[] body = ex.getRequestBody().readNBytes(maxBytes + 1);

    if (body.length > maxBytes) throw new Invalid("Corpo maior que " + maxBytes + " bytes");

    JsonElement json = JsonParser.parseString(new String(body, StandardCharsets.UTF_8));

    if (!json.isJsonObject()) throw new Invalid("Corpo deve ser um objeto JSON");

    return json;
  }

  private static JsonObject clientAt(JsonArray array, int index) {
    try {
      return client(array.get(index));
    } catch (Invalid e) {
      throw new Invalid("Cliente " + (index + 1) + ": " + e.getMessage());
    }
  }

  private static Document filterOf(JsonObject input) {
    JsonElement filter = input.get("filtro");

    if (filter == null || filter.isJsonNull()) return new Document();

    if (!filter.isJsonObject()) throw new Invalid("filtro deve ser um objeto JSON");

    return Document.parse(filter.toString());
  }

  private static Document parseFilter(String text) {
    try {
      return Document.parse(text);
    } catch (Exception e) {
      throw new Invalid("filtro nao e JSON valido");
    }
  }

  private static int intField(JsonObject input, String name, int fallback) {
    JsonElement value = input.get(name);

    if (value == null || value.isJsonNull()) return fallback;

    try {
      return value.getAsInt();
    } catch (Exception e) {
      throw new Invalid(name + " deve ser inteiro");
    }
  }

  private static int parseInt(String text, String name) {
    try {
      return Integer.parseInt(text);
    } catch (NumberFormatException e) {
      throw new Invalid(name + " deve ser inteiro");
    }
  }

  private static Map<String, String> query(URI uri) {
    Map<String, String> result = new HashMap<>();

    String raw = uri.getRawQuery();

    if (raw == null) return result;

    for (String part : raw.split("&")) {
      int eq = part.indexOf('=');

      if (eq <= 0) continue;

      result.put(
        URLDecoder.decode(part.substring(0, eq), StandardCharsets.UTF_8),
        URLDecoder.decode(part.substring(eq + 1), StandardCharsets.UTF_8)
      );
    }

    return result;
  }

  private static void send(HttpExchange ex, int status, Object value) throws IOException {
    byte[] data = JSON.toJson(value).getBytes(StandardCharsets.UTF_8);

    ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");

    ex.sendResponseHeaders(status, data.length);

    try (var out = ex.getResponseBody()) {
      out.write(data);
    }
  }
}
