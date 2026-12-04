package com.tiago.timarkable;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * Grava uma página no formato de traços do reMarkable (arquivo .rm, versão 6), o mesmo que o
 * reMarkable 3.x usa. Estrutura e codificação seguem a biblioteca aberta rmscene (MIT), conferidas
 * com arquivos reais do reMarkable: blocos AuthorIds, MigrationInfo, PageInfo, SceneInfo, SceneTree,
 * dois TreeNode (raiz e "Layer 1"), o item de grupo da camada e um item de linha por traço.
 * Não depende do Android (dá para testar no computador).
 */
final class RmWriter {
    static final byte[] HEADER = "reMarkable .lines file, version=6          ".getBytes(StandardCharsets.US_ASCII);

    // tipos de marcação dentro dos blocos
    private static final int T_ID = 0xF, T_LEN4 = 0xC, T_BYTE8 = 0x8, T_BYTE4 = 0x4, T_BYTE1 = 0x1;

    // canetas e cores do reMarkable (ids do formato)
    static final int RM_BALLPOINT = 15, RM_FINELINER = 17, RM_MARKER = 16, RM_PENCIL = 14, RM_HIGHLIGHTER = 18, RM_CALLIGRAPHY = 21,
            RM_MECH_PENCIL = 13, RM_PAINTBRUSH = 12;
    static final int RM_BLACK = 0, RM_GRAY = 1, RM_WHITE = 2, RM_BLUE = 6, RM_RED = 7, RM_HIGHLIGHT = 9,
            RM_GREEN_2 = 10, RM_MAGENTA = 12, RM_YELLOW_2 = 13;

    static int rmTool(int tool) {
        switch (tool) {
            case Pens.FINELINER: return RM_FINELINER;
            case Pens.MARKER: return RM_MARKER;
            case Pens.PENCIL: return RM_PENCIL;
            case Pens.HIGHLIGHTER: return RM_HIGHLIGHTER;
            case Pens.CALLIGRAPHY: return RM_CALLIGRAPHY;
            case Pens.MECH_PENCIL: return RM_MECH_PENCIL;
            case Pens.PAINTBRUSH: return RM_PAINTBRUSH;
            default: return RM_BALLPOINT;
        }
    }

    /** cores do app (Pens.COLORS) para as do reMarkable */
    static int rmColor(int idx) {
        switch (idx) {
            case 1: return RM_GRAY;
            case 2: return RM_WHITE;
            case 3: return RM_BLUE;
            case 4: return RM_RED;
            case 5: return RM_GREEN_2;
            case 6: return RM_YELLOW_2;
            case 7: return RM_MAGENTA;
            default: return RM_BLACK;
        }
    }

    // ---------- página ----------

    /** id do 1º caractere do texto digitado (os seguintes são sequenciais); longe dos ids dos traços */
    static final long TEXT_BASE = 1_000_000L;

    /** um "átomo" do texto: um caractere ou um código de formatação (1/2 negrito, 3/4 itálico) */
    private static final class Atom {
        final String ch; final int code;
        Atom(String ch, int code) { this.ch = ch; this.code = code; }
    }

