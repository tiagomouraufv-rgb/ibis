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
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xFFFFFFFF);
        paint.setAlpha(255);
        c.drawRect(0, 0, Model.PAGE_W, Model.PAGE_H, paint);
        if (key == null) return;
        switch (key) {
            case "lined": {
                paint.setColor(0xFFC4C4C4);
                paint.setStrokeWidth(1.6f);
                paint.setStyle(Paint.Style.STROKE);
                for (float y = 200f; y < Model.PAGE_H - 60f; y += STEP) c.drawLine(80f, y, Model.PAGE_W - 80f, y, paint);
                break;
            }
            case "grid": {
                paint.setColor(0xFFD3D3D3);
                paint.setStrokeWidth(1.4f);
                paint.setStyle(Paint.Style.STROKE);
                float x0 = (Model.PAGE_W % STEP) / 2f, y0 = (Model.PAGE_H % STEP) / 2f;
                for (float x = x0; x <= Model.PAGE_W; x += STEP) c.drawLine(x, 0, x, Model.PAGE_H, paint);
                for (float y = y0; y <= Model.PAGE_H; y += STEP) c.drawLine(0, y, Model.PAGE_W, y, paint);
                break;
            }
            case "dots": {
                paint.setColor(0xFF9E9E9E);
                paint.setStyle(Paint.Style.FILL);
                float x0 = (Model.PAGE_W % STEP) / 2f, y0 = (Model.PAGE_H % STEP) / 2f;
                for (float y = y0; y <= Model.PAGE_H; y += STEP)
                    for (float x = x0; x <= Model.PAGE_W; x += STEP) c.drawCircle(x, y, 2.4f, paint);
                break;
            }
            default:
                break;
        }
    }

    private Templates() { }
}
