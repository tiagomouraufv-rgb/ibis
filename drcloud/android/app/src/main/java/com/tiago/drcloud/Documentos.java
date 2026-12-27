package com.tiago.drcloud;

import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.ParcelFileDescriptor;
import android.os.ProxyFileDescriptorCallback;
import android.os.storage.StorageManager;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.DocumentsContract.Root;
import android.provider.DocumentsProvider;
import android.system.ErrnoException;
import android.system.OsConstants;
import android.util.Log;

import com.tiago.drcloud.json.JSONObject;
import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Edicao;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * A nuvem dentro do app Arquivos do Android e do "Abrir" e "Salvar em" dos outros apps. Cada app só recebe o arquivo ou
 * a pasta que a pessoa escolher no seletor do sistema. Os dados do Glaux e do Paperleaf não aparecem aqui.
 */
public final class Documentos extends DocumentsProvider {
    static final String QUEM = "com.tiago.drcloud.documentos", RAIZ = "drcloud";
    private static final String[] COLUNAS_RAIZ = {Root.COLUMN_ROOT_ID, Root.COLUMN_FLAGS, Root.COLUMN_ICON, Root.COLUMN_TITLE, Root.COLUMN_SUMMARY, Root.COLUMN_DOCUMENT_ID, Root.COLUMN_MIME_TYPES};
    private static final String[] COLUNAS = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_MIME_TYPE, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_FLAGS, Document.COLUMN_SIZE};

    private final AtomicBoolean olhando = new AtomicBoolean();
    private volatile long olhou;
    private Handler leitores;

    @Override public boolean onCreate() {
        return true;
    }

    // ---------- ligado, desligado e em dia ----------

    static void avisaRaiz(Context c) {
        c.getContentResolver().notifyChange(DocumentsContract.buildRootsUri(QUEM), null);
    }

    private static Uri pastaUri(String pai) {
        return DocumentsContract.buildChildDocumentsUri(QUEM, pai.isEmpty() ? RAIZ : pai);
    }

    private void mudou(String pai) {
        getContext().getContentResolver().notifyChange(pastaUri(pai), null);
    }

    /** null se este aparelho não usa a nuvem ou se a pessoa desligou esta parte em Ajustes. */
    private Cliente nuvem() {
        Central ce = Central.de(getContext());
        try {
            return ce.noArquivos() && ce.modo().equals("usa") && ce.cliente().naNuvem() ? ce.cliente() : null;
        } catch (Exception e) {
            Log.w(Central.TAG, "documentos", e);
            return null;
        }
    }

    private Cliente precisa() throws FileNotFoundException {
        Cliente c = nuvem();
        if (c == null) throw new FileNotFoundException("O Dr Cloud não está ligado no app Arquivos.");
        return c;
    }

    private static FileNotFoundException falha(Exception e) {
        FileNotFoundException f = new FileNotFoundException(e.getMessage() == null ? "O Dr Cloud não conseguiu." : e.getMessage());
        f.initCause(e);
        return f;
    }

    /** Pergunta aos servidores se há novidade, sem fazer a lista esperar; se houver, a lista se refaz. */
    private void olha(Cliente c, String pai) {
        if (System.currentTimeMillis() - olhou < 10000 || !olhando.compareAndSet(false, true)) return;
        Central.EQUIPE.execute(() -> {
            try {
                long antes = c.revisao();
                c.sincroniza();
                olhou = System.currentTimeMillis();
                if (c.revisao() != antes) mudou(pai);
            } catch (Exception e) {
                Log.w(Central.TAG, "documentos", e);
            } finally {
                olhando.set(false);
            }
        });
    }

    // ---------- listas ----------

    @Override public Cursor queryRoots(String[] p) {
        MatrixCursor m = new MatrixCursor(p == null ? COLUNAS_RAIZ : p);
        if (nuvem() != null) m.newRow().add(Root.COLUMN_ROOT_ID, RAIZ).add(Root.COLUMN_DOCUMENT_ID, RAIZ).add(Root.COLUMN_TITLE, "Dr Cloud").add(Root.COLUMN_SUMMARY, "Sua nuvem").add(Root.COLUMN_ICON, R.mipmap.ic_app).add(Root.COLUMN_MIME_TYPES, "*/*")
                .add(Root.COLUMN_FLAGS, Root.FLAG_SUPPORTS_CREATE | Root.FLAG_SUPPORTS_SEARCH | Root.FLAG_SUPPORTS_IS_CHILD);
        m.setNotificationUri(getContext().getContentResolver(), DocumentsContract.buildRootsUri(QUEM));
        return m;
    }

    private static String pasta(String doc) {
        return doc.equals(RAIZ) ? "" : doc;
    }

    /** A ficha, só se for um arquivo comum e fora da lixeira. */
    private static JSONObject ficha(Cliente c, String doc) throws FileNotFoundException {
        try {
            JSONObject f = c.ve(doc);
            if (f.optBoolean("app") || f.optLong("lixo") > 0) throw new FileNotFoundException(doc);
            return f;
        } catch (IOException e) {
            throw falha(e);
        }
    }

    private static void linha(MatrixCursor m, JSONObject f) {
        boolean pasta = f.optBoolean("pasta");
        MatrixCursor.RowBuilder r = m.newRow().add(Document.COLUMN_DOCUMENT_ID, f.getString("id")).add(Document.COLUMN_DISPLAY_NAME, f.getString("nome")).add(Document.COLUMN_MIME_TYPE, pasta ? Document.MIME_TYPE_DIR : Central.tipo(f.getString("nome")))
                .add(Document.COLUMN_FLAGS, Document.FLAG_SUPPORTS_DELETE | Document.FLAG_SUPPORTS_RENAME | Document.FLAG_SUPPORTS_MOVE | (pasta ? Document.FLAG_DIR_SUPPORTS_CREATE : Document.FLAG_SUPPORTS_WRITE));
        if (!pasta) r.add(Document.COLUMN_SIZE, f.getLong("tam")).add(Document.COLUMN_LAST_MODIFIED, f.getLong("mudou"));
    }

    @Override public Cursor queryDocument(String doc, String[] p) throws FileNotFoundException {
        Cliente c = precisa();
        MatrixCursor m = new MatrixCursor(p == null ? COLUNAS : p);
        if (doc.equals(RAIZ)) m.newRow().add(Document.COLUMN_DOCUMENT_ID, RAIZ).add(Document.COLUMN_DISPLAY_NAME, "Dr Cloud").add(Document.COLUMN_MIME_TYPE, Document.MIME_TYPE_DIR).add(Document.COLUMN_FLAGS, Document.FLAG_DIR_SUPPORTS_CREATE);
        else linha(m, ficha(c, doc));
        return m;
    }

    @Override public Cursor queryChildDocuments(String pai, String[] p, String ordem) throws FileNotFoundException {
        Cliente c = precisa();
        if (!pai.equals(RAIZ)) ficha(c, pai);
        MatrixCursor m = new MatrixCursor(p == null ? COLUNAS : p);
        try {
            for (JSONObject f : c.lista(pasta(pai), false, "")) if (!f.optBoolean("app")) linha(m, f);
        } catch (IOException e) {
            throw falha(e);
        }
        m.setNotificationUri(getContext().getContentResolver(), pastaUri(pasta(pai)));
        olha(c, pasta(pai));
        return m;
    }

    @Override public Cursor querySearchDocuments(String raiz, String busca, String[] p) throws FileNotFoundException {
        MatrixCursor m = new MatrixCursor(p == null ? COLUNAS : p);
        if (busca.trim().isEmpty()) return m;
        try {
            for (JSONObject f : precisa().lista("", false, busca)) if (!f.optBoolean("app")) linha(m, f);
        } catch (IOException e) {
            throw falha(e);
        }
        return m;
    }

    @Override public boolean isChildDocument(String pai, String doc) {
        Cliente c = nuvem();
        if (c == null || doc.equals(RAIZ)) return false;
        if (pai.equals(RAIZ)) return true;
        try {
            for (JSONObject x : c.caminho(ficha(c, doc).optString("pai"))) if (x.getString("id").equals(pai)) return true;
        } catch (FileNotFoundException sumiu) { }
        return false;
    }

    // ---------- mudar ----------

    @Override public String createDocument(String pai, String mime, String nome) throws FileNotFoundException {
        Cliente c = precisa();
        String p = pasta(pai);
        try {
            if (Document.MIME_TYPE_DIR.equals(mime)) {
                String id = c.criaPasta(p, livre(c, p, nome, true));
                mudou(p);
                return id;
            }
            if (nome.lastIndexOf('.') <= 0) {
                String fim = android.webkit.MimeTypeMap.getSingleton().getExtensionFromMimeType(mime);
                if (fim != null) nome += "." + fim;
            }
            String id = c.envia(new ByteArrayInputStream(new byte[0]), livre(c, p, nome, false), p, 0, null);
            mudou(p);
            return id;
        } catch (IOException e) {
            throw falha(e);
        }
    }

    /** Como manda o Android: criar nunca troca um arquivo que já existe; o novo vira "nome (1)". */
    private static String livre(Cliente c, String pai, String nome, boolean pasta) throws IOException {
        List<JSONObject> l = c.lista(pai, false, "");
        int ponto = pasta ? -1 : nome.lastIndexOf('.');
        String t = nome;
        for (int i = 1; ; i++) {
            boolean ha = false;
            for (JSONObject f : l) ha |= f.optBoolean("pasta") == pasta && f.getString("nome").equalsIgnoreCase(com.tiago.drcloud.nucleo.Util.nomeSeguro(t));
            if (!ha) return t;
            t = (ponto <= 0 ? nome : nome.substring(0, ponto)) + " (" + i + ")" + (ponto <= 0 ? "" : nome.substring(ponto));
        }
    }

    @Override public String renameDocument(String doc, String nome) throws FileNotFoundException {
        Cliente c = precisa();
        String pai = ficha(c, doc).optString("pai");
        try {
            c.muda(doc, nome, null);
        } catch (IOException e) {
            throw falha(e);
        }
        mudou(pai);
        return null; // o número do arquivo não muda
    }

    @Override public String moveDocument(String doc, String de, String para) throws FileNotFoundException {
        Cliente c = precisa();
        ficha(c, doc);
        try {
            c.muda(doc, null, pasta(para));
        } catch (IOException e) {
            throw falha(e);
        }
        mudou(pasta(de));
        mudou(pasta(para));
        return doc;
    }

    /** Apagar aqui manda para a lixeira do Dr Cloud. De vez, só com a senha mestra. */
    @Override public void deleteDocument(String doc) throws FileNotFoundException {
        Cliente c = precisa();
        String pai = ficha(c, doc).optString("pai");
        try {
            c.lixeira(doc, true);
        } catch (IOException e) {
            throw falha(e);
        }
        mudou(pai);
    }

    // ---------- abrir ----------

    @Override public ParcelFileDescriptor openDocument(String doc, String modo, CancellationSignal s) throws FileNotFoundException {
        Cliente c = precisa();
        JSONObject f = ficha(c, doc);
        if (f.optBoolean("pasta")) throw new FileNotFoundException(doc);
        try {
            if (modo.contains("w")) return escreve(c, f, modo);
            if (!f.optBoolean("abre")) { // o app acabou de acordar e ainda não falou com os servidores
                c.sincroniza();
                f = ficha(c, doc);
                if (!f.optBoolean("abre")) throw new FileNotFoundException("O celular que guarda este arquivo está desligado ou fora da rede.");
            }
            return getContext().getSystemService(StorageManager.class).openProxyFileDescriptor(ParcelFileDescriptor.MODE_READ_ONLY, new Leitura(c, doc, f.getLong("tam")), leitores());
        } catch (FileNotFoundException e) {
            throw e;
        } catch (Exception e) {
            throw falha(e);
        }
    }

    private synchronized Handler leitores() {
        if (leitores == null) {
            HandlerThread t = new HandlerThread("documentos");
            t.start();
            leitores = new Handler(t.getLooper());
        }
        return leitores;
    }

    /** Lê direto da nuvem, decifrando só o trecho pedido: um vídeo grande abre sem baixar inteiro. */
    private static final class Leitura extends ProxyFileDescriptorCallback {
        private final Cliente c;
        private final String id;
        private final long tam;
        private InputStream in;
        private long pos;

        Leitura(Cliente c, String id, long tam) {
            this.c = c;
            this.id = id;
            this.tam = tam;
        }

        @Override public long onGetSize() {
            return tam;
        }

        @Override public int onRead(long de, int n, byte[] b) throws ErrnoException {
            n = (int) Math.min(n, tam - de);
            if (n <= 0) return 0;
            for (int volta = 0; ; volta++) try {
                if (in == null || pos != de) {
                    fecha();
                    in = c.abre(id, "", de, tam);
                    pos = de;
                }
                int lido = 0;
                for (int k; lido < n && (k = in.read(b, lido, n - lido)) > 0; ) lido += k;
                pos += lido;
                if (lido < n) throw new IOException("acabou antes");
                return lido;
            } catch (IOException | RuntimeException e) {
                fecha();
                if (volta < 1) continue; // a conexão pode ter caído: tenta mais uma vez, do mesmo ponto
                Log.w(Central.TAG, "documentos", e);
                throw new ErrnoException("onRead", OsConstants.EIO, e);
            }
        }

        private void fecha() {
            if (in != null) try {
                in.close();
            } catch (IOException jaFoi) { }
            in = null;
        }

        @Override public void onRelease() {
            fecha();
        }
    }

    /** O outro app escreve numa cópia aqui; quando ele fecha, ela sobe como versão nova. Sem servidor, sobe depois. */
    private ParcelFileDescriptor escreve(Cliente c, JSONObject f, String modo) throws Exception {
        Central ce = Central.de(getContext());
        Edicao e = ce.local().edicao();
        int m = ParcelFileDescriptor.parseMode(modo);
        File a;
        try (InputStream in = (m & ParcelFileDescriptor.MODE_TRUNCATE) != 0 ? new ByteArrayInputStream(new byte[0]) : c.abre(f.getString("id"), "", 0, f.getLong("tam"))) {
            a = e.comeca(f.getString("id"), in, f, true);
        }
        e.usa(a, true);
        ce.editando(true);
        String pai = f.optString("pai");
        try {
            return ParcelFileDescriptor.open(a, m, leitores(), erro -> Central.EQUIPE.execute(() -> {
                e.usa(a, false);
                ce.editando(!e.vazia());
                mudou(pai);
            }));
        } catch (IOException x) {
            e.usa(a, false);
            throw x;
        }
    }
}
