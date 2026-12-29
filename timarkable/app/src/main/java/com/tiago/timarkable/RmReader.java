package com.tiago.timarkable;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.PriorityQueue;

/**
 * Lê uma página do reMarkable (arquivo .rm, versão 6) e devolve os traços e o texto digitado no
 * formato do app. Segue a mesma estrutura descrita pela biblioteca aberta rmscene (MIT).
 * Traços presos ao texto digitado (grupos "ancorados") vêm com o deslocamento do texto.
 * Não depende do Android (dá para testar no computador).
 */
final class RmReader {

    static final class Result {
        /** camadas na ordem do reMarkable (de baixo para cima) */
        final ArrayList<Model.Layer> layers = new ArrayList<>();
        Model.RichText text = new Model.RichText();
    }

    // estrutura lida do arquivo
    private final HashMap<Id, Id> treeParent = new HashMap<>();
    private final HashMap<Id, String> labels = new HashMap<>();
    private final HashMap<Id, Boolean> visible = new HashMap<>();
    private final ArrayList<Id> rootOrder = new ArrayList<>();
    private final ArrayList<Id> lineParent = new ArrayList<>();
    /** grupos presos a um caractere do texto (a escrita acompanha o parágrafo): nó -> {caractere, x} */
    private final HashMap<Id, Id> anchorChar = new HashMap<>();
    private final HashMap<Id, Float> anchorX = new HashMap<>();
    /** altura do parágrafo de cada caractere (como o rmc: 71 por linha normal, 150 título, ...) */
    private final HashMap<Id, Float> anchorY = new HashMap<>();
    private double textPosY = 234;
    /** a página tem bloco de texto (pode estar vazio) */
    private boolean hasText = false;
    /** âncoras especiais: a escrita acima do texto e a de baixo dele */
    private static final Id ANTES = new Id(0, 281474976710654L), DEPOIS = new Id(0, 281474976710655L);
    private final ArrayList<Model.Stroke> lines = new ArrayList<>();
    private final ArrayList<Id> imageParent = new ArrayList<>();
    private final ArrayList<Model.Image> images = new ArrayList<>();
    /** registro de figuras da página: id (hex) → nome do PNG */
    private final HashMap<String, String> imageFiles = new HashMap<>();

    private static final class Id implements Comparable<Id> {
        final int a; final long b;
        Id(int a, long b) { this.a = a; this.b = b; }
        @Override public boolean equals(Object o) { return o instanceof Id && ((Id) o).a == a && ((Id) o).b == b; }
        @Override public int hashCode() { return a * 31 + Long.hashCode(b); }
        // ordem de desempate igual à do reMarkable/rmscene: início, depois autor MAIOR primeiro, depois id; fim por último
        private int rank() { return a == -1 ? 0 : (a == -2 ? 2 : 1); }
        @Override public int compareTo(Id o) {
            if (rank() != o.rank()) return Integer.compare(rank(), o.rank());
            return a != o.a ? Integer.compare(o.a, a) : Long.compare(b, o.b);
        }
        boolean isZero() { return a == 0 && b == 0; }
    }

    /** caractere do texto (ou espaço ocupado por um apagado) com sua posição na sequência */
    private static final class Ch {
        final Id id, left, right; final String c; final boolean deleted; final int code;
        Ch(Id id, Id left, Id right, String c, boolean deleted) { this(id, left, right, c, deleted, 0); }
        Ch(Id id, Id left, Id right, String c, boolean deleted, int code) { this.id = id; this.left = left; this.right = right; this.c = c; this.deleted = deleted; this.code = code; }
    }

    private final ByteBuffer bb;

    private RmReader(byte[] data) {
        bb = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
    }

    static Result read(byte[] data) throws Exception {
        if (data.length < RmWriter.HEADER.length) throw new Exception("arquivo .rm curto demais");
        for (int i = 0; i < RmWriter.HEADER.length; i++)
            if (data[i] != RmWriter.HEADER[i]) throw new Exception("não é um arquivo .rm versão 6");
        return new RmReader(data).parse();
    }

