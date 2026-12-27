package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.MessageDigest;
import java.security.PrivateKey;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/** Um aparelho que usa a nuvem: abre, envia e baixa arquivos, e cuida da lista de aparelhos. */
public final class Cliente {
    /** O cofre do aparelho (Android Keystore, DPAPI do Windows), que protege a chave da nuvem guardada em disco. */
    public interface Selo {
        byte[] fecha(byte[] claro) throws GeneralSecurityException;

        byte[] abre(byte[] fechado) throws GeneralSecurityException;
    }

    public interface Dono {
        void avisa(String titulo, String texto);
    }

    /** Erro com uma frase pronta para a tela. */
    public static final class Aviso extends IOException {
        public Aviso(String m) {
            super(m);
        }
    }

    private static final long ABERTA = 5 * 60000L;

    private final File pasta, fCofre, fFichas, fDiario, guardados;
    private final Identidade eu;
    private final Selo selo;
    private final Dono dono;
    private final String nome, sistema;
    private final int portaFarol;

    /** A chave da nuvem: abre os arquivos e as fichas. Só existe nos aparelhos, nunca nos servidores. */
    private byte[] chave;
    private Elenco elenco;
    /** ends: onde está cada servidor; cads: até onde li; faltaMandar: fichas por servidor; vistos: avisos já mostrados. */
    private JSONObject dados = new JSONObject();
    private final Map<String, JSONObject> fichas = new HashMap<>();
    private final Map<String, JSONObject> abertas = new HashMap<>();
    private final Map<String, Set<String>> onde = new ConcurrentHashMap<>();
    private final Map<String, JSONObject> estados = new ConcurrentHashMap<>();
    private volatile Map<String, Ligacao> ligados = new HashMap<>();
    private JSONObject vistos = new JSONObject();
    private volatile String expulso = "";
    private PrivateKey mestra;
    private long mestraAte;
    private final Object rede = new Object();
    private final java.util.concurrent.atomic.AtomicLong revisao = new java.util.concurrent.atomic.AtomicLong();

    public Cliente(File pasta, Identidade eu, Selo selo, String nome, String sistema, int portaFarol, Dono dono) throws IOException, GeneralSecurityException {
        this.pasta = pasta;
        this.eu = eu;
        this.selo = selo;
        this.nome = nome;
        this.sistema = sistema;
        this.portaFarol = portaFarol;
        this.dono = dono;
        fCofre = new File(pasta, "cofre.bin");
        fFichas = new File(pasta, "fichas.json");
        fDiario = new File(pasta, "fichas-novas.txt");
        guardados = new File(pasta, "guardados");
        guardados.mkdirs();
        if (!fCofre.isFile()) return;
        JSONObject c = new JSONObject(new String(selo.abre(Util.leArquivo(fCofre)), StandardCharsets.UTF_8));
        chave = Util.deB64(c.getString("chave"));
        elenco = Elenco.de(c.getJSONArray("eventos").objetos());
        dados = c.getJSONObject("dados");
        if (fFichas.isFile()) for (JSONObject f : new JSONArray(new String(Util.leArquivo(fFichas), StandardCharsets.UTF_8)).objetos()) poe(f);
        JSONObject o = dados.optJSONObject("onde");
        if (o != null) for (String k : o.chaves()) onde.put(k, new HashSet<>(o.getJSONArray(k).textos()));
        leDiario();
    }

    private synchronized void grava() throws IOException {
        if (chave == null) return;
        gravouEm = System.currentTimeMillis();
        dados.put("onde", onde);
        try {
            Util.gravaArquivo(fCofre, selo.fecha(Util.utf(new JSONObject().put("chave", Util.b64(chave)).put("eventos", elenco.eventos()).put("dados", dados).toString())));
        } catch (GeneralSecurityException e) {
            throw new IOException("O cofre deste aparelho não respondeu.", e);
        }
    }

    private synchronized void gravaFichas() throws IOException {
        Util.gravaArquivo(fFichas, Util.utf(new JSONArray(fichas.values()).toString()));
        fDiario.delete();
        noDiario = 0;
    }

    private int noDiario;
    private long gravouEm;
    private boolean vaiGravar;

    /**
     * O que mudou neste aparelho vai para o fim de um diário, em vez de regravar a lista toda a cada arquivo.
     * Se o aparelho desligar no meio, o diário é relido ao abrir e as mudanças são mandadas de novo aos servidores.
     */
    private void anotaNoDiario(Collection<String> ids, boolean deApp) throws IOException {
        if (noDiario + ids.size() > 400) {
            gravaFichas();
            grava();
            return;
        }
        StringBuilder s = new StringBuilder();
        for (String id : ids) s.append(fichas.get(id)).append('\n');
        try (java.io.FileOutputStream f = new java.io.FileOutputStream(fDiario, true)) {
            f.write(Util.utf(s.toString()));
            f.getFD().sync();
        }
        noDiario += ids.size();
        // um app grava centenas de arquivos seguidos: o cofre (onde está cada um) vai junto de 3 em 3 segundos
        if (!deApp || System.currentTimeMillis() - gravouEm > 3000) grava();
        else if (!vaiGravar) {
            vaiGravar = true;
            Thread t = new Thread(() -> {
                try {
                    Thread.sleep(3000);
                    synchronized (Cliente.this) {
                        vaiGravar = false;
                        grava();
                    }
                } catch (InterruptedException | IOException fica) { }
            }, "cofre");
            t.setDaemon(true);
            t.start();
        }
    }

    private void leDiario() throws IOException {
        if (!fDiario.isFile()) return;
        Set<String> ids = new HashSet<>();
        for (String l : new String(Util.leArquivo(fDiario), StandardCharsets.UTF_8).split("\n")) try {
            JSONObject f = new JSONObject(l);
            poe(f);
            ids.add(f.getString("id"));
        } catch (JSONException cortada) { }
        for (Elenco.Membro m : elenco.servidores()) marcaPara(m.digital, ids);
        gravaFichas();
        grava();
    }

    private JSONObject parte(String k) {
        synchronized (this) {
            JSONObject o = dados.optJSONObject(k);
            if (o == null) dados.put(k, o = new JSONObject());
            return o;
        }
    }

    public boolean naNuvem() {
        return chave != null;
    }

    public Elenco elenco() {
        return elenco;
    }

    public String digital() {
        return eu.digital;
    }

    /** Preenchido quando este aparelho foi desligado da nuvem por outro. */
    public String expulso() {
        return expulso;
    }

    /** Muda sempre que a lista de arquivos ou os servidores ao alcance mudam: a tela sabe quando reler. */
    public long revisao() {
        return revisao.get();
    }

    public int ligados() {
        return ligados.size();
    }

    private void precisaNuvem() throws Aviso {
        if (chave == null) throw new Aviso("Este aparelho ainda não está em uma nuvem.");
    }

    // ---------- senhas ----------

    private static void confereSenhas(String mestra, String pareamento) throws Aviso {
        if (mestra != null && mestra.length() < 10) throw new Aviso("A senha mestra precisa de pelo menos 10 letras ou números.");
        if (pareamento != null && pareamento.length() < 6) throw new Aviso("A senha de pareamento precisa de pelo menos 6 letras ou números.");
        if (mestra != null && mestra.equals(pareamento)) throw new Aviso("As duas senhas precisam ser diferentes.");
    }

    private static byte[] chaveDaMestra(byte[] daSenha, byte[] nuvem) {
        return Cifra.deriva(Cifra.junta(daSenha, nuvem), "mestra");
    }

    /**
     * O cofre vai para os servidores, mas nada nele abre sem a chave da nuvem ou a chave de recuperação.
     * mestra: chave que assina ordens, fechada pela senha mestra. conv: o que permite convidar sem guardar as senhas.
     */
    private JSONObject cofre(PrivateKey assina, byte[] pM, byte[] salM, byte[] pP, byte[] salP, byte[] recuperacao) {
        byte[] m = assina.getEncoded(), rec = Cifra.deriva(recuperacao, "recupera");
        return new JSONObject().put("salM", Util.b64(salM)).put("salP", Util.b64(salP)).put("mestra", Util.b64(Cifra.fecha(chaveDaMestra(pM, chave), m, "mestra")))
                .put("conv", conv(Cifra.deriva(pP, "convite"), Cifra.deriva(pM, "convite")))
                .put("rec", Util.b64(Cifra.fecha(rec, Util.utf(new JSONObject().put("k", Util.b64(chave)).put("m", Util.b64(m)).toString()), "recupera")));
    }

    private String conv(byte[] p, byte[] m) {
        return Util.b64(Cifra.fecha(Cifra.deriva(chave, "convites"), Util.utf(new JSONObject().put("p", Util.b64(p)).put("m", Util.b64(m)).toString()), "convites"));
    }

    private JSONObject convAberto() throws GeneralSecurityException {
        return new JSONObject(new String(Cifra.abre(Cifra.deriva(chave, "convites"), Util.deB64(elenco.cofre().getString("conv")), "convites"), StandardCharsets.UTF_8));
    }

    /** Chave de recuperação em 56 letras; as últimas conferem a digitação. */
    private static String escreveRecuperacao(byte[] r) {
        return Util.emGrupos(Util.letras(Cifra.junta(r, java.util.Arrays.copyOf(Util.sha().digest(r), 3))));
    }

    private static byte[] leRecuperacao(String s) throws Aviso {
        byte[] b = Util.deLetras(s, 35);
        if (b != null) {
            byte[] r = java.util.Arrays.copyOf(b, 32);
            if (java.util.Arrays.equals(Cifra.junta(r, java.util.Arrays.copyOf(Util.sha().digest(r), 3)), b)) return r;
        }
        throw new Aviso("A chave de recuperação não confere. Veja se alguma letra ficou trocada.");
    }

