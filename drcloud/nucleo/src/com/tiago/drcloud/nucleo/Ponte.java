package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * A porta por onde os outros apps do dono usam a nuvem neste mesmo aparelho (só em 127.0.0.1).
 * Cada app recebe um passe depois que a pessoa permite e só alcança a própria pasta de dados. O Glaux também vê a lista
 * de arquivos e toca vídeo e áudio. O Cursos vê a lista para a pessoa indicar as pastas das aulas, e lê só o que está nelas.
 * Nenhum deles muda ou apaga os arquivos da pessoa.
 */
public final class Ponte implements AutoCloseable {
    public static final int PORTA_PC = 8776;
    public static final String GLAUX = "Glaux", PAPERLEAF = "Paperleaf", MATHTI = "MathTi", CURSOS = "Cursos";
    private static final Set<String> APPS = new HashSet<>(Arrays.asList(GLAUX, PAPERLEAF, MATHTI, CURSOS, "Docente Federal", "Residência FM", "Bancada TeX"));
    /** De onde vêm as páginas dos apps: o site, o aplicativo Android e os que rodam no próprio PC (Docente e Residência). */
    private static final List<String> ORIGENS = Arrays.asList("https://tiagomouraufv-rgb.github.io", "https://appassets.androidplatform.net", "http://localhost:4173", "http://localhost:4174");
    /** Programa que não é página (Bancada TeX) se apresenta com este cabeçalho, que uma página de fora não consegue mandar. */
    private static final String PROGRAMA = "x-drcloud-programa";
    /** O Cursos do PC é uma página aberta do disco: o navegador diz só "null". Ela entra, mas só como Cursos. */
    private static final String DO_DISCO = "null";
    private static final long ESPERA = 3 * 60000L, FRESCO = 4000;

    private static final class Pedido {
        /** Resumo do certificado de quem pediu (app Android com outra assinatura); null nos demais. */
        final String app, cert, codigo = String.format("%04d", new java.security.SecureRandom().nextInt(10000));
        final long vence = System.currentTimeMillis() + ESPERA;
        String passe;
        boolean recusado;

        Pedido(String app, String cert) {
            this.app = app;
            this.cert = cert;
        }
    }

    private final Local.Casca casca;
    private final Cliente.Dono dono;
    private final File arquivo;
    private final Http http;
    private final Set<String> origens = new HashSet<>();
    /** Quem pode entrar: {id, app, desde, visto, passe (só o resumo dele)}. */
    private final List<JSONObject> ligados = new ArrayList<>();
    /** Passes que valem só enquanto o programa está aberto (Android): {resumo: id}. */
    private final Map<String, String> passes = new ConcurrentHashMap<>();
    /** Android: o passe de cada app ligado, só na memória. */
    private final Map<String, String> entregues = new HashMap<>();
    private final Map<String, Pedido> pedidos = new ConcurrentHashMap<>();
    private final Object vez = new Object();
    private long sincronizou;

    Ponte(Local.Casca casca, Cliente.Dono dono, int porta) throws IOException {
        this.casca = casca;
        this.dono = dono;
        arquivo = new File(casca.pasta(), "ponte.json");
        if (arquivo.isFile()) ligados.addAll(new JSONArray(new String(Util.leArquivo(arquivo), StandardCharsets.UTF_8)).objetos());
        origens.addAll(ORIGENS);
        String teste = System.getProperty("drcloud.origem");
        if (teste != null) origens.add(teste);
        http = new Http(null, porta, this::trata);
    }

    @Override public void close() {
        http.fecha();
    }

    public int numero() {
        return http.numero();
    }

    private static String resumo(String passe) {
        return Util.hex(Util.sha().digest(passe.getBytes(StandardCharsets.UTF_8)));
    }

    private void grava() throws IOException {
        Util.gravaArquivo(arquivo, Util.utf(new JSONArray(ligados).toString()));
    }

