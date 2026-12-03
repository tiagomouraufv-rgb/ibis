package com.tiago.timarkable;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.UUID;

/**
 * Cadernos, páginas e traços.
 * As coordenadas ficam nas MESMAS medidas da página do reMarkable (1404 x 1872), para a conversão
 * ao formato do reMarkable (etapa 2) ser direta. Cada ponto: x, y, pressão (0–1), inclinação (radianos).
 */
final class Model {
    static final float PAGE_W = 1404f;
    static final float PAGE_H = 1872f;
    static final int STRIDE = 4;

    static final class Stroke {
        final int tool, color, size;
        final float[] p;
        private float minX = Float.NaN, minY, maxX, maxY;

        Stroke(int tool, int color, int size, float[] p) {
            this.tool = tool; this.color = color; this.size = size; this.p = p;
        }

        int count() { return p.length / STRIDE; }

        void bounds(float[] out) {
            if (Float.isNaN(minX)) {
                minX = Float.MAX_VALUE; minY = Float.MAX_VALUE; maxX = -Float.MAX_VALUE; maxY = -Float.MAX_VALUE;
                for (int i = 0; i < p.length; i += STRIDE) {
                    minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]);
                    minY = Math.min(minY, p[i + 1]); maxY = Math.max(maxY, p[i + 1]);
                }
            }
            out[0] = minX; out[1] = minY; out[2] = maxX; out[3] = maxY;
        }
    }

    static final class Page {
        /** identificador da página no reMarkable (fica igual nas próximas exportações) */
        String id = UUID.randomUUID().toString();
        String template = "blank";
        /** texto digitado da página (uma linha por parágrafo; "# " título, "**…**" negrito, "• " lista,
         *  "[ ] " / "[x] " caixa de seleção), como o texto digitado do reMarkable */
        String text = "";
        final ArrayList<Stroke> strokes = new ArrayList<>();
    }

    // ---------- parágrafos do texto digitado ----------

    /** estilos de parágrafo, com os mesmos números do formato do reMarkable */
    static final int P_PLAIN = 1, P_HEADING = 2, P_BOLD = 3, P_BULLET = 4, P_CHECK = 6, P_CHECKED = 7;

    static final class Para {
        final int style;
        final String text;
        Para(int style, String text) { this.style = style; this.text = text; }
    }

    static ArrayList<Para> paras(String text) {
        ArrayList<Para> out = new ArrayList<>();
        if (text == null || text.isEmpty()) return out;
        String[] lines = text.split("\n", -1);
        for (String l : lines) out.add(parseLine(l));
        // tira linhas vazias do fim
        while (!out.isEmpty() && out.get(out.size() - 1).text.isEmpty() && out.get(out.size() - 1).style == P_PLAIN) out.remove(out.size() - 1);
        return out;
    }

    static Para parseLine(String l) {
        if (l.startsWith("# ")) return new Para(P_HEADING, l.substring(2));
        if (l.startsWith("• ")) return new Para(P_BULLET, l.substring(2));
        if (l.startsWith("[ ] ")) return new Para(P_CHECK, l.substring(4));
        if (l.startsWith("[x] ") || l.startsWith("[X] ")) return new Para(P_CHECKED, l.substring(4));
        if (l.length() >= 4 && l.startsWith("**") && l.endsWith("**")) return new Para(P_BOLD, l.substring(2, l.length() - 2));
        return new Para(P_PLAIN, l);
    }

    /** prefixo de cada estilo, usado na caixa de edição */
    static String prefix(int style) {
        switch (style) {
            case P_HEADING: return "# ";
            case P_BULLET: return "• ";
            case P_CHECK: return "[ ] ";
            case P_CHECKED: return "[x] ";
            default: return "";
        }
    }

    static final class Notebook {
        String id, name;
        long created, modified;
        /** "autor" dos traços no formato do reMarkable (um por caderno, fixo) */
        String author = UUID.randomUUID().toString();
        final ArrayList<Page> pages = new ArrayList<>();

        /** cópia rasa (traços são imutáveis): gravar em segundo plano sem disputar com quem escreve */
        Notebook snapshot() {
            Notebook n = new Notebook();
            n.id = id; n.name = name; n.created = created; n.modified = modified; n.author = author;
            for (Page pg : pages) {
                Page c = new Page();
                c.id = pg.id;
                c.text = pg.text;
                c.template = pg.template;
                c.strokes.addAll(pg.strokes);
                n.pages.add(c);
            }
            return n;
        }

        static Notebook create(String name, String template) {
            Notebook n = new Notebook();
            n.id = UUID.randomUUID().toString();
            n.name = name;
            n.created = n.modified = System.currentTimeMillis();
            Page p = new Page();
            p.template = template;
            n.pages.add(p);
            return n;
        }
    }

    // ---------- JSON ----------

    static JSONObject toJson(Notebook n) throws JSONException {
        JSONObject o = new JSONObject();
        o.put("format", "timarkable-1");
        o.put("id", n.id);
        o.put("name", n.name);
        o.put("created", n.created);
        o.put("modified", n.modified);
        o.put("author", n.author);
        JSONArray pages = new JSONArray();
        for (Page pg : n.pages) {
            JSONObject po = new JSONObject();
            po.put("id", pg.id);
            po.put("template", pg.template);
            if (pg.text != null && !pg.text.isEmpty()) po.put("text", pg.text);
            JSONArray ss = new JSONArray();
            for (Stroke s : pg.strokes) {
                JSONObject so = new JSONObject();
                so.put("t", s.tool);
                so.put("c", s.color);
                so.put("s", s.size);
                JSONArray pts = new JSONArray();
                for (int i = 0; i < s.p.length; i++) {
                    // 2 casas para x/y, 3 para pressão e inclinação: arquivo menor sem perder precisão visível
                    float v = s.p[i];
                    int k = i % STRIDE;
                    double r = (k < 2) ? Math.round(v * 100.0) / 100.0 : Math.round(v * 1000.0) / 1000.0;
                    pts.put(r);
                }
                so.put("p", pts);
                ss.put(so);
            }
            po.put("strokes", ss);
            pages.put(po);
        }
        o.put("pages", pages);
        return o;
    }

    static Notebook fromJson(JSONObject o) throws JSONException {
        Notebook n = new Notebook();
        n.id = o.getString("id");
        n.name = o.optString("name", "Caderno");
        n.created = o.optLong("created", System.currentTimeMillis());
        n.modified = o.optLong("modified", n.created);
        String au = o.optString("author", "");
        if (!au.isEmpty()) n.author = au;
        JSONArray pages = o.optJSONArray("pages");
        if (pages != null) {
            for (int i = 0; i < pages.length(); i++) {
                JSONObject po = pages.getJSONObject(i);
                Page pg = new Page();
                pg.template = po.optString("template", "blank");
                pg.text = po.optString("text", "");
                String pid = po.optString("id", "");
                if (!pid.isEmpty()) pg.id = pid;
                JSONArray ss = po.optJSONArray("strokes");
                if (ss != null) {
                    for (int j = 0; j < ss.length(); j++) {
                        JSONObject so = ss.getJSONObject(j);
                        JSONArray pts = so.getJSONArray("p");
                        float[] p = new float[pts.length() - pts.length() % STRIDE];
                        for (int k = 0; k < p.length; k++) p[k] = (float) pts.getDouble(k);
                        if (p.length >= STRIDE) pg.strokes.add(new Stroke(so.optInt("t"), so.optInt("c"), so.optInt("s", 1), p));
                    }
                }
                n.pages.add(pg);
            }
        }
        if (n.pages.isEmpty()) n.pages.add(new Page());
        return n;
    }
}