    /** Abre a chave mestra com a senha; depois ela fica aberta por 5 minutos. Senha vazia usa a que já está aberta. */
    public synchronized PrivateKey mestra(String senha) throws IOException, GeneralSecurityException {
        precisaNuvem();
        if (senha == null || senha.isEmpty()) {
            if (mestra == null || System.currentTimeMillis() > mestraAte) {
                mestra = null;
                throw new Aviso("Digite a senha mestra.");
            }
            return mestra;
        }
        JSONObject c = elenco.cofre();
        try {
            mestra = Identidade.privada(Cifra.abre(chaveDaMestra(Cifra.daSenha(senha, Util.deB64(c.getString("salM"))), chave), Util.deB64(c.getString("mestra")), "mestra"));
        } catch (GeneralSecurityException e) {
            throw new Aviso("Senha mestra errada.");
        }
        mestraAte = System.currentTimeMillis() + ABERTA;
        return mestra;
    }

    public synchronized boolean mestraAberta() {
        return mestra != null && System.currentTimeMillis() < mestraAte;
    }

    public synchronized void esqueceMestra() {
        mestra = null;
    }

    private JSONObject corpo(String tipo) {
        return new JSONObject().put("tipo", tipo).put("nuvem", elenco.nuvem).put("t", System.currentTimeMillis());
    }

    /** Assina com a chave mestra, guarda e conta aos servidores que estiverem ao alcance. */
    private void ordena(JSONObject corpo, PrivateKey m) throws IOException, GeneralSecurityException {
        JSONObject e = Elenco.assina(corpo, m, "mestra");
        if (!elenco.junta(e)) throw new Aviso("Não foi possível registrar a mudança.");
        parte("lidos").put(Util.shaHex(e.getString("c")), true);
        grava();
        sincroniza();
    }

    // ---------- criar, entrar, voltar ----------

    /** Cria a nuvem neste aparelho e devolve a chave de recuperação, que só é mostrada agora. */
    public synchronized String cria(String senhaMestra, String senhaPareamento) throws IOException, GeneralSecurityException {
        if (chave != null) throw new Aviso("Este aparelho já está em uma nuvem.");
        confereSenhas(senhaMestra, senhaPareamento);
        KeyPair m = Identidade.par();
        byte[] rec = Util.sorteia(32), salM = Util.sorteia(16), salP = Util.sorteia(16);
        chave = Util.sorteia(32);
        try {
            JSONObject c = cofre(m.getPrivate(), Cifra.daSenha(senhaMestra, salM), salM, Cifra.daSenha(senhaPareamento, salP), salP, rec);
            elenco = new Elenco(Elenco.assina(new JSONObject().put("tipo", "cria").put("t", System.currentTimeMillis()).put("mestra", Util.b64(m.getPublic().getEncoded())).put("cofre", c), m.getPrivate(), "mestra"));
            elenco.junta(Elenco.assina(euComoAparelho(), m.getPrivate(), "mestra"));
            marcaLidos();
            grava();
        } catch (GeneralSecurityException | IOException | RuntimeException e) {
            chave = null;
            elenco = null;
            throw e;
        }
        mestra = m.getPrivate();
        mestraAte = System.currentTimeMillis() + ABERTA;
        expulso = "";
        return escreveRecuperacao(rec);
    }

    private JSONObject euComoAparelho() throws GeneralSecurityException {
        return corpo("aparelho").put("cert", Util.b64(eu.certificado.getEncoded())).put("nome", nome).put("sistema", sistema);
    }

    private void marcaLidos() {
        for (String id : elenco.ids()) parte("lidos").put(id, true);
    }

    private List<String> lugares(Convite c) {
        return c.enderecos.isEmpty() ? Ligacao.candidatos(portaFarol) : c.enderecos;
    }

    private static Convite leConvite(String codigo) throws Aviso {
        Convite c = Convite.le(codigo);
        if (c == null) throw new Aviso("O código tem 16 letras e números. Confira e digite de novo.");
        return c;
    }

    /** Fala com o celular que mostra o código e confere, dos dois lados, que ninguém está no meio. */
    private Object[] apresenta(Convite c) throws IOException, GeneralSecurityException {
        IOException falha = new Aviso("Não achei o celular servidor. Veja se os dois aparelhos estão no mesmo Wi-Fi.");
        for (String ip : lugares(c)) try {
            Ligacao l = new Ligacao(eu, ip, null);
            try {
                l.pega("/estado"); // só para conhecer o certificado de quem responde
            } catch (Ligacao.Recusado esperado) { }
            String dele = Tls.digital(l.outro);
            JSONObject r = l.manda("/apresenta", new JSONObject().put("id", c.id()).put("prova", Convite.prova(c.segredo, "pede", eu.digital, dele)));
            if (!Util.igual(r.getString("prova"), Convite.prova(c.segredo, "responde", eu.digital, dele))) throw new Aviso("Este celular não provou ser o do código.");
            return new Object[]{l, r, dele};
        } catch (Ligacao.Recusado | Aviso e) {
            falha = e;
        } catch (IOException naoRespondeu) { }
        throw falha;
    }

    /** Inclui um celular servidor, a partir do código que aparece na tela dele. */
    public String incluiServidor(String codigo, String senhaMestra) throws IOException, GeneralSecurityException {
        precisaNuvem();
        PrivateKey m = mestra(senhaMestra);
        Object[] a = apresenta(leConvite(codigo));
        Ligacao l = (Ligacao) a[0];
        JSONObject r = (JSONObject) a[1];
        String dele = (String) a[2];
        if (r.has("eventos") && !Elenco.de(r.getJSONArray("eventos").objetos()).nuvem.equals(elenco.nuvem)) throw new Aviso("Este celular já é servidor de outra nuvem.");
        Elenco.Membro antes = elenco.membro(dele);
        if (antes != null && !antes.ativo()) throw new Aviso("Este celular foi desligado da nuvem. Para voltar, limpe os dados do app nele e tente de novo.");
        if (antes == null) {
            JSONObject e = Elenco.assina(corpo("servidor").put("cert", Util.b64(l.outro.getEncoded())).put("nome", r.getString("nome")).put("sistema", "Android"), m, "mestra");
            if (!elenco.junta(e)) throw new Aviso("Não foi possível incluir este celular.");
            parte("lidos").put(Util.shaHex(e.getString("c")), true);
        }
        l.manda("/adota", new JSONObject().put("eventos", elenco.eventos()).put("enderecos", parte("ends")));
        String[] ep = (l.endereco.contains(":") ? l.endereco : l.endereco + ":" + Farol.PORTA).split(":");
        parte("ends").put(dele, new JSONObject().put("ips", Collections.singletonList(ep[0])).put("p", Long.parseLong(ep[1])));
        // as fichas que já existem também vão para o servidor novo
        synchronized (this) {
            marcaPara(dele, fichas.keySet());
        }
        grava();
        sincroniza();
        return r.getString("nome");
    }

    /** Gera o código para um aparelho novo. Quem já é da nuvem só autoriza; a senha é digitada no aparelho novo. */
    public Convite convida() throws IOException, GeneralSecurityException {
        precisaNuvem();
        sincroniza();
        List<String> ips = new ArrayList<>();
        Convite c = Convite.novo(ips);
        JSONObject conv = convAberto(), chaves = new JSONObject(), caixas = new JSONObject();
        for (String k : new String[]{"p", "m"}) {
            byte[] x = juncao(Util.deB64(conv.getString(k)), c);
            chaves.put(k, Util.b64(Cifra.deriva(x, "prova")));
            caixas.put(k, Util.b64(Cifra.fecha(Cifra.deriva(x, "caixa"), Util.utf(new JSONObject().put("chave", Util.b64(chave)).put("nuvem", elenco.nuvem).toString()), "caixa")));
        }
        JSONObject v = Elenco.assina(corpo("convite").put("id", c.id()), eu.chave, eu.digital);
        JSONObject j = new JSONObject().put("id", c.id()).put("chaves", chaves).put("caixas", caixas).put("convite", v);
        for (int volta = 0; volta < 2 && ips.isEmpty(); volta++) {
            if (volta > 0) sincroniza();
            for (Ligacao l : ligados.values()) try {
                l.manda("/convite", j);
                JSONObject e = parte("ends").optJSONObject(digitalDe(l));
                if (e != null) for (String ip : e.getJSONArray("ips").textos()) ips.add(e.optLong("p") == Farol.PORTA ? ip : ip + ":" + e.optLong("p"));
            } catch (IOException desligado) { }
        }
        if (ips.isEmpty()) throw new Aviso("Nenhum servidor respondeu. Ligue pelo menos um celular servidor.");
        return c;
    }

    private String digitalDe(Ligacao l) {
        for (Map.Entry<String, Ligacao> e : ligados.entrySet()) if (e.getValue() == l) return e.getKey();
        return "";
    }

    private static byte[] juncao(byte[] daSenha, Convite c) {
        return Cifra.deriva(Cifra.junta(daSenha, c.segredo), "convite");
    }