    // ---------- quem pode entrar ----------

    private synchronized JSONObject liga(String app, String resumo) throws IOException {
        JSONObject l = new JSONObject().put("id", Util.hex(Util.sorteia(8))).put("app", app).put("desde", System.currentTimeMillis()).put("visto", 0).put("passe", resumo);
        ligados.add(l);
        grava();
        return l;
    }

    /**
     * Android: o sistema já provou qual app está pedindo. "novo" vem de um toque da pessoa no próprio app;
     * sem ele, só recebe o endereço quem já estava ligado e não foi desligado aqui. null se não puder.
     */
    public synchronized String endereco(String app, boolean novo) throws IOException {
        if (!APPS.contains(app)) return null;
        JSONObject l = null;
        for (JSONObject x : ligados) if (x.getString("app").equals(app) && x.getString("passe").isEmpty() && !x.has("cert")) l = x;
        if (l == null && !novo) return null;
        if (l == null) l = liga(app, "");
        return base(l);
    }

    /**
     * Android, app com outra assinatura: o sistema diz qual app é, mas quem confia nele é a pessoa, conferindo o código
     * na tela do Dr Cloud. Dali em diante só entra quem tiver o mesmo certificado. null se ainda não foi permitido.
     */
    public synchronized String enderecoDe(String app, String cert) throws IOException {
        for (JSONObject x : ligados) if (x.getString("app").equals(app) && x.optString("cert").equals(cert)) return base(x);
        return null;
    }

    /** O código que a pessoa confere na tela do Dr Cloud. */
    public synchronized String pedeCom(String app, String cert) {
        if (!APPS.contains(app)) throw new IllegalArgumentException(app);
        return novoPedido(app, cert).codigo;
    }

    private String base(JSONObject l) {
        // o mesmo passe para todas as janelas do app: um novo cortaria o vídeo que toca na outra
        String id = l.getString("id"), passe = entregues.get(id);
        if (passe == null) {
            passe = Util.hex(Util.sorteia(24));
            entregues.put(id, passe);
            passes.put(resumo(passe), id);
        }
        return "http://127.0.0.1:" + numero() + "/t/" + passe + "/";
    }

    /** Pedidos à espera de um "Permitir" na tela do Dr Cloud. */
    synchronized List<JSONObject> pedidos() {
        List<JSONObject> l = new ArrayList<>();
        for (Map.Entry<String, Pedido> e : pedidos.entrySet()) {
            Pedido p = e.getValue();
            if (System.currentTimeMillis() < p.vence && p.passe == null && !p.recusado) l.add(new JSONObject().put("id", e.getKey()).put("app", p.app).put("codigo", p.codigo));
        }
        return l;
    }

    synchronized void responde(String id, boolean sim) throws IOException {
        Pedido p = pedidos.get(id);
        if (p == null || System.currentTimeMillis() > p.vence) throw new Cliente.Aviso("Este pedido venceu. Peça de novo no app.");
        if (p.passe != null) return;
        p.recusado = !sim;
        if (!sim) return;
        if (p.cert != null) {
            liga(p.app, "").put("cert", p.cert);
            grava();
            p.passe = "";
            return;
        }
        String passe = Util.hex(Util.sorteia(24));
        liga(p.app, resumo(passe));
        p.passe = passe;
    }

    synchronized List<JSONObject> apps() {
        List<JSONObject> l = new ArrayList<>();
        for (JSONObject x : ligados) l.add(new JSONObject().put("id", x.getString("id")).put("app", x.getString("app")).put("desde", x.getLong("desde")).put("visto", x.getLong("visto")));
        return l;
    }

    synchronized void desliga(String id) throws IOException {
        ligados.removeIf(x -> x.getString("id").equals(id));
        passes.values().removeIf(id::equals);
        entregues.remove(id);
        grava();
    }

