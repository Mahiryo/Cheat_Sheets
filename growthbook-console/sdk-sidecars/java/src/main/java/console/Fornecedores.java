package console;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;

public final class Fornecedores {

  public static void main(String[] args) throws IOException {
    start("IBM", 8094);

    start("HR", 8095);
  }

  private static void start(String name, int port) throws IOException {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);

    server.setExecutor(Executors.newFixedThreadPool(8));

    server.createContext("/atender", ex -> {
      try (var body = ex.getRequestBody()) {
        body.readNBytes(16384);
      }

      boolean post = ex.getRequestMethod().equals("POST");

      byte[] response = ("{\"fornecedor\":\"" + name + "\",\"aceito\":" + post + "}").getBytes(
        StandardCharsets.UTF_8
      );

      ex.getResponseHeaders().set("Content-Type", "application/json");

      ex.sendResponseHeaders(post ? 200 : 405, response.length);

      try (var out = ex.getResponseBody()) {
        out.write(response);
      }
    });

    server.start();

    System.out.println(name + " simulado: http://127.0.0.1:" + port + "/atender");
  }
}