    /** Este aparelho entra na nuvem com o código e a senha de pareamento (ou a mestra). */
    public void entra(String codigo, String senha) throws IOException, GeneralSecurityException {
        if (chave != null) throw new Aviso("Este aparelho já está em uma nuvem.");
        Convite c = leConvite(codigo);
        IOException falha = new Aviso("Não achei a nuvem. Este aparelho precisa estar no mesmo Wi-Fi dos servidores, ou na mesma rede privada (Tailscale ou Meshnet).");
        for (String ip : lugares(c)) try {
            Ligacao l = new Ligacao(eu, ip, null);
            JSONObject s = l.manda("/sal", new JSONObject().put("id", c.id()));
            String dele = Tls.digital(l.outro);
            byte[] xP = juncao(Cifra.deriva(Cifra.daSenha(senha, Util.deB64(s.getString("salP"))), "convite"), c), xM = juncao(Cifra.deriva(Cifra.daSenha(senha, Util.deB64(s.getString("salM"))), "convite"), c);
            JSONObject provas = new JSONObject().put("p", Convite.prova(Cifra.deriva(xP, "prova"), "entra", eu.digital, dele)).put("m", Convite.prova(Cifra.deriva(xM, "prova"), "entra", eu.digital, dele));
            JSONObject r;
            try {
                r = l.manda("/entra", new JSONObject().put("id", c.id()).put("provas", provas).put("cert", Util.b64(eu.certificado.getEncoded())).put("nome", nome).put("sistema", sistema));
            } catch (Ligacao.Recusado senhaErrada) {
                // para aqui: o mesmo servidor pode aparecer em vários endereços, e um erro só gastaria várias tentativas
                throw new Aviso(senhaErrada.getMessage());
            }
            JSONObject caixa = null;
            for (byte[] x : new byte[][]{xP, xM}) try {
                caixa = new JSONObject(new String(Cifra.abre(Cifra.deriva(x, "caixa"), Util.deB64(r.getString("caixa")), "caixa"), StandardCharsets.UTF_8));
            } catch (GeneralSecurityException outraSenha) { }
            if (caixa == null) throw new Aviso("O servidor não provou ser desta nuvem.");
            Elenco e = Elenco.de(r.getJSONArray("eventos").objetos());
            // a caixa só abre com código e senha: o que está nela é confiável, e a lista e o servidor têm de bater com ela
            if (!e.nuvem.equals(caixa.getString("nuvem")) || !e.ativo(dele) || !e.ativo(eu.digital)) throw new Aviso("O servidor não provou ser desta nuvem.");
            comeca(Util.deB64(caixa.getString("chave")), e, r.optJSONObject("enderecos"));
            return;
        } catch (Aviso e) {
            throw e;
        } catch (Ligacao.Recusado e) {
            falha = e;
        } catch (IOException naoRespondeu) { }
        throw falha;
    }

    private void comeca(byte[] k, Elenco e, JSONObject ends) throws IOException {
        synchronized (this) {
            chave = k;
            elenco = e;
            dados = new JSONObject();
            expulso = "";
            guardaEnderecos(ends);
            marcaLidos();
            grava();
        }
        sincroniza();
    }

    /** Volta à nuvem com a chave de recuperação e o código da tela de um servidor. Cria senhas novas. */
    public String recupera(String codigo, String recuperacao, String senhaMestra, String senhaPareamento) throws IOException, GeneralSecurityException {
        if (chave != null) throw new Aviso("Este aparelho já está em uma nuvem.");
        confereSenhas(senhaMestra, senhaPareamento);
        byte[] rec = leRecuperacao(recuperacao);
        Object[] a = apresenta(leConvite(codigo));
        Ligacao l = (Ligacao) a[0];
        JSONObject r = (JSONObject) a[1];
        if (!r.has("eventos")) throw new Aviso("Este celular ainda não guarda nenhuma nuvem.");
        Elenco e = Elenco.de(r.getJSONArray("eventos").objetos());
        JSONObject x = abreRecuperacao(e, rec);
        PrivateKey m = Identidade.privada(Util.deB64(x.getString("m")));
        elenco = e;
        try {
            JSONObject ev = Elenco.assina(euComoAparelho(), m, "mestra");
            l.manda("/volta", new JSONObject().put("evento", ev));
            if (!e.junta(ev) || !e.ativo(eu.digital)) throw new Aviso("Não foi possível voltar com este aparelho.");
        } catch (IOException | RuntimeException erro) {
            elenco = null;
            throw erro;
        }
        String[] ep = (l.endereco.contains(":") ? l.endereco : l.endereco + ":" + Farol.PORTA).split(":");
        comeca(Util.deB64(x.getString("k")), e, new JSONObject().put((String) a[2], new JSONObject().put("ips", Collections.singletonList(ep[0])).put("p", Long.parseLong(ep[1]))));
        return trocaCofre(m, senhaMestra, senhaPareamento);
    }

    private String trocaCofre(PrivateKey m, String senhaMestra, String senhaPareamento) throws IOException, GeneralSecurityException {
        byte[] rec = Util.sorteia(32), salM = Util.sorteia(16), salP = Util.sorteia(16);
        ordena(corpo("cofre").put("cofre", cofre(m, Cifra.daSenha(senhaMestra, salM), salM, Cifra.daSenha(senhaPareamento, salP), salP, rec)), m);
        synchronized (this) {
            mestra = m;
            mestraAte = System.currentTimeMillis() + ABERTA;
        }
        return escreveRecuperacao(rec);
    }

    /** Troca as duas senhas e a chave de recuperação; a antiga deixa de valer. */
    public String trocaSenhas(String atual, String senhaMestra, String senhaPareamento) throws IOException, GeneralSecurityException {
        confereSenhas(senhaMestra, senhaPareamento);
        if (atual == null || atual.isEmpty()) throw new Aviso("Digite a senha mestra atual.");
        return trocaCofre(mestra(atual), senhaMestra, senhaPareamento);
    }

    public void trocaPareamento(String senhaMestra, String nova) throws IOException, GeneralSecurityException {
        PrivateKey m = mestra(senhaMestra);
        confereSenhas(null, nova);
        byte[] sal = Util.sorteia(16);
        byte[] conv = Util.deB64(convAberto().getString("m"));
        JSONObject c = new JSONObject(elenco.cofre().toString());
        if (Util.igual(Util.hex(Cifra.deriva(Cifra.daSenha(nova, Util.deB64(c.getString("salM"))), "convite")), Util.hex(conv))) throw new Aviso("As duas senhas precisam ser diferentes.");
        ordena(corpo("cofre").put("cofre", c.put("salP", Util.b64(sal)).put("conv", conv(Cifra.deriva(Cifra.daSenha(nova, sal), "convite"), conv))), m);
    }

    // ---------- aparelhos ----------

    public void desliga(String digital, String senhaMestra) throws IOException, GeneralSecurityException {
        PrivateKey m = mestra(senhaMestra);
        Elenco.Membro x = elenco.membro(digital);
        if (x == null || !x.ativo()) throw new Aviso("Este aparelho já está desligado.");
        if (digital.equals(eu.digital)) {
            int outros = 0;
            for (Elenco.Membro o : elenco.membros()) if (!o.servidor && o.ativo() && !o.digital.equals(digital)) outros++;
            if (outros == 0) throw new Aviso("Este é o único aparelho da nuvem. Adicione outro antes de desligar este.");
        }
        ordena(corpo("desliga").put("alvo", digital), m);
        if (digital.equals(eu.digital)) sai("Você desligou este aparelho da nuvem.");
    }

    public void renomeia(String digital, String novo, String senhaMestra) throws IOException, GeneralSecurityException {
        String n = novo.replaceAll("\\p{Cntrl}", " ").trim();
        if (n.isEmpty() || n.length() > 60) throw new Aviso("O nome precisa ter de 1 a 60 letras.");
        ordena(corpo("nome").put("alvo", digital).put("nome", n), mestra(senhaMestra));
    }

    public void ajusta(String k, String valor, String senhaMestra) throws IOException, GeneralSecurityException {
        ordena(corpo("ajuste").put("chave", k).put("valor", valor), mestra(senhaMestra));
    }

    /** Apaga deste aparelho a chave da nuvem e tudo o que o app guardou. */
    private synchronized void sai(String motivo) {
        chave = null;
        elenco = null;
        mestra = null;
        dados = new JSONObject();
        fichas.clear();
        abertas.clear();
        onde.clear();
        estados.clear();
        ligados = new HashMap<>();
        fCofre.delete();
        fFichas.delete();
        fDiario.delete();
        File[] l = guardados.listFiles();
        if (l != null) for (File f : l) f.delete();
        expulso = motivo;
        dono.avisa("Aparelho desligado da nuvem", motivo);
    }

    public JSONObject aparelhos() throws Aviso {
        precisaNuvem();
        List<JSONObject> l = Servico.aparelhos(elenco, vistos, eu.digital);
        for (JSONObject o : l) if (o.optBoolean("servidor")) o.put("ligado", ligados.containsKey(o.getString("id"))).put("estado", estados.get(o.getString("id")));
        return new JSONObject().put("espelho", espelho()).put("aparelhos", l).put("parado", elenco.ajuste("parado", "0")).put("mestraAberta", mestraAberta());
    }

    /** Quem trocou dados com a nuvem, somando os servidores: {semana (segunda-feira): {digital: {dias, pedidos, enviou, recebeu}}}. */
    public JSONObject registro() throws Aviso {
        precisaNuvem();
        JSONObject r = new JSONObject();
        List<String> leu = new ArrayList<>();
        for (Map.Entry<String, Ligacao> s : ligados.entrySet()) try {
            JSONObject dias = s.getValue().pega("/registro").getJSONObject("dias");
            leu.add(elenco.membro(s.getKey()).nome);
            for (String d : dias.chaves()) {
                String sem = semana(d);
                if (!r.has(sem)) r.put(sem, new JSONObject());
                JSONObject w = r.getJSONObject(sem), dia = dias.getJSONObject(d);
                for (String q : dia.chaves()) {
                    if (!w.has(q)) w.put(q, new JSONObject().put("dias", new JSONObject()).put("pedidos", 0).put("enviou", 0).put("recebeu", 0));
                    JSONObject x = w.getJSONObject(q);
                    JSONArray v = dia.getJSONArray(q);
                    x.getJSONObject("dias").put(d, true);
                    x.put("pedidos", x.getLong("pedidos") + v.getLong(0)).put("enviou", x.getLong("enviou") + v.getLong(1)).put("recebeu", x.getLong("recebeu") + v.getLong(2));
                }
            }
        } catch (IOException desligado) { }
        return new JSONObject().put("semanas", r).put("servidores", leu);
    }