    private synchronized JSONObject quemE(String passe) throws IOException {
        String r = resumo(passe), id = passes.get(r);
        for (JSONObject x : ligados) if (id != null ? x.getString("id").equals(id) : Util.igual(x.getString("passe"), r)) {
            long agora = System.currentTimeMillis();
            if (agora - x.getLong("visto") > 3600000) {
                x.put("visto", agora);
                grava();
            }
            return x;
        }
        return null;
    }

    // ---------- o que os apps pedem ----------

    private Http.Resposta trata(Http.Pedido p) throws Exception {
        String o = p.cab.get("origin");
        boolean conhecido = o != null && (origens.contains(o) || o.equals(DO_DISCO));
        if (!("127.0.0.1:" + numero()).equals(p.cab.get("host")) || o != null && !conhecido) return Http.Resposta.erro(403, "não");
        Http.Resposta r;
        if (p.metodo.equals("OPTIONS")) {
            r = Http.Resposta.bytes(200, "text/plain", new byte[0]).com("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE").com("Access-Control-Allow-Headers", "content-type, range").com("Access-Control-Max-Age", "7200");
            if ("true".equals(p.cab.get("access-control-request-private-network"))) r.com("Access-Control-Allow-Private-Network", "true");
        } else try {
            r = atende(p, conhecido || o == null && p.cab.get(PROGRAMA) != null);
        } catch (Cliente.Aviso | Ligacao.Recusado e) {
            r = Http.Resposta.erro(409, e.getMessage());
        } catch (FileNotFoundException e) {
            r = Http.Resposta.erro(404, "não existe");
        } catch (IllegalArgumentException | JSONException e) {
            r = Http.Resposta.erro(400, "pedido malformado");
        } catch (IOException e) {
            r = Http.Resposta.erro(409, "Não deu certo: " + e.getMessage());
        }
        r.com("Cache-Control", "no-store").com("Cross-Origin-Resource-Policy", "cross-origin");
        return conhecido ? r.com("Access-Control-Allow-Origin", o).com("Vary", "Origin") : r;
    }

    private Http.Resposta atende(Http.Pedido p, boolean daPagina) throws Exception {
        String c = p.caminho;
        if (c.startsWith("/t/")) {
            int i = c.indexOf('/', 3);
            JSONObject quem = i < 0 ? null : quemE(c.substring(3, i));
            if (quem == null) return Http.Resposta.erro(401, "O Dr Cloud não reconhece mais este app. Ligue de novo.");
            if (DO_DISCO.equals(p.cab.get("origin")) && !quem.getString("app").equals(CURSOS)) return Http.Resposta.erro(403, "não");
            return doApp(quem, p, c.substring(i + 1), daPagina);
        }
        if (!daPagina) return Http.Resposta.erro(403, "não");
        if (c.equals("/ola")) return Http.Resposta.json(200, new JSONObject().put("drcloud", casca.versao()).put("pronto", casca.modo().equals("usa") && casca.cliente().naNuvem()));
        if (c.equals("/pede") && p.metodo.equals("POST")) {
            String app = p.json().getString("app");
            return DO_DISCO.equals(p.cab.get("origin")) && !app.equals(CURSOS) ? Http.Resposta.erro(403, "não") : pede(app);
        }
        if (c.startsWith("/pedido/")) {
            synchronized (this) {
                Pedido x = pedidos.get(c.substring(8));
                if (x == null || x.recusado || System.currentTimeMillis() > x.vence) return Http.Resposta.json(200, new JSONObject().put("acabou", true));
                if (x.passe == null) return Http.Resposta.json(200, new JSONObject().put("espera", true));
                // o passe sai daqui uma vez só
                pedidos.remove(c.substring(8));
                return Http.Resposta.json(200, new JSONObject().put("base", "http://127.0.0.1:" + numero() + "/t/" + x.passe + "/"));
            }
        }
        return Http.Resposta.erro(404, "não existe");
    }

