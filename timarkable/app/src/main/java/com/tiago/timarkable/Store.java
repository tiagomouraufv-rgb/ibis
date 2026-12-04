package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Onde os cadernos ficam guardados: pasta interna do app, um diretório por caderno:
 *   caderno.json (traços), meta.json (nome, datas, nº de páginas) e capa.png (miniatura da 1ª página).
 */
final class Store {
    static final class Meta {
        String id, name, parent = "";
        long modified, deleted;
        int pages;
        File thumb;
        boolean fav;
    }

    static File root(Context c) {
        File f = new File(c.getFilesDir(), "cadernos");
        if (!f.exists()) f.mkdirs();
        return f;
    }

    static File dir(Context c, String id) {
        return new File(root(c), id);
    }

    static List<Meta> list(Context c) { return listIn(c, root(c)); }

    private static List<Meta> listIn(Context c, File root) {
        ArrayList<Meta> out = new ArrayList<>();
        File[] ds = root.listFiles();
        if (ds == null) return out;
        java.util.Set<String> favs = favorites(c);
        for (File d : ds) {
            if (!d.isDirectory()) continue;
            try {
                JSONObject o = new JSONObject(read(new File(d, "meta.json")));
                Meta m = new Meta();
                m.id = o.getString("id");
                m.name = o.optString("name", "Caderno");
                m.modified = o.optLong("modified");
                m.pages = o.optInt("pages", 1);
                m.parent = o.optString("parent", "");
                m.thumb = new File(d, "capa.png");
                m.fav = favs.contains(m.id);
                File del = new File(d, "excluido.txt");
                if (del.exists()) try { m.deleted = Long.parseLong(read(del).trim()); } catch (Exception ignored) { m.deleted = del.lastModified(); }
                out.add(m);
            } catch (Exception ignored) { }
        }
        Collections.sort(out, (a, b) -> Long.compare(b.modified, a.modified));
        return out;
    }

    // ---------- favoritos ----------

    static java.util.Set<String> favorites(Context c) {
        return new java.util.HashSet<>(c.getSharedPreferences("biblioteca", Context.MODE_PRIVATE).getStringSet("favoritos", new java.util.HashSet<>()));
    }

    static void setFavorite(Context c, String id, boolean on) {
        java.util.Set<String> f = favorites(c);
        if (on) f.add(id); else f.remove(id);
        c.getSharedPreferences("biblioteca", Context.MODE_PRIVATE).edit().putStringSet("favoritos", f).apply();
    }

    // ---------- lixeira (30 dias) ----------

    static final long TRASH_DAYS = 30;

    static File trashRoot(Context c) {
        File f = new File(c.getFilesDir(), "lixeira");
        if (!f.exists()) f.mkdirs();
        return f;
    }

    static List<Meta> trash(Context c) {
        List<Meta> l = listIn(c, trashRoot(c));
        Collections.sort(l, (a, b) -> Long.compare(b.deleted, a.deleted));
        return l;
    }

    /** caderno vai para a lixeira (volta inteiro em "Restaurar") */
    static synchronized void toTrash(Context c, String id) throws Exception {
        File from = dir(c, id), to = new File(trashRoot(c), id);
        if (!from.exists()) return;
        if (to.exists()) deleteRec(to);
        if (!from.renameTo(to)) throw new Exception("não consegui mover para a lixeira");
        write(new File(to, "excluido.txt"), String.valueOf(System.currentTimeMillis()));
    }

    static synchronized void restore(Context c, String id) throws Exception {
        File from = new File(trashRoot(c), id), to = dir(c, id);
        if (!from.exists()) return;
        if (to.exists()) throw new Exception("já existe um caderno com esse código");
        new File(from, "excluido.txt").delete();
        if (!from.renameTo(to)) throw new Exception("não consegui restaurar");
    }

    static synchronized void purge(Context c, String id) { deleteRec(new File(trashRoot(c), id)); }

    /** apaga de vez o que está na lixeira há mais de 30 dias */
    static void purgeOld(Context c) {
        long lim = System.currentTimeMillis() - TRASH_DAYS * 24L * 3600_000L;
        for (Meta m : trash(c)) if (m.deleted > 0 && m.deleted < lim) purge(c, m.id);
    }

    static Model.Notebook load(Context c, String id) throws Exception {
        return Model.fromJson(new JSONObject(read(new File(dir(c, id), "caderno.json"))));
    }