    static String semana(String dia) {
        java.util.Calendar c = new java.util.GregorianCalendar(Integer.parseInt(dia.substring(0, 4)), Integer.parseInt(dia.substring(5, 7)) - 1, Integer.parseInt(dia.substring(8)));
        c.add(java.util.Calendar.DAY_OF_MONTH, -((c.get(java.util.Calendar.DAY_OF_WEEK) + 5) % 7));
        return new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(c.getTime());
    }

    /** Avisos que ainda não foram vistos neste aparelho. */
    public List<JSONObject> alertas() {
        List<JSONObject> l = new ArrayList<>();
        Elenco e = elenco;
        if (e == null) return l;
        JSONObject lidos = parte("lidos");
        for (JSONObject o : e.eventos()) {
            String id = Util.shaHex(o.getString("c"));
            if (lidos.has(id)) continue;
            JSONObject c = new JSONObject(o.getString("c"));
            // aparelho que já foi desligado não precisa mais de resposta
            if (c.getString("tipo").equals("aparelho") && !e.ativo(digitalDoCert(c))) continue;
            String[] f = Servico.frase(e, c);
            if (f != null) l.add(new JSONObject().put("id", id).put("titulo", f[0]).put("texto", f[1]).put("t", c.optLong("t")).put("tipo", c.getString("tipo"))
                    .put("alvo", c.optString("tipo").equals("aparelho") ? digitalDoCert(c) : null));
        }
        return l;
    }

    private static String digitalDoCert(JSONObject c) {
        return Util.shaHex(Util.deB64(c.getString("cert")));
    }

    public void leu(String id) throws IOException {
        parte("lidos").put(id, true);
        grava();
    }

    // ---------- sincronizar ----------

    /** Endereço de um servidor digitado à mão (o da Rede Mesh ou do Tailscale), para quem já está longe de casa. */
    public void enderecoDe(String digital, String ip) throws IOException {
        precisaNuvem();
        Elenco.Membro m = elenco.membro(digital);
        if (m == null || !m.servidor) throw new Aviso("Este aparelho não é um servidor.");
        String t = ip.trim();
        if (!t.matches("(\\d{1,3}\\.){3}\\d{1,3}")) throw new Aviso("O endereço são quatro números separados por ponto, como 100.94.10.20.");
        java.net.InetAddress a = java.net.InetAddress.getByName(t);
        byte[] b = a.getAddress();
        if (!a.isSiteLocalAddress() && !(b[0] == 100 && (b[1] & 0xc0) == 64)) throw new Aviso("Este não é um endereço da sua rede privada.");
        synchronized (this) {
            JSONObject velho = parte("ends").optJSONObject(digital);
            guardaEnderecos(new JSONObject().put(digital, new JSONObject().put("ips", Collections.singletonList(t)).put("p", velho == null ? Farol.PORTA : velho.getLong("p"))));
            grava();
        }
        sincroniza();
        if (!ligados.containsKey(digital)) throw new Aviso("Guardei o endereço, mas o servidor não respondeu. Confira se a Rede Mesh da NordVPN (ou o Tailscale) está ligada nos dois aparelhos. Se estiver e um deles usa o 5G, troque nele o protocolo do APN de IPv4/IPv6 para IPv4 (Configurações do Android, Conexões, Redes móveis, Pontos de acesso).");
    }

    private void guardaEnderecos(JSONObject o) {
        if (o == null) return;
        JSONObject e = parte("ends");
        for (String k : o.chaves()) {
            JSONObject novo = o.getJSONObject(k), velho = e.optJSONObject(k);
            // junta os endereços novos com os antigos (casa e Tailscale), os mais recentes primeiro, até 8
            Set<String> ips = new java.util.LinkedHashSet<>(novo.getJSONArray("ips").textos());
            if (velho != null && velho.optLong("p") == novo.optLong("p")) ips.addAll(velho.getJSONArray("ips").textos());
            List<String> l = new ArrayList<>(ips);
            if (!l.isEmpty()) e.put(k, new JSONObject().put("ips", l.subList(0, Math.min(8, l.size()))).put("p", novo.getLong("p")));
        }
    }

    /** Fala com todos os servidores: lista de aparelhos, fichas e o que cada um tem. Devolve quantos responderam. */
    public int sincroniza() throws IOException {
        synchronized (rede) {
            if (chave == null) return 0;
            Map<String, Ligacao> vivos = new HashMap<>();
            Set<String> avisados = new HashSet<>();
            for (JSONObject a : alertas()) avisados.add(a.getString("id"));
            Map<String, Ligacao> aindaNao = new HashMap<>();
            for (Elenco.Membro s : elenco.servidores()) try {
                Ligacao l = Ligacao.acha(eu, s.digital, parte("ends").optJSONObject(s.digital), portaFarol);
                if (l == null) continue;
                try {
                    try {
                        conversa(s.digital, l);
                    } catch (Ligacao.Recusado r) {
                        throw r;
                    } catch (IOException conexaoVelha) {
                        // o servidor respondeu agora mesmo: a conexão reaproveitada é que tinha caído
                        conversa(s.digital, l);
                    }
                    vivos.put(s.digital, l);
                } catch (Ligacao.Recusado r) {
                    if (desligaram(r)) return 0;
                    if (r.codigo == 403) aindaNao.put(s.digital, l);
                }
            } catch (GeneralSecurityException | IOException | JSONException caiu) { }
            // aparelho recém-chegado: um servidor o aceitou e está contando isso ao outro agora mesmo
            if (!vivos.isEmpty() && !aindaNao.isEmpty()) try {
                Thread.sleep(1500);
                for (Map.Entry<String, Ligacao> a : aindaNao.entrySet()) {
                    conversa(a.getKey(), a.getValue());
                    vivos.put(a.getKey(), a.getValue());
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            } catch (IOException | JSONException fica) { }
            if (!ligados.keySet().equals(vivos.keySet())) revisao.incrementAndGet();
            ligados = vivos;
            // o que um servidor contou agora pode ser novidade para o que respondeu antes dele
            if (vivos.size() > 1) for (Map.Entry<String, Ligacao> v : vivos.entrySet()) try {
                mandaFichas(v.getKey(), v.getValue());
                trocaEventos(v.getValue());
                onde.put(v.getKey(), nomes(v.getValue().pega("/arquivos").getJSONObject("arquivos")));
            } catch (IOException | JSONException caiu) { }
            grava();
            if (!elenco.ativo(eu.digital)) {
                sai("Este aparelho foi desligado da nuvem.");
                return 0;
            }
            espelha(vivos);
            for (JSONObject a : alertas()) if (!avisados.contains(a.getString("id"))) dono.avisa(a.getString("titulo"), a.getString("texto"));
            avisaSemana(vivos.size());
            return vivos.size();
        }
    }

    private void avisaSemana(int vivos) throws IOException {
        String s = semana(new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date())), antes = dados.optString("semana");
        if (vivos == 0 || s.equals(antes)) return;
        dados.put("semana", s);
        grava();
        if (!antes.isEmpty()) dono.avisa("Registro da semana", "Veja quais aparelhos usaram a sua nuvem na semana passada.");
    }

    /** O servidor diz que fomos desligados: só vale se vier com a prova assinada. */
    private boolean desligaram(Ligacao.Recusado r) {
        JSONArray p = r.resposta.optJSONArray("desligado");
        if (r.codigo != 403 || p == null) return false;
        elenco.juntaTodos(p.objetos());
        if (elenco.ativo(eu.digital)) return false;
        sai("Este aparelho foi desligado da nuvem.");
        return true;
    }

    private void trocaEventos(Ligacao l) throws IOException {
        JSONObject r = l.manda("/eventos", new JSONObject().put("tenho", elenco.ids()).put("enderecos", parte("ends")));
        elenco.juntaTodos(r.getJSONArray("novos").objetos());
        List<JSONObject> faltam = elenco.faltam(r.getJSONArray("tenho").textos());
        if (!faltam.isEmpty()) l.manda("/eventos", new JSONObject().put("tenho", elenco.ids()).put("novos", faltam));
        guardaEnderecos(r.optJSONObject("enderecos"));
        JSONObject v = r.getJSONObject("vistos");
        for (String k : v.chaves()) if (v.optLong(k) > vistos.optLong(k)) vistos.put(k, v.optLong(k));
    }

