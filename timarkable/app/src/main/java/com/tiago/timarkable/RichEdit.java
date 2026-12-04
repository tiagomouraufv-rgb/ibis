package com.tiago.timarkable;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.text.Editable;
import android.text.Layout;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.style.AbsoluteSizeSpan;
import android.text.style.ForegroundColorSpan;
import android.text.style.LeadingMarginSpan;
import android.text.style.MetricAffectingSpan;
import android.text.style.StyleSpan;
import android.text.style.UnderlineSpan;

import java.util.ArrayList;

/**
 * Texto digitado com estilos: passa do modelo (Model.RichText) para o texto com "spans" do Android e volta.
 * Os mesmos spans são usados na caixa de edição (escrever direto na página) e no desenho da página,
 * então o texto aparece igual nos dois.
 */
final class RichEdit {
    /** tamanho normal do texto e do título (px na página do reMarkable 2) */
    static final float BASE = 34f, HEADING = 52f, LINE = 1.25f;
    static final float X = 234f, Y = 234f, W = 936f;

    // classes próprias: assim não confundimos com marcas que o teclado põe sozinho (ex.: sublinhado da digitação)
    static final class Bold extends StyleSpan { Bold() { super(Typeface.BOLD); } }
    static final class Ital extends StyleSpan { Ital() { super(Typeface.ITALIC); } }
    static final class Under extends UnderlineSpan { }
    static final class Size extends AbsoluteSizeSpan { Size(int px) { super(px, false); } }
    static final class Col extends ForegroundColorSpan { Col(int c) { super(c); } }

    /** estilo do parágrafo: título, parágrafo em negrito, lista, caixa de seleção */
    static final class Para extends MetricAffectingSpan implements LeadingMarginSpan {
        final int style;
        Para(int style) { this.style = style; }

        private void apply(TextPaint tp) {
            if (style == Model.P_HEADING) { tp.setTextSize(tp.getTextSize() * HEADING / BASE); tp.setFakeBoldText(true); }
            if (style == Model.P_BOLD) tp.setFakeBoldText(true);
        }
        @Override public void updateMeasureState(TextPaint tp) { apply(tp); }
        @Override public void updateDrawState(TextPaint tp) { apply(tp); }

        private boolean marker() { return style == Model.P_BULLET || style == Model.P_CHECK || style == Model.P_CHECKED; }

        @Override public int getLeadingMargin(boolean first) { return marker() ? 46 : 0; }

        @Override
        public void drawLeadingMargin(Canvas c, Paint p, int x, int dir, int top, int baseline, int bottom,
                                      CharSequence text, int start, int end, boolean first, Layout layout) {
            if (!first || !marker() || !(text instanceof Spanned) || ((Spanned) text).getSpanStart(this) != start) return;
            Paint.Style old = p.getStyle();
            float ow = p.getStrokeWidth();
            float cy = baseline - p.getTextSize() * 0.32f;
            if (style == Model.P_BULLET) {
                p.setStyle(Paint.Style.FILL);
                c.drawCircle(x + 14f, cy, 5f, p);
            } else {
                float s = p.getTextSize() * 0.55f;
                p.setStyle(Paint.Style.STROKE);
                p.setStrokeWidth(2.5f);
                c.drawRect(x + 4f, cy - s / 2, x + 4f + s, cy + s / 2, p);
                if (style == Model.P_CHECKED) {
                    c.drawLine(x + 8f, cy, x + 4f + s * 0.45f, cy + s * 0.35f, p);
                    c.drawLine(x + 4f + s * 0.45f, cy + s * 0.35f, x + s, cy - s * 0.4f, p);
                }
            }
            p.setStyle(old);
            p.setStrokeWidth(ow);
        }
    }

    private static final int INL = Spanned.SPAN_EXCLUSIVE_INCLUSIVE;

