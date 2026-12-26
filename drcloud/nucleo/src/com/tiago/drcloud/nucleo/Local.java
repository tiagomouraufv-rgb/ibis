package com.tiago.drcloud.nucleo;

import com.google.zxing.WriterException;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import com.google.zxing.qrcode.encoder.ByteMatrix;
import com.google.zxing.qrcode.encoder.Encoder;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentSkipListMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * As telas do Dr Cloud. É a mesma página no celular e no PC, servida só para o próprio aparelho (127.0.0.1),
 * em um endereço com um segredo sorteado a cada vez que o programa abre: outro programa ou site não consegue entrar.
 */
public final class Local implements AutoCloseable {
    /** O que muda entre o Android e o PC. */
    public interface Casca {
        String sistema();

        String versao();

        /** "usa", "guarda" ou "" (ainda não escolheu). */
        String modo();

        /** Um arquivo da pasta web. */
        InputStream pagina(String nome) throws IOException;

        /** Salva uma cópia aberta na pasta Downloads e diz onde ficou. */
        String salva(String nome, InputStream in) throws IOException;

        /** Abre em outro programa do aparelho. */
        void abreFora(String nome, InputStream in) throws IOException;

        /** Abre em outro programa um arquivo para mudar. Ele fica onde está: cada vez que for salvo, a versão nova sobe. */
        void editaFora(java.io.File f) throws IOException;

        /** Há arquivo aberto em outro programa: continuar vivo para enviar cada vez que for salvo. */
        default void editando(boolean sim) { }

        /** Onde o programa guarda as coisas dele. */
        java.io.File pasta();

        /** Discos externos ligados: {caminho: nome}. null onde não há backup em HD (celular e tablet). */
        default Map<String, String> discos() {
            return null;
        }

        /** Lê um arquivo do HD para conferir. */
        default InputStream leDoDisco(java.io.File f) throws IOException {
            return new java.io.BufferedInputStream(new java.io.FileInputStream(f), 1 << 17);
        }

        /** Traz a janela para a frente: há uma pergunta esperando resposta. */
        default void mostra() { }

        /** null no aparelho que só usa. */
        Servico servico();

        Cliente cliente() throws IOException, GeneralSecurityException;

        /** Pedidos que só o aparelho sabe atender: câmera do QR code, permissões, atualização. null se não conhecer. */
        JSONObject proprio(String acao, JSONObject j) throws Exception;

        /** Há transferência em andamento: não deixar o sistema fechar o programa. */
        void ocupado(boolean sim);
    }

    private static final class Tarefa {
        String nome, erro = "", fim = "", nota = "";
        long feito, total;
        JSONObject dado;
        boolean acabou, para;
    }

    private final Casca casca;
    private final Http http;
    private final String segredo = Util.hex(Util.sorteia(24));
    private final Map<Integer, Tarefa> tarefas = new ConcurrentSkipListMap<>();
    private final AtomicInteger conta = new AtomicInteger(), andando = new AtomicInteger();
    private final ExecutorService equipe = Executors.newFixedThreadPool(2);
    private final AtomicBoolean sincronizando = new AtomicBoolean();
    private final Map<Integer, Tarefa> comparacoes = new java.util.concurrent.ConcurrentHashMap<>();
    private Edicao edicao;
    private Copia copia;
    private volatile Ponte ponte;
    private volatile long ultimaVez, visto = System.currentTimeMillis();

    public Local(Casca casca, int porta) throws IOException {
        this.casca = casca;
        http = new Http(null, porta, this::trata);
    }

    public String endereco() {
        return "http://127.0.0.1:" + http.numero() + "/" + segredo + "/";
    }

    /** Há quanto tempo a tela não pergunta nada. */
    public long paradaHa() {
        return System.currentTimeMillis() - visto;
    }

    public boolean trabalhando() {
        return andando.get() > 0;
    }

    @Override public void close() {
        equipe.shutdownNow();
        http.fecha();
        if (ponte != null) ponte.close();
    }

    /** O que está aberto em outros programas. Chamar ao ligar o app: o que ficou por enviar sobe. */
    public synchronized Edicao edicao() throws IOException, GeneralSecurityException {
        if (edicao == null) {
            edicao = new Edicao(casca.pasta(), casca.cliente());
            if (!edicao.vazia()) casca.editando(true);
        }
        return edicao;
    }