    private void conversa(String s, Ligacao l) throws IOException {
        trocaEventos(l);
        JSONObject cads = parte("cads"), c = cads.optJSONObject(s);
        JSONObject f = l.pega("/fichas?cad=" + (c == null ? "" : c.getString("cad")) + "&desde=" + (c == null ? 0 : c.getLong("seq")));
        Set<String> mudaram = new HashSet<>();
        synchronized (this) {
            for (JSONObject x : f.getJSONArray("fichas").objetos()) if (poe(x)) mudaram.add(x.getString("id"));
            // servidor refeito do zero: precisa receber tudo de novo
            if (c != null && !c.getString("cad").equals(f.getString("cad"))) marcaPara(s, fichas.keySet());
            for (Elenco.Membro m : elenco.servidores()) if (!m.digital.equals(s)) marcaPara(m.digital, mudaram);
            cads.put(s, new JSONObject().put("cad", f.getString("cad")).put("seq", f.getLong("seq")));
        }
        if (!mudaram.isEmpty()) gravaFichas();
        mandaFichas(s, l);
        onde.put(s, nomes(l.pega("/arquivos").getJSONObject("arquivos")));
        JSONObject ordens = parte("apagar");
        JSONArray o = ordens.optJSONArray(s);
        if (o != null) {
            for (JSONObject x : o.objetos()) l.manda("/apagar", new JSONObject().put("ordem", x));
            ordens.remove(s);
            onde.put(s, nomes(l.pega("/arquivos").getJSONObject("arquivos")));
        }
        JSONArray descartes = parte("descartar").optJSONArray(s);
        if (descartes != null) {
            List<String> ids = descartes.textos();
            try {
                l.manda("/descarta", new JSONObject().put("ids", ids));
            } catch (Ligacao.Recusado servidorAntigo) { }
            synchronized (this) {
                Set<String> resta = new HashSet<>(parte("descartar").getJSONArray(s).textos());
                resta.removeAll(ids);
                if (resta.isEmpty()) parte("descartar").remove(s);
                else parte("descartar").put(s, resta);
            }
        }
        estados.put(s, l.pega("/estado"));
    }

    // ---------- espelho ----------

    private volatile int semEspelho;

    /** Está em uma pasta espelhada (ou a nuvem inteira é), ou é dado de app. */
    private boolean espelhado(JSONObject f) {
        if (f.optBoolean("app") || elenco.ajuste("espelho", "0").equals("1")) return true;
        for (int i = 0; f != null && i < 100; i++) {
            if (f.optBoolean("espelha")) return true;
            f = abertas.get(f.optString("pai"));
        }
        return false;
    }

    /** Servidores ativos que têm este arquivo, ligados ou não. */
    private List<String> donos(String arq) {
        List<String> l = new ArrayList<>();
        for (Elenco.Membro m : elenco.servidores()) if (onde.getOrDefault(m.digital, Collections.emptySet()).contains(arq)) l.add(m.digital);
        return l;
    }

    /** Pede ao servidor que não tem o arquivo que o busque no que tem. A cópia vai direto de um para o outro. */
    private void espelha(Map<String, Ligacao> vivos) {
        Map<String, Map<String, List<String>>> pedidos = new HashMap<>();
        int faltam = 0;
        synchronized (this) {
            for (JSONObject f : abertas.values()) {
                if (f.optBoolean("fim") || f.optBoolean("pasta") || f.optLong("lixo") > 0 || !espelhado(f)) continue;
                List<String> tem = donos(f.getString("arq"));
                if (tem.size() != 1) continue;
                faltam++;
                String para = null;
                for (String s : vivos.keySet()) if (!s.equals(tem.get(0)) && (para == null || livre(s) > livre(para))) para = s;
                if (para != null && vivos.containsKey(tem.get(0))) pedidos.computeIfAbsent(para, x -> new HashMap<>()).computeIfAbsent(tem.get(0), x -> new ArrayList<>()).add(f.getString("arq"));
            }
        }
        semEspelho = faltam;
        for (Map.Entry<String, Map<String, List<String>>> p : pedidos.entrySet()) for (Map.Entry<String, List<String>> o : p.getValue().entrySet()) try {
            vivos.get(p.getKey()).manda("/copia", new JSONObject().put("de", o.getKey()).put("ids", o.getValue().subList(0, Math.min(1000, o.getValue().size()))));
        } catch (IOException | JSONException caiu) { }
    }

    private long livre(String s) {
        JSONObject e = estados.get(s);
        return e == null ? 0 : e.optLong("livre");
    }

    /** Liga ou desliga a segunda cópia de uma pasta. Desligar não apaga a cópia que já existe. */
    public void espelhaPasta(String id, boolean sim) throws IOException {
        JSONObject f = ficha(id);
        if (!f.optBoolean("pasta")) throw new Aviso("Só dá para espelhar pastas.");
        escreve(Collections.singletonMap(id, f.put("espelha", sim)));
        espalha();
        sincroniza();
    }

    /** {tudo, faltam, soEm: {servidor: quantos arquivos só existem nele}}. */
    public JSONObject espelho() throws Aviso {
        precisaNuvem();
        JSONObject so = new JSONObject();
        synchronized (this) {
            for (JSONObject f : abertas.values()) {
                if (f.optBoolean("fim") || f.optBoolean("pasta") || f.optLong("lixo") > 0) continue;
                List<String> tem = donos(f.getString("arq"));
                if (tem.size() == 1) so.put(tem.get(0), so.optLong(tem.get(0)) + 1);
            }
        }
        return new JSONObject().put("tudo", elenco.ajuste("espelho", "0").equals("1")).put("faltam", semEspelho).put("soEm", so);
    }

    private static Set<String> nomes(JSONObject o) {
        Set<String> l = new HashSet<>();
        for (String k : o.chaves()) l.add(k);
        return l;
    }

    private void marcaPara(String s, Collection<String> ids) {
        if (ids.isEmpty()) return;
        JSONArray a = parte("faltaMandar").optJSONArray(s);
        Set<String> l = a == null ? new HashSet<>() : new HashSet<>(a.textos());
        l.addAll(ids);
        parte("faltaMandar").put(s, l);
    }

    private void mandaFichas(String s, Ligacao l) throws IOException {
        JSONArray a = parte("faltaMandar").optJSONArray(s);
        if (a == null) return;
        List<String> ids = a.textos();
        for (int i = 0; i < ids.size(); i += 300) {
            List<JSONObject> f = new ArrayList<>();
            synchronized (this) {
                for (String id : ids.subList(i, Math.min(ids.size(), i + 300))) if (fichas.containsKey(id)) f.add(fichas.get(id));
            }
            l.manda("/fichas", new JSONObject().put("fichas", f));
        }
        synchronized (this) {
            parte("faltaMandar").remove(s);
        }
    }

    // ---------- fichas (nome, pasta e tamanho de cada arquivo) ----------

