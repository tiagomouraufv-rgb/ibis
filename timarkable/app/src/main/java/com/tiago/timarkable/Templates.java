package com.tiago.timarkable;

import android.graphics.Canvas;
import android.graphics.Paint;

/**
 * Modelos de página (desenhados em medidas da página, 1404 x 1872), cada um com o nome do modelo
 * equivalente do reMarkable (o que vai no .content). A área pode ser maior que a folha (página infinita).
 */
final class Templates {
    static final String[] KEYS = {"blank", "lined_s", "lined", "lined_l", "margin", "grid_s", "grid", "grid_l",
            "dots", "cornell", "checklist", "music"};
    static final String[] NAMES = {"Em branco", "Pautado estreito", "Pautado", "Pautado largo", "Pautado com margem",
            "Quadriculado pequeno", "Quadriculado", "Quadriculado grande", "Pontilhado", "Cornell", "Lista de tarefas", "Partitura"};
    /** nomes dos modelos no reMarkable (pasta /usr/share/remarkable/templates) */
    static final String[] RM = {"Blank", "P Lines small", "P Lines medium", "P Lines large", "P Margin medium",
            "P Grid small", "P Grid medium", "P Grid large", "P Dots S", "P Cornell", "P Checklist", "P Music"};

    static String name(String key) {
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return NAMES[i];
        return NAMES[0];
    }

    static String rm(String key) {
        for (int i = 0; i < KEYS.length; i++) if (KEYS[i].equals(key)) return RM[i];
        return "Blank";
    }

    /** modelo do reMarkable -> modelo do app (o mais parecido) */
    static String fromRm(String rm) {
        if (rm == null) return "blank";
        for (int i = 0; i < RM.length; i++) if (RM[i].equalsIgnoreCase(rm)) return KEYS[i];
        String t = rm.toLowerCase();
        if (t.contains("cornell")) return "cornell";
        if (t.contains("checklist") || t.contains("todo")) return "checklist";
        if (t.contains("music")) return "music";
        if (t.contains("dot")) return "dots";
        if (t.contains("margin")) return "margin";
        if (t.contains("grid")) return t.contains("small") ? "grid_s" : t.contains("large") ? "grid_l" : "grid";
        if (t.contains("line")) return t.contains("small") ? "lined_s" : t.contains("large") ? "lined_l" : "lined";
        return "blank";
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
        float left = Math.min(80f, e[0] + 80f), right = Math.max(Model.PAGE_W - 80f, e[2] - 80f);
        float bottom = Math.max(Model.PAGE_H - 60f, e[3] - 60f);
        switch (key) {
            case "lined_s": lines(c, paint, 200f, 46f, left, right, bottom); break;
            case "lined": lines(c, paint, 200f, 62f, left, right, bottom); break;
            case "lined_l": lines(c, paint, 200f, 86f, left, right, bottom); break;
            case "margin": {
                lines(c, paint, 200f, 62f, left, right, bottom);
                paint.setColor(0xFFE0A0A0);
                c.drawLine(220f, e[1], 220f, e[3], paint);
                break;
            }
            case "grid_s": grid(c, paint, e, 40f); break;
            case "grid": grid(c, paint, e, 62f); break;
            case "grid_l": grid(c, paint, e, 94f); break;
            case "dots": {
                paint.setColor(0xFF9E9E9E);
                paint.setStyle(Paint.Style.FILL);
                float x0 = start(Model.PAGE_W, e[0], 62f), y0 = start(Model.PAGE_H, e[1], 62f);
                for (float y = y0; y <= e[3]; y += 62f)
                    for (float x = x0; x <= e[2]; x += 62f) c.drawCircle(x, y, 2.4f, paint);
                break;
            }
            case "cornell": {
                stroke(paint, 0xFFB5B5B5, 2f);
                c.drawLine(e[0], 240f, e[2], 240f, paint);                   // título
                c.drawLine(400f, 240f, 400f, Math.max(1500f, e[3] - 372f), paint);  // coluna das palavras-chave
                float sum = Math.max(1500f, e[3] - 372f);
                c.drawLine(e[0], sum, e[2], sum, paint);                    // resumo
                lines(c, paint, 302f, 62f, 420f, right, sum - 20f);
                break;
            }
            case "checklist": {
                lines(c, paint, 200f, 78f, left, right, bottom);
                stroke(paint, 0xFF9E9E9E, 2f);
                for (float y = 200f + 78f; y < bottom; y += 78f) c.drawRect(left + 6f, y - 50f, left + 40f, y - 16f, paint);
                break;
            }
            case "music": {
                stroke(paint, 0xFFB0B0B0, 1.6f);
                for (float y = 220f; y + 4 * 18f < bottom; y += 4 * 18f + 110f)
                    for (int k = 0; k < 5; k++) c.drawLine(left, y + k * 18f, right, y + k * 18f, paint);
                break;
            }
            default:
                break;
        }
    }

    private static void stroke(Paint paint, int color, float w) {
        paint.setColor(color);
        paint.setStrokeWidth(w);
        paint.setStyle(Paint.Style.STROKE);
    }

    private static void lines(Canvas c, Paint paint, float y0, float step, float left, float right, float bottom) {
        stroke(paint, 0xFFC4C4C4, 1.6f);
        for (float y = y0; y < bottom; y += step) c.drawLine(left, y, right, y, paint);
    }

    private static void grid(Canvas c, Paint paint, float[] e, float step) {
        stroke(paint, 0xFFD3D3D3, 1.4f);
        float x0 = start(Model.PAGE_W, e[0], step), y0 = start(Model.PAGE_H, e[1], step);
        for (float x = x0; x <= e[2]; x += step) c.drawLine(x, e[1], x, e[3], paint);
        for (float y = y0; y <= e[3]; y += step) c.drawLine(e[0], y, e[2], y, paint);
    }

    /** primeira linha da grade a partir de `from`, alinhada com a grade da folha */
    private static float start(float size, float from, float step) {
        float o = (size % step) / 2f;
        return o + (float) Math.floor((from - o) / step) * step;
    }

    private Templates() { }
}
