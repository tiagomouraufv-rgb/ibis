package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.text.TextPaint;

/** Desenha uma página inteira (modelo, figuras, texto, traços): miniaturas, exportar PNG e PDF. */
final class Render {

    /** área da página (a folha ou mais, se houver coisa fora dela) */
    static float[] extent(Model.Page p) {
        float[] e = new float[4];
        float keep = p.extraBottom;
        p.extraBottom = 0f;
        p.extent(e);
        p.extraBottom = keep;
        return e;
    }

    /** desenha a página com a área `e` começando em (0, 0) do canvas, na escala atual do canvas */
    static void draw(Canvas cv, Context c, Model.Page page, float[] e) {
        cv.save();
        cv.translate(-e[0], -e[1]);
        cv.clipRect(e[0], e[1], e[2], e[3]);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        Templates.draw(cv, page.template, paint, e);
        Paint bp = new Paint(Paint.FILTER_BITMAP_FLAG);
        for (Model.Layer l : page.layers) if (l.visible) for (Model.Image im : l.images) Figures.draw(cv, c, im, bp);
        TextLayer.draw(cv, page, new TextPaint(Paint.ANTI_ALIAS_FLAG));
        Path path = new Path();
        for (Model.Layer l : page.layers) if (l.visible) for (Model.Stroke st : l.strokes) Pens.draw(cv, st, paint, path);
        cv.restore();
    }

    /** página como imagem com `width` px de largura; full = a área toda (senão só a folha) */
    static Bitmap bitmap(Context c, Model.Page page, int width, boolean full) {
        float[] e = full ? extent(page) : new float[]{0f, 0f, Model.PAGE_W, Model.PAGE_H};
        float s = width / (e[2] - e[0]);
        int h = Math.max(1, Math.round((e[3] - e[1]) * s));
        Bitmap bm = Bitmap.createBitmap(Math.max(1, width), h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(bm);
        cv.drawColor(0xFFFFFFFF);
        cv.scale(s, s);
        draw(cv, c, page, e);
        return bm;
    }

    private Render() { }
}