    /** Guarda a ficha se for mais nova e se abrir com a chave da nuvem. */
    private boolean poe(JSONObject f) {
        if (!Deposito.fichaBoa(f)) return false;
        String id = f.getString("id");
        JSONObject antes = fichas.get(id);
        if (antes != null && !Deposito.maisNova(f, antes)) return false;
        try {
            abertas.put(id, new JSONObject(new String(Cifra.abre(Cifra.deriva(chave, "fichas"), Util.deB64(f.getString("d")), contexto(f)), StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException | IllegalArgumentException | JSONException adulterada) {
            return false;
        }
        revisao.incrementAndGet();
        fichas.put(id, new JSONObject().put("id", id).put("n", f.getLong("n")).put("por", f.getString("por")).put("d", f.getString("d")));
        return true;
    }

    private static String contexto(JSONObject f) {
        return f.getString("id") + " " + f.getLong("n") + " " + f.getString("por");
    }

    private synchronized void escreve(Map<String, JSONObject> mudancas) throws IOException {
        for (Map.Entry<String, JSONObject> e : mudancas.entrySet()) {
            JSONObject antes = fichas.get(e.getKey()), f = new JSONObject().put("id", e.getKey()).put("n", (antes == null ? 0 : antes.getLong("n")) + 1).put("por", eu.digital);
            f.put("d", Util.b64(Cifra.fecha(Cifra.deriva(chave, "fichas"), Util.utf(e.getValue().toString()), contexto(f))));
            if (!poe(f)) throw new IOException("ficha recusada");
        }
        for (Elenco.Membro m : elenco.servidores()) marcaPara(m.digital, mudancas.keySet());
        anotaNoDiario(mudancas.keySet(), mudancas.size() == 1 && mudancas.values().iterator().next().optBoolean("app"));
    }

    private void espalha() {
        for (Map.Entry<String, Ligacao> l : ligados.entrySet()) try {
            mandaFichas(l.getKey(), l.getValue());
        } catch (IOException | JSONException caiu) { }
    }

    private synchronized JSONObject ficha(String id) throws Aviso {
        JSONObject o = abertas.get(id);
        if (o == null || o.optBoolean("fim")) throw new Aviso("Este arquivo não existe mais na nuvem.");
        return new JSONObject(o.toString());
    }

    /** Ficha pronta para a tela: diz também se dá para abrir agora e onde está. */
    public synchronized JSONObject ve(String id) throws Aviso {
        precisaNuvem();
        return tela(id, ficha(id));
    }

    private JSONObject tela(String id, JSONObject f) {
        f.put("id", id);
        f.put("espelhado", espelhado(f));
        if (f.optBoolean("pasta")) return f;
        String b = f.getString("arq");
        List<String> em = new ArrayList<>();
        boolean agora = false;
        for (Elenco.Membro m : elenco.servidores()) if (onde.getOrDefault(m.digital, Collections.emptySet()).contains(b)) {
            em.add(m.nome);
            agora |= ligados.containsKey(m.digital);
        }
        boolean aqui = guardado(b).isFile();
        return f.put("em", em).put("aqui", aqui).put("abre", aqui || agora).put("mime", Util.mime(f.getString("nome")));
    }

    /** Tudo o que está numa pasta ("" é a raiz), na lixeira ou numa busca. */
    public synchronized List<JSONObject> lista(String pasta, boolean lixeira, String busca) throws Aviso {
        precisaNuvem();
        String q = simples(busca);
        List<JSONObject> l = new ArrayList<>();
        for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
            JSONObject f = e.getValue();
            if (f.optBoolean("fim")) continue;
            boolean lixo = f.optLong("lixo") > 0;
            if (lixeira ? !lixo : lixo || (q.isEmpty() ? !f.optString("pai").equals(pasta) : f.optBoolean("app") || !simples(f.getString("nome")).contains(q) || noLixo(f.optString("pai")))) continue;
            l.add(tela(e.getKey(), new JSONObject(f.toString())));
        }
        l.sort((a, b) -> a.optBoolean("app") != b.optBoolean("app") ? a.optBoolean("app") ? 1 : -1 : a.optBoolean("pasta") != b.optBoolean("pasta") ? a.optBoolean("pasta") ? -1 : 1 : simples(a.getString("nome")).compareTo(simples(b.getString("nome"))));
        return l;
    }

    private static String simples(String s) {
        return java.text.Normalizer.normalize(s == null ? "" : s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(java.util.Locale.ROOT).trim();
    }

    private boolean noLixo(String pasta) {
        for (int i = 0; !pasta.isEmpty() && i < 100; i++) {
            JSONObject p = abertas.get(pasta);
            if (p == null || p.optLong("lixo") > 0 || p.optBoolean("fim")) return true;
            pasta = p.optString("pai");
        }
        return false;
    }

    /** Da raiz até a pasta. */
    public synchronized List<JSONObject> caminho(String pasta) {
        List<JSONObject> l = new ArrayList<>();
        for (int i = 0; !pasta.isEmpty() && i < 100; i++) {
            JSONObject p = abertas.get(pasta);
            if (p == null) break;
            l.add(0, new JSONObject().put("id", pasta).put("nome", p.getString("nome")));
            pasta = p.optString("pai");
        }
        return l;
    }

    private synchronized String achaNome(String pai, String nome, boolean pasta) {
        for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
            JSONObject f = e.getValue();
            if (!f.optBoolean("fim") && f.optLong("lixo") == 0 && f.optString("pai").equals(pai) && f.optBoolean("pasta") == pasta && f.getString("nome").equalsIgnoreCase(nome)) return e.getKey();
        }
        return null;
    }

    public String criaPasta(String pai, String nome) throws IOException {
        precisaNuvem();
        if (!pai.isEmpty()) fichaComum(pai);
        String n = Util.nomeSeguro(nome), id = achaNome(pai, n, true);
        if (id != null) return id;
        id = Util.hex(Util.sorteia(16));
        escreve(Collections.singletonMap(id, new JSONObject().put("nome", n).put("pai", pai).put("pasta", true).put("mudou", System.currentTimeMillis())));
        espalha();
        return id;
    }

    private JSONObject fichaComum(String id) throws Aviso {
        JSONObject f = ficha(id);
        if (f.optBoolean("app")) throw new Aviso("Estes são os dados de um app seu. Só o próprio app mexe neles.");
        return f;
    }

    public void muda(String id, String nome, String pai) throws IOException {
        JSONObject f = fichaComum(id);
        if (nome != null) {
            String n = Util.nomeSeguro(nome), outro = achaNome(f.optString("pai"), n, f.optBoolean("pasta"));
            if (outro != null && !outro.equals(id)) throw new Aviso("Já existe um item com este nome nesta pasta.");
            f.put("nome", n);
        }
        if (pai != null) {
            if (!pai.isEmpty()) fichaComum(pai);
            for (JSONObject p : caminho(pai)) if (p.getString("id").equals(id)) throw new Aviso("Uma pasta não pode ir para dentro dela mesma.");
            if (achaNome(pai, f.getString("nome"), f.optBoolean("pasta")) != null) throw new Aviso("Já existe um item com este nome na outra pasta.");
            f.put("pai", pai);
        }
        escreve(Collections.singletonMap(id, f));
        espalha();
    }

    public void lixeira(String id, boolean poe) throws IOException {
        JSONObject f = fichaComum(id);
        f.put("lixo", poe ? System.currentTimeMillis() : 0);
        if (!poe && noLixo(f.optString("pai"))) f.put("pai", "");
        escreve(Collections.singletonMap(id, f));
        espalha();
    }

    /** Apaga de vez o que está na lixeira. Precisa da senha mestra. */
    public int esvazia(String senhaMestra) throws IOException, GeneralSecurityException {
        PrivateKey m = mestra(senhaMestra);
        Map<String, JSONObject> fim = new HashMap<>();
        List<String> blobs = new ArrayList<>();
        synchronized (this) {
            for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
                JSONObject f = e.getValue();
                if (f.optBoolean("fim") || f.optLong("lixo") == 0 && !noLixo(f.optString("pai"))) continue;
                fim.put(e.getKey(), new JSONObject().put("fim", true).put("nome", ""));
                if (f.optBoolean("pasta")) continue;
                blobs.add(f.getString("arq"));
                if (f.optJSONArray("velhas") != null) for (JSONObject v : f.getJSONArray("velhas").objetos()) blobs.add(v.getString("arq"));
            }
        }
        if (fim.isEmpty()) return 0;
        escreve(fim);
        apagaDeVez(blobs, m);
        return fim.size();
    }

    /** Apaga as versões anteriores de um arquivo. Precisa da senha mestra. */
    public void apagaVelhas(String id, String senhaMestra) throws IOException, GeneralSecurityException {
        PrivateKey m = mestra(senhaMestra);
        List<String> blobs = new ArrayList<>();
        JSONObject f = ficha(id);
        if (f.optJSONArray("velhas") != null) for (JSONObject v : f.getJSONArray("velhas").objetos()) if (!v.getString("arq").equals(f.getString("arq"))) blobs.add(v.getString("arq"));
        f.remove("velhas");
        escreve(Collections.singletonMap(id, f));
        apagaDeVez(blobs, m);
    }

    private void apagaDeVez(List<String> blobs, PrivateKey m) throws IOException, GeneralSecurityException {
        for (String b : blobs) guardado(b).delete();
        JSONObject ordem = Elenco.assina(corpo("apagar").put("arquivos", blobs), m, "mestra");
        synchronized (this) {
            for (Elenco.Membro s : elenco.servidores()) {
                JSONArray a = parte("apagar").optJSONArray(s.digital);
                if (a == null) parte("apagar").put(s.digital, a = new JSONArray());
                a.put(ordem);
            }
        }
        grava();
        sincroniza();
    }

    // ---------- enviar ----------

    public interface Andamento {
        /** Devolve false para parar. */
        boolean foi(long feito);
    }

    private String escolheServidor(long tam) throws IOException {
        String melhor = null;
        long livre = -1;
        for (String s : ligados.keySet()) {
            JSONObject e = estados.get(s);
            if (e != null && e.optLong("livre") > livre) {
                livre = e.optLong("livre");
                melhor = s;
            }
        }
        if (melhor == null) throw new Aviso("Nenhum servidor está ao alcance agora.");
        if (tam + (300L << 20) > livre) throw new Aviso("Não há espaço livre para este arquivo nos servidores.");
        return melhor;
    }

    /** Conteúdo que já está em um servidor, à espera da ficha que diz o nome e a pasta. */
    private static final class Enviado {
        final String arq, sha;
        final long tam;

        Enviado(String arq, String sha, long tam) {
            this.arq = arq;
            this.sha = sha;
            this.tam = tam;
        }
    }

    /**
     * Envia um arquivo. Se já houver um com o mesmo nome na pasta, vira uma versão nova dele e a anterior fica guardada.
     */
    public String envia(InputStream in, String nomeDele, String pai, long tamPrevisto, Andamento a) throws IOException {
        if (!pai.isEmpty()) fichaComum(pai);
        return guardaComo(manda(in, tamPrevisto, false, a), Util.nomeSeguro(nomeDele), pai, System.currentTimeMillis());
    }

    private String guardaComo(Enviado e, String nome, String pai, long mudou) throws IOException {
        String id;
        synchronized (this) {
            id = achaNome(pai, nome, false);
            JSONObject f = id == null ? new JSONObject().put("nome", nome).put("pai", pai).put("criado", System.currentTimeMillis()) : ficha(id);
            if (id == null) id = Util.hex(Util.sorteia(16));
            escreve(Collections.singletonMap(id, versaoNova(f, e, mudou)));
        }
        espalha();
        return id;
    }

    private static JSONObject comoVersao(JSONObject f) {
        return new JSONObject().put("arq", f.getString("arq")).put("tam", f.getLong("tam")).put("sha", f.getString("sha")).put("mudou", f.getLong("mudou")).put("por", f.optString("por"));
    }

    private static JSONArray velhas(JSONObject f) {
        JSONArray v = f.optJSONArray("velhas");
        if (v == null) f.put("velhas", v = new JSONArray());
        return v;
    }

    private JSONObject versaoNova(JSONObject f, Enviado e, long mudou) {
        if (f.has("arq")) velhas(f).put(comoVersao(f));
        return f.put("arq", e.arq).put("tam", e.tam).put("sha", e.sha).put("mudou", mudou).put("por", elenco.membro(eu.digital).nome);
    }

    /**
     * Sobe de volta um arquivo editado em outro programa. "base" é a versão que foi aberta: se outro aparelho mudou o
     * arquivo nesse meio-tempo, o editado entra com outro nome, ao lado, e nada se perde. Devolve {id, arq, outro}.
     */
    public JSONObject salvaEdicao(String id, String base, String nomeSeOutro, InputStream in, long tam) throws IOException {
        precisaNuvem();
        Enviado e = manda(in, tam, false, null);
        sincroniza();
        synchronized (this) {
            JSONObject f = abertas.get(id);
            if (f != null && !f.optBoolean("fim") && f.optLong("lixo") == 0 && f.getString("arq").equals(base)) {
                escreve(Collections.singletonMap(id, versaoNova(ficha(id), e, System.currentTimeMillis())));
                espalha();
                return new JSONObject().put("id", id).put("arq", e.arq);
            }
        }
        JSONObject f = abertas.get(id);
        String pai = f == null || noLixo(f.optString("pai")) ? "" : f.optString("pai");
        String outro = guardaComo(e, Util.nomeSeguro(nomeSeOutro), pai, System.currentTimeMillis());
        return new JSONObject().put("id", outro).put("arq", e.arq).put("outro", ficha(outro).getString("nome"));
    }

    /** Traz de um backup. O que está na nuvem nunca é apagado: o mais recente fica como atual e o outro como versão. */
    public void restaura(String pai, String nome, long mudou, String sha, InputStream in, long tam, Andamento a) throws IOException {
        Enviado e = manda(in, tam, false, a);
        if (!Util.igual(sha, e.sha)) throw new Aviso("O arquivo do HD não confere com o que foi guardado nele.");
        synchronized (this) {
            String id = achaNome(pai, nome, false);
            if (id != null) {
                JSONObject f = ficha(id);
                if (f.getString("sha").equals(sha)) f.put("arq", e.arq); // o conteúdo é o mesmo: só faltava a cópia nos servidores
                else if (mudou > f.getLong("mudou")) versaoNova(f, e, mudou);
                else velhas(f).put(new JSONObject().put("arq", e.arq).put("tam", e.tam).put("sha", e.sha).put("mudou", mudou).put("por", "HD"));
                escreve(Collections.singletonMap(id, f));
            } else guardaComo(e, nome, pai, mudou);
        }
        espalha();
    }

    /** Cifra e envia para o servidor com mais espaço. Cada pedaço de 4 MB é conferido por ele e repetido se a conexão cair. */
    /** Se o arquivo do HD for igual a um que está na lixeira, com cópia nos servidores, é só tirá-lo de lá: nada a subir, e os links para ele continuam valendo. */
    boolean tiraDaLixeira(String pai, String nome, String sha) throws IOException {
        synchronized (this) {
            if (achaNome(pai, nome, false) != null) return false;
            String id = null;
            for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
                JSONObject f = e.getValue();
                if (!f.optBoolean("fim") && !f.optBoolean("pasta") && f.optLong("lixo") > 0 && f.optString("pai").equals(pai) && f.getString("nome").equalsIgnoreCase(nome) && f.getString("sha").equals(sha) && !donos(f.getString("arq")).isEmpty()) id = e.getKey();
            }
            if (id == null) return false;
            escreve(Collections.singletonMap(id, ficha(id).put("lixo", 0)));
        }
        espalha();
        return true;
    }