    static SpannableStringBuilder toSpannable(Model.RichText rt) {
        SpannableStringBuilder sb = new SpannableStringBuilder(rt.text == null ? "" : rt.text);
        int n = sb.length();
        for (Model.Span s : rt.spans) {
            int a = Math.max(0, Math.min(n, s.start)), b = Math.max(a, Math.min(n, s.end));
            switch (s.type) {
                case Model.S_BOLD: if (b > a) sb.setSpan(new Bold(), a, b, INL); break;
                case Model.S_ITALIC: if (b > a) sb.setSpan(new Ital(), a, b, INL); break;
                case Model.S_UNDERLINE: if (b > a) sb.setSpan(new Under(), a, b, INL); break;
                case Model.S_SIZE: if (b > a) sb.setSpan(new Size(s.value), a, b, INL); break;
                case Model.S_COLOR: if (b > a) sb.setSpan(new Col(s.value), a, b, INL); break;
                default: break;
            }
        }
        // estilos de parágrafo: um por parágrafo
        int start = 0;
        while (start <= n) {
            int e = indexOf(sb, '\n', start);
            if (e < 0) e = n;
            int st = rt.paraStyleAt(start);
            if (st != Model.P_PLAIN && st != 0) sb.setSpan(new Para(st), start, e == n ? n : e + 1, Spanned.SPAN_PARAGRAPH);
            if (e == n) break;
            start = e + 1;
        }
        return sb;
    }

    static Model.RichText fromSpanned(Spanned sp) {
        Model.RichText rt = new Model.RichText();
        rt.text = sp.toString();
        for (Object o : sp.getSpans(0, sp.length(), Object.class)) {
            int a = sp.getSpanStart(o), b = sp.getSpanEnd(o);
            if (o instanceof Bold && b > a) rt.spans.add(new Model.Span(a, b, Model.S_BOLD, 1));
            else if (o instanceof Ital && b > a) rt.spans.add(new Model.Span(a, b, Model.S_ITALIC, 1));
            else if (o instanceof Under && b > a) rt.spans.add(new Model.Span(a, b, Model.S_UNDERLINE, 1));
            else if (o instanceof Size && b > a) rt.spans.add(new Model.Span(a, b, Model.S_SIZE, ((Size) o).getSize()));
            else if (o instanceof Col && b > a) rt.spans.add(new Model.Span(a, b, Model.S_COLOR, ((Col) o).getForegroundColor()));
            else if (o instanceof Para) {
                int pb = (b > a && b <= rt.text.length() && rt.text.charAt(b - 1) == '\n') ? b - 1 : b;
                rt.spans.add(new Model.Span(a, pb, Model.S_PARA, ((Para) o).style));
            }
        }
        return rt;
    }

    private static int indexOf(CharSequence s, char c, int from) {
        for (int i = from; i < s.length(); i++) if (s.charAt(i) == c) return i;
        return -1;
    }

    // ---------- edição ----------

    static int paraStart(CharSequence s, int pos) {
        int i = Math.min(pos, s.length());
        while (i > 0 && s.charAt(i - 1) != '\n') i--;
        return i;
    }

    static int paraEnd(CharSequence s, int pos) {
        int i = Math.max(0, pos);
        while (i < s.length() && s.charAt(i) != '\n') i++;
        return i;
    }

    static int paraStyleAt(Spanned s, int pos) {
        int a = paraStart(s, pos);
        for (Para p : s.getSpans(a, a, Para.class)) if (s.getSpanStart(p) <= a) return p.style;
        return Model.P_PLAIN;
    }

    /** cada parágrafo fica com um estilo só (depois de Enter, colar, apagar) */
    static void normalize(Editable e) {
        int n = e.length();
        ArrayList<int[]> paras = new ArrayList<>();
        int start = 0;
        while (true) {
            int end = paraEnd(e, start);
            paras.add(new int[]{start, end});
            if (end >= n) break;
            start = end + 1;
        }
        int[] styles = new int[paras.size()];
        for (int i = 0; i < paras.size(); i++) styles[i] = paraStyleAt(e, paras.get(i)[0]);
        for (Para p : e.getSpans(0, n, Para.class)) e.removeSpan(p);
        for (int i = 0; i < paras.size(); i++) {
            if (styles[i] == Model.P_PLAIN) continue;
            int a = paras.get(i)[0], b = paras.get(i)[1];
            int bb = b < n ? b + 1 : n;
            e.setSpan(new Para(styles[i]), a, bb, Spanned.SPAN_PARAGRAPH);
        }
    }