    private Result parse() {
        Result r = new Result();
        ArrayList<Ch> chars = new ArrayList<>();
        HashMap<Id, Integer> styles = new HashMap<>();
        bb.position(RmWriter.HEADER.length);
        while (bb.remaining() >= 8) {
            int len = bb.getInt();
            bb.get();                       // sempre 0
            bb.get();                       // versão mínima
            int curV = bb.get() & 0xFF;     // versão atual
            int type = bb.get() & 0xFF;
            int start = bb.position();
            int end = start + len;
            if (end > bb.limit() || len < 0) break;
            try {
                if (type == 0x05) readLine(end, curV, r);
                else if (type == 0x07) { hasText = true; readRootText(end, chars, styles); }
                else if (type == 0x01) readTree();
                else if (type == 0x02) readNode(end);
                else if (type == 0x04) readGroupItem();
                else if (type == 0x0E) readImageRegistry();
                else if (type == 0x0F) readImage();
            } catch (Exception ignored) {
                // bloco que não entendemos: pula
            }
            bb.position(end);
        }
        // Âncoras especiais: quando a página ganha um bloco de texto, mesmo vazio, o reMarkable prende a escrita nelas.
        // A de cima fica no fim do primeiro parágrafo e a de baixo no fim do último (buildText acerta quando há texto).
        // Conferido num caderno real, com o texto vazio em estilo de título: 234 - 88 + 150 = 296 para as duas.
        Integer st0 = styles.get(new Id(0, 0));
        float vazio = hasText ? (float) textPosY - 88f + lineHeight(st0 == null ? Model.P_PLAIN : st0) : 100f;
        anchorY.put(ANTES, vazio);
        anchorY.put(DEPOIS, vazio);
        r.text = buildText(chars, styles, anchorY, (float) textPosY);
        buildLayers(r);
        return r;
    }

    // ---------- primitivas ----------

    private long varuint() {
        long v = 0; int shift = 0;
        while (true) {
            int b = bb.get() & 0xFF;
            v |= (long) (b & 0x7F) << shift;
            if ((b & 0x80) == 0) return v;
            shift += 7;
        }
    }

    private Id crdt() { int a = bb.get() & 0xFF; long b = varuint(); return new Id(a, b); }

    /** lê a marcação seguinte se for (índice, tipo); se não for, volta e devolve false */
    private boolean tag(int index, int type) {
        int p = bb.position();
        if (!bb.hasRemaining()) return false;
        long t = varuint();
        if ((int) (t >> 4) == index && (int) (t & 0xF) == type) return true;
        bb.position(p);
        return false;
    }

    private Id tagId(int index) { return tag(index, 0xF) ? crdt() : null; }
    private Integer tagInt(int index) { return tag(index, 0x4) ? bb.getInt() : null; }
    private Double tagDouble(int index) { return tag(index, 0x8) ? bb.getDouble() : null; }
    private Float tagFloat(int index) { return tag(index, 0x4) ? bb.getFloat() : null; }
    /** sub-bloco: devolve a posição do fim, ou -1 se não houver */
    private int sub(int index) { return tag(index, 0xC) ? bb.getInt() + bb.position() : -1; }

    // ---------- traços ----------

    private void readTree() {
        Id tree = tagId(1);
        tagId(2);
        if (tag(3, 0x1)) bb.get();
        int e = sub(4);
        if (e < 0 || tree == null) return;
        Id parent = tagId(1);
        if (parent != null) treeParent.put(tree, parent);
    }

    private void readNode(int end) {
        Id node = tagId(1);
        if (node == null) return;
        int e = sub(2);
        if (e >= 0) {
            tagId(1);
            int e2 = sub(2);
            if (e2 >= 0) {
                int blen = (int) varuint();
                bb.get();
                byte[] bs = new byte[Math.max(0, Math.min(blen, e2 - bb.position()))];
                bb.get(bs);
                labels.put(node, new String(bs, StandardCharsets.UTF_8));
            }
            bb.position(e);
        }
        int e3 = sub(3);
        if (e3 >= 0) {
            tagId(1);
            if (tag(2, 0x1)) visible.put(node, bb.get() != 0);
            bb.position(e3);
        }
        // âncora no texto (campo 7) e x da âncora (campo 10)
        while (bb.position() < end) {
            long t = varuint();
            int idx = (int) (t >> 4), typ = (int) (t & 0xF);
            if (typ == 0xC) {
                int len = bb.getInt(), st = bb.position();
                if (idx == 7) { tagId(1); Id a = tagId(2); if (a != null) anchorChar.put(node, a); }
                else if (idx == 10) { tagId(1); Float f = tagFloat(2); if (f != null) anchorX.put(node, f); }
                bb.position(st + len);
            } else if (typ == 0xF) crdt();
            else if (typ == 0x4) bb.getInt();
            else if (typ == 0x8) bb.getDouble();
            else if (typ == 0x1) bb.get();
            else break;
        }
    }

