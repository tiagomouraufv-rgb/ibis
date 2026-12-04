package com.tiago.timarkable;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.UUID;

/**
 * Cadernos, páginas, camadas, traços, texto digitado e links.
 * As coordenadas ficam nas MESMAS medidas da página do reMarkable 2 (1404 x 1872).
 * Cada ponto de traço: x, y, pressão (0–1), inclinação (radianos).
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

    /** camada, como no reMarkable: nome, visível ou não, e os seus traços */
    static final class Layer {
        String name;
        boolean visible = true;
        final ArrayList<Stroke> strokes = new ArrayList<>();
        /** figuras e fórmulas (ficam por baixo dos traços da camada) */
        final ArrayList<Image> images = new ArrayList<>();
        Layer(String name) { this.name = name; }
    }

    /**
     * Figura na página (igual às imagens do reMarkable 3.28+): um PNG e os 4 cantos na página
     * (sup-esq, sup-dir, inf-dir, inf-esq), o que permite mover, mudar o tamanho e girar.
     * Fórmulas LaTeX também são figuras; guardam o texto de origem para editar depois.
     */
    static final class Image {
        /** id da figura no registro da página do reMarkable (16 bytes em hexadecimal) */
        String ref;
        /** nome do arquivo PNG (na pasta de figuras do app; no reMarkable, na pasta da página) */
        String file;
        final float[] q = new float[8];
        String latex;
        int latexColor = 0xFF000000;

        Image copy() {
            Image c = new Image();
            c.ref = ref; c.file = file; c.latex = latex; c.latexColor = latexColor;
            System.arraycopy(q, 0, c.q, 0, 8);
            return c;
        }

        void bounds(float[] out) {
            float a = Float.MAX_VALUE, b = Float.MAX_VALUE, c = -Float.MAX_VALUE, d = -Float.MAX_VALUE;
            for (int i = 0; i < 4; i++) {
                a = Math.min(a, q[i * 2]); c = Math.max(c, q[i * 2]);
                b = Math.min(b, q[i * 2 + 1]); d = Math.max(d, q[i * 2 + 1]);
            }
            out[0] = a; out[1] = b; out[2] = c; out[3] = d;
        }

        float cx() { return (q[0] + q[2] + q[4] + q[6]) / 4f; }
        float cy() { return (q[1] + q[3] + q[5] + q[7]) / 4f; }

        /** retângulo reto em (x, y) com largura w e altura h */
        void setRect(float x, float y, float w, float h) {
            q[0] = x; q[1] = y; q[2] = x + w; q[3] = y; q[4] = x + w; q[5] = y + h; q[6] = x; q[7] = y + h;
        }

        static String newRef() {
            java.util.UUID u = java.util.UUID.randomUUID();
            return String.format("%016x%016x", u.getMostSignificantBits(), u.getLeastSignificantBits());
        }
    }

    // ---------- texto digitado (texto + trechos com estilo) ----------

    /** estilos de parágrafo, com os mesmos números do formato do reMarkable */
    static final int P_PLAIN = 1, P_HEADING = 2, P_BOLD = 3, P_BULLET = 4, P_CHECK = 6, P_CHECKED = 7;

    /** tipos de trecho: negrito, itálico, sublinhado, tamanho (px na página), cor (ARGB), estilo de parágrafo */
    static final int S_BOLD = 1, S_ITALIC = 2, S_UNDERLINE = 3, S_SIZE = 4, S_COLOR = 5, S_PARA = 6;

    static final class Span {
        final int start, end, type, value;
        Span(int start, int end, int type, int value) { this.start = start; this.end = end; this.type = type; this.value = value; }
    }

    static final class RichText {
        String text = "";
        final ArrayList<Span> spans = new ArrayList<>();
        boolean isEmpty() { return text == null || text.isEmpty(); }

        /** estilo do parágrafo que começa na posição `pos` */
        int paraStyleAt(int pos) {
            for (Span s : spans) if (s.type == S_PARA && s.start <= pos && (pos < s.end || (s.start == s.end && s.start == pos))) return s.value;
            return P_PLAIN;
        }

        RichText copy() {
            RichText r = new RichText();
            r.text = text;
            r.spans.addAll(spans);
            return r;
        }
    }

    // ---------- links ----------

    static final class Link {
        float x, y, w, h;               // área na página
        String kind;                    // "caderno", "url" ou "arquivo"
        String target;                  // id do caderno, endereço, ou endereço do arquivo no celular
        int page;                       // página de destino (caderno), a partir de 0
        String label;                   // nome mostrado
    }

    static final class Page {
        /** identificador da página no reMarkable (fica igual nas próximas exportações) */
        String id = UUID.randomUUID().toString();
        String template = "blank";
        RichText text = new RichText();
        final ArrayList<Layer> layers = new ArrayList<>();
        final ArrayList<Link> links = new ArrayList<>();

        /** espaço puxado para baixo além do conteúdo (página infinita, como no reMarkable); não é gravado */
        float extraBottom = 0f;

        Page() { layers.add(new Layer("Camada 1")); }

        /**
         * área da página: a folha (1404 x 1872) somada a tudo o que foi escrito fora dela —
         * no reMarkable a página cresce para baixo, e dá para escrever além das margens
         */
        void extent(float[] out) {
            float x0 = 0f, y0 = 0f, x1 = PAGE_W, y1 = PAGE_H;
            float[] b = new float[4];
            for (Layer l : layers) {
                for (Stroke st : l.strokes) {
                    st.bounds(b);
                    x0 = Math.min(x0, b[0] - 20f); x1 = Math.max(x1, b[2] + 20f);
                    y0 = Math.min(y0, b[1] - 20f); y1 = Math.max(y1, b[3] + 60f);
                }
                for (Image im : l.images) {
                    im.bounds(b);
                    x0 = Math.min(x0, b[0]); x1 = Math.max(x1, b[2]);
                    y0 = Math.min(y0, b[1]); y1 = Math.max(y1, b[3] + 60f);
                }
            }
            out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1 + Math.max(0f, extraBottom);
        }

        /** todos os traços das camadas visíveis, de baixo para cima */
        ArrayList<Stroke> visibleStrokes() {
            ArrayList<Stroke> out = new ArrayList<>();
            for (Layer l : layers) if (l.visible) out.addAll(l.strokes);
            return out;
        }

        boolean isEmpty() {
            for (Layer l : layers) if (!l.strokes.isEmpty() || !l.images.isEmpty()) return false;
            return text.isEmpty();
        }

        Page copy() {
            Page p = new Page();
            p.layers.clear();
            p.template = template;
            p.text = text.copy();
            for (Layer l : layers) {
                Layer c = new Layer(l.name);
                c.visible = l.visible;
                c.strokes.addAll(l.strokes);
                for (Image im : l.images) c.images.add(im.copy());
                p.layers.add(c);
            }
            for (Link k : links) p.links.add(copyLink(k));
            return p;
        }
    }

    static Link copyLink(Link k) {
        Link c = new Link();
        c.x = k.x; c.y = k.y; c.w = k.w; c.h = k.h; c.kind = k.kind; c.target = k.target; c.page = k.page; c.label = k.label;
        return c;
    }

    static final class Notebook {
        String id, name;
        String parent = "";             // pasta ("" = raiz)
        long created, modified;
        /** "autor" dos traços no formato do reMarkable (um por caderno, fixo) */
        String author = UUID.randomUUID().toString();
        final ArrayList<Page> pages = new ArrayList<>();

        /** cópia (traços são imutáveis): gravar em segundo plano sem disputar com quem escreve */
        Notebook snapshot() {
            Notebook n = new Notebook();
            n.id = id; n.name = name; n.parent = parent; n.created = created; n.modified = modified; n.author = author;
            for (Page pg : pages) {
                Page c = pg.copy();
                c.id = pg.id;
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

    // ---------- compatibilidade: texto antigo com marcas ("# ", "• ", "[ ] ", "**…**") ----------

    static RichText fromMarked(String marked) {
        RichText r = new RichText();
        if (marked == null || marked.isEmpty()) return r;
        StringBuilder sb = new StringBuilder();
        String[] lines = marked.split("\n", -1);
        for (int i = 0; i < lines.length; i++) {
            String l = lines[i];
            int style = P_PLAIN;
            if (l.startsWith("# ")) { style = P_HEADING; l = l.substring(2); }
            else if (l.startsWith("• ")) { style = P_BULLET; l = l.substring(2); }
            else if (l.startsWith("[ ] ")) { style = P_CHECK; l = l.substring(4); }
            else if (l.startsWith("[x] ") || l.startsWith("[X] ")) { style = P_CHECKED; l = l.substring(4); }
            else if (l.length() >= 4 && l.startsWith("**") && l.endsWith("**")) { style = P_BOLD; l = l.substring(2, l.length() - 2); }
            int start = sb.length();
            sb.append(l);
            if (style != P_PLAIN) r.spans.add(new Span(start, sb.length(), S_PARA, style));
            if (i < lines.length - 1) sb.append('\n');
        }
        r.text = sb.toString();
        return r;
    }

    // ---------- JSON ----------

    static JSONObject toJson(Notebook n) throws JSONException {
        JSONObject o = new JSONObject();
        o.put("format", "timarkable-2");
        o.put("id", n.id);
        o.put("name", n.name);
        o.put("parent", n.parent == null ? "" : n.parent);
        o.put("created", n.created);
        o.put("modified", n.modified);
        o.put("author", n.author);
        JSONArray pages = new JSONArray();
        for (Page pg : n.pages) {
            JSONObject po = new JSONObject();
            po.put("id", pg.id);
            po.put("template", pg.template);
            if (!pg.text.isEmpty()) {
                JSONObject t = new JSONObject();
                t.put("t", pg.text.text);
                JSONArray sp = new JSONArray();
                for (Span s : pg.text.spans) {
                    JSONArray a = new JSONArray();
                    a.put(s.start); a.put(s.end); a.put(s.type); a.put(s.value);
                    sp.put(a);
                }
                t.put("s", sp);
                po.put("rich", t);
            }
            JSONArray ls = new JSONArray();
            for (Layer l : pg.layers) {
                JSONObject lo = new JSONObject();
                lo.put("name", l.name);
                lo.put("visible", l.visible);
                lo.put("strokes", strokesJson(l.strokes));
                if (!l.images.isEmpty()) {
                    JSONArray ia = new JSONArray();
                    for (Image im : l.images) {
                        JSONObject io = new JSONObject();
                        io.put("ref", im.ref);
                        io.put("file", im.file);
                        JSONArray qa = new JSONArray();
                        for (float v : im.q) qa.put((double) v);
                        io.put("q", qa);
                        if (im.latex != null) { io.put("latex", im.latex); io.put("cor", im.latexColor); }
                        ia.put(io);
                    }
                    lo.put("images", ia);
                }
                ls.put(lo);
            }
            po.put("layers", ls);
            if (!pg.links.isEmpty()) {
                JSONArray ks = new JSONArray();
                for (Link k : pg.links) {
                    JSONObject ko = new JSONObject();
                    ko.put("x", (double) k.x); ko.put("y", (double) k.y); ko.put("w", (double) k.w); ko.put("h", (double) k.h);
                    ko.put("kind", k.kind); ko.put("target", k.target); ko.put("page", k.page);
                    ko.put("label", k.label == null ? "" : k.label);
                    ks.put(ko);
                }
                po.put("links", ks);
            }
            pages.put(po);
        }
        o.put("pages", pages);
        return o;
    }

    private static JSONArray strokesJson(ArrayList<Stroke> strokes) throws JSONException {
        JSONArray ss = new JSONArray();
        for (Stroke s : strokes) {
            JSONObject so = new JSONObject();
            so.put("t", s.tool);
            so.put("c", s.color);
            so.put("s", s.size);
            JSONArray pts = new JSONArray();
            for (int i = 0; i < s.p.length; i++) {
                float v = s.p[i];
                int k = i % STRIDE;
                double r = (k < 2) ? Math.round(v * 100.0) / 100.0 : Math.round(v * 1000.0) / 1000.0;
                pts.put(r);
            }
            so.put("p", pts);
            ss.put(so);
        }
        return ss;
    }

    private static void readStrokes(JSONArray ss, ArrayList<Stroke> out) throws JSONException {
        if (ss == null) return;
        for (int j = 0; j < ss.length(); j++) {
            JSONObject so = ss.getJSONObject(j);
            JSONArray pts = so.getJSONArray("p");
            float[] p = new float[pts.length() - pts.length() % STRIDE];
            for (int k = 0; k < p.length; k++) p[k] = (float) pts.getDouble(k);
            if (p.length >= STRIDE) out.add(new Stroke(so.optInt("t"), so.optInt("c"), so.optInt("s", 1), p));
        }
    }

    static Notebook fromJson(JSONObject o) throws JSONException {
        Notebook n = new Notebook();
        n.id = o.getString("id");
        n.name = o.optString("name", "Caderno");
        n.parent = o.optString("parent", "");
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
                String pid = po.optString("id", "");
                if (!pid.isEmpty()) pg.id = pid;
                JSONObject rich = po.optJSONObject("rich");
                if (rich != null) {
                    pg.text.text = rich.optString("t", "");
                    JSONArray sp = rich.optJSONArray("s");
                    if (sp != null) for (int k = 0; k < sp.length(); k++) {
                        JSONArray a = sp.getJSONArray(k);
                        pg.text.spans.add(new Span(a.getInt(0), a.getInt(1), a.getInt(2), a.getInt(3)));
                    }
                } else {
                    pg.text = fromMarked(po.optString("text", ""));      // versões antigas
                }
                JSONArray ls = po.optJSONArray("layers");
                if (ls != null && ls.length() > 0) {
                    pg.layers.clear();
                    for (int k = 0; k < ls.length(); k++) {
                        JSONObject lo = ls.getJSONObject(k);
                        Layer l = new Layer(lo.optString("name", "Camada " + (k + 1)));
                        l.visible = lo.optBoolean("visible", true);
                        readStrokes(lo.optJSONArray("strokes"), l.strokes);
                        JSONArray ia = lo.optJSONArray("images");
                        if (ia != null) for (int m = 0; m < ia.length(); m++) {
                            JSONObject io = ia.getJSONObject(m);
                            Image im = new Image();
                            im.ref = io.optString("ref", Image.newRef());
                            im.file = io.optString("file", "");
                            JSONArray qa = io.optJSONArray("q");
                            if (qa != null) for (int z = 0; z < 8 && z < qa.length(); z++) im.q[z] = (float) qa.getDouble(z);
                            String lx = io.optString("latex", ""); if (!lx.isEmpty()) { im.latex = lx; im.latexColor = io.optInt("cor", 0xFF000000); }
                            if (!im.file.isEmpty()) l.images.add(im);
                        }
                        pg.layers.add(l);
                    }
                } else {
                    readStrokes(po.optJSONArray("strokes"), pg.layers.get(0).strokes);   // versões antigas
                }
                JSONArray ks = po.optJSONArray("links");
                if (ks != null) for (int k = 0; k < ks.length(); k++) {
                    JSONObject ko = ks.getJSONObject(k);
                    Link l = new Link();
                    l.x = (float) ko.optDouble("x", 0); l.y = (float) ko.optDouble("y", 0);
                    l.w = (float) ko.optDouble("w", 100); l.h = (float) ko.optDouble("h", 60);
                    l.kind = ko.optString("kind", "url"); l.target = ko.optString("target", "");
                    l.page = ko.optInt("page", 0); l.label = ko.optString("label", "");
                    pg.links.add(l);
                }
                n.pages.add(pg);
            }
        }
        if (n.pages.isEmpty()) n.pages.add(new Page());
        return n;
    }
}