    private Enviado manda(InputStream in, long tamPrevisto, boolean deApp, Andamento a) throws IOException {
        precisaNuvem();
        if (ligados.isEmpty()) sincroniza();
        String s = escolheServidor(Math.max(0, tamPrevisto)), id = Util.hex(Util.sorteia(16));
        byte[] k = Cifra.chaveDoArquivo(chave, id), claro = new byte[Cifra.BLOCO], prox = new byte[Cifra.BLOCO], pedaco = new byte[Deposito.PEDACO];
        MessageDigest dClaro = Util.sha(), dTudo = Util.sha();
        long tam = 0, pos = 0;
        int n = Util.enche(in, claro, 0, claro.length), cheio = 0;
        for (long bloco = 0; ; bloco++) {
            // lê um bloco à frente para saber qual é o último
            int nProx = n < Cifra.BLOCO ? 0 : Util.enche(in, prox, 0, prox.length);
            boolean ultimo = nProx == 0;
            dClaro.update(claro, 0, n);
            tam += n;
            cheio += Cifra.fechaBloco(k, id, bloco, ultimo, claro, 0, n, pedaco, cheio);
            if (ultimo || cheio == pedaco.length) {
                byte[] sha = Util.sha().digest(java.util.Arrays.copyOf(pedaco, cheio));
                mandaPedaco(s, id, pos, pedaco, cheio, Util.hex(sha));
                dTudo.update(sha);
                pos += cheio;
                cheio = 0;
                if (a != null && !a.foi(tam)) throw new Aviso("Envio cancelado.");
            }
            if (ultimo) break;
            byte[] t = claro;
            claro = prox;
            prox = t;
            n = nProx;
        }
        if (tamPrevisto >= 0 && tam != tamPrevisto) throw new Aviso("O arquivo não foi lido até o fim.");
        long total = pos;
        if (!Util.igual(Util.hex(dTudo.digest()), insiste(s, l -> l.termina(id, total, deApp)))) throw new IOException("A cópia no servidor não ficou igual.");
        synchronized (this) {
            onde.computeIfAbsent(s, x -> new HashSet<>()).add(id);
        }
        return new Enviado(id, Util.hex(dClaro.digest()), tam);
    }

    // ---------- dados dos apps (Glaux, Paperleaf) ----------

    private static final String APPS = "Apps";

