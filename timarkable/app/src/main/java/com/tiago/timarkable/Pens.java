package com.tiago.timarkable;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;

/** Canetas no estilo do reMarkable, cores, e o desenho dos traços (em medidas da página). */
final class Pens {
    static final int BALLPOINT = 0, FINELINER = 1, MARKER = 2, PENCIL = 3, HIGHLIGHTER = 4, CALLIGRAPHY = 5,
            MECH_PENCIL = 6, PAINTBRUSH = 7;
    static final String[] NAMES = {"Esferográfica", "Fineliner", "Marcador", "Lápis", "Marca-texto", "Caligrafia",
            "Lapiseira", "Pincel"};

    static final int[] COLORS = {
            0xFF000000, 0xFF8A8A8A, 0xFFFFFFFF, 0xFF2D62D3, 0xFFD32F2F, 0xFF2E9A4E, 0xFFF4C20D, 0xFFE0559E
    };
    static final String[] COLOR_NAMES = {"Preto", "Cinza", "Branco", "Azul", "Vermelho", "Verde", "Amarelo", "Rosa"};

    static final String[] SIZE_NAMES = {"Fino", "Médio", "Grosso"};

    private static final float[][] BASE = {
            {2.0f, 3.0f, 4.5f},    // esferográfica (como no reMarkable: 2–3, 3–4,5 e 4,5–6,75 com a pressão)
            {2.0f, 4.0f, 6.0f},    // fineliner (largura fixa, como no reMarkable)
            {6.0f, 10f, 16f},      // marcador
            {2.4f, 4.0f, 6.5f},    // lápis
            {22f, 30f, 40f},       // marca-texto
            {3.0f, 5.0f, 8.0f},    // caligrafia
            {1.6f, 2.4f, 3.6f},    // lapiseira
            {4.0f, 8.0f, 14f},     // pincel
    };

    static float base(int tool, int size) {
        int t = Math.max(0, Math.min(BASE.length - 1, tool));
        int s = Math.max(0, Math.min(2, size));
        return BASE[t][s];
    }

    static int color(int idx) {
        return COLORS[Math.max(0, Math.min(COLORS.length - 1, idx))];
    }

    /** largura de um trecho do traço, conforme a caneta, a pressão e a direção */
    static float width(int tool, float b, float pressure, float dx, float dy) {
        float p = Math.max(0f, Math.min(1f, pressure));
        switch (tool) {
            case BALLPOINT: return b * (1f + 0.5f * p);
            case MARKER: return b * (0.85f + 0.3f * p);
            case PENCIL: return b * (0.7f + 0.6f * p);
            case MECH_PENCIL: return b * (0.85f + 0.3f * p);
            case PAINTBRUSH: return b * (0.25f + 1.5f * p);
            case CALLIGRAPHY: {
                // ponta chata a 45°: fino na direção da ponta, largo na transversal
                double ang = Math.atan2(dy, dx);
                float k = (float) Math.abs(Math.sin(ang - Math.PI / 4));
                return b * (0.35f + 1.4f * k) * (0.7f + 0.5f * p);
            }
            default: return b;
        }
    }

    /** desenha um traço guardado */
    static void draw(Canvas c, Model.Stroke s, Paint paint, Path path) {
        drawPoints(c, s.tool, s.color, s.size, s.p, s.count(), paint, path);
    }

    /** desenha n pontos (x, y, pressão, inclinação) */
    static void drawPoints(Canvas c, int tool, int colorIdx, int size, float[] pts, int n, Paint paint, Path path) {
        if (n <= 0) return;
        final int S = Model.STRIDE;
        float b = base(tool, size);
        int col = color(colorIdx);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setColor(col);
        paint.setAlpha(255);

        if (tool == HIGHLIGHTER) {
            // marca-texto: um caminho só, translúcido (não escurece onde o traço passa por cima dele mesmo)
            if (colorIdx == 0) col = COLORS[6];           // preto vira amarelo, como no reMarkable
            paint.setColor(col);
            paint.setAlpha(95);
            paint.setStrokeCap(Paint.Cap.SQUARE);
            paint.setStrokeWidth(b);
            path.reset();
            path.moveTo(pts[0], pts[1]);
            if (n == 1) path.lineTo(pts[0] + 0.1f, pts[1]);
            for (int i = 1; i < n; i++) path.lineTo(pts[i * S], pts[i * S + 1]);
            c.drawPath(path, paint);
            return;
        }

        if (n == 1) {
            float w = width(tool, b, pts[2], 1, 0);
            paint.setStyle(Paint.Style.FILL);
            if (tool == PENCIL || tool == MECH_PENCIL) paint.setAlpha(pencilAlpha(pts[2]));
            c.drawCircle(pts[0], pts[1], w / 2f, paint);
            return;
        }

        for (int i = 1; i < n; i++) {
            float x0 = pts[(i - 1) * S], y0 = pts[(i - 1) * S + 1];
            float x1 = pts[i * S], y1 = pts[i * S + 1];
            float pr = (pts[(i - 1) * S + 2] + pts[i * S + 2]) * 0.5f;
            paint.setStrokeWidth(width(tool, b, pr, x1 - x0, y1 - y0));
            if (tool == PENCIL || tool == MECH_PENCIL) paint.setAlpha(pencilAlpha(pr));
            c.drawLine(x0, y0, x1, y1, paint);
        }
    }

    private static int pencilAlpha(float p) {
        return (int) (255 * (0.35f + 0.55f * Math.max(0f, Math.min(1f, p))));
    }

    /** cor de contraste para mostrar a cor atual num botão */
    static int onColor(int c) {
        return (Color.red(c) * 299 + Color.green(c) * 587 + Color.blue(c) * 114) / 1000 > 150 ? Color.BLACK : Color.WHITE;
    }

    private Pens() { }
}
