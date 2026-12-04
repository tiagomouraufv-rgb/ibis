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
        long modified;
        int pages;
        File thumb;
    }

    static File root(Context c) {
        File f = new File(c.getFilesDir(), "cadernos");
        if (!f.exists()) f.mkdirs();
        return f;
    }

    static File dir(Context c, String id) {
        return new File(root(c), id);
    }

    static List<Meta> list(Context c) {
        ArrayList<Meta> out = new ArrayList<>();
        File[] ds = root(c).listFiles();
        if (ds == null) return out;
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
                out.add(m);
            } catch (Exception ignored) { }
        }
        Collections.sort(out, (a, b) -> Long.compare(b.modified, a.modified));
        return out;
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
        deleteRec(dir(c, id));
    }

    private static void deleteRec(File f) {
        File[] ch = f.listFiles();
        if (ch != null) for (File x : ch) deleteRec(x);
        f.delete();
    }

    private static void saveThumb(Context c, File f, Model.Page page) {
        try {
            int w = 312, h = (int) (w * Model.PAGE_H / Model.PAGE_W);
            Bitmap bm = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
            Canvas cv = new Canvas(bm);
            float s = w / Model.PAGE_W;
            cv.scale(s, s);
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
            Templates.draw(cv, page.template, paint);
            Paint bp = new Paint(Paint.FILTER_BITMAP_FLAG);
            for (Model.Layer l : page.layers) if (l.visible) for (Model.Image im : l.images) Figures.draw(cv, c, im, bp);
            TextLayer.draw(cv, page, new android.text.TextPaint(Paint.ANTI_ALIAS_FLAG));
            Path path = new Path();
            for (Model.Stroke st : page.visibleStrokes()) Pens.draw(cv, st, paint, path);
            File tmp = new File(f.getPath() + ".tmp");
            try (FileOutputStream os = new FileOutputStream(tmp)) {
                bm.compress(Bitmap.CompressFormat.PNG, 100, os);
            }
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