    private Http.Resposta pede(String app) throws Exception {
        if (!APPS.contains(app)) return Http.Resposta.erro(400, "app desconhecido");
        if (!casca.modo().equals("usa") || !casca.cliente().naNuvem()) throw new Cliente.Aviso("Primeiro entre na sua nuvem, na janela do Dr Cloud.");
        Pedido x = novoPedido(app, null);
        for (Map.Entry<String, Pedido> e : pedidos.entrySet()) if (e.getValue() == x) return Http.Resposta.json(200, new JSONObject().put("id", e.getKey()).put("codigo", x.codigo));
        throw new Cliente.Aviso("Outro pedido chegou ao mesmo tempo. Tente de novo.");
    }

    private Pedido novoPedido(String app, String cert) {
        Pedido x = new Pedido(app, cert);
        // um pedido por vez para cada app: o novo substitui o anterior
        pedidos.values().removeIf(y -> y.app.equals(app) || System.currentTimeMillis() > y.vence);
        pedidos.put(Util.hex(Util.sorteia(16)), x);
        dono.avisa(app + " quer usar a nuvem", "Confira o código " + x.codigo + " e permita na janela do Dr Cloud.");
        casca.mostra();
        return x;
    }

    /** Traz as novidades antes de responder. Sem servidor ao alcance não há resposta: o app espera em vez de achar que está vazio. */
    private Cliente emDia() throws IOException, GeneralSecurityException {
        Cliente cli = casca.cliente();
        if (!cli.naNuvem()) throw new Cliente.Aviso("Este aparelho não está em uma nuvem. Abra o Dr Cloud.");
        synchronized (vez) {
            if (System.currentTimeMillis() - sincronizou > FRESCO) {
                cli.sincroniza();
                sincronizou = System.currentTimeMillis();
            }
        }
        if (cli.ligados() == 0) throw new Cliente.Aviso("Nenhum celular servidor está ao alcance agora.");
        return cli;
    }

