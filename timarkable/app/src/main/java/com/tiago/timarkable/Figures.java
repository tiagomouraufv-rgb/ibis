package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.net.Uri;
import android.util.LruCache;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.UUID;

/**
 * Figuras do app: os PNGs ficam numa pasta só (files/figuras), com nomes únicos;
 * a página guarda só o nome e os 4 cantos. Ao enviar ao reMarkable, cada PNG vai para a pasta da página
 * (como o reMarkable 3.28+ faz com as capturas).
 */
final class Figures {
    /** maior lado de uma figura guardada (px) */
    static final int MAX = 2048;

    private static final LruCache<String, Bitmap> cache = new LruCache<String, Bitmap>(
            (int) Math.min(64L * 1024 * 1024, Runtime.getRuntime().maxMemory() / 6)) {
        @Override protected int sizeOf(String k, Bitmap b) { return b.getByteCount(); }
    };
    private static final Paint missing = new Paint(Paint.ANTI_ALIAS_FLAG);
    static {
        missing.setStyle(Paint.Style.STROKE);
        missing.setStrokeWidth(3f);
        missing.setColor(0xFF999999);
    }

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "figuras");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static File file(Context c, String name) { return new File(dir(c), name); }

    static Bitmap get(Context c, String name) {
        if (name == null || name.isEmpty()) return null;
        Bitmap b = cache.get(name);
        if (b != null) return b;
        File f = file(c, name);
        if (!f.exists()) return null;
        BitmapFactory.Options o = new BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(f.getPath(), o);
        int s = 1;
        while (Math.max(o.outWidth, o.outHeight) / s > MAX) s *= 2;
        o = new BitmapFactory.Options();
        o.inSampleSize = s;
        b = BitmapFactory.decodeFile(f.getPath(), o);
        if (b != null) cache.put(name, b);
        return b;
    }

    /** desenha a figura nos 4 cantos dela (vale para mover, mudar o tamanho e girar) */
    static void draw(Canvas cv, Context c, Model.Image im, Paint p) {
        Bitmap b = get(c, im.file);
        if (b == null) {
            float[] q = im.q;
            for (int k = 0; k < 4; k++) {
                int n = (k + 1) % 4;
                cv.drawLine(q[k * 2], q[k * 2 + 1], q[n * 2], q[n * 2 + 1], missing);
            }
            return;
        }
        float w = b.getWidth(), h = b.getHeight();
        Matrix m = new Matrix();
        m.setPolyToPoly(new float[]{0, 0, w, 0, w, h, 0, h}, 0, im.q, 0, 4);
        cv.drawBitmap(b, m, p);
    }

    /** grava o bitmap como PNG novo; devolve o nome do arquivo */
    static String save(Context c, Bitmap b) throws Exception {
        String name = UUID.randomUUID() + ".png";
        File f = file(c, name);
        File tmp = new File(f.getPath() + ".tmp");
        try (OutputStream os = new FileOutputStream(tmp)) {
            if (!b.compress(Bitmap.CompressFormat.PNG, 100, os)) throw new Exception("não consegui gravar a figura");
        }
        if (!tmp.renameTo(f)) throw new Exception("não consegui gravar a figura");
        cache.put(name, b);
        return name;
    }

    /** lê uma foto/figura escolhida no celular, já girada e reduzida (maior lado até 2048 px) */
    static Bitmap decode(Context c, Uri u) throws Exception {
        ImageDecoder.Source src = ImageDecoder.createSource(c.getContentResolver(), u);
        return ImageDecoder.decodeBitmap(src, (dec, info, s) -> {
            int w = info.getSize().getWidth(), h = info.getSize().getHeight();
            float k = Math.min(1f, (float) MAX / Math.max(1, Math.max(w, h)));
            if (k < 1f) dec.setTargetSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
            dec.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
    }

    /**
     * figura nova no meio da área visível: `scale` = tamanho na página por px do bitmap
     * (no máximo 1000 de largura e 1300 de altura, para caber na folha)
     */
    static Model.Image place(String file, int bw, int bh, float scale, float cx, float cy) {
        float w = bw * scale, h = bh * scale;
        float k = Math.min(1f, Math.min(1000f / Math.max(1f, w), 1300f / Math.max(1f, h)));
        w *= k; h *= k;
        Model.Image im = new Model.Image();
        im.ref = Model.Image.newRef();
        im.file = file;
        float x = Math.max(20f, Math.min(Model.PAGE_W - w - 20f, cx - w / 2f));
        float y = Math.max(20f, Math.min(Model.PAGE_H - h - 20f, cy - h / 2f));
        im.setRect(x, y, w, h);
        return im;
    }

    /** copia um arquivo (para levar/trazer as figuras do reMarkable) */
    static void copy(File from, File to) throws Exception {
        File tmp = new File(to.getParentFile(), ".syncthing." + to.getName() + ".tmp");
        try (InputStream is = new FileInputStream(from); OutputStream os = new FileOutputStream(tmp)) {
            byte[] buf = new byte[65536];
            int r;
            while ((r = is.read(buf)) > 0) os.write(buf, 0, r);
        }
        if (to.exists()) to.delete();
        if (!tmp.renameTo(to)) throw new Exception("não consegui copiar " + to.getName());
        to.setLastModified(System.currentTimeMillis());
    }

    private Figures() { }
}
