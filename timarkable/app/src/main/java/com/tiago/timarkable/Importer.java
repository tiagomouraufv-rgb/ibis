package com.tiago.timarkable;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Environment;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

/**
 * Traz para o app o que veio do reMarkable (Timarkable/para-celular, sincronizada pelo Syncthing):
 * cadernos do app que foram editados no reMarkable e cadernos do reMarkable marcados com "Timarkable".
 * Regras:
 *  - caderno novo: entra no app;
 *  - caderno que só mudou no reMarkable: as páginas do app são trocadas pelas do reMarkable;
 *  - caderno que mudou nos dois lados: nada é apagado — a versão do reMarkable entra como cópia
 *    "(do reMarkable)" e a do app fica como está.
 */
final class Importer {
    /** o que o reMarkable manda ao celular: subpasta da mesma pasta sincronizada */
    static final String FOLDER = "para-celular";

    static final class Report {
        int created, updated, conflicts;
        final ArrayList<String> errors = new ArrayList<>();
        boolean any() { return created + updated + conflicts > 0; }
    }

    static File folder() { return new File(Exporter.base(), FOLDER); }

    static SharedPreferences sync(Context c) { return c.getSharedPreferences("sync", Context.MODE_PRIVATE); }

    /** chamado pelo Exporter: guarda a versão que foi mandada ao reMarkable */
    static void markExported(Context c, String id, long modified) {
        sync(c).edit().putLong("exp_" + id, modified).apply();
    }

    static long exported(Context c, String id) { return sync(c).getLong("exp_" + id, -1); }

    /** versão que o reMarkable já importou (o script de lá grava para-celular/<id>.recebido) */
    static long received(String id) {
        File f = new File(folder(), id + ".recebido");
        if (!f.exists()) return -1;
        try { return Long.parseLong(Store.read(f).trim()); } catch (Exception e) { return -1; }
    }

    /** roda fora da linha da interface */
    static synchronized Report run(Context c) {
        Report rep = new Report();
        if (!Exporter.hasAccess()) return rep;
        File dir = folder();
        File[] marks = dir.listFiles((d, n) -> n.endsWith(".timarkable"));
        if (marks == null) return rep;
        SharedPreferences sp = sync(c);
        for (File m : marks) {
            String id = m.getName().substring(0, m.getName().length() - ".timarkable".length());
            try {
                long rmMod = new JSONObject(Store.read(m)).optLong("modified", -1);
                if (rmMod < 0) continue;
                if (sp.getLong("rm_" + id, -1) == rmMod) continue;                  // já trazido
                if (sp.getLong("exp_" + id, -1) == rmMod) {                         // é o que o próprio app mandou
                    sp.edit().putLong("rm_" + id, rmMod).apply();
                    continue;
                }
                Model.Notebook in = build(c, dir, id, rmMod);
                File localJson = new File(Store.dir(c, id), "caderno.json");
                if (localJson.exists()) {
                    Model.Notebook loc = Store.load(c, id);
                    long base = Math.max(sp.getLong("exp_" + id, -1), sp.getLong("rm_" + id, -1));
                    boolean localChanged = base < 0 ? loc.modified > loc.created + 1000 : loc.modified > base;
                    if (localChanged && loc.modified != rmMod) {
                        in.id = UUID.randomUUID().toString();
                        in.name = in.name + " (do reMarkable)";
                        in.created = System.currentTimeMillis();
                        Store.save(c, in);
                        rep.conflicts++;
                    } else {
                        // os links só existem no app: ficam nas mesmas páginas
                        java.util.HashMap<String, Model.Page> old = new java.util.HashMap<>();
                        for (Model.Page op : loc.pages) old.put(op.id, op);
                        for (Model.Page np : in.pages) { Model.Page op = old.get(np.id); if (op != null) np.links.addAll(op.links); }
                        loc.pages.clear();
                        loc.pages.addAll(in.pages);
                        loc.name = in.name;
                        loc.modified = rmMod;
                        Store.save(c, loc);
                        sp.edit().putLong("exp_" + id, rmMod).apply();
                        rep.updated++;
                    }
                } else {
                    in.created = System.currentTimeMillis();
                    if (!in.parent.isEmpty() && Store.folder(c, in.parent) == null) in.parent = "";
                    Store.save(c, in);
                    sp.edit().putLong("exp_" + id, rmMod).apply();
                    rep.created++;
                }
                sp.edit().putLong("rm_" + id, rmMod).apply();
            } catch (Exception e) {
                rep.errors.add(id + ": " + e.getMessage());
            }
        }
        return rep;
    }

