package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.RandomAccessFile;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * O que o celular servidor guarda: a lista de aparelhos, as fichas dos arquivos (nome, pasta, tamanho) e os arquivos.
 * Fichas e arquivos chegam cifrados e ficam assim: nada aqui abre sem a chave que só os aparelhos têm.
 */
public final class Deposito {
    private static final int ANTIGAS = 20;
    /** Versão antiga de dados de app só some depois deste prazo: um aparelho roubado não destrói nada na hora. */
    static final long ESPERA = 14 * 86400000L;
    public static final int PEDACO = 64 * Cifra.CHEIO;

    public final File pasta;
    private final File blobs, fEventos, fFichas;
    private Elenco elenco;
    /** Número deste depósito: se ele for refeito, os aparelhos percebem e leem tudo de novo. */
    private String cad;
    private long seq;
    private int linhas;
    private final Map<String, List<JSONObject>> fichas = new LinkedHashMap<>();
    private final Map<String, Long> temBlob = new ConcurrentHashMap<>();
    /** Arquivos gravados por apps (Glaux, Paperleaf), que se regravam sozinhos: {quem, t} de quem pediu para descartar, ou vazio. */
    private final Map<String, JSONObject> deApps = new LinkedHashMap<>();
    private final File fApps;

    public Deposito(File pasta) throws IOException, GeneralSecurityException {
        this.pasta = pasta;
        blobs = new File(pasta, "arquivos");
        fEventos = new File(pasta, "aparelhos.jsonl");
        fFichas = new File(pasta, "fichas.jsonl");
        fApps = new File(pasta, "apps.jsonl");
        if (!blobs.isDirectory() && !blobs.mkdirs()) throw new IOException("Não consegui criar a pasta da nuvem.");
        List<JSONObject> ev = linhas(fEventos);
        if (!ev.isEmpty()) elenco = Elenco.de(ev);
        File fCad = new File(pasta, "numero.txt");
        if (!fCad.isFile()) Util.gravaArquivo(fCad, Util.utf(Util.hex(Util.sorteia(8))));
        cad = new String(Util.leArquivo(fCad), StandardCharsets.UTF_8);
        for (JSONObject f : linhas(fFichas)) poe(f);
        File[] dirs = blobs.listFiles();
        if (dirs != null) for (File d : dirs) {
            File[] l = d.listFiles();
            if (l != null) for (File b : l) if (Util.ehId(b.getName())) temBlob.put(b.getName(), b.length());
        }
        for (JSONObject o : linhas(fApps)) if (temBlob.containsKey(o.optString("id"))) deApps.put(o.getString("id"), o);
    }