    static byte[] page(Model.Page pg, String authorUuid) {
        final Model.RichText rt = pg.text;
        final String text = rt.text == null ? "" : rt.text;
        // parágrafos e átomos (caracteres + códigos de negrito/itálico, como o reMarkable grava)
        final ArrayList<Integer> paraStyles = new ArrayList<>();
        final ArrayList<Atom> atoms = new ArrayList<>();
        final ArrayList<Integer> newlineAtom = new ArrayList<>();     // índice do átomo de cada "\n"
        if (!text.isEmpty()) {
            paraStyles.add(rt.paraStyleAt(0));
            boolean bold = false, ital = false;
            int i = 0;
            while (i < text.length()) {
                int cp = text.codePointAt(i);
                int n = Character.charCount(cp);
                if (cp == '\n') {
                    if (bold) { atoms.add(new Atom(null, 2)); bold = false; }
                    if (ital) { atoms.add(new Atom(null, 4)); ital = false; }
                    newlineAtom.add(atoms.size());
                    atoms.add(new Atom("\n", 0));
                    paraStyles.add(rt.paraStyleAt(i + 1));
                } else {
                    boolean b = has(rt, Model.S_BOLD, i), it = has(rt, Model.S_ITALIC, i);
                    if (b != bold) { atoms.add(new Atom(null, b ? 1 : 2)); bold = b; }
                    if (it != ital) { atoms.add(new Atom(null, it ? 3 : 4)); ital = it; }
                    atoms.add(new Atom(new String(Character.toChars(cp)), 0));
                }
                i += n;
            }
            if (bold) atoms.add(new Atom(null, 2));
            if (ital) atoms.add(new Atom(null, 4));
        }
        final int lines = paraStyles.size();
        final int chars = text.codePointCount(0, text.length());
        final List<Model.Layer> layers = pg.layers;
        final int nl = Math.max(1, layers.size());

        Buf out = new Buf();
        out.bytes(HEADER);

        // 1. autores: id 1 = este caderno
        block(out, 0x09, 1, 1, b -> {
            b.varuint(1);
            sub(b, 0, s -> {
                s.varuint(16);
                s.bytes(uuidBytesLE(UUID.fromString(authorUuid)));
                s.u16(1);
            });
        });
        // 2. migração
        block(out, 0x00, 1, 1, b -> {
            id(b, 1, 1, 1);
            bool(b, 2, true);
            bool(b, 3, false);
        });
        // 3. informações da página
        block(out, 0x0A, 0, 1, b -> {
            int4(b, 1, 1);
            int4(b, 2, 0);
            int4(b, 3, lines > 0 ? chars + 1 : 0);
            int4(b, 4, lines);
            int4(b, 5, 0);
        });
        // 4. cena (camada atual, fundo visível)
        block(out, 0x0D, 0, 1, b -> {
            sub(b, 1, s -> { id(s, 1, 0, 0); id(s, 2, 0, 0); });
            sub(b, 2, s -> { id(s, 1, 0, 0); bool(s, 2, true); });
            sub(b, 3, s -> { id(s, 1, 0, 0); bool(s, 2, true); });
        });
        // 4b. registro das figuras da página (id → arquivo PNG na pasta da página), como no reMarkable 3.28+
        final java.util.LinkedHashMap<String, String> refs = new java.util.LinkedHashMap<>();
        for (Model.Layer l : layers) for (Model.Image im : l.images) if (!refs.containsKey(im.ref)) refs.put(im.ref, im.file);
        if (!refs.isEmpty()) {
            block(out, 0x0E, 3, 3, b -> sub(b, 1, s -> {
                s.varuint(refs.size());
                long ts = IMG_BASE;
                for (java.util.Map.Entry<String, String> en : refs.entrySet()) {
                    final long t = ts++;
                    sub(s, 0, e -> {
                        e.bytes(hex16(en.getKey()));
                        lwwString(e, 1, 1, t, en.getValue());
                        sub(e, 2, l -> { id(l, 1, 0, 0); sub(l, 2, v -> bool(v, 1, false)); });
                    });
                }
            }));
        }
        // 5. árvore: cada camada pendurada na raiz (0,1)
        for (int L = 0; L < nl; L++) {
            final int part = layerPart(L); final long node = layerNode(L);
            block(out, 0x01, 1, 1, b -> {
                id(b, 1, part, node);
                id(b, 2, 0, 0);
                bool(b, 3, true);
                sub(b, 4, s -> id(s, 1, 0, 1));
            });
        }
        // 5b. texto digitado (um bloco de texto por página, como no reMarkable)
        if (lines > 0) block(out, 0x07, 1, 1, b -> rootText(b, atoms, paraStyles, newlineAtom));
        // 6. nó raiz
        block(out, 0x02, 1, 2, b -> {
            id(b, 1, 0, 1);
            lwwString(b, 2, 0, 0, "");
            sub(b, 3, s -> { id(s, 1, 0, 0); bool(s, 2, true); });
        });
        // 7. um nó por camada (nome e se está visível)
        for (int L = 0; L < nl; L++) {
            final int part = layerPart(L); final long node = layerNode(L);
            final String name = L < layers.size() ? layers.get(L).name : "Layer 1";
            final boolean vis = L >= layers.size() || layers.get(L).visible;
            block(out, 0x02, 1, 2, b -> {
                id(b, 1, part, node);
                lwwString(b, 2, part, node + 1, name == null || name.isEmpty() ? "Layer" : name);
                sub(b, 3, s -> { id(s, 1, 0, 0); bool(s, 2, vis); });
            });
        }
        // 8. cada camada como item da raiz, em ordem (de baixo para cima)
        for (int L = 0; L < nl; L++) {
            final int part = layerPart(L); final long node = layerNode(L);
            final int lpart = L == 0 ? 0 : layerPart(L - 1);
            final long left = L == 0 ? 0 : layerNode(L - 1) + 2;
            block(out, 0x04, 1, 1, b -> {
                id(b, 1, 0, 1);
                id(b, 2, part, node + 2);
                id(b, 3, lpart, left);
                id(b, 4, 0, 0);
                int4(b, 5, 0);
                sub(b, 6, s -> { s.u8(2); id(s, 2, part, node); });
            });
        }
        // 9. em cada camada: primeiro as figuras, depois um item de linha por traço,
        //    encadeados (cada um "à direita" do anterior)
        long next = 14;
        long nextImg = IMG_BASE + 10_000;
        for (int L = 0; L < layers.size(); L++) {
            final int part = layerPart(L); final long node = layerNode(L);
            long prev = -1;
            for (final Model.Image im : layers.get(L).images) {
                final long itemId = next++;
                final long leftId = prev < 0 ? 0 : prev;
                final int leftPart = prev < 0 ? 0 : 1;
                final long tsRef = nextImg++, tsGeo = nextImg++;
                block(out, 0x0F, 2, 2, b -> {
                    id(b, 1, part, node);
                    id(b, 2, 1, itemId);
                    id(b, 3, leftPart, leftId);
                    id(b, 4, 0, 0);
                    int4(b, 5, 0);
                    sub(b, 6, s -> {
                        s.u8(7);
                        sub(s, 1, a -> { id(a, 1, 1, tsRef); sub(a, 2, u -> u.bytes(hex16(im.ref))); });
                        id(s, 2, 1, tsGeo);
                        sub(s, 3, v -> {
                            v.varuint(16);
                            float[] uv = {0, 0, 1, 0, 1, 1, 0, 1};
                            for (int k = 0; k < 4; k++) {
                                v.f32(im.q[k * 2] - Model.PAGE_W / 2f);
                                v.f32(im.q[k * 2 + 1]);
                                v.f32(uv[k * 2]);
                                v.f32(uv[k * 2 + 1]);
                            }
                        });
                        sub(s, 4, ix -> { ix.varuint(6); for (int k : new int[]{0, 1, 2, 2, 3, 0}) ix.u32(k); });
                        id(s, 5, 1, itemId);
                    });
                });
                prev = itemId;
            }
            for (final Model.Stroke st : layers.get(L).strokes) {
                final long itemId = next++;
                final long leftId = prev < 0 ? 0 : prev;
                final int leftPart = prev < 0 ? 0 : 1;
                block(out, 0x05, 2, 2, b -> {
                    id(b, 1, part, node);
                    id(b, 2, 1, itemId);
                    id(b, 3, leftPart, leftId);
                    id(b, 4, 0, 0);
                    int4(b, 5, 0);
                    sub(b, 6, s -> {
                        s.u8(3);
                        line(s, st);
                    });
                });
                prev = itemId;
            }
        }
        return out.toByteArray();
    }