    private static final class PageRef {
        final String id, template, idx;
        PageRef(String id, String template, String idx) { this.id = id; this.template = template; this.idx = idx; }
    }

    /** monta o caderno a partir dos arquivos do reMarkable */
    static Model.Notebook build(Context c, File dir, String id, long rmMod) throws Exception {
        JSONObject meta = new JSONObject(Store.read(new File(dir, id + ".metadata")));
        JSONObject content = new JSONObject(Store.read(new File(dir, id + ".content")));
        Model.Notebook n = new Model.Notebook();
        n.id = id;
        n.name = meta.optString("visibleName", "Caderno do reMarkable");
        n.parent = meta.optString("parent", "");
        if ("trash".equals(n.parent)) n.parent = "";
        n.created = n.modified = rmMod;
        ArrayList<PageRef> refs = new ArrayList<>();
        JSONObject cp = content.optJSONObject("cPages");
        if (cp != null) {
            JSONArray uu = cp.optJSONArray("uuids");
            if (uu != null && uu.length() > 0) {
                String a = uu.getJSONObject(0).optString("first", "");
                if (!a.isEmpty()) n.author = a;
            }
            JSONArray ps = cp.optJSONArray("pages");
            if (ps != null) for (int i = 0; i < ps.length(); i++) {
                JSONObject p = ps.getJSONObject(i);
                JSONObject del = p.optJSONObject("deleted");
                if (del != null && del.optInt("value", 0) != 0) continue;
                String tpl = p.optJSONObject("template") != null ? p.getJSONObject("template").optString("value", "Blank") : "Blank";
                String idx = p.optJSONObject("idx") != null ? p.getJSONObject("idx").optString("value", "") : "";
                refs.add(new PageRef(p.getString("id"), tpl, idx));
            }
            Collections.sort(refs, (a, b) -> a.idx.compareTo(b.idx));
        } else {
            // formato antigo: lista simples de páginas
            JSONArray ps = content.optJSONArray("pages");
            if (ps != null) for (int i = 0; i < ps.length(); i++) refs.add(new PageRef(ps.getString(i), "Blank", ""));
        }
        File pdir = new File(dir, id);
        for (PageRef r : refs) {
            Model.Page pg = new Model.Page();
            pg.id = r.id;
            pg.template = appTemplate(r.template);
            File f = new File(pdir, r.id + ".rm");
            if (f.exists()) {
                RmReader.Result res = RmReader.read(readBytes(f));
                // figuras: o PNG fica em <caderno>/<página>/; vai para a pasta de figuras do app
                for (Model.Layer l : res.layers) {
                    for (int k = l.images.size() - 1; k >= 0; k--) {
                        Model.Image im = l.images.get(k);
                        File src = new File(new File(pdir, r.id), im.file), dst = Figures.file(c, im.file);
                        try {
                            if (!dst.exists() && src.exists()) Figures.copy(src, dst);
                        } catch (Exception ignored) { }
                        if (!dst.exists()) l.images.remove(k);
                    }
                }
                if (!res.layers.isEmpty()) { pg.layers.clear(); pg.layers.addAll(res.layers); }
                pg.text = res.text;
            }
            n.pages.add(pg);
        }
        if (n.pages.isEmpty()) n.pages.add(new Model.Page());
        return n;
    }

    static String appTemplate(String rm) { return Templates.fromRm(rm); }

    private static byte[] readBytes(File f) throws Exception {
        try (InputStream is = new FileInputStream(f)) {
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[65536];
            int r;
            while ((r = is.read(buf)) > 0) bo.write(buf, 0, r);
            return bo.toByteArray();
        }
    }

    /** manda ao reMarkable os cadernos do app que ainda não foram (ou mudaram desde o último envio) */
    static int exportPending(Context c) {
        if (!Exporter.hasAccess() || !Exporter.enabled(c)) return 0;
        int k = 0;
        List<Store.Meta> all = Store.list(c);
        for (Store.Meta m : all) {
            if (exported(c, m.id) == m.modified) continue;
            try {
                Model.Notebook n = Store.load(c, m.id);
                Exporter.export(c, n);
                k++;
            } catch (Exception ignored) { }
        }
        return k;
    }

    private Importer() { }
}
