package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/**
 * Arquivos da nuvem abertos para editar em outro programa (Word, Excel, editor de LaTeX...).
 * Fica uma cópia aberta neste aparelho; cada vez que a pessoa salva, a versão nova sobe para a nuvem.
 */
public final class Edicao {
    private static final long QUIETO = 1500;

    private final File pasta, fLista;
    private final Cliente c;
    private final List<JSONObject> l = new ArrayList<>();
    private Thread vigia;
    private boolean fechada;
    /** Cópias que outro app está escrevendo agora: só sobem quando ele fechar. */
    private final java.util.Map<String, Integer> usando = new java.util.HashMap<>();

    /** Cada item: {k, id, base (versão aberta), nome, t, s (hora e tamanho já enviados), sha, salvo, erro, outro}. */
    public Edicao(File pasta, Cliente c) throws IOException {
        this.pasta = new File(pasta, "edicao");
        this.c = c;
        fLista = new File(this.pasta, "lista.json");
        if (fLista.isFile()) try {
            l.addAll(new JSONArray(new String(Util.leArquivo(fLista), StandardCharsets.UTF_8)).objetos());
        } catch (JSONException estragada) { }
        vigia();
    }

    private void grava() throws IOException {
        pasta.mkdirs();
        synchronized (l) {
            Util.gravaArquivo(fLista, Util.utf(new JSONArray(l).toString()));
        }
    }

    private File arquivo(JSONObject o) {
        return new File(new File(pasta, o.getString("k")), o.getString("nome"));
    }

    /** Põe a cópia no lugar e devolve o arquivo para abrir. Se já estiver em edição aqui, é o mesmo. */
    public File comeca(String id, InputStream in, JSONObject f) throws IOException {
        return comeca(id, in, f, false);
    }