    /** muda o estilo dos parágrafos tocados pela seleção */
    static void setParaStyle(Editable e, int selA, int selB, int style) {
        int a = paraStart(e, Math.min(selA, selB));
        int b = paraEnd(e, Math.max(selA, selB));
        for (Para p : e.getSpans(a, b, Para.class)) e.removeSpan(p);
        int start = a;
        while (true) {
            int end = paraEnd(e, start);
            if (style != Model.P_PLAIN) e.setSpan(new Para(style), start, end < e.length() ? end + 1 : end, Spanned.SPAN_PARAGRAPH);
            if (end >= b || end >= e.length()) break;
            start = end + 1;
        }
    }

    /** liga/desliga negrito, itálico ou sublinhado no trecho; sem seleção, vale para a palavra do cursor */
    static void toggle(Editable e, int a, int b, Class<?> kind) {
        int[] r = range(e, a, b);
        a = r[0]; b = r[1];
        if (b <= a) return;
        boolean all = covered(e, a, b, kind);
        removeIn(e, a, b, kind);
        if (!all) {
            Object span = kind == Bold.class ? new Bold() : kind == Ital.class ? new Ital() : new Under();
            e.setSpan(span, a, b, INL);
        }
    }

    static void setSize(Editable e, int a, int b, int px) {
        int[] r = range(e, a, b);
        if (r[1] <= r[0]) return;
        removeIn(e, r[0], r[1], Size.class);
        if (px != (int) BASE) e.setSpan(new Size(px), r[0], r[1], INL);
    }

    static void setColor(Editable e, int a, int b, int color) {
        int[] r = range(e, a, b);
        if (r[1] <= r[0]) return;
        removeIn(e, r[0], r[1], Col.class);
        if (color != 0xFF000000) e.setSpan(new Col(color), r[0], r[1], INL);
    }

    static int sizeAt(Spanned s, int pos) {
        Size[] ss = s.getSpans(Math.max(0, pos - 1), pos, Size.class);
        return ss.length > 0 ? ss[ss.length - 1].getSize() : (int) BASE;
    }

    /** sem seleção: a palavra onde está o cursor */
    private static int[] range(CharSequence s, int a, int b) {
        int x = Math.min(a, b), y = Math.max(a, b);
        if (x == y) {
            while (x > 0 && Character.isLetterOrDigit(s.charAt(x - 1))) x--;
            while (y < s.length() && Character.isLetterOrDigit(s.charAt(y))) y++;
        }
        return new int[]{x, y};
    }

    private static boolean covered(Spanned s, int a, int b, Class<?> kind) {
        for (int i = a; i < b; i++) {
            if (s.charAt(i) == '\n') continue;
            boolean ok = false;
            for (Object o : s.getSpans(i, i + 1, kind)) if (s.getSpanStart(o) <= i && s.getSpanEnd(o) > i) { ok = true; break; }
            if (!ok) return false;
        }
        return true;
    }

    /** tira o estilo só do trecho [a, b), mantendo o que estiver fora */
    private static void removeIn(Editable e, int a, int b, Class<?> kind) {
        for (Object o : e.getSpans(a, b, kind)) {
            int s = e.getSpanStart(o), t = e.getSpanEnd(o);
            if (t <= a || s >= b) continue;
            e.removeSpan(o);
            if (s < a) e.setSpan(clone(o), s, a, INL);
            if (t > b) e.setSpan(clone(o), b, t, INL);
        }
    }

    private static Object clone(Object o) {
        if (o instanceof Bold) return new Bold();
        if (o instanceof Ital) return new Ital();
        if (o instanceof Under) return new Under();
        if (o instanceof Size) return new Size(((Size) o).getSize());
        if (o instanceof Col) return new Col(((Col) o).getForegroundColor());
        return o;
    }

    /** pincel do texto: igual na caixa de edição e no desenho da página */
    static void basePaint(TextPaint tp) {
        tp.setAntiAlias(true);
        tp.setColor(0xFF000000);
        tp.setTypeface(Typeface.SERIF);
        tp.setTextSize(BASE);
        tp.setFakeBoldText(false);
    }

    private RichEdit() { }
}
