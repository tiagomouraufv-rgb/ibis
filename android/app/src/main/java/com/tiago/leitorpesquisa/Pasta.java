package com.tiago.leitorpesquisa;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Base64;
import android.webkit.WebResourceResponse;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Pasta do Syncthing (js/pastafs.js). O app só enxerga a pasta que você escolheu no seletor do Android e só
 * mexe nas subpastas "Glaux" e "Paperleaf". O mesmo arquivo existe nos dois apps; só muda o pacote.
 */
final class Pasta {
    static final int REQ = 61;
    private static final int LER = Intent.FLAG_GRANT_READ_URI_PERMISSION, GRAVAR = Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final String ARVORE = "pastaSyncthing", CAMPO = "arvore";

    interface Volta { void diz(String id, boolean ok, String msg); }

    private final Activity tela;
    private final Volta volta;
    private final ExecutorService fila = Executors.newSingleThreadExecutor();
    private final Map<String, Map<String, String>> ids = new ConcurrentHashMap<>();   // subpasta -> nome -> código do Android
    private String pedido;
    private volatile Uri candidata;

    Pasta(Activity tela, Volta volta) { this.tela = tela; this.volta = volta; }

    private SharedPreferences guardado() { return tela.getSharedPreferences(ARVORE, Activity.MODE_PRIVATE); }
    private ContentResolver cr() { return tela.getContentResolver(); }
    private Uri arvore() { String t = guardado().getString(CAMPO, null); return t == null ? null : Uri.parse(t); }

    // ---------- escolher ----------
    void escolher(String id) {
        tela.runOnUiThread(() -> {
            if (pedido != null) volta.diz(pedido, false, "");
            pedido = id;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
            i.addFlags(LER | GRAVAR | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
            try { tela.startActivityForResult(i, REQ); }
            catch (ActivityNotFoundException e) { pedido = null; volta.diz(id, false, "Este Android não tem o seletor de pastas."); }
        });
    }

    void resultado(int codigo, Intent data) {
        final String id = pedido;
        pedido = null;
        final Uri t = codigo == Activity.RESULT_OK && data != null ? data.getData() : null;
        if (t == null) { volta.diz(id, false, ""); return; }
        fila.execute(() -> {
            try {
                cr().takePersistableUriPermission(t, LER | GRAVAR);
                candidata = t;
                JSONArray nomes = new JSONArray();
                for (String n : filhos(t, DocumentsContract.getTreeDocumentId(t), null).keySet()) nomes.put(n);
                volta.diz(id, true, new JSONObject().put("nome", nomeDe(t)).put("nomes", nomes).toString());
            } catch (Exception e) { volta.diz(id, false, "O Android não liberou esta pasta: " + msg(e)); }
        });
    }

    void aceitar() {
        Uri nova = candidata, velha = arvore();
        candidata = null;
        if (nova == null) return;
        guardado().edit().putString(CAMPO, nova.toString()).apply();
        ids.clear();
        if (velha != null && !velha.equals(nova)) soltar(velha);
    }

    void cancelar() {
        Uri c = candidata;
        candidata = null;
        if (c != null && !c.equals(arvore())) soltar(c);
    }

    void esquecer() {
        Uri t = arvore();
        guardado().edit().remove(CAMPO).apply();
        ids.clear();
        if (t != null) soltar(t);
    }

    // a pasta do reMarkable tem a sua própria permissão: se for a mesma, não solta
    private void soltar(Uri t) {
        if (t.toString().equals(tela.getSharedPreferences("leitor", Activity.MODE_PRIVATE).getString("rmSyncTree", null))) return;
        try { cr().releasePersistableUriPermission(t, LER | GRAVAR); } catch (Exception ignored) { }
    }

    String nome() {
        Uri t = arvore();
        if (t == null) return "";
        for (android.content.UriPermission p : cr().getPersistedUriPermissions())
            if (p.getUri().equals(t) && p.isWritePermission()) return nomeDe(t);
        return "";   // o Android tirou o acesso: precisa escolher de novo
    }

    private String nomeDe(Uri t) {
        try (Cursor c = cr().query(DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t)), new String[]{Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception ignored) { }
        return "pasta escolhida";
    }

    // ---------- listar ----------
    /** nome -> código; em "lista", se houver, entram [nome, hora, tamanho]. */
    private Map<String, String> filhos(Uri t, String pai, JSONArray lista) throws IOException {
        Map<String, String> m = new HashMap<>();
        String[] cols = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_LAST_MODIFIED, Document.COLUMN_SIZE, Document.COLUMN_MIME_TYPE};
        try (Cursor c = cr().query(DocumentsContract.buildChildDocumentsUriUsingTree(t, pai), cols, null, null, null)) {
            if (c == null) throw new IOException("sem acesso à pasta. Escolha de novo");
            while (c.moveToNext()) {
                String n = c.getString(1);
                if (n == null) continue;
                m.put(n, c.getString(0));
                if (lista != null && !Document.MIME_TYPE_DIR.equals(c.getString(4)))
                    lista.put(new JSONArray().put(n).put(c.isNull(2) ? 0 : c.getLong(2)).put(c.isNull(3) ? 0 : c.getLong(3)));
            }
        }
        return m;
    }

