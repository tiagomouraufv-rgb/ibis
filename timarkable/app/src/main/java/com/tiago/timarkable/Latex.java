package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.text.TextPaint;

import java.util.ArrayList;

import ru.noties.jlatexmath.JLatexMathDrawable;

/**
 * Fórmulas no estilo LaTeX, desenhadas no próprio celular (sem internet), viram uma figura PNG.
 * Escrita como no LaTeX:
 *   texto com $x^2$ no meio (fórmula na linha), $$\int_0^1 f\,dx$$ ou \[ ... \] (fórmula destacada, centrada),
 *   \( ... \) também vale para fórmula na linha; \$ escreve um cifrão.
 * Sem nenhum $ / \( / \[, tudo é tratado como uma fórmula só (destacada).
 */
final class Latex {
    /** tamanho da letra no PNG; na página a figura entra com metade disso (≈ texto do reMarkable) */
    static final float SIZE = 64f;
    static final float PAGE_SCALE = 0.5f;

    private static boolean inited = false;

    private static final class Piece {
        final String text, tex;
        Piece(String text, String tex) { this.text = text; this.tex = tex; }
    }

    private static final class Row {
        final ArrayList<Piece> pieces = new ArrayList<>();
        boolean display;
    }

    static void init(Context c) {
        if (inited) return;
        inited = true;
        // algumas versões da biblioteca pedem uma inicialização; outras não têm esse passo
        try {
            Class<?> k = Class.forName("ru.noties.jlatexmath.JLatexMathAndroid");
            k.getMethod("init", Context.class).invoke(null, c.getApplicationContext());
        } catch (Throwable ignored) { }
    }

    /** separa o texto em linhas, com trechos de texto e de fórmula */
    static ArrayList<Row> parse(String src) throws Exception {
        ArrayList<Row> rows = new ArrayList<>();
        boolean delim = src.contains("$") || src.contains("\\(") || src.contains("\\[");
        if (!delim) {
            Row r = new Row();
            r.display = true;
            r.pieces.add(new Piece(null, src.replace('\n', ' ').trim()));
            rows.add(r);
            return rows;
        }
        Row row = new Row();
        StringBuilder text = new StringBuilder();
        int i = 0, n = src.length();
        while (i < n) {
            char ch = src.charAt(i);
            if (src.startsWith("\\$", i)) { text.append('$'); i += 2; continue; }
            String open = null, close = null;
            boolean display = false;
            if (src.startsWith("$$", i)) { open = "$$"; close = "$$"; display = true; }
            else if (src.startsWith("\\[", i)) { open = "\\["; close = "\\]"; display = true; }
            else if (src.startsWith("\\(", i)) { open = "\\("; close = "\\)"; }
            else if (ch == '$') { open = "$"; close = "$"; }
            if (open != null) {
                int end = findClose(src, i + open.length(), close);
                if (end < 0) throw new Exception("falta fechar " + open + " (aberto na posição " + (i + 1) + ")");
                String tex = src.substring(i + open.length(), end).trim();
                if (text.length() > 0) { row.pieces.add(new Piece(text.toString(), null)); text.setLength(0); }
                if (display) {
                    if (!row.pieces.isEmpty()) { rows.add(row); row = new Row(); }
                    Row d = new Row();
                    d.display = true;
                    d.pieces.add(new Piece(null, tex));
                    rows.add(d);
                    // pula a quebra de linha logo depois da fórmula destacada
                    i = end + close.length();
                    if (i < n && src.charAt(i) == '\n') i++;
                    continue;
                }
                if (!tex.isEmpty()) row.pieces.add(new Piece(null, tex));
                i = end + close.length();
                continue;
            }
            if (ch == '\n') {
                if (text.length() > 0) { row.pieces.add(new Piece(text.toString(), null)); text.setLength(0); }
                rows.add(row);
                row = new Row();
                i++;
                continue;
            }
            text.append(ch);
            i++;
        }
        if (text.length() > 0) row.pieces.add(new Piece(text.toString(), null));
        if (!row.pieces.isEmpty() || rows.isEmpty()) rows.add(row);
        return rows;
    }