    private void readGroupItem() {
        Id parent = tagId(1);
        tagId(2); tagId(3); tagId(4); tagInt(5);
        int e = sub(6);
        if (e < 0 || parent == null) return;
        bb.get();
        Id value = tagId(2);
        if (value != null && parent.a == 0 && parent.b == 1) rootOrder.add(value);
    }

    /** junta os traços por camada (grupos dentro de uma camada contam como a camada) */
    private void buildLayers(Result r) {
        final Id ROOT = new Id(0, 1);
        ArrayList<Id> order = new ArrayList<>(rootOrder);
        for (Id t : treeParent.keySet()) if (ROOT.equals(treeParent.get(t)) && !order.contains(t)) order.add(t);
        if (order.isEmpty()) order.add(new Id(0, 11));
        HashMap<Id, Model.Layer> byId = new HashMap<>();
        for (Id t : order) {
            String name = labels.get(t);
            Model.Layer l = new Model.Layer(name == null || name.isEmpty() ? "Camada " + (r.layers.size() + 1) : name);
            Boolean v = visible.get(t);
            l.visible = v == null || v;
            r.layers.add(l);
            byId.put(t, l);
        }
        for (int i = 0; i < lines.size(); i++) {
            float[] off = offset(lineParent.get(i));
            if (off[0] != 0f || off[1] != 0f) {
                float[] p = lines.get(i).p;
                for (int k = 0; k < p.length; k += Model.STRIDE) { p[k] += off[0]; p[k + 1] += off[1]; }
            }
        }
        for (int i = 0; i < images.size(); i++) {
            float[] off = offset(imageParent.get(i));
            if (off[0] != 0f || off[1] != 0f) for (int k = 0; k < 8; k += 2) { images.get(i).q[k] += off[0]; images.get(i).q[k + 1] += off[1]; }
        }
        for (int i = 0; i < lines.size(); i++) {
            Id g = lineParent.get(i);
            int guard = 0;
            while (g != null && !byId.containsKey(g) && guard++ < 20) g = treeParent.get(g);
            Model.Layer l = g != null ? byId.get(g) : null;
            (l != null ? l : r.layers.get(0)).strokes.add(lines.get(i));
        }
        for (int i = 0; i < images.size(); i++) {
            Model.Image im = images.get(i);
            String f = imageFiles.get(im.ref);
            if (f == null || f.isEmpty()) continue;
            im.file = f;
            Id g = imageParent.get(i);
            int guard = 0;
            while (g != null && !byId.containsKey(g) && guard++ < 20) g = treeParent.get(g);
            Model.Layer l = g != null ? byId.get(g) : null;
            (l != null ? l : r.layers.get(0)).images.add(im);
        }
    }

    /** deslocamento dos grupos presos ao texto (nó do item e os de cima dele) */
    private float[] offset(Id node) {
        float dx = 0f, dy = 0f;
        int guard = 0;
        Id n = node;
        while (n != null && guard++ < 30) {
            Id a = anchorChar.get(n);
            if (a != null) {
                Float x = anchorX.get(n), y = anchorY.get(a);
                dx += x == null ? 0f : x;
                dy += y == null ? 0f : y;
            }
            Id up = treeParent.get(n);
            if (up == null || up.equals(n)) break;
            n = up;
        }
        return new float[]{dx, dy};
    }

    // ---------- figuras (reMarkable 3.28+) ----------

    private void readImageRegistry() {
        int e = sub(1);
        if (e < 0) return;
        long n = varuint();
        for (long i = 0; i < n && bb.position() < e; i++) {
            int ee = sub(0);
            if (ee < 0) return;
            byte[] u = new byte[16];
            bb.get(u);
            int e1 = sub(1);
            if (e1 >= 0) {
                tagId(1);
                int e2 = sub(2);
                if (e2 >= 0) {
                    int blen = (int) varuint();
                    bb.get();
                    byte[] bs = new byte[Math.max(0, Math.min(blen, e2 - bb.position()))];
                    bb.get(bs);
                    imageFiles.put(RmWriter.toHex(u), new String(bs, StandardCharsets.UTF_8));
                }
            }
            bb.position(ee);
        }
    }