    /** "solta": ninguém vai tocar em "Terminei"; ver {@link #usa}. */
    public File comeca(String id, InputStream in, JSONObject f, boolean solta) throws IOException {
        synchronized (l) {
            for (JSONObject o : l) if (o.getString("id").equals(id) && arquivo(o).isFile()) return arquivo(o);
        }
        JSONObject o = new JSONObject().put("k", Util.hex(Util.sorteia(6))).put("id", id).put("base", f.getString("arq")).put("nome", Util.nomeSeguro(f.getString("nome"))).put("sha", f.getString("sha")).put("solta", solta);
        File a = arquivo(o);
        a.getParentFile().mkdirs();
        try (FileOutputStream s = new FileOutputStream(a)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) s.write(b, 0, n);
        } catch (IOException e) {
            apaga(o);
            throw e;
        }
        // hora antiga de propósito: quem salvar logo em seguida, mesmo com o mesmo tamanho, muda a hora do arquivo
        a.setLastModified(System.currentTimeMillis() - 60000);
        synchronized (l) {
            l.add(o.put("t", a.lastModified()).put("s", a.length()));
        }
        grava();
        vigia();
        return a;
    }

    public List<JSONObject> lista() {
        List<JSONObject> r = new ArrayList<>();
        synchronized (l) {
            for (JSONObject o : l) r.add(new JSONObject().put("k", o.getString("k")).put("id", o.getString("id")).put("nome", o.getString("nome")).put("salvo", o.optLong("salvo")).put("erro", o.optString("erro")).put("outro", o.optString("outro")).put("falta", mudou(o)));
        }
        return r;
    }

    public boolean vazia() {
        synchronized (l) {
            return l.isEmpty();
        }
    }

    /** O arquivo aberto, para abrir de novo no outro programa. */
    public File aberto(String k) throws IOException {
        synchronized (l) {
            for (JSONObject o : l) if (o.getString("k").equals(k) && arquivo(o).isFile()) return arquivo(o);
        }
        throw new Cliente.Aviso("Este arquivo não está mais em edição.");
    }

    private boolean mudou(JSONObject o) {
        File a = arquivo(o);
        return a.isFile() && (a.lastModified() != o.getLong("t") || a.length() != o.getLong("s"));
    }

    private synchronized void vigia() {
        synchronized (l) {
            if (l.isEmpty() || vigia != null || fechada) return;
        }
        vigia = new Thread(() -> {
            try {
                while (true) {
                    Thread.sleep(2000);
                    confere();
                    synchronized (Edicao.this) {
                        synchronized (l) {
                            if (l.isEmpty()) {
                                vigia = null;
                                return;
                            }
                        }
                    }
                }
            } catch (InterruptedException fim) { }
        }, "edicao");
        vigia.setDaemon(true);
        vigia.start();
    }

    /** Para de vigiar, como quando o programa fecha. As cópias ficam e sobem na próxima vez. */
    public synchronized void fecha() {
        fechada = true;
        if (vigia != null) vigia.interrupt();
    }

    private boolean emUso(JSONObject o) {
        synchronized (usando) {
            return usando.containsKey(o.getString("k"));
        }
    }

    /**
     * Para quem abre e fecha o arquivo sozinho (o app Arquivos do Android). Ao fechar pela última vez, a versão nova sobe
     * e a cópia sai daqui; sem servidor, ela fica e sobe assim que der. Quem já estava em edição na tela continua.
     */
    public void usa(File a, boolean abriu) {
        String k = a.getParentFile().getName();
        JSONObject o = null;
        synchronized (l) {
            for (JSONObject x : l) if (x.getString("k").equals(k)) o = x;
        }
        if (o == null) return;
        synchronized (usando) {
            int n = usando.getOrDefault(k, 0) + (abriu ? 1 : -1);
            if (n > 0) usando.put(k, n);
            else usando.remove(k);
            if (n > 0) return;
        }
        if (o.optBoolean("solta")) solta(o);
    }

    private void solta(JSONObject o) {
        try {
            termina(o.getString("k"), false);
        } catch (IOException fica) { }
    }

    /** Sobe o que foi salvo desde a última vez. */
    public void confere() {
        if (!c.naNuvem()) {
            // aparelho desligado da nuvem: nada do que era dela fica aberto aqui
            if (!c.expulso().isEmpty()) limpa();
            return;
        }
        List<JSONObject> agora;
        synchronized (l) {
            agora = new ArrayList<>(l);
        }
        for (JSONObject o : agora) if (emUso(o)) continue;
        else if (o.optBoolean("solta") && !mudou(o)) solta(o);
        else if (mudou(o) && System.currentTimeMillis() - arquivo(o).lastModified() > QUIETO && System.currentTimeMillis() > o.optLong("espera")) sobe(o);
    }

    private synchronized boolean sobe(JSONObject o) {
        File a = arquivo(o), copia = new File(a.getParentFile().getPath() + ".enviando");
        try {
            if (!mudou(o)) return true;
            long t = a.lastModified(), s = a.length();
            MessageDigest d = Util.sha();
            // fotografa o arquivo antes de enviar: o outro programa pode salvar de novo no meio
            try (InputStream in = new FileInputStream(a); FileOutputStream out = new FileOutputStream(copia)) {
                byte[] b = new byte[1 << 16];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    d.update(b, 0, n);
                }
            }
            if (a.lastModified() != t || a.length() != s || copia.length() != s) return false;
            String sha = Util.hex(d.digest());
            if (!sha.equals(o.getString("sha"))) {
                String n = o.getString("nome");
                int p = n.lastIndexOf('.');
                String outro = (p < 0 ? n : n.substring(0, p)) + " (editado no " + c.elenco().membro(c.digital()).nome + ", " + new SimpleDateFormat("dd-MM HH'h'mm", Locale.ROOT).format(new Date()) + ")" + (p < 0 ? "" : n.substring(p));
                JSONObject r;
                try (InputStream in = new FileInputStream(copia)) {
                    r = c.salvaEdicao(o.getString("id"), o.getString("base"), outro, in, s);
                }
                synchronized (l) {
                    o.put("id", r.getString("id")).put("base", r.getString("arq")).put("sha", sha).put("salvo", System.currentTimeMillis());
                    if (r.has("outro")) o.put("outro", r.getString("outro"));
                }
            }
            synchronized (l) {
                o.put("t", t).put("s", s).put("erro", "").put("espera", 0);
            }
            grava();
            return true;
        } catch (IOException | RuntimeException e) {
            synchronized (l) {
                o.put("erro", e.getMessage() == null ? "Não consegui enviar ainda." : e.getMessage()).put("espera", System.currentTimeMillis() + 10000);
            }
            return false;
        } finally {
            copia.delete();
        }
    }

    /** Fim da edição: sobe o que faltar e apaga a cópia aberta. "assim": apaga mesmo sem conseguir subir. */
    public void termina(String k, boolean assim) throws IOException {
        JSONObject o = null;
        synchronized (l) {
            for (JSONObject x : l) if (x.getString("k").equals(k)) o = x;
        }
        if (o == null) return;
        if (!assim && !sobe(o)) throw new Cliente.Aviso("A última mudança ainda não subiu para a nuvem. " + o.optString("erro"));
        File a = arquivo(o);
        if (a.exists() && !a.delete()) throw new Cliente.Aviso("Feche o arquivo no outro programa e tente de novo.");
        apaga(o);
        synchronized (l) {
            l.remove(o);
        }
        grava();
    }

    /** O outro programa não abriu: esquece a cópia. */
    public void desiste(File a) throws IOException {
        for (JSONObject o : lista()) if (a.getParentFile().getName().equals(o.getString("k"))) termina(o.getString("k"), true);
    }

    private void apaga(JSONObject o) {
        File d = arquivo(o).getParentFile();
        File[] x = d.listFiles();
        if (x != null) for (File f : x) f.delete();
        d.delete();
    }

    private void limpa() {
        synchronized (l) {
            for (JSONObject o : l) apaga(o);
            l.clear();
        }
        fLista.delete();
    }
}