    private static int findClose(String s, int from, String close) {
        if (close.startsWith("\\")) return s.indexOf(close, from);
        int i = from;
        while (i < s.length()) {
            if (s.charAt(i) == '\\') { i += 2; continue; }      // \$ dentro da fórmula não fecha
            if (s.startsWith(close, i)) return i;
            i++;
        }
        return -1;
    }

    private static Drawable formula(String tex, boolean display, int color) throws Exception {
        try {
            JLatexMathDrawable d = JLatexMathDrawable.builder(display ? "\\displaystyle " + tex : tex)
                    .textSize(SIZE)
                    .color(color)
                    .padding(0)
                    .align(JLatexMathDrawable.ALIGN_LEFT)
                    .build();
            d.setBounds(0, 0, Math.max(1, d.getIntrinsicWidth()), Math.max(1, d.getIntrinsicHeight()));
            return d;
        } catch (Throwable t) {
            String m = t.getMessage();
            throw new Exception("erro na fórmula \"" + tex + "\": " + (m == null ? t.getClass().getSimpleName() : m));
        }
    }

    /** desenha tudo num PNG com fundo transparente */
    static Bitmap render(Context c, String src, int color) throws Exception {
        init(c);
        if (src == null || src.trim().isEmpty()) throw new Exception("escreva a fórmula");
        ArrayList<Row> rows = parse(src);
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        tp.setTypeface(Typeface.SERIF);
        tp.setTextSize(SIZE);
        tp.setColor(color);
        Paint.FontMetrics fm = tp.getFontMetrics();
        float axis = SIZE * 0.28f;              // altura do "eixo" da fórmula acima da linha de base do texto
        float gap = SIZE * 0.35f;

        // medidas de cada linha
        int nr = rows.size();
        float[] widths = new float[nr], ascents = new float[nr], descents = new float[nr];
        ArrayList<ArrayList<Object>> made = new ArrayList<>();
        float maxW = 1;
        for (int r = 0; r < nr; r++) {
            Row row = rows.get(r);
            ArrayList<Object> items = new ArrayList<>();
            float w = 0, asc = -fm.ascent, desc = fm.descent;
            if (row.pieces.isEmpty()) { asc = -fm.ascent; desc = fm.descent; }
            for (Piece p : row.pieces) {
                if (p.text != null) {
                    items.add(p.text);
                    w += tp.measureText(p.text);
                } else {
                    Drawable d = formula(p.tex, row.display, color);
                    items.add(d);
                    float h = d.getBounds().height();
                    w += d.getBounds().width();
                    if (row.display) { asc = Math.max(asc, h / 2f + axis); desc = Math.max(desc, h / 2f - axis); }
                    else { asc = Math.max(asc, h / 2f + axis); desc = Math.max(desc, h / 2f - axis); }
                }
            }
            made.add(items);
            widths[r] = w; ascents[r] = asc; descents[r] = desc;
            maxW = Math.max(maxW, w);
        }
        float pad = SIZE * 0.2f;
        float H = pad * 2;
        for (int r = 0; r < nr; r++) H += ascents[r] + descents[r] + (r > 0 ? gap : 0);
        int bw = (int) Math.ceil(maxW + pad * 2), bh = (int) Math.ceil(H);
        if ((long) bw * bh > 40_000_000L) throw new Exception("fórmula grande demais");
        Bitmap bm = Bitmap.createBitmap(Math.max(1, bw), Math.max(1, bh), Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(bm);
        float y = pad;
        for (int r = 0; r < nr; r++) {
            if (r > 0) y += gap;
            float base = y + ascents[r];
            float x = pad + (rows.get(r).display ? (maxW - widths[r]) / 2f : 0f);
            for (Object o : made.get(r)) {
                if (o instanceof String) {
                    String s = (String) o;
                    cv.drawText(s, x, base, tp);
                    x += tp.measureText(s);
                } else {
                    Drawable d = (Drawable) o;
                    int w = d.getBounds().width(), h = d.getBounds().height();
                    cv.save();
                    cv.translate(x, base - axis - h / 2f);
                    d.draw(cv);
                    cv.restore();
                    x += w;
                }
            }
            y = base + descents[r];
        }
        return bm;
    }

    private Latex() { }
}
