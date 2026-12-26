package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** O celular servidor: recebe pedidos dos aparelhos da nuvem e conversa com os outros servidores. */
public final class Servico implements AutoCloseable {
    /** O que o servidor pede ao celular em que roda. */
    public interface Dono {
        void avisa(String titulo, String texto);

        /** Algo mudou na tela do servidor. */
        void mudou();
    }

    private static final int ERROS = 5;

    private final Deposito dep;
    private final Registro reg;
    private final Identidade eu;
    private final String nome;
    private final Dono dono;
    private final Http http;
    private final int portaFarol;
    private Farol farol;
    private final File fVizinhos;
    private final JSONObject vizinhos;
    private final Map<String, Pendente> convites = new ConcurrentHashMap<>();
    private final Map<String, Long> falouCom = new ConcurrentHashMap<>();
    private final JSONObject vistosDosOutros = new JSONObject();
    private final ScheduledExecutorService relogio = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "servidor");
        t.setDaemon(true);
        return t;
    });

    /** Convite de aparelho novo, à espera por até 10 minutos. Fica só na memória. */
    private static final class Pendente {
        JSONObject dados;
        long vence;
        int erros;
    }

    /** Janela aberta na tela deste celular para ele entrar em uma nuvem ou para recuperar o acesso. */
    private static final class Janela {
        Convite convite;
        long vence;
        int erros;
        String quem;
    }

    private volatile Janela janela;
    /** Espelho: arquivos (cifrados) a buscar em outro servidor, e onde estão. Os aparelhos pedem de novo o que faltar. */
    private final Map<String, String> aCopiar = new java.util.LinkedHashMap<>();
    private volatile boolean copiando;
    private final java.util.concurrent.ExecutorService copiador = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "espelho");
        t.setDaemon(true);
        return t;
    });

    public Servico(File pasta, Identidade eu, String nome, int porta, int portaFarol, Dono dono) throws IOException, GeneralSecurityException {
        this.eu = eu;
        this.nome = nome;
        this.dono = dono;
        this.portaFarol = portaFarol;
        dep = new Deposito(pasta);
        reg = new Registro(new File(pasta, "registro.json"));
        fVizinhos = new File(pasta, "enderecos.json");
        JSONObject v = new JSONObject();
        if (fVizinhos.isFile()) try {
            v = new JSONObject(new String(Util.leArquivo(fVizinhos), StandardCharsets.UTF_8));
        } catch (JSONException estragado) { }
        vizinhos = v;
        http = new Http(Tls.servidor(eu), porta, this::trata);
        ligaFarol();
        relogio.scheduleWithFixedDelay(this::tique, 3, 60, TimeUnit.SECONDS);
    }

    private void ligaFarol() {
        try {
            if (farol == null) farol = new Farol(portaFarol, eu.digital, http.numero());
        } catch (java.net.SocketException ocupada) { }
    }

    @Override public void close() {
        relogio.shutdownNow();
        copiador.shutdownNow();
        if (farol != null) farol.fecha();
        http.fecha();
        try {
            reg.grava();
        } catch (IOException ignorado) { }
    }

    public int porta() {
        return http.numero();
    }

    public Elenco elenco() {
        return dep.elenco();
    }

    public Deposito deposito() {
        return dep;
    }

    // ---------- tela do servidor ----------

    /** Mostra o código que apresenta este celular à nuvem (ou, se ele já é dela, que recupera o acesso). */
    public Convite abreJanela() {
        Janela j = new Janela();
        List<String> e = new ArrayList<>();
        for (String ip : Farol.meus()) e.add(porta() == Farol.PORTA ? ip : ip + ":" + porta());
        j.convite = Convite.novo(e);
        j.vence = System.currentTimeMillis() + Elenco.VALIDADE;
        janela = j;
        return j.convite;
    }

    public void fechaJanela() {
        janela = null;
    }

    public JSONObject tela() {
        Elenco e = dep.elenco();
        Janela j = janela;
        JSONObject r = new JSONObject().put("nome", nome).put("livre", dep.livre()).put("total", dep.total()).put("usado", dep.usado()).put("arquivos", dep.blobs().size()).put("copiando", aCopiar())
                .put("enderecos", Farol.meus()).put("naNuvem", e != null && e.ativo(eu.digital));
        if (e != null) r.put("aparelhos", aparelhos(e, vistos(), eu.digital)).put("desligado", e.membro(eu.digital) != null && !e.ativo(eu.digital)).put("avisos", e.avisos());
        if (j != null && j.vence > System.currentTimeMillis()) r.put("codigo", j.convite.codigo()).put("vence", j.vence);
        return r;
    }

    static List<JSONObject> aparelhos(Elenco e, JSONObject vistos, String eu) {
        List<JSONObject> l = new ArrayList<>();
        for (Elenco.Membro m : e.membros())
            l.add(new JSONObject().put("id", m.digital).put("nome", m.nome).put("sistema", m.sistema).put("servidor", m.servidor).put("entrou", m.entrou).put("saiu", m.saiu)
                    .put("saiuPor", m.saiuPor).put("visto", vistos.optLong(m.digital)).put("eu", m.digital.equals(eu)));
        return l;
    }

    // ---------- pedidos ----------

    private Http.Resposta trata(Http.Pedido p) throws Exception {
        String quem = p.digital;
        // quem ainda não é da nuvem só alcança a apresentação, sempre com um código que está valendo
        switch (p.metodo + " " + p.caminho) {
            case "POST /apresenta": return apresenta(quem, p.json());
            case "POST /adota": return adota(quem, p.json());
            case "POST /volta": return volta(quem, p.json());
            case "POST /sal": return sal(p.json());
            case "POST /entra": return entra(quem, p.json());
            default:
        }
        Elenco e = dep.elenco();
        if (e == null || !e.ativo(quem)) {
            Elenco.Membro m = e == null ? null : e.membro(quem);
            if (m == null) return Http.Resposta.erro(403, "Este aparelho não é desta nuvem.");
            // foi desligado: recebe a prova assinada disso e mais nada
            List<JSONObject> prova = new ArrayList<>();
            for (JSONObject o : e.eventos()) if (o.getString("c").contains(quem) && new JSONObject(o.getString("c")).optString("tipo").equals("desliga")) prova.add(o);
            return Http.Resposta.json(403, new JSONObject().put("erro", "Este aparelho foi desligado da nuvem.").put("desligado", prova));
        }
        boolean servidor = e.membro(quem).servidor;
        Http.Resposta r = daNuvem(quem, servidor, p);
        reg.passou(quem, p.tam, r.tam);
        return r;
    }

    private Http.Resposta daNuvem(String quem, boolean servidor, Http.Pedido p) throws Exception {
        if (p.caminho.startsWith("/arquivo/")) {
            String id = p.caminho.substring(9);
            if (!Util.ehId(id)) return Http.Resposta.erro(400, "pedido malformado");
            // outro servidor só lê, para espelhar; o que ele recebe continua cifrado
            if (servidor && !p.metodo.equals("GET")) return Http.Resposta.erro(403, "Só os aparelhos mandam arquivos.");
            return arquivo(p, id);
        }
        switch (p.metodo + " " + p.caminho) {
            case "GET /estado":
                return ok(new JSONObject().put("nome", nome).put("livre", dep.livre()).put("total", dep.total()).put("usado", dep.usado()).put("copiando", aCopiar()).put("enderecos", Farol.meus()));
            case "POST /eventos": return trocaEventos(p.json());
            case "GET /fichas": return ok(dep.mudancas(p.q.get("cad"), Long.parseLong(p.q.getOrDefault("desde", "0"))));
            case "POST /fichas": {
                int n = dep.fichas(p.json().getJSONArray("fichas").objetos()).size();
                return ok(new JSONObject().put("novas", n));
            }
            case "GET /arquivos": return ok(new JSONObject().put("arquivos", dep.blobs()));
            case "GET /registro": return ok(new JSONObject().put("dias", reg.dias()).put("vistos", reg.vistos()));
            case "POST /convite": return servidor ? Http.Resposta.erro(403, "não") : convite(p.json());
            case "POST /apagar": return apagar(p.json());
            case "POST /copia": return servidor ? Http.Resposta.erro(403, "não") : copia(p.json());
            case "POST /descarta":
                if (servidor) return Http.Resposta.erro(403, "não");
                dep.descarta(p.json().getJSONArray("ids").textos(), quem);
                return ok(new JSONObject());
            default: return Http.Resposta.erro(404, "não existe");
        }
    }

    private static Http.Resposta ok(JSONObject o) {
        return Http.Resposta.json(200, o);
    }

    // ---------- apresentação por código ----------

    private synchronized Http.Resposta apresenta(String quem, JSONObject j) {
        Janela w = janela;
        if (w == null || w.vence < System.currentTimeMillis() || !w.convite.id().equals(j.getString("id"))) return Http.Resposta.erro(403, "Este código não vale mais. Peça outro na tela do servidor.");
        if (!Util.igual(Convite.prova(w.convite.segredo, "pede", quem, eu.digital), j.getString("prova"))) {
            if (++w.erros >= ERROS) janela = null;
            return Http.Resposta.erro(403, "O código não confere.");
        }
        w.quem = quem;
        Elenco e = dep.elenco();
        JSONObject r = new JSONObject().put("prova", Convite.prova(w.convite.segredo, "responde", quem, eu.digital)).put("nome", nome);
        if (e != null) r.put("eventos", e.eventos());
        return ok(r);
    }

    private boolean naJanela(String quem) {
        Janela w = janela;
        return w != null && w.vence >= System.currentTimeMillis() && Util.igual(w.quem, quem);
    }

    /** A nuvem inclui este celular como servidor. */
    private synchronized Http.Resposta adota(String quem, JSONObject j) throws IOException, GeneralSecurityException {
        if (!naJanela(quem)) return Http.Resposta.erro(403, "Peça um código novo na tela do servidor.");
        Elenco e = Elenco.de(j.getJSONArray("eventos").objetos());
        if (!e.ativo(quem) || !e.ativo(eu.digital) || !e.membro(eu.digital).servidor) return Http.Resposta.erro(400, "A lista de aparelhos não confere.");
        dep.adota(e);
        guardaVizinhos(j.optJSONObject("enderecos"));
        janela = null;
        novidades(Collections.emptyList());
        return ok(new JSONObject());
    }

    /** Quem perdeu os aparelhos volta com a chave de recuperação, diante do servidor. */
    private synchronized Http.Resposta volta(String quem, JSONObject j) throws IOException {
        if (!naJanela(quem) || dep.elenco() == null) return Http.Resposta.erro(403, "Peça um código novo na tela do servidor.");
        JSONObject ev = j.getJSONObject("evento");
        if (!dep.elenco().daMestra(ev)) return Http.Resposta.erro(403, "A chave de recuperação não confere.");
        List<JSONObject> novos = dep.eventos(Collections.singletonList(ev));
        if (!dep.elenco().ativo(quem)) return Http.Resposta.erro(403, "Não foi possível voltar com este aparelho.");
        janela = null;
        novidades(novos);
        return ok(new JSONObject());
    }

    private Http.Resposta convite(JSONObject j) {
        convites.values().removeIf(x -> x.vence < System.currentTimeMillis());
        if (convites.size() > 20 || !Util.ehId(j.getString("id"))) return Http.Resposta.erro(400, "convite inválido");
        Pendente c = new Pendente();
        c.dados = j;
        c.vence = System.currentTimeMillis() + Elenco.VALIDADE;
        convites.put(j.getString("id"), c);
        return ok(new JSONObject());
    }

    private Pendente pendente(JSONObject j) {
        Pendente c = convites.get(j.getString("id"));
        return c == null || c.vence < System.currentTimeMillis() ? null : c;
    }

    private Http.Resposta sal(JSONObject j) {
        if (pendente(j) == null || dep.elenco() == null) return Http.Resposta.erro(403, "Este código não vale mais. Gere outro.");
        JSONObject c = dep.elenco().cofre();
        return ok(new JSONObject().put("salP", c.getString("salP")).put("salM", c.getString("salM")));
    }

    /** Aparelho novo: precisa provar que conhece o código E a senha, sem mostrar nenhum dos dois. */
    private synchronized Http.Resposta entra(String quem, JSONObject j) throws IOException, GeneralSecurityException {
        Pendente c = pendente(j);
        Elenco e = dep.elenco();
        if (c == null || e == null || !e.ativo(eu.digital)) return Http.Resposta.erro(403, "Este código não vale mais. Gere outro.");
        String qual = null;
        for (String k : new String[]{"p", "m"})
            if (Util.igual(Convite.prova(Util.deB64(c.dados.getJSONObject("chaves").getString(k)), "entra", quem, eu.digital), j.getJSONObject("provas").optString(k))) qual = k;
        if (qual == null) {
            int resta = ERROS - ++c.erros;
            if (resta > 0) return Http.Resposta.erro(403, "Senha errada. " + (resta == 1 ? "Resta 1 tentativa." : "Restam " + resta + " tentativas."));
            convites.remove(j.getString("id"));
            registraAviso("Erraram a senha " + ERROS + " vezes ao tentar adicionar um aparelho. O código foi cancelado.");
            return Http.Resposta.erro(403, "Senha errada " + ERROS + " vezes. O código foi cancelado.");
        }
        String n = j.getString("nome").replaceAll("\\p{Cntrl}", " ").trim();
        JSONObject corpo = new JSONObject().put("tipo", "aparelho").put("nuvem", e.nuvem).put("t", System.currentTimeMillis()).put("cert", j.getString("cert"))
                .put("nome", n.isEmpty() ? "Aparelho" : n.substring(0, Math.min(60, n.length()))).put("sistema", j.optString("sistema")).put("convite", c.dados.getJSONObject("convite"));
        if (!Util.igual(quem, Tls.digital(Identidade.certificado(Util.deB64(corpo.getString("cert")))))) return Http.Resposta.erro(400, "certificado não confere");
        List<JSONObject> novos = dep.eventos(Collections.singletonList(Elenco.assina(corpo, eu.chave, eu.digital)));
        if (!e.ativo(quem)) return Http.Resposta.erro(403, "Não foi possível adicionar. Confira se a data e a hora dos aparelhos estão certas e gere outro código.");
        convites.remove(j.getString("id"));
        novidades(novos);
        return ok(new JSONObject().put("caixa", c.dados.getJSONObject("caixas").getString(qual)).put("eventos", e.eventos()).put("enderecos", enderecos()));
    }

    // ---------- arquivos ----------

    private Http.Resposta arquivo(Http.Pedido p, String id) throws IOException {
        switch (p.metodo) {
            case "GET": {
                Long tam = dep.tamanho(id);
                if (tam == null) return p.q.containsKey("envio") ? ok(new JSONObject().put("chegou", dep.chegou(id))) : Http.Resposta.erro(404, "Este arquivo não está neste servidor.");
                if (p.q.containsKey("envio")) return ok(new JSONObject().put("chegou", tam));
                if (p.q.containsKey("resumo")) return ok(new JSONObject().put("tam", tam).put("resumo", dep.termina(id, tam, false)).put("app", dep.deApp(id)));
                long de = Long.parseLong(p.q.getOrDefault("de", "0")), ate = Math.min(tam, Long.parseLong(p.q.getOrDefault("ate", String.valueOf(tam))));
                if (de < 0 || de > ate) return Http.Resposta.erro(416, "trecho inválido");
                return Http.Resposta.fluxo(200, "application/octet-stream", dep.abre(id, de), ate - de);
            }
            case "PUT": {
                if (p.tam > Deposito.PEDACO) return Http.Resposta.erro(413, "pedaço grande demais");
                if (dep.livre() < p.tam + (200L << 20)) return Http.Resposta.erro(507, "O servidor está sem espaço.");
                byte[] b = new byte[(int) p.tam];
                if (Util.enche(p.corpo, b, 0, b.length) < b.length) throw new IOException("pedaço incompleto");
                dep.pedaco(id, Long.parseLong(p.q.get("pos")), b, b.length, p.q.get("sha"));
                return ok(new JSONObject());
            }
            case "POST": {
                String r = dep.termina(id, Long.parseLong(p.q.get("tam")), p.q.containsKey("app"));
                dono.mudou();
                return ok(new JSONObject().put("resumo", r));
            }
            default: return Http.Resposta.erro(405, "não");
        }
    }

    // ---------- espelho ----------

    private int aCopiar() {
        synchronized (aCopiar) {
            return aCopiar.size();
        }
    }

    /** Um aparelho pede a segunda cópia de arquivos que estão em outro servidor da nuvem. */
    private Http.Resposta copia(JSONObject j) {
        String de = j.getString("de");
        Elenco.Membro m = dep.elenco().membro(de);
        if (m == null || !m.servidor || !m.ativo() || de.equals(eu.digital)) return Http.Resposta.erro(400, "servidor desconhecido");
        synchronized (aCopiar) {
            for (String id : j.getJSONArray("ids").textos()) if (Util.ehId(id) && dep.tamanho(id) == null && aCopiar.size() < 5000) aCopiar.put(id, de);
            if (!aCopiar.isEmpty() && !copiando && !copiador.isShutdown()) {
                copiando = true;
                copiador.execute(this::copiaTudo);
            }
        }
        return ok(new JSONObject());
    }

    private void copiaTudo() {
        Map<String, Ligacao> l = new java.util.HashMap<>();
        while (true) {
            String id, de;
            synchronized (aCopiar) {
                if (aCopiar.isEmpty() || Thread.currentThread().isInterrupted()) {
                    copiando = false;
                    return;
                }
                Map.Entry<String, String> e = aCopiar.entrySet().iterator().next();
                id = e.getKey();
                de = e.getValue();
            }
            try {
                if (!l.containsKey(de)) l.put(de, Ligacao.acha(eu, de, enderecos().optJSONObject(de), portaFarol));
                if (l.get(de) != null) copiaUm(l.get(de), id);
            } catch (IOException | GeneralSecurityException | RuntimeException e) {
                l.remove(de); // o aparelho pede de novo na próxima vez que conversar com este servidor
            }
            synchronized (aCopiar) {
                aCopiar.remove(id);
            }
            dono.mudou();
        }
    }

    private void copiaUm(Ligacao l, String id) throws IOException {
        JSONObject r = l.resumo(id);
        long tam = r.getLong("tam"), tem = dep.tamanho(id) != null ? tam : dep.chegou(id) / Deposito.PEDACO * Deposito.PEDACO;
        if (dep.livre() < tam - tem + (500L << 20)) throw new IOException("sem espaço");
        byte[] b = new byte[Deposito.PEDACO];
        while (tem < tam) {
            int n = (int) Math.min(b.length, tam - tem);
            try (java.io.InputStream in = l.trecho(id, tem, tem + n)) {
                if (Util.enche(in, b, 0, n) < n) throw new IOException("pedaço incompleto");
            }
            java.security.MessageDigest d = Util.sha();
            d.update(b, 0, n);
            dep.pedaco(id, tem, b, n, Util.hex(d.digest()));
            tem += n;
        }
        if (!Util.igual(dep.termina(id, tam, r.optBoolean("app")), r.getString("resumo"))) {
            dep.apaga(id);
            throw new IOException("a cópia não ficou igual");
        }
    }

    /** Apagar de vez exige a assinatura da chave mestra: um aparelho roubado não consegue destruir os arquivos. */
    private Http.Resposta apagar(JSONObject j) throws IOException {
        JSONObject ordem = j.getJSONObject("ordem"), c = new JSONObject(ordem.getString("c"));
        if (!dep.elenco().daMestra(ordem) || !c.getString("tipo").equals("apagar") || !c.getString("nuvem").equals(dep.elenco().nuvem)) return Http.Resposta.erro(403, "Só com a senha mestra.");
        for (String id : c.getJSONArray("arquivos").textos()) if (Util.ehId(id)) dep.apaga(id);
        dono.mudou();
        return ok(new JSONObject());
    }

    // ---------- conversa entre servidores e aparelhos ----------

    private JSONObject vistos() {
        JSONObject v = reg.vistos();
        synchronized (vistosDosOutros) {
            for (String k : vistosDosOutros.chaves()) if (vistosDosOutros.optLong(k) > v.optLong(k)) v.put(k, vistosDosOutros.optLong(k));
        }
        return v;
    }

    private JSONObject enderecos() {
        JSONObject r;
        synchronized (vizinhos) {
            r = new JSONObject(vizinhos.toString());
        }
        return r.put(eu.digital, new JSONObject().put("ips", Farol.meus()).put("p", porta()));
    }

    private void guardaVizinhos(JSONObject o) throws IOException {
        if (o == null) return;
        synchronized (vizinhos) {
            String antes = vizinhos.toString();
            for (String k : o.chaves()) if (Util.ehSha(k) && !k.equals(eu.digital) && dep.elenco().ativo(k)) vizinhos.put(k, o.getJSONObject(k));
            if (!antes.equals(vizinhos.toString())) Util.gravaArquivo(fVizinhos, Util.utf(vizinhos.toString()));
        }
    }

    private Http.Resposta trocaEventos(JSONObject j) throws IOException {
        JSONArray chegaram = j.optJSONArray("novos");
        if (chegaram != null) novidades(dep.eventos(chegaram.objetos()));
        guardaVizinhos(j.optJSONObject("enderecos"));
        return ok(new JSONObject().put("novos", dep.elenco().faltam(j.getJSONArray("tenho").textos())).put("tenho", dep.elenco().ids()).put("enderecos", enderecos()).put("vistos", vistos()));
    }

    /** Frase para o aviso de cada acontecimento que interessa a todo mundo; null se não for o caso. */
    static String[] frase(Elenco e, JSONObject c) {
        String n = c.optString("nome");
        switch (c.optString("tipo")) {
            case "aparelho": return new String[]{"Novo aparelho na sua nuvem", n + " foi adicionado. Se não foi você, desligue-o agora."};
            case "servidor": return new String[]{"Novo servidor na sua nuvem", n + " agora guarda arquivos."};
            case "desliga":
                Elenco.Membro m = e.membro(c.optString("alvo"));
                return new String[]{"Aparelho desligado", (m == null ? "Um aparelho" : m.nome) + " não acessa mais a nuvem."};
            case "aviso": return new String[]{"Aviso de segurança", c.optString("texto")};
            default: return null;
        }
    }

    private void novidades(Collection<JSONObject> novos) {
        Elenco e = dep.elenco();
        for (JSONObject o : novos) {
            JSONObject c = new JSONObject(o.getString("c"));
            if (c.optString("tipo").equals("desliga")) http.derruba(c.optString("alvo"));
            String[] f = frase(e, c);
            if (f != null) dono.avisa(f[0], f[1]);
        }
        dono.mudou();
        if (!novos.isEmpty() && !relogio.isShutdown()) relogio.execute(this::fala);
    }

    private void registraAviso(String texto) throws IOException, GeneralSecurityException {
        Elenco e = dep.elenco();
        novidades(dep.eventos(Collections.singletonList(Elenco.assina(new JSONObject().put("tipo", "aviso").put("nuvem", e.nuvem).put("t", System.currentTimeMillis()).put("texto", texto), eu.chave, eu.digital))));
    }

    private int voltas;

    private void tique() {
        try {
            ligaFarol();
            reg.grava();
            fala();
            if (voltas++ % 60 == 0) {
                dep.faxina();
                if (dep.elenco() != null) dep.cumpreDescartes(System.currentTimeMillis());
                desligaParados(System.currentTimeMillis());
            }
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            // tenta de novo no próximo minuto
        }
    }

    /** Conta as novidades aos outros servidores e pega as deles: lista de aparelhos e fichas. */
    void fala() {
        Elenco e = dep.elenco();
        if (e == null || !e.ativo(eu.digital)) return;
        for (Elenco.Membro m : e.servidores()) if (!m.digital.equals(eu.digital)) try {
            JSONObject onde = enderecos().optJSONObject(m.digital);
            Ligacao l = Ligacao.acha(eu, m.digital, onde, portaFarol);
            if (l == null) continue;
            JSONObject r = l.manda("/eventos", new JSONObject().put("tenho", e.ids()).put("enderecos", enderecos()));
            novidadesDe(l, e, r);
            guardaVizinhos(r.optJSONObject("enderecos"));
            synchronized (vistosDosOutros) {
                JSONObject v = r.getJSONObject("vistos");
                for (String k : v.chaves()) if (v.optLong(k) > vistosDosOutros.optLong(k)) vistosDosOutros.put(k, v.optLong(k));
            }
            String k = "s" + m.digital;
            JSONObject f = l.pega("/fichas?cad=" + cads.optString(k) + "&desde=" + cads.optLong("n" + k));
            dep.fichas(f.getJSONArray("fichas").objetos());
            cads.put(k, f.getString("cad")).put("n" + k, f.getLong("seq"));
            falouCom.put(m.digital, System.currentTimeMillis());
        } catch (IOException | GeneralSecurityException | JSONException x) {
            // servidor desligado ou fora da rede: fica para a próxima volta
        }
    }

    private final JSONObject cads = new JSONObject();

    private void novidadesDe(Ligacao l, Elenco e, JSONObject r) throws IOException {
        List<JSONObject> novos = dep.eventos(r.getJSONArray("novos").objetos()), faltam = e.faltam(r.getJSONArray("tenho").textos());
        if (!faltam.isEmpty()) l.manda("/eventos", new JSONObject().put("tenho", e.ids()).put("novos", faltam));
        novidades(novos);
    }

    /** Opção "desligar sozinho quem ficar N dias parado". Só age se conversou com todos os servidores no último dia. */
    void desligaParados(long agora) throws IOException, GeneralSecurityException {
        Elenco e = dep.elenco();
        if (e == null || !e.ativo(eu.digital)) return;
        long dias = Long.parseLong(e.ajuste("parado", "0"));
        if (dias <= 0) return;
        for (Elenco.Membro m : e.servidores()) if (!m.digital.equals(eu.digital) && agora - falouCom.getOrDefault(m.digital, 0L) > 86400000L) return;
        JSONObject v = vistos();
        List<JSONObject> l = new ArrayList<>();
        for (Elenco.Membro m : e.membros()) if (!m.servidor && m.ativo() && agora - Math.max(m.entrou, v.optLong(m.digital)) > dias * 86400000L)
            l.add(Elenco.assina(new JSONObject().put("tipo", "desliga").put("nuvem", e.nuvem).put("t", agora).put("alvo", m.digital), eu.chave, eu.digital));
        novidades(dep.eventos(l));
    }
}
