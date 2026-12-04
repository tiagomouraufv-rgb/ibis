package com.tiago.timarkable;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.provider.MediaStore;

import java.io.OutputStream;

/**
 * Exportar: PDF do caderno inteiro ou PNG de uma página. O arquivo fica em Downloads/Timarkable
 * e o Android oferece para onde mandar (e-mail, WhatsApp, Drive...).
 */
final class ExportShare {
    /** 226 pontos por polegada no reMarkable 2 → 72 pontos por polegada no PDF */
    private static final float PT = 72f / 226f;

    static Uri pdf(Context c, Model.Notebook n) throws Exception {
        PdfDocument doc = new PdfDocument();
        try {
            int k = 1;
            for (Model.Page p : n.pages) {
                float[] e = Render.extent(p);
                int w = Math.round((e[2] - e[0]) * PT), h = Math.round((e[3] - e[1]) * PT);
                PdfDocument.Page pg = doc.startPage(new PdfDocument.PageInfo.Builder(w, h, k++).create());
                Canvas cv = pg.getCanvas();
                cv.scale(PT, PT);
                Render.draw(cv, c, p, e);
                doc.finishPage(pg);
            }
            Uri u = newDownload(c, safe(n.name) + ".pdf", "application/pdf");
            try (OutputStream os = c.getContentResolver().openOutputStream(u)) {
                doc.writeTo(os);
            }
            done(c, u);
            return u;
        } finally {
            doc.close();
        }
    }

    static Uri png(Context c, Model.Notebook n, int pageIdx) throws Exception {
        Bitmap bm = Render.bitmap(c, n.pages.get(pageIdx), 1404, true);
        try {
            Uri u = newDownload(c, safe(n.name) + " - pág " + (pageIdx + 1) + ".png", "image/png");
            try (OutputStream os = c.getContentResolver().openOutputStream(u)) {
                bm.compress(Bitmap.CompressFormat.PNG, 100, os);
            }
            done(c, u);
            return u;
        } finally {
            bm.recycle();
        }
    }

    static void share(Context c, Uri u, String mime) {
        Intent i = new Intent(Intent.ACTION_SEND);
        i.setType(mime);
        i.putExtra(Intent.EXTRA_STREAM, u);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent ch = Intent.createChooser(i, "Enviar para…");
        ch.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        c.startActivity(ch);
    }

    private static Uri newDownload(Context c, String name, String mime) throws Exception {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, "Download/Timarkable");
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        ContentResolver cr = c.getContentResolver();
        Uri u = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (u == null) throw new Exception("não consegui criar o arquivo em Downloads");
        return u;
    }

    private static void done(Context c, Uri u) {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.IS_PENDING, 0);
        c.getContentResolver().update(u, v, null, null);
    }

    private static String safe(String s) {
        String t = s == null ? "caderno" : s.replaceAll("[\\\\/:*?\"<>|]", "_").trim();
        return t.isEmpty() ? "caderno" : t;
    }

    private ExportShare() { }
}