    /** Liga a porta por onde o Glaux e o Paperleaf deste aparelho usam a nuvem. */
    public synchronized Ponte ponte(Cliente.Dono dono, int porta) throws IOException {
        if (ponte == null) ponte = new Ponte(casca, dono, porta);
        return ponte;
    }

    private synchronized Copia copia() throws IOException, GeneralSecurityException {
        if (copia == null) copia = new Copia(casca.cliente(), casca.pasta(), casca::leDoDisco);
        return copia;
    }

    /** O disco escolhido na tela, só se for mesmo um dos discos externos ligados. */
    private java.io.File disco(JSONObject j) throws IOException {
        Map<String, String> d = casca.discos();
        String onde = j.getString("onde");
        if (d == null || !d.containsKey(onde)) throw new Cliente.Aviso("Este HD não está mais ligado.");
        return new java.io.File(onde);
    }

    private static Copia.Passo passo(Tarefa t) {
        return (n, oque) -> {
            t.feito += n;
            if (!oque.isEmpty()) t.nota = oque;
            return !t.para;
        };
    }

    private Http.Resposta trata(Http.Pedido p) throws Exception {
        String host = "127.0.0.1:" + http.numero(), origem = p.cab.get("origin"), base = "/" + segredo + "/";
        if (!host.equals(p.cab.get("host")) || origem != null && !origem.equals("http://" + host)
                || p.caminho.length() < base.length() || !Util.igual(p.caminho.substring(0, base.length()), base)) return Http.Resposta.erro(403, "não");
        visto = System.currentTimeMillis();
        String c = p.caminho.substring(base.length());
        try {
            if (c.startsWith("api/")) return p.metodo.equals("POST") ? Http.Resposta.json(200, acao(c.substring(4), p.json())) : Http.Resposta.erro(405, "não");
            if (c.startsWith("ver/")) return ver(casca.cliente(), p, c.substring(4));
            if (c.equals("enviar")) return enviar(p);
            return pagina(c.isEmpty() ? "index.html" : c);
        } catch (Cliente.Aviso | Ligacao.Recusado e) {
            return Http.Resposta.erro(409, e.getMessage());
        } catch (JSONException e) {
            throw e;
        } catch (IOException e) {
            return Http.Resposta.erro(409, "Não deu certo: " + e.getMessage());
        }
    }