    static synchronized void save(Context c, Model.Notebook n) throws Exception {
        File d = dir(c, n.id);
        if (!d.exists()) d.mkdirs();
        write(new File(d, "caderno.json"), Model.toJson(n).toString());
        JSONObject m = new JSONObject();
        m.put("id", n.id);
        m.put("name", n.name);
        m.put("modified", n.modified);
        m.put("pages", n.pages.size());
        m.put("parent", n.parent == null ? "" : n.parent);
        write(new File(d, "meta.json"), m.toString());
        saveThumb(c, new File(d, "capa.png"), n.pages.get(0));
    }

    static void rename(Context c, String id, String name) throws Exception {
        Model.Notebook n = load(c, id);
        n.name = name;
        n.modified = System.currentTimeMillis();
        save(c, n);
    }

    static void move(Context c, String id, String parent) throws Exception {
        Model.Notebook n = load(c, id);
        n.parent = parent == null ? "" : parent;
        n.modified = System.currentTimeMillis();
        save(c, n);
    }

    // ---------- pastas ----------

    static final class Folder {
        String id, name, parent = "";
        long modified;
    }

    private static File foldersFile(Context c) { return new File(c.getFilesDir(), "pastas.json"); }

    static synchronized java.util.ArrayList<Folder> folders(Context c) {
        java.util.ArrayList<Folder> out = new java.util.ArrayList<>();
        File f = foldersFile(c);
        if (!f.exists()) return out;
        try {
            org.json.JSONArray a = new org.json.JSONArray(read(f));
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                Folder d = new Folder();
                d.id = o.getString("id");
                d.name = o.optString("name", "Pasta");
                d.parent = o.optString("parent", "");
                d.modified = o.optLong("modified", 0);
                out.add(d);
            }
        } catch (Exception ignored) { }
        Collections.sort(out, (x, y) -> x.name.compareToIgnoreCase(y.name));
        return out;
    }

    static synchronized void saveFolders(Context c, java.util.List<Folder> fs) throws Exception {
        org.json.JSONArray a = new org.json.JSONArray();
        for (Folder d : fs) {
            JSONObject o = new JSONObject();
            o.put("id", d.id); o.put("name", d.name); o.put("parent", d.parent == null ? "" : d.parent); o.put("modified", d.modified);
            a.put(o);
        }
        write(foldersFile(c), a.toString());
    }

    static Folder folder(Context c, String id) {
        for (Folder d : folders(c)) if (d.id.equals(id)) return d;
        return null;
    }

    static void delete(Context c, String id) {
        try { toTrash(c, id); } catch (Exception e) { deleteRec(dir(c, id)); }
    }

    private static void deleteRec(File f) {
        File[] ch = f.listFiles();
        if (ch != null) for (File x : ch) deleteRec(x);
        f.delete();
    }

    private static void saveThumb(Context c, File f, Model.Page page) {
        try {
            int w = 312, h = (int) (w * Model.PAGE_H / Model.PAGE_W);
            Bitmap bm = Render.bitmap(c, page, w, false);
            Bitmap cut = Bitmap.createBitmap(bm, 0, 0, w, Math.min(h, bm.getHeight()));
            File tmp = new File(f.getPath() + ".tmp");
            try (FileOutputStream os = new FileOutputStream(tmp)) {
                cut.compress(Bitmap.CompressFormat.PNG, 100, os);
            }
            if (cut != bm) cut.recycle();
            bm.recycle();
            tmp.renameTo(f);
        } catch (Exception ignored) { }
    }

    static String read(File f) throws Exception {
        try (InputStream is = new FileInputStream(f)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int r;
            while ((r = is.read(buf)) > 0) bo.write(buf, 0, r);
            return bo.toString(StandardCharsets.UTF_8.name());
        }
    }

    /** grava num arquivo temporário e troca no fim: um corte no meio não estraga o caderno */
    static void write(File f, String s) throws Exception {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream os = new FileOutputStream(tmp)) {
            os.write(s.getBytes(StandardCharsets.UTF_8));
            os.getFD().sync();
        }
        if (!tmp.renameTo(f)) {
            f.delete();
            if (!tmp.renameTo(f)) throw new Exception("não consegui gravar " + f.getName());
        }
    }

    private Store() { }
}
