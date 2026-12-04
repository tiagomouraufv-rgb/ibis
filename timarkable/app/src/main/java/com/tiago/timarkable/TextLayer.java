package com.tiago.timarkable;

import android.graphics.Canvas;
import android.text.Layout;
import android.text.SpannableStringBuilder;
import android.text.StaticLayout;
import android.text.TextPaint;

/**
 * Desenha o texto digitado da página, na mesma área do texto do reMarkable 2
 * (começa em x = 234 e y = 234, largura 936, em medidas da página), com os mesmos estilos da caixa de edição.
 */
final class TextLayer {

    static void draw(Canvas c, Model.Page page, TextPaint tp) {
        if (page.text == null || page.text.isEmpty()) return;
        RichEdit.basePaint(tp);
        SpannableStringBuilder sb = RichEdit.toSpannable(page.text);
        StaticLayout l = layout(sb, tp);
        c.save();
        c.translate(RichEdit.X, RichEdit.Y);
        l.draw(c);
        c.restore();
    }

    static StaticLayout layout(CharSequence s, TextPaint tp) {
        return StaticLayout.Builder.obtain(s, 0, s.length(), tp, (int) RichEdit.W)
                .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                .setLineSpacing(0f, RichEdit.LINE)
                .setIncludePad(false)
                .setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE)
                .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
                .build();
    }

    private TextLayer() { }
}