    private void readImage() {
        Id parent = tagId(1);
        tagId(2); tagId(3); tagId(4); tagInt(5);
        int vEnd = sub(6);
        if (vEnd < 0 || parent == null) return;     // figura apagada
        if ((bb.get() & 0xFF) != 7) return;
        int e1 = sub(1);
        if (e1 < 0) return;
        tagId(1);
        int e2 = sub(2);
        if (e2 < 0) return;
        byte[] u = new byte[16];
        bb.get(u);
        bb.position(e1);
        tagId(2);
        int e3 = sub(3);
        if (e3 < 0) return;
        long n = varuint();
        if (n < 16) return;
        float[] v = new float[(int) n];
        for (int i = 0; i < n; i++) v[i] = bb.getFloat();
        Model.Image im = new Model.Image();
        im.ref = RmWriter.toHex(u);
        // 4 vértices (x, y, u, v): guarda cada canto pela coordenada de textura
        for (int k = 0; k < 4; k++) {
            float x = v[k * 4] + Model.PAGE_W / 2f, y = v[k * 4 + 1], tu = v[k * 4 + 2], tv = v[k * 4 + 3];
            int c = tv < 0.5f ? (tu < 0.5f ? 0 : 1) : (tu < 0.5f ? 3 : 2);
            im.q[c * 2] = x; im.q[c * 2 + 1] = y;
        }
        images.add(im);
        imageParent.add(parent);
    }

    private void readLine(int end, int version, Result r) {
        Id parentGroup = tagId(1);       // grupo (camada)
        tagId(2);                        // id do item
        tagId(3);
        tagId(4);
        tagInt(5);                       // apagados
        int vEnd = sub(6);
        if (vEnd < 0) return;            // item apagado: sem traço
        int itemType = bb.get() & 0xFF;
        if (itemType != 3) return;
        int rmTool = tagInt(1);
        int rmColor = tagInt(2);
        Double thick = tagDouble(3);
        tagFloat(4);
        int pEnd = sub(5);
        if (pEnd < 0) return;
        int psize = version >= 2 ? 14 : 24;
        int n = (pEnd - bb.position()) / psize;
        float[] p = new float[n * Model.STRIDE];
        for (int i = 0; i < n; i++) {
            float x = bb.getFloat(), y = bb.getFloat();
            float pressure;
            if (version >= 2) {
                bb.getShort(); bb.getShort(); bb.get();          // velocidade, largura, direção
                pressure = (bb.get() & 0xFF) / 255f;
            } else {
                bb.getFloat(); bb.getFloat(); bb.getFloat();     // velocidade, direção, largura
                pressure = bb.getFloat();
            }
            p[i * Model.STRIDE] = x + Model.PAGE_W / 2f;
            p[i * Model.STRIDE + 1] = y;
            p[i * Model.STRIDE + 2] = Math.max(0f, Math.min(1f, pressure));
            p[i * Model.STRIDE + 3] = 0f;
        }
        bb.position(pEnd);
        Integer rgba = null;
        while (bb.position() < vEnd) {
            Integer c = tagInt(8);
            if (c != null) { rgba = c; break; }
            if (tagId(6) == null && tagId(7) == null) break;
        }
        if (n == 0) return;
        int tool = appTool(rmTool);
        if (tool < 0) return;            // borracha e afins: não é traço visível
        int size = thick == null ? 1 : (int) Math.max(0, Math.min(2, Math.round(thick) - 1));
        int color = appColor(rmColor, rgba);
        lines.add(new Model.Stroke(tool, color, size, p));
        lineParent.add(parentGroup);
    }

    static int appTool(int rm) {
        switch (rm) {
            case 2: case 15: return Pens.BALLPOINT;
            case 4: case 17: return Pens.FINELINER;
            case 3: case 16: return Pens.MARKER;
            case 1: case 14: return Pens.PENCIL;
            case 5: case 18: case 23: return Pens.HIGHLIGHTER;
            case 21: return Pens.CALLIGRAPHY;
            case 7: case 13: return Pens.MECH_PENCIL;
            case 0: case 12: return Pens.PAINTBRUSH;
            case 6: case 8: return -1;
            default: return Pens.BALLPOINT;
        }
    }

