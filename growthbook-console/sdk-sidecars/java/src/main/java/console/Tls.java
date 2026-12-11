package console;

import static console.FeatureCache.env;

import java.net.http.HttpClient;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.time.Duration;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLParameters;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

final class Tls {

  static final boolean VERIFY = env("GB_TLS_VERIFY", "false").equalsIgnoreCase("true");

  static {
    if (!VERIFY) System.setProperty("jdk.internal.httpclient.disableHostnameVerification", "true");
  }

  private Tls() {}

  static HttpClient client(Duration connectTimeout) {
    HttpClient.Builder builder = HttpClient.newBuilder().connectTimeout(connectTimeout);

    if (VERIFY) return builder.build();

    SSLParameters parameters = new SSLParameters();

    parameters.setEndpointIdentificationAlgorithm(null);

    return builder.sslContext(trustAll()).sslParameters(parameters).build();
  }

  static SSLContext trustAll() {
    TrustManager[] managers = {
      new X509TrustManager() {
        public void checkClientTrusted(X509Certificate[] chain, String authType) {}

        public void checkServerTrusted(X509Certificate[] chain, String authType) {}

        public X509Certificate[] getAcceptedIssuers() {
          return new X509Certificate[0];
        }
      },
    };

    try {
      SSLContext context = SSLContext.getInstance("TLS");

      context.init(null, managers, new SecureRandom());

      return context;
    } catch (Exception e) {
      throw new IllegalStateException("Falha ao configurar TLS sem verificação", e);
    }
  }
}