    private Http.Resposta pagina(String nome) throws IOException {
        if (!nome.matches("[a-z0-9-]+(/[a-z0-9-]+)*\\.[a-z0-9]+")) return Http.Resposta.erro(404, "não existe");
        byte[] b;
        try (InputStream in = casca.pagina(nome)) {
            b = Util.tudo(in, 8 << 20);
        } catch (FileNotFoundException e) {
            return Http.Resposta.erro(404, "não existe");
        }
        String m = nome.endsWith(".html") ? "text/html; charset=utf-8" : nome.endsWith(".js") ? "text/javascript; charset=utf-8" : nome.endsWith(".css") ? "text/css; charset=utf-8"
                : nome.endsWith(".woff2") ? "font/woff2" : nome.endsWith(".svg") ? "image/svg+xml" : Util.mime(nome);
        return Http.Resposta.bytes(200, m, b).com("Cache-Control", "no-store")
                .com("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; font-src 'self'; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    }

    // ---------- abrir e enviar ----------

    /** Só tipos que não executam nada. Página da internet guardada na nuvem aparece como texto. */
    private static String mimeSeguro(String nome) {
        String m = Util.mime(nome);
        if (m.startsWith("text/")) return "text/plain; charset=utf-8";
        return m.startsWith("video/") || m.startsWith("audio/") || m.startsWith("image/") || m.equals("application/pdf") ? m : "application/octet-stream";
    }

    /** ver/ID ou ver/ID/versão, com pedido de trecho (Range): é assim que o vídeo toca sem ser baixado. */
    static Http.Resposta ver(Cliente cli, Http.Pedido p, String c) throws IOException {
        String[] a = c.split("/");
        JSONObject f = cli.ve(a[0]);
        String nome = f.getString("nome"), versao = a.length > 1 ? a[1] : "";
        if (!versao.isEmpty()) for (JSONObject v : f.getJSONArray("velhas").objetos()) if (v.getString("arq").equals(versao)) f = v;
        long tam = f.getLong("tam"), de = 0, ate = tam;
        String r = p.cab.get("range");
        boolean trecho = r != null && r.matches("bytes=\\d*-\\d*") && r.length() > 7 && tam > 0;
        if (trecho) {
            String x = r.substring(6, r.indexOf('-')), y = r.substring(r.indexOf('-') + 1);
            if (x.isEmpty()) de = Math.max(0, tam - Long.parseLong(y));
            else {
                de = Long.parseLong(x);
                if (!y.isEmpty()) ate = Math.min(tam, Long.parseLong(y) + 1);
            }
            if (de >= tam || de >= ate) return Http.Resposta.erro(416, "trecho inválido").com("Content-Range", "bytes */" + tam);
        }
        InputStream in = p.metodo.equals("HEAD") ? new ByteArrayInputStream(new byte[0]) : cli.abre(a[0], versao, de, ate);
        Http.Resposta s = Http.Resposta.fluxo(trecho ? 206 : 200, mimeSeguro(nome), in, ate - de).com("Accept-Ranges", "bytes").com("Cache-Control", "no-store").com("Content-Disposition", "inline");
        return trecho ? s.com("Content-Range", "bytes " + de + "-" + (ate - 1) + "/" + tam) : s;
    }

    private void comeca() {
        if (andando.getAndIncrement() == 0) casca.ocupado(true);
    }

    private void termina() {
        if (andando.decrementAndGet() == 0) casca.ocupado(false);
    }

    /** A página manda o arquivo no corpo do pedido; ele é cifrado e segue para o servidor à medida que chega. */
    private Http.Resposta enviar(Http.Pedido p) throws Exception {
        if (!p.metodo.equals("PUT")) return Http.Resposta.erro(405, "não");
        comeca();
        try {
            String id = casca.cliente().envia(p.corpo, p.q.get("nome"), p.q.getOrDefault("pasta", ""), p.tam, null);
            return Http.Resposta.json(200, new JSONObject().put("id", id));
        } finally {
            termina();
        }
    }

    private interface Trabalho {
        String faz(Tarefa t) throws Exception;
    }

    private JSONObject emFundo(String nome, long total, Trabalho w) {
        Tarefa t = new Tarefa();
        t.nome = nome;
        t.total = total;
        int n = conta.incrementAndGet();
        tarefas.put(n, t);
        comeca();
        equipe.execute(() -> {
            try {
                t.fim = w.faz(t);
            } catch (Exception e) {
                t.erro = t.para ? "Cancelado." : String.valueOf(e.getMessage());
            } finally {
                t.acabou = true;
                termina();
            }
        });
        return new JSONObject().put("tarefa", n);
    }

    /** Conta o andamento e deixa parar no meio. */
    private static InputStream contado(InputStream in, Tarefa t) {
        return new java.io.FilterInputStream(in) {
            @Override public int read(byte[] b, int i, int n) throws IOException {
                if (t.para) throw new IOException("cancelado");
                int l = in.read(b, i, n);
                if (l > 0) t.feito += l;
                return l;
            }
        };
    }

    // ---------- ações da tela ----------

    /** Conversa com os servidores no máximo uma vez a cada 8 segundos, sem travar a tela. */
    public void sincroniza(boolean ja) {
        if (!ja && System.currentTimeMillis() - ultimaVez < 8000 || !sincronizando.compareAndSet(false, true)) return;
        ultimaVez = System.currentTimeMillis();
        Thread t = new Thread(() -> {
            try {
                casca.cliente().sincroniza();
            } catch (IOException | GeneralSecurityException | RuntimeException fica) {
                // a próxima volta tenta de novo
            } finally {
                ultimaVez = System.currentTimeMillis();
                sincronizando.set(false);
            }
        }, "sincroniza");
        t.setDaemon(true);
        t.start();
    }

    private JSONObject estado() throws Exception {
        JSONObject r = new JSONObject().put("sistema", casca.sistema()).put("versao", casca.versao()).put("modo", casca.modo());
        if (casca.modo().equals("guarda")) return casca.servico() == null ? r : r.put("servidor", casca.servico().tela());
        if (!casca.modo().equals("usa")) return r;
        Cliente c = casca.cliente();
        r.put("naNuvem", c.naNuvem()).put("expulso", c.expulso());
        if (!c.naNuvem()) return r;
        sincroniza(false);
        List<JSONObject> l = new ArrayList<>();
        for (Map.Entry<Integer, Tarefa> e : tarefas.entrySet()) {
            Tarefa t = e.getValue();
            l.add(new JSONObject().put("n", e.getKey()).put("nome", t.nome).put("feito", t.feito).put("total", t.total).put("acabou", t.acabou).put("erro", t.erro).put("fim", t.fim).put("nota", t.nota));
        }
        if (ponte != null) r.put("pedidos", ponte.pedidos()).put("apps", ponte.apps());
        return r.put("edicoes", edicao().lista()).put("ligados", c.ligados()).put("servidores", c.elenco().servidores().size()).put("revisao", c.revisao()).put("sincronizando", sincronizando.get()).put("alertas", c.alertas()).put("tarefas", l).put("mestraAberta", c.mestraAberta());
    }

    private static JSONObject qr(Convite c) {
        try {
            ByteMatrix m = Encoder.encode(c.qr(), ErrorCorrectionLevel.M).getMatrix();
            List<String> l = new ArrayList<>();
            for (int y = 0; y < m.getHeight(); y++) {
                StringBuilder s = new StringBuilder();
                for (int x = 0; x < m.getWidth(); x++) s.append(m.get(x, y) == 1 ? '1' : '0');
                l.add(s.toString());
            }
            return new JSONObject().put("codigo", c.codigo()).put("qr", l).put("vence", System.currentTimeMillis() + Elenco.VALIDADE);
        } catch (WriterException e) {
            throw new IllegalStateException(e);
        }
    }

    private JSONObject acao(String a, JSONObject j) throws Exception {
        JSONObject ok = new JSONObject();
        if (a.equals("estado")) return estado();
        JSONObject r = casca.proprio(a, j);
        if (r != null) return r;
        Servico s = casca.servico();
        if (a.equals("janela")) return qr(s.abreJanela());
        if (a.equals("fechaJanela")) {
            s.fechaJanela();
            return ok;
        }
        Cliente c = casca.cliente();
        String m = j.optString("mestra"), id = j.optString("id");
        switch (a) {
            case "cria": return ok.put("recuperacao", c.cria(m, j.getString("pareamento")));
            case "entra":
                c.entra(j.getString("codigo"), j.getString("senha"));
                return ok;
            case "recupera": return ok.put("recuperacao", c.recupera(j.getString("codigo"), j.getString("recuperacao"), m, j.getString("pareamento")));
            case "incluiServidor": return ok.put("nome", c.incluiServidor(j.getString("codigo"), m));
            case "convida": return qr(c.convida());
            case "trocaSenhas": return ok.put("recuperacao", c.trocaSenhas(j.getString("atual"), m, j.getString("pareamento")));
            case "trocaPareamento":
                c.trocaPareamento(m, j.getString("pareamento"));
                return ok;
            case "aparelhos": return c.aparelhos();
            case "registro": return c.registro();
            case "desliga":
                c.desliga(id, m);
                return ok;
            case "nomeAparelho":
                c.renomeia(id, j.getString("nome"), m);
                return ok;
            case "enderecoServidor":
                c.enderecoDe(id, j.getString("ip"));
                return ok;
            case "parado":
                c.ajusta("parado", String.valueOf(j.getLong("dias")), m);
                return ok;
            case "leu":
                c.leu(id);
                return ok;
            case "sincroniza":
                return ok.put("ligados", c.sincroniza());
            case "lista": return ok.put("itens", c.lista(j.optString("pasta"), j.optBoolean("lixeira"), j.optString("busca"))).put("caminho", c.caminho(j.optString("pasta"))).put("revisao", c.revisao());
            case "ve": return c.ve(id);
            case "criaPasta": return ok.put("id", c.criaPasta(j.optString("pasta"), j.getString("nome")));
            case "muda":
                c.muda(id, j.has("nome") ? j.getString("nome") : null, j.has("pai") ? j.optString("pai") : null);
                return ok;
            case "lixeira":
                c.lixeira(id, j.optBoolean("poe"));
                return ok;
            case "esvazia": return ok.put("quantos", c.esvazia(m));
            case "guarda": {
                JSONObject f = c.ve(id);
                return emFundo("Guardando " + f.getString("nome"), f.getLong("tam"), t -> {
                    c.guarda(id, feito -> {
                        t.feito = Math.min(feito, t.total);
                        return !t.para;
                    });
                    return "Pronto para abrir sem internet.";
                });
            }
            case "solta":
                c.soltaGuardado(id);
                return ok;
            case "salva": case "abreFora": {
                JSONObject f = c.ve(id);
                String nome = f.getString("nome");
                return emFundo((a.equals("salva") ? "Baixando " : "Abrindo ") + nome, f.getLong("tam"), t -> {
                    try (InputStream in = contado(c.abre(id, null, 0, t.total), t)) {
                        if (a.equals("salva")) return "Salvo em " + casca.salva(nome, in);
                        casca.abreFora(nome, in);
                        return "";
                    }
                });
            }
            case "edita": {
                JSONObject f = c.ve(id);
                if (f.optBoolean("app")) throw new Cliente.Aviso("Estes são os dados de um app seu. Só o próprio app mexe neles.");
                return emFundo("Abrindo " + f.getString("nome"), f.getLong("tam"), t -> {
                    java.io.File x;
                    try (InputStream in = contado(c.abre(id, null, 0, t.total), t)) {
                        x = edicao().comeca(id, in, f);
                    }
                    try {
                        casca.editando(true);
                        casca.editaFora(x);
                    } catch (IOException | RuntimeException e) {
                        edicao().desiste(x);
                        casca.editando(!edicao().vazia());
                        throw e;
                    }
                    return "";
                });
            }
            case "abreEdicao":
                casca.editaFora(edicao().aberto(j.getString("k")));
                return ok;
            case "terminaEdicao":
                edicao().termina(j.getString("k"), j.optBoolean("assim"));
                casca.editando(!edicao().vazia());
                return ok;
            case "espelhaPasta":
                c.espelhaPasta(id, j.optBoolean("sim"));
                return ok;
            case "espelhaTudo":
                c.ajusta("espelho", j.optBoolean("sim") ? "1" : "0", m);
                sincroniza(true);
                return ok;
            case "apagaVelhas":
                c.apagaVelhas(id, m);
                return ok;
            case "respondeApp":
                ponte.responde(id, j.optBoolean("sim"));
                return ok;
            case "desligaApp":
                ponte.desliga(id);
                return ok;
            case "hds": return copia().tela(casca.discos());
            case "cadastraHd":
                copia().cadastra(disco(j), j.getString("nome"), j.optBoolean("cifrado"));
                return ok;
            case "esqueceHd":
                copia().esquece(id);
                return ok;
            case "fazBackup": {
                java.io.File d = disco(j);
                return emFundo("Backup em " + j.optString("nome"), 0, t -> copia().faz(d, passo(t), n -> t.total = n));
            }
            case "confereHd": {
                java.io.File d = disco(j);
                return emFundo("Conferindo " + j.optString("nome"), 0, t -> copia().confere(d, passo(t), n -> t.total = n));
            }
            case "comparaHd": {
                java.io.File d = disco(j);
                JSONObject r2 = emFundo("Comparando " + j.optString("nome"), 0, t -> {
                    t.dado = copia().compara(d, passo(t));
                    return "";
                });
                int n = (int) r2.getLong("tarefa");
                comparacoes.clear();
                if (tarefas.containsKey(n)) comparacoes.put(n, tarefas.get(n));
                return r2;
            }
            case "comparado": {
                Tarefa t = comparacoes.get((int) j.getLong("n"));
                if (t == null) throw new Cliente.Aviso("Compare de novo.");
                return ok.put("acabou", t.acabou).put("erro", t.erro).put("dado", t.dado);
            }
            case "restauraHd": {
                java.io.File d = disco(j);
                java.util.Set<String> quais = new java.util.HashSet<>(j.getJSONArray("quais").textos());
                return emFundo("Restaurando de " + j.optString("nome"), 0, t -> copia().restaura(d, quais, passo(t), n -> t.total = n));
            }
            case "recuperaDoHd": return ok.put("recuperacao", c.recuperaDoHd(Copia.nuvemDe(disco(j)), j.getString("recuperacao"), m, j.getString("pareamento")));
            case "para":
                if (tarefas.containsKey((int) j.getLong("n"))) tarefas.get((int) j.getLong("n")).para = true;
                return ok;
            case "limpaTarefa":
                tarefas.remove((int) j.getLong("n"));
                return ok;
            case "abreLink": {
                String l = j.getString("link").trim();
                if (!l.matches("drcloud:a\\?[0-9a-f]{32}(&t=\\d{1,6})?")) throw new Cliente.Aviso("Este não é um link do Dr Cloud.");
                String x = l.substring(10, 42);
                c.ve(x);
                return ok.put("id", x).put("t", l.length() > 45 ? Long.parseLong(l.substring(45)) : 0);
            }
            case "link": return ok.put("link", Cliente.link(id, j.optLong("t")));
            default: throw new JSONException("ação desconhecida");
        }
    }
}
