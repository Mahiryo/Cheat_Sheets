package console;

import static console.FeatureCache.env;

import com.mongodb.ConnectionString;
import com.mongodb.MongoClientSettings;
import com.mongodb.client.MongoClient;
import com.mongodb.client.MongoClients;
import com.mongodb.client.MongoCollection;
import com.mongodb.client.model.Indexes;
import com.mongodb.client.model.InsertManyOptions;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.bson.Document;

final class MongoSink {

  private static final int BATCH = 500;

  private final String uri = env("MONGO_URI", "");

  private final String database = env("MONGO_DB", "triagem");

  private final String decisionsName = env("MONGO_DECISOES", "decisoes");

  private final String clientsName = env("MONGO_CLIENTES", "clientes");

  private final BlockingQueue<Document> queue = new ArrayBlockingQueue<>(
    Integer.parseInt(env("MONGO_FILA", "20000"))
  );

  private final AtomicLong written = new AtomicLong();

  private final AtomicLong dropped = new AtomicLong();

  private final AtomicLong failures = new AtomicLong();

  private volatile String state = "desabilitado";

  private volatile String lastError = null;

  private volatile Instant lastWrite = null;

  private MongoClient client;

  private MongoCollection<Document> decisions;

  private MongoCollection<Document> clients;

  boolean enabled() {
    return client != null;
  }

  void start() {
    if (uri.isBlank()) return;

    System.setProperty("org.slf4j.simpleLogger.log.org.mongodb.driver", "warn");

    MongoClientSettings.Builder settings = MongoClientSettings.builder()
      .applyConnectionString(new ConnectionString(uri))
      .applicationName("triagem")
      .applyToClusterSettings(b -> b.serverSelectionTimeout(3, TimeUnit.SECONDS))
      .applyToSocketSettings(b -> b.connectTimeout(3, TimeUnit.SECONDS).readTimeout(15, TimeUnit.SECONDS));

    if (!Tls.VERIFY) settings.applyToSslSettings(b -> b.invalidHostNameAllowed(true).context(Tls.trustAll()));

    client = MongoClients.create(settings.build());

    var db = client.getDatabase(database);

    decisions = db.getCollection(decisionsName);

    clients = db.getCollection(clientsName);

    state = "conectando";

    Thread worker = new Thread(this::run, "mongo-sink");

    worker.setDaemon(true);

    worker.start();

    Runtime.getRuntime().addShutdownHook(new Thread(this::flushOnExit, "mongo-sink-flush"));
  }

  void record(Document event) {
    if (!enabled()) return;

    if (!queue.offer(event)) dropped.incrementAndGet();
  }

  List<Document> findClients(Document filter, int limit) {
    requireEnabled();

    return clients.find(filter).limit(limit).into(new ArrayList<>());
  }

  long countClients(Document filter) {
    requireEnabled();

    return clients.countDocuments(filter);
  }

  int insertClients(List<Document> documents) {
    requireEnabled();

    if (documents.isEmpty()) return 0;

    return clients.insertMany(documents, new InsertManyOptions().ordered(false)).getInsertedIds().size();
  }

  Map<String, Object> status() {
    Map<String, Object> result = new LinkedHashMap<>();

    result.put("estado", state);

    if (!enabled()) return result;

    result.put("database", database);

    result.put("colecaoDecisoes", decisionsName);

    result.put("colecaoClientes", clientsName);

    result.put("gravados", written.get());

    result.put("naFila", queue.size());

    result.put("descartados", dropped.get());

    result.put("falhas", failures.get());

    result.put("ultimaGravacao", lastWrite == null ? null : lastWrite.toString());

    result.put("ultimoErro", lastError);

    return result;
  }

  private void requireEnabled() {
    if (!enabled()) throw new IllegalStateException("MongoDB desabilitado: defina MONGO_URI na triagem");
  }

  private void run() {
    ensureIndexes();

    List<Document> batch = new ArrayList<>();

    while (true) {
      try {
        if (batch.isEmpty()) {
          Document first = queue.poll(1, TimeUnit.SECONDS);

          if (first == null) continue;

          batch.add(first);

          queue.drainTo(batch, BATCH - 1);
        }

        decisions.insertMany(batch, new InsertManyOptions().ordered(false));

        written.addAndGet(batch.size());

        lastWrite = Instant.now();

        state = "online";

        lastError = null;

        batch.clear();
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();

        return;
      } catch (Exception e) {
        failures.incrementAndGet();

        state = "offline";

        lastError = e.getClass().getSimpleName() + ": " + e.getMessage();

        sleep(2000);
      }
    }
  }

  private void ensureIndexes() {
    try {
      decisions.createIndex(Indexes.descending("ts"));

      decisions.createIndex(Indexes.ascending("cliente_id"));

      clients.createIndex(Indexes.ascending("cliente_id"));

      state = "online";
    } catch (Exception e) {
      state = "offline";

      lastError = e.getClass().getSimpleName() + ": " + e.getMessage();
    }
  }

  private void flushOnExit() {
    List<Document> rest = new ArrayList<>();

    queue.drainTo(rest);

    if (rest.isEmpty()) return;

    try {
      decisions.insertMany(rest, new InsertManyOptions().ordered(false));
    } catch (Exception e) {
      System.err.println("Mongo: " + rest.size() + " decisoes nao gravadas no encerramento");
    }
  }

  private static void sleep(long ms) {
    try {
      Thread.sleep(ms);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }
}