    /** ids dos registros e das marcas de tempo das figuras (longe dos traços e do texto) */
    static final long IMG_BASE = 2_000_000L;

    static byte[] hex16(String h) {
        byte[] b = new byte[16];
        for (int i = 0; i < 16 && i * 2 + 1 < h.length(); i++) b[i] = (byte) Integer.parseInt(h.substring(i * 2, i * 2 + 2), 16);
        return b;
    }

    static String toHex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02x", x & 0xFF));
        return sb.toString();
    }

    /** ids das camadas: a 1ª é a (0,11) de sempre; as outras ficam em (2, 100 + 10k) */
    static int layerPart(int L) { return L == 0 ? 0 : 2; }
    static long layerNode(int L) { return L == 0 ? 11 : 100 + 10L * L; }

    private static boolean has(Model.RichText rt, int type, int pos) {
        for (Model.Span s : rt.spans) if (s.type == type && s.start <= pos && pos < s.end) return true;
        return false;
    }

    private static void rootText(Buf b, List<Atom> atoms, List<Integer> paraStyles, List<Integer> newlineAtom) {
        id(b, 1, 0, 0);
        sub(b, 2, s -> {
            // itens: trechos de caracteres seguidos viram um item; cada código de formatação é um item.
            // O átomo k tem o id (1, TEXT_BASE + k); cada item fica "à direita" do anterior.
            final ArrayList<int[]> items = new ArrayList<>();          // {início, fim} em átomos
            int k = 0;
            while (k < atoms.size()) {
                int e = k + 1;
                if (atoms.get(k).ch != null) while (e < atoms.size() && atoms.get(e).ch != null) e++;
                items.add(new int[]{k, e});
                k = e;
            }
            sub(s, 1, s1 -> sub(s1, 1, s2 -> {
                s2.varuint(items.size());
                for (int[] it : items) {
                    sub(s2, 0, o -> {
                        id(o, 2, 1, TEXT_BASE + it[0]);
                        if (it[0] == 0) id(o, 3, 0, 0); else id(o, 3, 1, TEXT_BASE + it[0] - 1);
                        id(o, 4, 0, 0);
                        int4(o, 5, 0);
                        Atom a0 = atoms.get(it[0]);
                        if (a0.ch == null) {
                            // código de formatação: texto vazio + o código
                            sub(o, 6, st -> { st.varuint(0); st.u8(1); int4(st, 2, a0.code); });
                        } else {
                            StringBuilder sb = new StringBuilder();
                            for (int j = it[0]; j < it[1]; j++) sb.append(atoms.get(j).ch);
                            byte[] bs = sb.toString().getBytes(StandardCharsets.UTF_8);
                            sub(o, 6, st -> { st.varuint(bs.length); st.u8(1); st.bytes(bs); });
                        }
                    });
                }
            }));
            // estilo de cada parágrafo: o 1º fica no id (0,0); os outros no id da quebra de linha que os precede
            sub(s, 2, s1 -> sub(s1, 1, s2 -> {
                s2.varuint(paraStyles.size());
                for (int i = 0; i < paraStyles.size(); i++) {
                    if (i == 0) { s2.u8(0); s2.varuint(0); }
                    else { s2.u8(1); s2.varuint(TEXT_BASE + newlineAtom.get(i - 1)); }
                    id(s2, 1, 1, 1);
                    final int style = paraStyles.get(i);
                    sub(s2, 2, f -> { f.u8(17); f.u8(style); });
                }
            }));
        });
        sub(b, 3, s -> { s.f64(-468.0); s.f64(234.0); });
        float4(b, 4, 936f);
    }

    private static void line(Buf b, Model.Stroke st) {
        int tool = rmTool(st.tool);
        boolean hl = st.tool == Pens.HIGHLIGHTER;
        int4(b, 1, tool);
        int4(b, 2, hl ? RM_HIGHLIGHT : rmColor(st.color));
        double8(b, 3, 1.0 + Math.max(0, Math.min(2, st.size)));
        float4(b, 4, 0f);
        sub(b, 5, s -> {
            final int S = Model.STRIDE;
            int n = st.count();
            float b0 = Pens.base(st.tool, st.size);
            for (int i = 0; i < n; i++) {
                float x = st.p[i * S], y = st.p[i * S + 1], pr = st.p[i * S + 2];
                float dx = 0, dy = 0;
                if (i > 0) { dx = x - st.p[(i - 1) * S]; dy = y - st.p[(i - 1) * S + 1]; }
                else if (n > 1) { dx = st.p[S] - x; dy = st.p[S + 1] - y; }
                float w = Pens.width(st.tool, b0, pr, dx, dy);
                double dist = Math.sqrt(dx * dx + dy * dy);
                int dir = (int) Math.round(((Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI)) * 255 / (2 * Math.PI)) & 0xFF;
                // no reMarkable x vai de -702 a 702 (centro da página = 0) e y começa em 0 no alto
                s.f32(x - Model.PAGE_W / 2f);
                s.f32(y);
                s.u16(clamp((int) Math.round(dist * 4), 0, 65535));        // velocidade (aproximada)
                s.u16(clamp(Math.round(w * 4f), 1, 65535));                 // largura × 4
                s.u8(i == 0 && n == 1 ? 0 : dir);                           // direção (0–255)
                s.u8(clamp(Math.round(pr * 255f), 0, 255));                 // pressão (0–255)
            }
        });
        id(b, 6, 0, 1);
        if (hl) {
            int c = Pens.color(st.color == 0 ? 6 : st.color);
            int r = (c >> 16) & 0xFF, g = (c >> 8) & 0xFF, bl = c & 0xFF;
            // a cor vai como BGRA num inteiro de 32 bits
            int4(b, 8, bl | (g << 8) | (r << 16) | (0xFF << 24));
        }
    }

    // ---------- conteúdo e metadados do caderno (.content e .metadata do reMarkable) ----------

    static final String[] RM_TEMPLATES = {"Blank", "P Lines medium", "P Grid medium", "P Dots S"};

    static String rmTemplate(String key) {
        for (int i = 0; i < Templates.KEYS.length; i++) if (Templates.KEYS[i].equals(key)) return RM_TEMPLATES[i];
        return RM_TEMPLATES[0];
    }

    /** índice de ordem das páginas: textos que crescem em ordem alfabética ("baaa", "baab", …) */
    static String pageIdx(int i) {
        char[] c = new char[3];
        for (int k = 2; k >= 0; k--) { c[k] = (char) ('a' + i % 26); i /= 26; }
        return "b" + new String(c);
    }

    static String contentJson(Model.Notebook n) {
        StringBuilder pages = new StringBuilder();
        for (int i = 0; i < n.pages.size(); i++) {
            Model.Page pg = n.pages.get(i);
            if (i > 0) pages.append(",\n");
            pages.append("            {\n")
                 .append("                \"id\": ").append(q(pg.id)).append(",\n")
                 .append("                \"idx\": { \"timestamp\": \"1:2\", \"value\": ").append(q(pageIdx(i))).append(" },\n")
                 .append("                \"template\": { \"timestamp\": \"1:1\", \"value\": ").append(q(rmTemplate(pg.template))).append(" }\n")
                 .append("            }");
        }
        return "{\n"
                + "    \"cPages\": {\n"
                + "        \"lastOpened\": { \"timestamp\": \"1:1\", \"value\": " + q(n.pages.get(0).id) + " },\n"
                + "        \"original\": { \"timestamp\": \"0:0\", \"value\": -1 },\n"
                + "        \"pages\": [\n" + pages + "\n        ],\n"
                + "        \"uuids\": [ { \"first\": " + q(n.author) + ", \"second\": 1 } ]\n"
                + "    },\n"
                + "    \"coverPageNumber\": 0,\n"
                // abre na página inteira (sem ampliar), nas medidas do reMarkable 2
                + "    \"customZoomCenterX\": 0,\n"
                + "    \"customZoomCenterY\": 936,\n"
                + "    \"customZoomOrientation\": \"portrait\",\n"
                + "    \"customZoomPageHeight\": 1872,\n"
                + "    \"customZoomPageWidth\": 1404,\n"
                + "    \"customZoomScale\": 1,\n"
                + "    \"documentMetadata\": {},\n"
                + "    \"extraMetadata\": {},\n"
                + "    \"fileType\": \"notebook\",\n"
                + "    \"fontName\": \"\",\n"
                + "    \"formatVersion\": 2,\n"
                + "    \"lineHeight\": -1,\n"
                + "    \"orientation\": \"portrait\",\n"
                + "    \"pageCount\": " + n.pages.size() + ",\n"
                + "    \"pageTags\": [],\n"
                + "    \"sizeInBytes\": \"0\",\n"
                + "    \"tags\": [],\n"
                + "    \"textAlignment\": \"justify\",\n"
                + "    \"textScale\": 1,\n"
                + "    \"zoomMode\": \"bestFit\"\n"
                + "}\n";
    }

    static String metadataJson(Model.Notebook n) {
        return "{\n"
                + "    \"createdTime\": " + q(Long.toString(n.created)) + ",\n"
                + "    \"lastModified\": " + q(Long.toString(n.modified)) + ",\n"
                + "    \"lastOpened\": " + q(Long.toString(n.modified)) + ",\n"
                + "    \"lastOpenedPage\": 0,\n"
                + "    \"parent\": " + q(n.parent == null ? "" : n.parent) + ",\n"
                + "    \"pinned\": false,\n"
                + "    \"type\": \"DocumentType\",\n"
                + "    \"visibleName\": " + q(n.name) + "\n"
                + "}\n";
    }

    /** pasta do app como pasta do reMarkable (CollectionType) */
    static String folderMetadataJson(String name, String parent, long modified) {
        return "{\n"
                + "    \"createdTime\": " + q(Long.toString(modified)) + ",\n"
                + "    \"lastModified\": " + q(Long.toString(modified)) + ",\n"
                + "    \"parent\": " + q(parent == null ? "" : parent) + ",\n"
                + "    \"pinned\": false,\n"
                + "    \"type\": \"CollectionType\",\n"
                + "    \"visibleName\": " + q(name) + "\n"
                + "}\n";
    }

    static String q(String s) {
        StringBuilder b = new StringBuilder("\"");
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': b.append("\\\""); break;
                case '\\': b.append("\\\\"); break;
                case '\n': b.append("\\n"); break;
                case '\r': b.append("\\r"); break;
                case '\t': b.append("\\t"); break;
                default:
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c)); else b.append(c);
            }
        }
        return b.append('"').toString();
    }

    // ---------- codificação ----------

    private interface W { void write(Buf b); }

    private static void block(Buf out, int type, int minV, int curV, W w) {
        Buf b = new Buf();
        w.write(b);
        out.u32(b.size());
        out.u8(0);
        out.u8(minV);
        out.u8(curV);
        out.u8(type);
        out.bytes(b.toByteArray());
    }

    private static void sub(Buf out, int index, W w) {
        Buf b = new Buf();
        w.write(b);
        tag(out, index, T_LEN4);
        out.u32(b.size());
        out.bytes(b.toByteArray());
    }

    private static void tag(Buf b, int index, int type) { b.varuint(((long) index << 4) | type); }

    private static void id(Buf b, int index, int part1, long part2) {
        tag(b, index, T_ID);
        b.u8(part1);
        b.varuint(part2);
    }

    private static void bool(Buf b, int index, boolean v) { tag(b, index, T_BYTE1); b.u8(v ? 1 : 0); }

    private static void int4(Buf b, int index, int v) { tag(b, index, T_BYTE4); b.u32(v); }

    private static void float4(Buf b, int index, float v) { tag(b, index, T_BYTE4); b.f32(v); }

    private static void double8(Buf b, int index, double v) { tag(b, index, T_BYTE8); b.f64(v); }

    private static void lwwString(Buf b, int index, int tsPart1, long tsPart2, String value) {
        sub(b, index, s -> {
            id(s, 1, tsPart1, tsPart2);
            sub(s, 2, t -> {
                byte[] bs = value.getBytes(StandardCharsets.UTF_8);
                t.varuint(bs.length);
                t.u8(1);
                t.bytes(bs);
            });
        });
    }

    static byte[] uuidBytesLE(UUID u) {
        long hi = u.getMostSignificantBits(), lo = u.getLeastSignificantBits();
        byte[] be = new byte[16];
        for (int i = 0; i < 8; i++) { be[i] = (byte) (hi >>> (56 - 8 * i)); be[8 + i] = (byte) (lo >>> (56 - 8 * i)); }
        // formato "bytes_le": os 3 primeiros campos invertidos
        return new byte[]{be[3], be[2], be[1], be[0], be[5], be[4], be[7], be[6],
                be[8], be[9], be[10], be[11], be[12], be[13], be[14], be[15]};
    }

    private static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }

    /** bytes em ordem "little-endian", como o reMarkable grava */
    static final class Buf extends ByteArrayOutputStream {
        void u8(int v) { write(v & 0xFF); }
        void u16(int v) { u8(v); u8(v >>> 8); }
        void u32(int v) { u8(v); u8(v >>> 8); u8(v >>> 16); u8(v >>> 24); }
        void f32(float v) { u32(Float.floatToIntBits(v)); }
        void f64(double v) { long l = Double.doubleToLongBits(v); u32((int) l); u32((int) (l >>> 32)); }
        void bytes(byte[] b) { write(b, 0, b.length); }
        void varuint(long v) {
            do {
                int x = (int) (v & 0x7F);
                v >>>= 7;
                u8(v != 0 ? x | 0x80 : x);
            } while (v != 0);
        }
    }

    private RmWriter() { }
}