    /** Uma linha cortada pela falta de energia é ignorada: o aparelho que a mandou não recebeu o "guardei" e manda de novo. */
    private static List<JSONObject> linhas(File f) throws IOException {
        List<JSONObject> l = new ArrayList<>();
        if (f.isFile()) try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) {
            for (String s; (s = r.readLine()) != null; ) try {
                l.add(new JSONObject(s));
            } catch (JSONException cortada) { }
        }
        return l;
    }

    private static void acrescenta(File f, Collection<JSONObject> l) throws IOException {
        StringBuilder s = new StringBuilder("\n");
        for (JSONObject o : l) s.append(o).append('\n');
        try (FileOutputStream o = new FileOutputStream(f, true)) {
            o.write(Util.utf(s.toString()));
            o.getFD().sync();
        }
    }

    // ---------- aparelhos ----------

    public synchronized Elenco elenco() {
        return elenco;
    }

    /** Este celular passa a servir a esta nuvem. Se a pasta já for de outra, recusa em vez de misturar. */
    public synchronized void adota(Elenco e) throws IOException {
        if (elenco != null && !elenco.nuvem.equals(e.nuvem)) throw new IOException("Este celular já guarda outra nuvem.");
        if (elenco == null) {
            acrescenta(fEventos, e.eventos());
            elenco = e;
        } else eventos(e.eventos());
    }

    public synchronized List<JSONObject> eventos(Collection<JSONObject> l) throws IOException {
        List<JSONObject> novos = elenco.juntaTodos(l);
        if (!novos.isEmpty()) acrescenta(fEventos, novos);
        return novos;
    }

    // ---------- fichas ----------

    /** Ficha: {id, n (número da mudança), por, d (dados cifrados)}. Vale a de número maior; empate, a de "por" maior. */
    static boolean maisNova(JSONObject a, JSONObject b) {
        int k = Long.compare(a.getLong("n"), b.getLong("n"));
        return k > 0 || k == 0 && a.getString("por").compareTo(b.getString("por")) > 0;
    }

    static boolean fichaBoa(JSONObject f) {
        return Util.ehId(f.optString("id")) && f.optLong("n") > 0 && Util.ehSha(f.optString("por")) && f.opt("d") instanceof String && f.optString("d").length() < 1 << 20;
    }

    private void poe(JSONObject f) {
        if (!fichaBoa(f)) return;
        List<JSONObject> l = fichas.computeIfAbsent(f.getString("id"), k -> new ArrayList<>());
        l.add(f);
        l.sort((a, b) -> maisNova(a, b) ? -1 : maisNova(b, a) ? 1 : 0);
        while (l.size() > ANTIGAS) l.remove(l.size() - 1);
        seq = Math.max(seq, f.optLong("s"));
        linhas++;
    }

    public synchronized List<JSONObject> fichas(Collection<JSONObject> chegaram) throws IOException {
        List<JSONObject> novas = new ArrayList<>();
        for (JSONObject x : chegaram) {
            if (!fichaBoa(x)) continue;
            JSONObject f = new JSONObject().put("id", x.getString("id")).put("n", x.getLong("n")).put("por", x.getString("por")).put("d", x.getString("d"));
            boolean tem = false;
            for (JSONObject o : fichas.getOrDefault(f.getString("id"), new ArrayList<>())) tem |= o.getLong("n") == f.getLong("n") && o.getString("por").equals(f.getString("por"));
            if (tem) continue;
            novas.add(f.put("s", ++seq));
            poe(f);
        }
        if (!novas.isEmpty()) {
            acrescenta(fFichas, novas);
            int vivas = 0;
            for (List<JSONObject> l : fichas.values()) vivas += l.size();
            if (linhas > 2000 && linhas > 3 * vivas) enxuga(vivas);
        }
        return novas;
    }

    private void enxuga(int vivas) throws IOException {
        StringBuilder s = new StringBuilder();
        for (List<JSONObject> l : fichas.values()) for (JSONObject f : l) s.append(f).append('\n');
        Util.gravaArquivo(fFichas, Util.utf(s.toString()));
        linhas = vivas;
    }

    /** As fichas atuais que mudaram depois de "desde". */
    public synchronized JSONObject mudancas(String deQuem, long desde) {
        if (!cad.equals(deQuem)) desde = 0;
        List<JSONObject> r = new ArrayList<>();
        for (List<JSONObject> l : fichas.values()) if (l.get(0).optLong("s") > desde) r.add(l.get(0));
        return new JSONObject().put("cad", cad).put("seq", seq).put("fichas", r);
    }

    // ---------- arquivos ----------

    private File blob(String id) {
        return new File(new File(blobs, id.substring(0, 2)), id);
    }

    private File parte(String id) {
        return new File(blob(id).getPath() + ".parte");
    }

    public Map<String, Long> blobs() {
        return new HashMap<>(temBlob);
    }

    public Long tamanho(String id) {
        return temBlob.get(id);
    }

    /** Quanto já chegou de um envio interrompido. */
    public long chegou(String id) {
        Long t = temBlob.get(id);
        return t != null ? t : parte(id).length();
    }

    /** Recebe um pedaço, confere e só então responde. Pedaço repetido ou fora de lugar é recusado. */
    public void pedaco(String id, long pos, byte[] b, int n, String sha) throws IOException {
        if (temBlob.containsKey(id)) throw new IOException("Este arquivo já está completo.");
        MessageDigest d = Util.sha();
        d.update(b, 0, n);
        if (!Util.igual(sha, Util.hex(d.digest()))) throw new IOException("O pedaço chegou com defeito.");
        File f = parte(id);
        f.getParentFile().mkdirs();
        try (RandomAccessFile o = new RandomAccessFile(f, "rw")) {
            if (o.length() < pos) throw new IOException("Falta um pedaço antes deste.");
            o.setLength(pos);
            o.seek(pos);
            o.write(b, 0, n);
            o.getFD().sync();
        }
    }

    /** Relê do armazenamento o que foi gravado e devolve o resumo, para o aparelho comparar com o que mandou. */
    public String termina(String id, long tam, boolean deApp) throws IOException {
        File f = parte(id), pronto = blob(id);
        if (!temBlob.containsKey(id)) {
            if (f.length() != tam) throw new IOException("O arquivo não chegou inteiro.");
        } else f = pronto;
        String r = resumo(f);
        if (f != pronto) {
            if (!f.renameTo(pronto)) throw new IOException("Não consegui guardar o arquivo.");
            temBlob.put(id, tam);
            // a marca só entra na chegada: ninguém transforma depois um arquivo comum em descartável
            if (deApp) marca(new JSONObject().put("id", id));
        }
        return r;
    }

    private void marca(JSONObject o) throws IOException {
        synchronized (deApps) {
            deApps.put(o.getString("id"), o);
            acrescenta(fApps, java.util.Collections.singletonList(o));
        }
    }

    public boolean deApp(String id) {
        synchronized (deApps) {
            return deApps.containsKey(id);
        }
    }

    /** Um aparelho avisa que o app dele não usa mais esta versão. Só vale para arquivos de app, e só depois do prazo. */
    public void descarta(Collection<String> ids, String quem) throws IOException {
        synchronized (deApps) {
            for (String id : ids) if (deApps.containsKey(id) && !deApps.get(id).has("t")) marca(new JSONObject().put("id", id).put("quem", quem).put("t", System.currentTimeMillis()));
        }
    }

    /** Apaga o que passou do prazo. Pedido de aparelho que foi desligado nesse meio-tempo não vale. */
    void cumpreDescartes(long agora) throws IOException {
        synchronized (deApps) {
            StringBuilder s = new StringBuilder();
            for (JSONObject o : new ArrayList<>(deApps.values())) {
                String id = o.getString("id");
                if (o.has("t") && !elenco().ativo(o.getString("quem"))) deApps.put(id, o = new JSONObject().put("id", id));
                if (o.has("t") && agora - o.getLong("t") > ESPERA) {
                    apaga(id);
                    deApps.remove(id);
                } else if (!temBlob.containsKey(id)) deApps.remove(id);
                else s.append(o).append('\n');
            }
            Util.gravaArquivo(fApps, Util.utf(s.toString()));
        }
    }

    /** SHA-256 dos SHA-256 de cada pedaço. */
    static String resumo(File f) throws IOException {
        MessageDigest t = Util.sha();
        byte[] b = new byte[PEDACO];
        try (InputStream in = new FileInputStream(f)) {
            for (int n; (n = Util.enche(in, b, 0, b.length)) > 0; ) {
                MessageDigest d = Util.sha();
                d.update(b, 0, n);
                t.update(d.digest());
            }
        }
        return Util.hex(t.digest());
    }

    public InputStream abre(String id, long de) throws IOException {
        FileInputStream in = new FileInputStream(blob(id));
        in.getChannel().position(de);
        return in;
    }

    public void apaga(String id) throws IOException {
        parte(id).delete();
        if (temBlob.containsKey(id) && blob(id).exists() && !blob(id).delete()) throw new IOException("Não consegui apagar o arquivo.");
        temBlob.remove(id);
    }

    /** Envios que ficaram pela metade há mais de 3 dias. */
    public void faxina() {
        File[] dirs = blobs.listFiles();
        if (dirs != null) for (File d : dirs) {
            File[] l = d.listFiles();
            if (l != null) for (File b : l) if (b.getName().endsWith(".parte") && System.currentTimeMillis() - b.lastModified() > 3 * 86400000L) b.delete();
        }
    }

    public long livre() {
        return pasta.getUsableSpace();
    }

    public long total() {
        return pasta.getTotalSpace();
    }

    public long usado() {
        long t = 0;
        for (long x : temBlob.values()) t += x;
        return t;
    }
}
