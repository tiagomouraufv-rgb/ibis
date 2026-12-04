package com.tiago.timarkable;

import android.graphics.Canvas;
import android.graphics.Paint;

/** Modelos de página (desenhados em medidas da página, 1404 x 1872). */
final class Templates {
    static final String[] KEYS = {"blank", "lined", "grid", "dots"};
    static final String[] NAMES = {"Em branco", "Pautado", "Quadriculado", "Pontilhado"};
    private static final float STEP = 62f;

    static String name(String key) {
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return NAMES[i];
        return NAMES[0];
    }

    static void draw(Canvas c, String key, Paint paint) {
        draw(c, key, paint, new float[]{0f, 0f, Model.PAGE_W, Model.PAGE_H});
    }

    /** desenha o modelo em toda a área da página (que pode ser maior que a folha) */
    static void draw(Canvas c, String key, Paint paint, float[] e) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xFFFFFFFF);
        paint.setAlpha(255);
        c.drawRect(e[0], e[1], e[2], e[3], paint);
        if (key == null) return;
        switch (key) {
            case "lined": {
                paint.setColor(0xFFC4C4C4);
                paint.setStrokeWidth(1.6f);
                paint.setStyle(Paint.Style.STROKE);
                for (float y = 200f; y < Math.max(Model.PAGE_H - 60f, e[3] - 60f); y += STEP) c.drawLine(Math.min(80f, e[0] + 80f), y, Math.max(Model.PAGE_W - 80f, e[2] - 80f), y, paint);
                break;
            }
            case "grid": {
                paint.setColor(0xFFD3D3D3);
                paint.setStrokeWidth(1.4f);
                paint.setStyle(Paint.Style.STROKE);
                float x0 = start(Model.PAGE_W, e[0]), y0 = start(Model.PAGE_H, e[1]);
                for (float x = x0; x <= e[2]; x += STEP) c.drawLine(x, e[1], x, e[3], paint);
                for (float y = y0; y <= e[3]; y += STEP) c.drawLine(e[0], y, e[2], y, paint);
                break;
            }
            case "dots": {
                paint.setColor(0xFF9E9E9E);
                paint.setStyle(Paint.Style.FILL);
                float x0 = start(Model.PAGE_W, e[0]), y0 = start(Model.PAGE_H, e[1]);
                for (float y = y0; y <= e[3]; y += STEP)
                    for (float x = x0; x <= e[2]; x += STEP) c.drawCircle(x, y, 2.4f, paint);
                break;
            }
            default:
                break;
        }
    }

    /** primeira linha da grade a partir de `from`, alinhada com a grade da folha */
    private static float start(float size, float from) {
        float o = (size % STEP) / 2f;
        return o + (float) Math.floor((from - o) / STEP) * STEP;
    }

    private Templates() { }
}