    /** A pasta de um app, dentro de "Apps". Só o próprio app escreve nela. */
    private synchronized String pastaDoApp(String app, boolean cria) throws IOException {
        String raiz = null;
        for (String nome : new String[]{APPS, app}) {
            String pai = raiz == null ? "" : raiz, id = null;
            for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
                JSONObject f = e.getValue();
                // dois aparelhos podem ter criado a pasta ao mesmo tempo: todos usam a de menor número
                if (f.optBoolean("app") && f.optBoolean("pasta") && !f.optBoolean("fim") && f.optString("pai").equals(pai) && f.getString("nome").equals(nome) && (id == null || e.getKey().compareTo(id) < 0)) id = e.getKey();
            }
            if (id == null) {
                if (!cria) return null;
                // número fixo para cada pasta de app nesta nuvem: criada em dois aparelhos sem rede, continua sendo uma só
                id = Util.hex(java.util.Arrays.copyOf(Cifra.deriva(chave, "app " + pai + "/" + nome), 16));
                escreve(Collections.singletonMap(id, new JSONObject().put("nome", nome).put("pai", pai).put("pasta", true).put("app", true).put("mudou", System.currentTimeMillis())));
            }
            raiz = id;
        }
        return raiz;
    }

    /** {nome: número da ficha}. */
    private synchronized Map<String, String> doApp(String app) throws IOException {
        precisaNuvem();
        Map<String, String> m = new java.util.TreeMap<>();
        String p = pastaDoApp(app, false);
        if (p != null) for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
            JSONObject f = e.getValue();
            if (f.optBoolean("fim") || f.optBoolean("pasta") || !f.optString("pai").equals(p)) continue;
            String antes = m.get(f.getString("nome"));
            if (antes == null || f.getLong("mudou") > abertas.get(antes).getLong("mudou")) m.put(f.getString("nome"), e.getKey());
        }
        return m;
    }

    /** [[nome, hora, tamanho, SHA-256]]. */
    public synchronized JSONArray listaDoApp(String app) throws IOException {
        JSONArray l = new JSONArray();
        for (String id : doApp(app).values()) {
            JSONObject f = abertas.get(id);
            l.put(new JSONArray().put(f.getString("nome")).put(f.getLong("mudou")).put(f.getLong("tam")).put(f.getString("sha")));
        }
        return l;
    }

    public synchronized JSONObject fichaDoApp(String app, String nome) throws IOException {
        String id = doApp(app).get(nome);
        if (id == null) throw new java.io.FileNotFoundException(nome);
        return ficha(id).put("id", id);
    }

    /** Grava ou troca um arquivo do app. A versão anterior sai dos servidores depois de 14 dias. */
    public void gravaDoApp(String app, String nome, InputStream in, long tam) throws IOException {
        precisaNuvem();
        if (!Util.nomeSeguro(nome).equals(nome) || !Util.nomeSeguro(app).equals(app)) throw new Aviso("Este nome de arquivo não é aceito.");
        Enviado e = manda(in, tam, true, null);
        synchronized (this) {
            String p = pastaDoApp(app, true);
            String id = doApp(app).get(nome);
            if (id == null) id = Util.hex(Util.sorteia(16));
            else descarta(ficha(id).getString("arq"));
            escreve(Collections.singletonMap(id, new JSONObject().put("nome", nome).put("pai", p).put("app", true).put("arq", e.arq).put("tam", e.tam).put("sha", e.sha).put("mudou", System.currentTimeMillis()).put("por", elenco.membro(eu.digital).nome)));
        }
        espalha();
    }

    public void apagaDoApp(String app, String nome) throws IOException {
        synchronized (this) {
            String id = doApp(app).get(nome);
            if (id == null) return;
            descarta(ficha(id).getString("arq"));
            escreve(Collections.singletonMap(id, new JSONObject().put("fim", true).put("nome", "").put("app", true)));
        }
        espalha();
    }

    private void descarta(String arq) {
        guardado(arq).delete();
        for (Elenco.Membro m : elenco.servidores()) {
            JSONArray a = parte("descartar").optJSONArray(m.digital);
            if (a == null) parte("descartar").put(m.digital, a = new JSONArray());
            a.put(arq);
        }
    }

    // ---------- backup em HD ----------

    /** Tudo o que existe na nuvem fora da lixeira: {id, caminho, nome, arq, tam, sha, mudou, perdido (nenhum servidor tem)}. */
    public synchronized List<JSONObject> todos() throws Aviso {
        precisaNuvem();
        List<JSONObject> l = new ArrayList<>();
        for (Map.Entry<String, JSONObject> e : abertas.entrySet()) {
            JSONObject f = e.getValue();
            if (f.optBoolean("fim") || f.optBoolean("pasta") || f.optLong("lixo") > 0 || noLixo(f.optString("pai"))) continue;
            StringBuilder c = new StringBuilder();
            for (JSONObject p : caminho(f.optString("pai"))) c.append(p.getString("nome")).append('/');
            l.add(new JSONObject().put("id", e.getKey()).put("caminho", c.append(f.getString("nome")).toString()).put("nome", f.getString("nome")).put("arq", f.getString("arq")).put("tam", f.getLong("tam"))
                    .put("sha", f.getString("sha")).put("mudou", f.getLong("mudou")).put("app", f.optBoolean("app")).put("perdido", donos(f.getString("arq")).isEmpty() && !guardado(f.getString("arq")).isFile()));
        }
        l.sort((a, b) -> a.getString("caminho").compareTo(b.getString("caminho")));
        return l;
    }

    /** O arquivo ainda cifrado, para um HD cifrado. */
    InputStream cru(String id) throws IOException {
        JSONObject f = ficha(id);
        return bruto(f.getString("arq"), 0, Cifra.tamCifrado(f.getLong("tam")));
    }

    /** Lê um arquivo cifrado que está em outro lugar (HD). */
    InputStream decifra(String arq, long tam, InputStream in) throws Aviso {
        precisaNuvem();
        return Cifra.leitor(Cifra.chaveDoArquivo(chave, arq), arq, tam, 0, tam, in);
    }

    byte[] fechaParaHd(byte[] b) throws Aviso {
        precisaNuvem();
        return Cifra.fecha(Cifra.deriva(chave, "hd"), b, "hd");
    }

    byte[] abreDoHd(byte[] b) throws IOException {
        precisaNuvem();
        try {
            return Cifra.abre(Cifra.deriva(chave, "hd"), b, "hd");
        } catch (GeneralSecurityException e) {
            throw new Aviso("Este HD foi cifrado por outra nuvem.");
        }
    }

    /** Perdeu aparelhos e servidores: a nuvem renasce de um HD cifrado, com a chave de recuperação. */
    public String recuperaDoHd(List<JSONObject> eventos, String recuperacao, String senhaMestra, String senhaPareamento) throws IOException, GeneralSecurityException {
        if (chave != null) throw new Aviso("Este aparelho já está em uma nuvem.");
        confereSenhas(senhaMestra, senhaPareamento);
        Elenco e = Elenco.de(eventos);
        JSONObject x = abreRecuperacao(e, leRecuperacao(recuperacao));
        PrivateKey m = Identidade.privada(Util.deB64(x.getString("m")));
        elenco = e;
        try {
            if (!e.junta(Elenco.assina(euComoAparelho(), m, "mestra")) || !e.ativo(eu.digital)) throw new Aviso("Não foi possível voltar com este aparelho.");
        } catch (IOException | RuntimeException erro) {
            elenco = null;
            throw erro;
        }
        comeca(Util.deB64(x.getString("k")), e, null);
        return trocaCofre(m, senhaMestra, senhaPareamento);
    }

    private static JSONObject abreRecuperacao(Elenco e, byte[] rec) throws Aviso {
        try {
            return new JSONObject(new String(Cifra.abre(Cifra.deriva(rec, "recupera"), Util.deB64(e.cofre().getString("rec")), "recupera"), StandardCharsets.UTF_8));
        } catch (GeneralSecurityException outra) {
            throw new Aviso("Esta chave de recuperação não é a desta nuvem, ou foi trocada depois.");
        }
    }

    private interface Pedido<T> {
        T faz(Ligacao l) throws IOException;
    }

    private void mandaPedaco(String s, String id, long pos, byte[] b, int n, String sha) throws IOException {
        insiste(s, l -> {
            l.pedaco(id, pos, b, n, sha);
            return null;
        });
    }

    /** Conexão caiu: procura o servidor de novo e repete, por até uns 3 minutos. Recusa do servidor não se repete. */
    private <T> T insiste(String s, Pedido<T> p) throws IOException {
        Ligacao l = ligados.get(s);
        IOException falha = null;
        for (int i = 0; i < 12; i++) {
            if (l != null) try {
                return p.faz(l);
            } catch (Ligacao.Recusado r) {
                throw r;
            } catch (IOException caiu) {
                falha = caiu;
            }
            try {
                Thread.sleep(Math.min(15000, 500L << i));
                precisaNuvem();
                l = Ligacao.acha(eu, s, parte("ends").optJSONObject(s), portaFarol);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new Aviso("Interrompido.");
            } catch (GeneralSecurityException e) {
                throw new IOException(e);
            }
        }
        throw new IOException("O servidor saiu do ar durante a transferência.", falha);
    }

    // ---------- abrir ----------

    private File guardado(String arq) {
        return new File(guardados, arq);
    }

    /** Abre o trecho [de, ate) já decifrado, da cópia guardada aqui ou direto de um servidor. */
    public InputStream abre(String id, String versao, long de, long ate) throws IOException {
        precisaNuvem();
        JSONObject f = ficha(id);
        if (versao != null && !versao.isEmpty()) {
            JSONObject v = null;
            for (JSONObject x : f.getJSONArray("velhas").objetos()) if (x.getString("arq").equals(versao)) v = x;
            if (v == null) throw new Aviso("Esta versão não existe mais.");
            f = v;
        }
        String b = f.getString("arq");
        long tam = f.getLong("tam");
        if (de < 0 || ate > tam || de > ate) throw new IOException("trecho inválido");
        long deC = de / Cifra.BLOCO * Cifra.CHEIO, ateC = Math.min(Cifra.tamCifrado(tam), (Math.max(ate, 1) - 1) / Cifra.BLOCO * Cifra.CHEIO + Cifra.CHEIO);
        return Cifra.leitor(Cifra.chaveDoArquivo(chave, b), b, tam, de, ate, bruto(b, deC, ateC));
    }

    /** O trecho cifrado, da cópia guardada aqui ou de um servidor que a tenha. */
    private InputStream bruto(String b, long deC, long ateC) throws IOException {
        InputStream in = null;
        IOException falha = null;
        if (guardado(b).isFile()) {
            FileInputStream x = new FileInputStream(guardado(b));
            x.getChannel().position(deC);
            in = x;
        } else {
            for (int volta = 0; volta < 2 && in == null; volta++) {
                for (Map.Entry<String, Ligacao> l : ligados.entrySet()) if (in == null && onde.getOrDefault(l.getKey(), Collections.emptySet()).contains(b)) try {
                    in = l.getValue().trecho(b, deC, ateC);
                } catch (IOException caiu) {
                    falha = caiu;
                }
                if (in == null && volta == 0) sincroniza();
            }
            if (in == null) throw (Aviso) new Aviso("O celular que guarda este arquivo está desligado ou fora da rede.").initCause(falha);
        }
        return in;
    }

    /** Guarda uma cópia (ainda cifrada) neste aparelho, para abrir sem internet. */
    public void guarda(String id, Andamento a) throws IOException {
        JSONObject f = ficha(id);
        String b = f.getString("arq");
        if (guardado(b).isFile()) return;
        long tam = Cifra.tamCifrado(f.getLong("tam"));
        File parte = new File(guardados, b + ".parte");
        for (int i = 0; parte.length() < tam; i++) {
            long tem = parte.length() / Cifra.CHEIO * Cifra.CHEIO;
            Ligacao l = null;
            for (Map.Entry<String, Ligacao> x : ligados.entrySet()) if (onde.getOrDefault(x.getKey(), Collections.emptySet()).contains(b)) l = x.getValue();
            if (l == null && i > 0) throw new Aviso("O celular que guarda este arquivo está desligado ou fora da rede.");
            if (l != null) try (java.io.RandomAccessFile o = new java.io.RandomAccessFile(parte, "rw"); InputStream in = l.trecho(b, tem, tam)) {
                o.setLength(tem);
                o.seek(tem);
                byte[] p = new byte[1 << 16];
                for (int n; (n = in.read(p)) > 0; ) {
                    o.write(p, 0, n);
                    tem += n;
                    if (a != null && !a.foi(tem)) throw new Aviso("Cancelado.");
                }
            } catch (Aviso | Ligacao.Recusado e) {
                throw e;
            } catch (IOException caiu) {
                if (i > 5) throw caiu;
            }
            if (parte.length() < tam) sincroniza();
        }
        // confere abrindo tudo, bloco por bloco
        MessageDigest d = Util.sha();
        try (InputStream in = Cifra.leitor(Cifra.chaveDoArquivo(chave, b), b, f.getLong("tam"), 0, f.getLong("tam"), new java.io.BufferedInputStream(new FileInputStream(parte), 1 << 17))) {
            byte[] p = new byte[1 << 16];
            for (int n; (n = in.read(p)) > 0; ) d.update(p, 0, n);
        } catch (IOException e) {
            parte.delete();
            throw e;
        }
        if (!Util.igual(Util.hex(d.digest()), f.getString("sha")) || !parte.renameTo(guardado(b))) {
            parte.delete();
            throw new IOException("A cópia não ficou igual.");
        }
    }

    public void soltaGuardado(String id) throws IOException {
        guardado(ficha(id).getString("arq")).delete();
    }

    /** Endereço fixo do arquivo, para pôr em uma nota. Só abre em aparelho desta nuvem. */
    public static String link(String id, long segundos) {
        return "drcloud:a?" + id + (segundos > 0 ? "&t=" + segundos : "");
    }
}