    static int appColor(int rm, Integer rgba) {
        switch (rm) {
            case 1: return 1;
            case 2: return 2;
            case 6: return 3;
            case 7: return 4;
            case 4: case 10: return 5;
            case 3: case 13: return 6;
            case 5: case 12: return 7;
            case 11: return 3;
            case 9: {
                if (rgba == null) return 6;
                int r = (rgba >> 16) & 0xFF, g = (rgba >> 8) & 0xFF, b = rgba & 0xFF;
                // a cor mais próxima entre as do app
                int best = 6; long bestD = Long.MAX_VALUE;
                for (int i = 0; i < Pens.COLORS.length; i++) {
                    int c = Pens.COLORS[i];
                    long dr = r - ((c >> 16) & 0xFF), dg = g - ((c >> 8) & 0xFF), db = b - (c & 0xFF);
                    long d = dr * dr + dg * dg + db * db;
                    if (i != 0 && d < bestD) { bestD = d; best = i; }
                }
                return best;
            }
            default: return 0;
        }
    }

    // ---------- texto digitado ----------

    private void readRootText(int end, ArrayList<Ch> chars, HashMap<Id, Integer> styles) {
        tagId(1);
        int s2 = sub(2);
        if (s2 < 0) return;
        int s21 = sub(1);
        if (s21 >= 0) {
            int s211 = sub(1);
            if (s211 >= 0) {
                long count = varuint();
                for (long k = 0; k < count; k++) {
                    int itEnd = sub(0);
                    if (itEnd < 0) break;
                    Id id = tagId(2), left = tagId(3), right = tagId(4);
                    Integer del = tagInt(5);
                    String val = "";
                    Integer fmt = null;
                    int sEnd = sub(6);
                    if (sEnd >= 0) {
                        int blen = (int) varuint();
                        bb.get();
                        byte[] bs = new byte[blen];
                        bb.get(bs);
                        val = new String(bs, StandardCharsets.UTF_8);
                        if (bb.position() < sEnd) fmt = tagInt(2);
                        bb.position(sEnd);
                    }
                    bb.position(itEnd);
                    if (id == null) continue;
                    if (left == null) left = new Id(0, 0);
                    if (right == null) right = new Id(0, 0);
                    if (del != null && del > 0) {
                        // espaço de caracteres apagados: entram na ordem, mas não no texto
                        Id cur = id, l = left;
                        for (int i = 0; i < del; i++) {
                            Id next = new Id(cur.a, cur.b + 1);
                            chars.add(new Ch(cur, l, i == del - 1 ? right : next, "", true));
                            l = cur; cur = next;
                        }
                    } else if (fmt != null) {
                        chars.add(new Ch(id, left, right, "", true, fmt));
                    } else if (!val.isEmpty()) {
                        int[] cps = val.codePoints().toArray();
                        Id cur = id, l = left;
                        for (int i = 0; i < cps.length; i++) {
                            Id next = new Id(cur.a, cur.b + 1);
                            chars.add(new Ch(cur, l, i == cps.length - 1 ? right : next, new String(Character.toChars(cps[i])), false));
                            l = cur; cur = next;
                        }
                    }
                }
            }
            bb.position(s21);
        }
        int s22 = sub(2);
        if (s22 >= 0) {
            int s221 = sub(1);
            if (s221 >= 0) {
                long count = varuint();
                for (long k = 0; k < count; k++) {
                    Id key = crdt();
                    tagId(1);
                    int fEnd = sub(2);
                    if (fEnd < 0) break;
                    bb.get();                       // sempre 17
                    int style = bb.get() & 0xFF;
                    bb.position(fEnd);
                    styles.put(key, style);
                }
            }
            bb.position(s22);
        }
        bb.position(s2);
        int s3 = sub(3);
        if (s3 >= 0 && s3 - bb.position() >= 16) { bb.getDouble(); textPosY = bb.getDouble(); }
    }

