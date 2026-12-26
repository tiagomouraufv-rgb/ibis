package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Proxy;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLSocketFactory;

/** Conversa cifrada com um servidor. */
public final class Ligacao {
    /** O servidor respondeu, mas recusou. */
    public static final class Recusado extends IOException {
        public final int codigo;
        public final JSONObject resposta;

        Recusado(int codigo, JSONObject r) {
            super(r.optString("erro", "O servidor recusou (" + codigo + ")."));
            this.codigo = codigo;
            resposta = r;
        }
    }

    public final String endereco;
    private final String base, esperado;
    private final SSLSocketFactory tls;
    /** Certificado de quem respondeu. Com "esperado" null, ainda precisa ser provado pelo código. */
    public volatile X509Certificate outro;

    /** endereco: "ip" ou "ip:porta". */
    public Ligacao(Identidade eu, String endereco, String esperado) throws GeneralSecurityException {
        this.endereco = endereco;
        this.esperado = esperado;
        base = "https://" + (endereco.contains(":") ? endereco : endereco + ":" + Farol.PORTA);
        tls = Tls.cliente(eu, esperado).getSocketFactory();
    }

    private HttpsURLConnection abre(String metodo, String caminho, int espera) throws IOException {
        HttpsURLConnection c = (HttpsURLConnection) new URL(base + caminho).openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(tls);
        // o nome é um IP que muda; quem prova a identidade é a impressão digital, conferida de novo aqui
        c.setHostnameVerifier((h, s) -> {
            try {
                X509Certificate x = Tls.doOutro(s);
                if (esperado == null && outro != null && !outro.equals(x)) return false; // trocou no meio da apresentação
                outro = x;
                return esperado == null || Util.igual(esperado, Tls.digital(x));
            } catch (IOException | GeneralSecurityException e) {
                return false;
            }
        });
        c.setConnectTimeout(espera);
        c.setReadTimeout(espera != 5000 ? 8000 : 60000);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setRequestMethod(metodo);
        return c;
    }

    private static InputStream resposta(HttpsURLConnection c) throws IOException {
        int k = c.getResponseCode();
        if (k == 200) return c.getInputStream();
        JSONObject r = new JSONObject();
        try (InputStream e = c.getErrorStream()) {
            if (e != null) r = new JSONObject(new String(Util.tudo(e, 1 << 20), StandardCharsets.UTF_8));
        } catch (JSONException estranho) { }
        throw new Recusado(k, r);
    }

    private static JSONObject objeto(HttpsURLConnection c) throws IOException {
        try (InputStream in = resposta(c)) {
            return new JSONObject(new String(Util.tudo(in, 128 << 20), StandardCharsets.UTF_8));
        } catch (JSONException e) {
            throw new IOException("resposta estranha", e);
        }
    }

    private static void corpo(HttpsURLConnection c, byte[] b, int n) throws IOException {
        c.setDoOutput(true);
        c.setFixedLengthStreamingMode(n);
        try (OutputStream o = c.getOutputStream()) {
            o.write(b, 0, n);
        }
    }

    public JSONObject pega(String caminho) throws IOException {
        return objeto(abre("GET", caminho, 5000));
    }

    public JSONObject manda(String caminho, JSONObject j) throws IOException {
        HttpsURLConnection c = abre("POST", caminho, 5000);
        byte[] b = Util.utf(j.toString());
        corpo(c, b, b.length);
        return objeto(c);
    }

    void pedaco(String id, long pos, byte[] b, int n, String sha) throws IOException {
        HttpsURLConnection c = abre("PUT", "/arquivo/" + id + "?pos=" + pos + "&sha=" + sha, 5000);
        corpo(c, b, n);
        objeto(c);
    }

    String termina(String id, long tam, boolean deApp) throws IOException {
        HttpsURLConnection c = abre("POST", "/arquivo/" + id + "?tam=" + tam + (deApp ? "&app=1" : ""), 5000);
        c.setReadTimeout(20 * 60000); // reler um vídeo grande do armazenamento demora
        corpo(c, new byte[0], 0);
        return objeto(c).getString("resumo");
    }

    /** {tam, resumo, app}: para o outro servidor conferir a cópia que fez. */
    JSONObject resumo(String id) throws IOException {
        HttpsURLConnection c = abre("GET", "/arquivo/" + id + "?resumo=1", 5000);
        c.setReadTimeout(20 * 60000);
        return objeto(c);
    }

    /** Fluxo cifrado do trecho pedido. Fechar antes do fim corta a conexão, para não baixar à toa. */
    InputStream trecho(String id, long de, long ate) throws IOException {
        HttpsURLConnection c = abre("GET", "/arquivo/" + id + "?de=" + de + "&ate=" + ate, 5000);
        InputStream in = resposta(c);
        long total = ate - de;
        return new java.io.FilterInputStream(in) {
            private long lido;

            @Override public int read(byte[] b, int i, int n) throws IOException {
                int l = in.read(b, i, n);
                if (l > 0) lido += l;
                return l;
            }

            @Override public void close() throws IOException {
                if (lido < total) c.disconnect();
                else super.close();
            }
        };
    }

    // ---------- achar o servidor ----------

    private static Ligacao tenta(Identidade eu, String digital, Set<String> onde) throws GeneralSecurityException {
        if (onde.isEmpty()) return null;
        ExecutorService e = Executors.newCachedThreadPool();
        CompletionService<Ligacao> c = new ExecutorCompletionService<>(e);
        try {
            for (String ip : onde) {
                Ligacao l = new Ligacao(eu, ip, digital);
                c.submit(() -> {
                    try {
                        // pela rede privada, longe de casa, a primeira resposta pode demorar mais
                        objeto(l.abre("GET", "/estado", ip.startsWith("100.") ? 7000 : 2500));
                    } catch (Recusado r) {
                        if (r.codigo != 403) throw r; // é ele, mas não nos aceita: quem chamou precisa saber
                    }
                    return l;
                });
            }
            for (int i = 0; i < onde.size(); i++) try {
                return c.take().get();
            } catch (ExecutionException naoEra) { }
        } catch (InterruptedException x) {
            Thread.currentThread().interrupt();
        } finally {
            e.shutdownNow();
        }
        return null;
    }

    /** onde: {ips: [...], p: porta}, do último encontro. Devolve null se o servidor não estiver ao alcance. */
    static Ligacao acha(Identidade eu, String digital, JSONObject onde, int portaFarol) throws GeneralSecurityException {
        Set<String> l = new LinkedHashSet<>();
        if (onde != null) {
            JSONArray ips = onde.optJSONArray("ips");
            if (ips != null) for (String ip : ips.textos()) l.add(ip + ":" + onde.optLong("p"));
        }
        Ligacao r = tenta(eu, digital, l);
        if (r != null) return r;
        Set<String> novos = new LinkedHashSet<>();
        String apelido = Farol.apelido(digital);
        for (JSONObject o : Farol.procura(portaFarol, 1200)) if (o.getString("a").equals(apelido)) novos.add(o.getString("ip") + ":" + o.getLong("p"));
        novos.removeAll(l);
        return tenta(eu, digital, novos);
    }

    /** Todos os lugares onde pode haver um servidor, para quem tem só o código digitado. */
    static List<String> candidatos(int portaFarol) {
        List<String> l = new ArrayList<>();
        for (JSONObject o : Farol.procura(portaFarol, 1500)) l.add(o.getString("ip") + ":" + o.getLong("p"));
        if (l.isEmpty()) for (String ip : Farol.varre(Farol.PORTA)) l.add(ip + ":" + Farol.PORTA);
        return l;
    }
}
