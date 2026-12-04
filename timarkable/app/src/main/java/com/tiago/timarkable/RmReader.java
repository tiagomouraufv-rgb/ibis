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
 * Limitações desta versão: traços presos ao texto digitado (grupos "ancorados") vêm sem o
 * deslocamento do texto; as camadas são juntadas numa só.
 * Não depende do Android (dá para testar no computador).
 */
final class RmReader {

    static final class Result {
        final ArrayList<Model.Stroke> strokes = new ArrayList<>();
        String text = "";
    }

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
        final Id id, left, right; final String c; final boolean deleted;
        Ch(Id id, Id left, Id right, String c, boolean deleted) { this.id = id; this.left = left; this.right = right; this.c = c; this.deleted = deleted; }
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
                else if (type == 0x07) readRootText(end, chars, styles);
            } catch (Exception ignored) {
                // bloco que não entendemos: pula
            }
            bb.position(end);
        }
        r.text = buildText(chars, styles);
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

    private void readLine(int end, int version, Result r) {
        tagId(1);                        // grupo (camada)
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
        r.strokes.add(new Model.Stroke(tool, color, size, p));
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
                        chars.add(new Ch(id, left, right, "", true));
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
    }

    /** ordena os caracteres pela posição esquerda/direita (como a rmscene) e monta o texto com os estilos */
    private static String buildText(List<Ch> chars, HashMap<Id, Integer> styles) {
        if (chars.isEmpty()) return "";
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

        StringBuilder out = new StringBuilder();
        StringBuilder para = new StringBuilder();
        Integer st = styles.get(new Id(0, 0));
        int style = st == null ? Model.P_PLAIN : st;
        for (Ch c : ordered) {
            if (c.deleted) continue;
            if (c.c.equals("\n")) {
                out.append(line(style, para.toString())).append('\n');
                para.setLength(0);
                Integer s = styles.get(c.id);
                style = s == null ? Model.P_PLAIN : s;
            } else {
                para.append(c.c);
            }
        }
        out.append(line(style, para.toString()));
        return out.toString();
    }

    private static String line(int style, String t) {
        if (style == Model.P_BOLD) return t.isEmpty() ? "" : "**" + t + "**";
        if (style == 5) style = Model.P_BULLET;     // lista de 2º nível vira lista
        return Model.prefix(style) + t;
    }

    private RmReader() { bb = null; }
}