    /** ordena os caracteres pela posição esquerda/direita (como a rmscene) e monta o texto com os estilos */
    private static Model.RichText buildText(List<Ch> chars, HashMap<Id, Integer> styles, HashMap<Id, Float> anchorY, float posY) {
        if (chars.isEmpty()) return new Model.RichText();
        HashMap<Id, Ch> byId = new HashMap<>();
        for (Ch c : chars) byId.put(c.id, c);
        final Id START = new Id(-1, 0), END = new Id(-2, 0);
        HashMap<Id, Integer> indeg = new HashMap<>();
        HashMap<Id, ArrayList<Id>> deps = new HashMap<>();
        for (Ch c : byId.values()) {
            Id l = (c.left.isZero() || !byId.containsKey(c.left)) ? START : c.left;
            Id rt = (c.right.isZero() || !byId.containsKey(c.right)) ? END : c.right;
            indeg.merge(c.id, 1, Integer::sum);
            deps.computeIfAbsent(l, k -> new ArrayList<>()).add(c.id);
            indeg.merge(rt, 1, Integer::sum);
            deps.computeIfAbsent(c.id, k -> new ArrayList<>()).add(rt);
        }
        indeg.putIfAbsent(START, 0);
        PriorityQueue<Id> q = new PriorityQueue<>();
        for (Id k : indeg.keySet()) if (indeg.get(k) == 0) q.add(k);
        ArrayList<Ch> ordered = new ArrayList<>();
        java.util.HashSet<Id> seen = new java.util.HashSet<>();
        while (!q.isEmpty()) {
            Id id = q.poll();
            if (!seen.add(id)) continue;
            Ch c = byId.get(id);
            if (c != null) ordered.add(c);
            ArrayList<Id> ds = deps.get(id);
            if (ds != null) for (Id d : ds) {
                int v = indeg.merge(d, -1, Integer::sum);
                if (v == 0) q.add(d);
            }
        }
        // caracteres que ficaram de fora (ciclos): vão no fim, na ordem do arquivo
        for (Ch c : chars) if (!seen.contains(c.id)) ordered.add(c);

        Model.RichText rt = new Model.RichText();
        StringBuilder out = new StringBuilder();
        Integer st = styles.get(new Id(0, 0));
        int style = st == null ? Model.P_PLAIN : st;
        int paraStart = 0;
        boolean bold = false, ital = false;
        int boldStart = 0, italStart = 0;
        float ypos = posY - 88f;
        anchorY.put(new Id(0, 0), ypos);
        boolean primeiro = true;
        for (Ch c : ordered) {
            if (!"\n".equals(c.c)) anchorY.put(c.id, ypos);
            else {
                ypos += lineHeight(style);
                anchorY.put(c.id, ypos);
                if (primeiro) { anchorY.put(ANTES, ypos); primeiro = false; }
            }
            if (c.code != 0) {
                int pos = out.length();
                if (c.code == 1 && !bold) { bold = true; boldStart = pos; }
                else if (c.code == 2 && bold) { bold = false; if (pos > boldStart) rt.spans.add(new Model.Span(boldStart, pos, Model.S_BOLD, 1)); }
                else if (c.code == 3 && !ital) { ital = true; italStart = pos; }
                else if (c.code == 4 && ital) { ital = false; if (pos > italStart) rt.spans.add(new Model.Span(italStart, pos, Model.S_ITALIC, 1)); }
                continue;
            }
            if (c.deleted) continue;
            if (c.c.equals("\n")) {
                if (style == 5) style = Model.P_BULLET;
                if (style != Model.P_PLAIN && style != 0) rt.spans.add(new Model.Span(paraStart, out.length(), Model.S_PARA, style));
                out.append('\n');
                paraStart = out.length();
                Integer s2 = styles.get(c.id);
                style = s2 == null ? Model.P_PLAIN : s2;
            } else {
                out.append(c.c);
            }
        }
        ypos += lineHeight(style);
        if (primeiro) anchorY.put(ANTES, ypos);
        anchorY.put(DEPOIS, ypos);
        if (bold && out.length() > boldStart) rt.spans.add(new Model.Span(boldStart, out.length(), Model.S_BOLD, 1));
        if (ital && out.length() > italStart) rt.spans.add(new Model.Span(italStart, out.length(), Model.S_ITALIC, 1));
        if (style == 5) style = Model.P_BULLET;
        if (style != Model.P_PLAIN && style != 0) rt.spans.add(new Model.Span(paraStart, out.length(), Model.S_PARA, style));
        rt.text = out.toString();
        return rt;
    }

    private static float lineHeight(int style) {
        switch (style) {
            case 1: return 71f;
            case 2: return 150f;
            case 3: return 70f;
            case 4: case 5: case 6: case 7: return 35f;
            default: return 70f;
        }
    }

    private RmReader() { bb = null; }
}
