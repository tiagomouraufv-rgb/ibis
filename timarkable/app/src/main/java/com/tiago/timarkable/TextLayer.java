package com.tiago.timarkable;

import android.graphics.Canvas;
import android.graphics.Typeface;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;

import java.util.List;

/**
 * Desenha o texto digitado da página, na mesma área do texto do reMarkable 2
 * (começa em x = 234 e y = 234, largura 936, em medidas da página).
 */
final class TextLayer {
    static final float X = 234f, Y = 234f, W = 936f;
    private static final float SIZE = 34f, HEADING = 52f;

    static void draw(Canvas c, Model.Page page, TextPaint tp) {
        List<Model.Para> ps = Model.paras(page.text);
        if (ps.isEmpty()) return;
        float y = Y;
        tp.setAntiAlias(true);
        tp.setColor(0xFF000000);
        for (Model.Para p : ps) {
            String s = p.text;
            float indent = 0f;
            tp.setTypeface(Typeface.SERIF);
            tp.setTextSize(SIZE);
            tp.setFakeBoldText(false);
            switch (p.style) {
                case Model.P_HEADING: tp.setTextSize(HEADING); tp.setFakeBoldText(true); break;
                case Model.P_BOLD: tp.setFakeBoldText(true); break;
                case Model.P_BULLET: s = "•  " + s; indent = 20f; break;
                case Model.P_CHECK: s = "☐  " + s; indent = 20f; break;
                case Model.P_CHECKED: s = "☑  " + s; indent = 20f; break;
                default: break;
            }
            StaticLayout l = StaticLayout.Builder.obtain(s, 0, s.length(), tp, (int) (W - indent))
                    .setAlignment(Layout.Alignment.ALIGN_NORMAL)
                    .setLineSpacing(0f, 1.25f)
                    .setIncludePad(false)
                    .build();
            c.save();
            c.translate(X + indent, y);
            l.draw(c);
            c.restore();
            y += l.getHeight() + (p.style == Model.P_HEADING ? 18f : 8f);
        }
        tp.setFakeBoldText(false);
    }

    private TextLayer() { }
}