    private Http.Resposta doApp(JSONObject quem, Http.Pedido p, String c, boolean daPagina) throws Exception {
        String m = p.metodo, app = quem.getString("app");
        boolean cursos = app.equals(CURSOS);
        // tocador de vídeo não diz de que página vem; o resto só atende as páginas dos apps
        if (c.startsWith("ver/") && (app.equals(GLAUX) || cursos) && (m.equals("GET") || m.equals("HEAD"))) {
            Cliente cli = casca.cliente();
            String id = c.substring(4);
            JSONObject f = cursos ? daAula(cli, id, quem.optString("aulas")) : midia(cli, id);
            if (!f.optBoolean("abre")) emDia();
            return Local.ver(cli, p, id);
        }
        if (!daPagina) return Http.Resposta.erro(403, "não");
        if (c.equals("estado")) return Http.Resposta.json(200, new JSONObject().put("app", app).put("ligados", casca.cliente().ligados()));
        if (c.equals("app") && m.equals("GET")) return Http.Resposta.json(200, emDia().listaDoApp(app));
        if (c.startsWith("app/")) {
            String nome = Http.decod(c.substring(4));
            Cliente cli = casca.cliente();
            switch (m) {
                case "GET": {
                    JSONObject f = cli.fichaDoApp(app, nome);
                    return Http.Resposta.fluxo(200, "application/octet-stream", cli.abre(f.getString("id"), "", 0, f.getLong("tam")), f.getLong("tam"));
                }
                case "PUT":
                    cli.gravaDoApp(app, nome, p.corpo, p.tam);
                    return Http.Resposta.json(200, new JSONObject());
                case "DELETE":
                    cli.apagaDoApp(app, nome);
                    return Http.Resposta.json(200, new JSONObject());
                default: return Http.Resposta.erro(405, "não");
            }
        }
        if (cursos && c.equals("aulas")) {
            Cliente cli = casca.cliente();
            if (m.equals("PUT")) {
                // uma pasta por curso; a lista nova substitui a anterior
                List<String> ids = p.json().getJSONArray("pastas").textos();
                if (ids.size() > 20) return Http.Resposta.erro(400, "pastas demais");
                for (String id : ids) {
                    JSONObject f = cli.ve(id);
                    if (!f.optBoolean("pasta") || f.optBoolean("app")) return Http.Resposta.erro(400, "não é uma pasta");
                }
                synchronized (this) {
                    quem.put("aulas", String.join(" ", ids));
                    grava();
                }
            }
            return Http.Resposta.json(200, new JSONObject().put("pastas", new JSONArray(Arrays.asList(quem.optString("aulas").trim().split(" +")))));
        }
        if (!app.equals(GLAUX) && !cursos) return Http.Resposta.erro(404, "não existe");
        if (!cursos && c.startsWith("envio/") && m.equals("PUT")) {
            // o que o Glaux manda para o Paperleaf: só acrescenta, com nome próprio
            String nome = Http.decod(c.substring(6));
            if (!nome.matches("pl-envio-[\\w-]+\\.json")) return Http.Resposta.erro(400, "nome recusado");
            casca.cliente().gravaDoApp(PAPERLEAF, nome, p.corpo, p.tam);
            return Http.Resposta.json(200, new JSONObject());
        }
        if (c.equals("lista") && m.equals("GET")) {
            Cliente cli = emDia();
            JSONArray l = new JSONArray();
            for (JSONObject f : cli.lista(p.q.getOrDefault("pasta", ""), false, p.q.getOrDefault("busca", ""))) if (!f.optBoolean("app")) l.put(resumida(f));
            JSONArray q = new JSONArray();
            for (JSONObject f : cli.caminho(p.q.getOrDefault("pasta", ""))) q.put(new JSONObject().put("id", f.getString("id")).put("nome", f.getString("nome")));
            return Http.Resposta.json(200, new JSONObject().put("itens", l).put("caminho", q));
        }
        if (c.startsWith("ve/") && m.equals("GET")) {
            JSONObject f = casca.cliente().ve(c.substring(3));
            if (!f.optBoolean("app") && !f.optBoolean("abre")) f = emDia().ve(c.substring(3));
            return f.optBoolean("app") ? Http.Resposta.erro(404, "não existe") : Http.Resposta.json(200, resumida(f));
        }
        return Http.Resposta.erro(404, "não existe");
    }

    private static JSONObject resumida(JSONObject f) {
        JSONObject r = new JSONObject().put("id", f.getString("id")).put("nome", f.getString("nome")).put("pasta", f.optBoolean("pasta"));
        return f.optBoolean("pasta") ? r : r.put("tam", f.getLong("tam")).put("mudou", f.getLong("mudou")).put("mime", f.getString("mime")).put("abre", f.optBoolean("abre"));
    }

    /** Qualquer arquivo, mas só de dentro das pastas de aulas que a pessoa indicou. */
    private static JSONObject daAula(Cliente cli, String id, String aulas) throws IOException {
        JSONObject f = cli.ve(id);
        List<String> dentro = Arrays.asList(aulas.split(" "));
        if (!aulas.isEmpty() && !f.optBoolean("app") && !f.optBoolean("pasta") && f.optLong("lixo") == 0)
            for (JSONObject x : cli.caminho(f.optString("pai"))) if (dentro.contains(x.getString("id"))) return f;
        throw new FileNotFoundException(id);
    }

    /** Só vídeo e áudio tocam em outro app; os demais arquivos abrem no próprio Dr Cloud. */
    private static JSONObject midia(Cliente cli, String id) throws IOException {
        JSONObject f = cli.ve(id);
        if (f.optBoolean("app") || f.optBoolean("pasta") || f.optLong("lixo") > 0 || !f.getString("mime").matches("(video|audio)/.*")) throw new FileNotFoundException(id);
        return f;
    }
}