    private static void confere(String sub, String nome) throws IOException {
        if (!"Glaux".equals(sub) && !"Paperleaf".equals(sub)) throw new IOException("subpasta inválida");
        if (nome != null && (!nome.matches("[A-Za-z0-9_.~+-]{1,200}") || nome.startsWith("."))) throw new IOException("nome de arquivo inválido: " + nome);
    }

    private String subpasta(Uri t, String sub, boolean criar) throws IOException {
        String raiz = DocumentsContract.getTreeDocumentId(t), id = filhos(t, raiz, null).get(sub);
        if (id != null || !criar) return id;
        Uri u = DocumentsContract.createDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(t, raiz), Document.MIME_TYPE_DIR, sub);
        if (u == null) throw new IOException("não consegui criar a subpasta " + sub);
        return DocumentsContract.getDocumentId(u);
    }

    private Uri exige() throws IOException {
        Uri t = arvore();
        if (t == null) throw new IOException("nenhuma pasta escolhida");
        return t;
    }

    private Map<String, String> nomes(String sub, JSONArray lista) throws IOException {
        Uri t = exige();
        String pai = subpasta(t, sub, false);
        Map<String, String> m = new ConcurrentHashMap<>();
        if (pai != null) m.putAll(filhos(t, pai, lista));
        ids.put(sub, m);
        return m;
    }

    void lista(String id, String sub) {
        fila.execute(() -> {
            try { confere(sub, null); JSONArray l = new JSONArray(); nomes(sub, l); volta.diz(id, true, l.toString()); }
            catch (Exception e) { volta.diz(id, false, msg(e)); }
        });
    }

    // ---------- ler: https://HOST/pasta/<subpasta>/<nome>, só para as páginas do próprio app ----------
    WebResourceResponse ler(String caminho) {
        try {
            int b = caminho.indexOf('/');
            String sub = caminho.substring(0, b), nome = caminho.substring(b + 1);
            confere(sub, nome);
            Map<String, String> m = ids.get(sub);
            if (m == null) m = nomes(sub, null);
            String doc = m.get(nome);
            if (doc == null) throw new IOException("não existe");
            InputStream in = cr().openInputStream(DocumentsContract.buildDocumentUriUsingTree(exige(), doc));
            if (in == null) throw new IOException("não abriu");
            WebResourceResponse r = new WebResourceResponse("application/octet-stream", null, in);
            Map<String, String> h = new HashMap<>();
            h.put("Cache-Control", "no-store");
            r.setResponseHeaders(h);
            return r;
        } catch (Exception e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), null);
        }
    }

    // ---------- gravar: chega em pedaços, fica num arquivo temporário e só no fim vai para a pasta ----------
    private File temporario(String ref) { return ref != null && ref.matches("[a-z0-9]{1,24}") ? new File(tela.getCacheDir(), "pasta-" + ref) : null; }

    boolean parte(String ref, String b64, boolean inicio) {
        File f = temporario(ref);
        if (f == null) return false;
        try (FileOutputStream os = new FileOutputStream(f, !inicio)) { os.write(Base64.decode(b64, Base64.DEFAULT)); return true; }
        catch (Exception e) { apagarTemporario(f); return false; }
    }

    private static void apagarTemporario(File f) {
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    void gravar(String id, String ref, String sub, String nome) {
        fila.execute(() -> {
            File f = temporario(ref);
            try {
                if (f == null || !f.isFile()) throw new IOException("o arquivo não ficou pronto");
                confere(sub, nome);
                Uri t = exige();
                Map<String, String> m = ids.get(sub);
                if (m == null) m = nomes(sub, null);
                String doc = m.get(nome);
                if (doc == null) {
                    Uri u = DocumentsContract.createDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(t, subpasta(t, sub, true)), "application/octet-stream", nome);
                    if (u == null) throw new IOException("não consegui criar o arquivo na pasta");
                    doc = DocumentsContract.getDocumentId(u);
                    m.put(nome, doc);
                }
                try (InputStream in = new FileInputStream(f); OutputStream os = cr().openOutputStream(DocumentsContract.buildDocumentUriUsingTree(t, doc), "wt")) {
                    if (os == null) throw new IOException("sem permissão para gravar. Escolha a pasta de novo");
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                }
                volta.diz(id, true, "");
            } catch (Exception e) {
                ids.remove(sub == null ? "" : sub);
                volta.diz(id, false, msg(e));
            } finally { if (f != null) apagarTemporario(f); }
        });
    }

    void apagar(String id, String sub, String nome) {
        fila.execute(() -> {
            try {
                confere(sub, nome);
                Map<String, String> m = nomes(sub, null);
                String doc = m.remove(nome);
                if (doc != null && !DocumentsContract.deleteDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(exige(), doc))) throw new IOException("o Android não apagou " + nome);
                volta.diz(id, true, "");
            } catch (Exception e) { volta.diz(id, false, msg(e)); }
        });
    }

    void fim() { fila.shutdown(); }

    private static String msg(Exception e) {
        if (e instanceof SecurityException) return "o Android tirou o acesso à pasta. Escolha de novo";
        return e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage();
    }
}
