package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;

/**
 * A folha onde se escreve.
 * - S Pen escreve (ou apaga: botão da caneta apertado, ou borracha escolhida na barra).
 * - Dedo: deslizar para o lado troca de página; pinça amplia; com a folha ampliada, um dedo arrasta;
 *   toque duplo volta ao tamanho normal. O dedo nunca risca (a palma da mão não suja a página).
 * - Os traços prontos ficam numa imagem guardada (cache); só o traço em andamento é redesenhado a cada
 *   movimento, e a entrega dos pontos da caneta é sem espera (requestUnbufferedDispatch): menos atraso.
 */
public class PageView extends View {

    interface Listener {
        void onPageEdited();
        void onSwipePage(int dir);
        void onHistoryChanged();
    }

    private static final int BG = 0xFFE6E6E6;

    private Model.Page page;
    private Listener listener;

    int tool = Pens.BALLPOINT, color = 0, size = 1;
    boolean eraserMode = false;

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint bmpPaint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint cursorPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();

    private final Matrix view = new Matrix(), inv = new Matrix();
    private float zoom = 1f, panX = 0f, panY = 0f;

    private Bitmap cache;
    private final Matrix cacheM = new Matrix();
    private boolean cacheValid = false;

    // traço em andamento
    private float[] cur = new float[Model.STRIDE * 512];
    private int curN = 0;
    private int penId = -1;
    private boolean penErasing = false;
    private float eraseX = Float.NaN, eraseY = Float.NaN;
    private ArrayList<Model.Stroke> erasedNow;
    private ArrayList<Integer> erasedIdx;

    // gestos de dedo
    private final ScaleGestureDetector scaler;
    private final GestureDetector taps;
    private float fingerDownX, fingerDownY, lastFX, lastFY;
    private boolean fingerMoved = false, scaling = false, multiFinger = false;

    // desfazer/refazer: um histórico por página
    private static final class Op {
        final boolean add;
        final ArrayList<Model.Stroke> strokes;
        final ArrayList<Integer> idx;
        Op(boolean add, ArrayList<Model.Stroke> strokes, ArrayList<Integer> idx) {
            this.add = add; this.strokes = strokes; this.idx = idx;
        }
    }
    private final HashMap<Model.Page, ArrayList<Op>> undo = new HashMap<>(), redo = new HashMap<>();

    private final float[] tmp2 = new float[2];
    private final float[] box = new float[4];

    public PageView(Context c) {
        super(c);
        setLayerType(LAYER_TYPE_HARDWARE, null);
        cursorPaint.setStyle(Paint.Style.STROKE);
        cursorPaint.setColor(0xFF555555);
        cursorPaint.setStrokeWidth(2f);
        scaler = new ScaleGestureDetector(c, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override public boolean onScaleBegin(ScaleGestureDetector d) { scaling = true; return true; }
            @Override public boolean onScale(ScaleGestureDetector d) {
                float nz = Math.max(1f, Math.min(5f, zoom * d.getScaleFactor()));
                float f = nz / zoom;
                // amplia em torno do ponto entre os dedos
                float fx = d.getFocusX(), fy = d.getFocusY();
                float cx = getWidth() / 2f, cy = getHeight() / 2f;
                panX = (panX - (fx - cx)) * f + (fx - cx);
                panY = (panY - (fy - cy)) * f + (fy - cy);
                zoom = nz;
                updateMatrix();
                invalidate();
                return true;
            }
        });
        scaler.setQuickScaleEnabled(false);
        taps = new GestureDetector(c, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onDoubleTap(MotionEvent e) {
                if (zoom != 1f || panX != 0f || panY != 0f) {
                    zoom = 1f; panX = 0f; panY = 0f;
                    updateMatrix();
                    cacheValid = false;
                    invalidate();
                }
                return true;
            }
        });
    }

    void setListener(Listener l) { listener = l; }

    void setPage(Model.Page p) {
        cancelPen();
        page = p;
        zoom = 1f; panX = 0f; panY = 0f;
        updateMatrix();
        cacheValid = false;
        invalidate();
    }

    Model.Page getPage() { return page; }

    void refresh() { cacheValid = false; invalidate(); }

    // ---------- geometria ----------

    private void updateMatrix() {
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0) return;
        // a folha inteira cabe na tela (no celular em pé ela ocupa a largura toda)
        float s0 = Math.min(w / Model.PAGE_W, h / Model.PAGE_H);
        float sc = s0 * zoom;
        float pw = Model.PAGE_W * sc, ph = Model.PAGE_H * sc;
        float tx = (w - pw) / 2f + panX, ty = (h - ph) / 2f + panY;
        // não deixa a folha escapar da tela
        if (pw > w) tx = Math.min(0f, Math.max(w - pw, tx)); else tx = (w - pw) / 2f;
        if (ph > h) ty = Math.min(0f, Math.max(h - ph, ty)); else ty = (h - ph) / 2f;
        panX = tx - (w - pw) / 2f;
        panY = ty - (h - ph) / 2f;
        view.setScale(sc, sc);
        view.postTranslate(tx, ty);
        view.invert(inv);
    }

    @Override
    protected void onSizeChanged(int w, int h, int ow, int oh) {
        super.onSizeChanged(w, h, ow, oh);
        if (cache != null) cache.recycle();
        cache = (w > 0 && h > 0) ? Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888) : null;
        updateMatrix();
        cacheValid = false;
    }

    private void rebuildCache() {
        if (cache == null || page == null) return;
        Canvas cc = new Canvas(cache);
        cc.drawColor(BG);
        cc.save();
        cc.concat(view);
        cc.clipRect(0, 0, Model.PAGE_W, Model.PAGE_H);
        Templates.draw(cc, page.template, paint);
        for (Model.Stroke s : page.strokes) Pens.draw(cc, s, paint, path);
        cc.restore();
        cacheM.set(view);
        cacheValid = true;
    }

    @Override
    protected void onDraw(Canvas canvas) {
        if (page == null) { canvas.drawColor(BG); return; }
        if (!cacheValid && !scaling && !(multiFinger && fingerMoved)) rebuildCache();
        if (cache != null) {
            if (view.equals(cacheM)) {
                canvas.drawBitmap(cache, 0, 0, null);
            } else {
                canvas.drawColor(BG);
                Matrix rel = new Matrix();
                cacheM.invert(rel);
                rel.postConcat(view);
                canvas.drawBitmap(cache, rel, bmpPaint);
            }
        }
        canvas.save();
        canvas.concat(view);
        canvas.clipRect(0, 0, Model.PAGE_W, Model.PAGE_H);
        if (curN > 0 && !penErasing) Pens.drawPoints(canvas, tool, color, size, cur, curN, paint, path);
        if (penErasing && !Float.isNaN(eraseX)) canvas.drawCircle(eraseX, eraseY, eraserRadius(), cursorPaint);
        canvas.restore();
    }

    private float eraserRadius() { return 14f + 8f * size; }

    // ---------- toque ----------

    private static boolean isPen(int toolType) {
        return toolType == MotionEvent.TOOL_TYPE_STYLUS || toolType == MotionEvent.TOOL_TYPE_ERASER;
    }

    @Override
    public boolean onTouchEvent(MotionEvent e) {
        if (page == null) return false;
        int am = e.getActionMasked(), ai = e.getActionIndex();

        if ((am == MotionEvent.ACTION_DOWN || am == MotionEvent.ACTION_POINTER_DOWN) && penId < 0 && isPen(e.getToolType(ai))) {
            penId = e.getPointerId(ai);
            fingerMoved = false; scaling = false; multiFinger = false;
            requestUnbufferedDispatch(e);
            boolean btn = (e.getButtonState() & (MotionEvent.BUTTON_STYLUS_PRIMARY | MotionEvent.BUTTON_SECONDARY)) != 0;
            penErasing = eraserMode || btn || e.getToolType(ai) == MotionEvent.TOOL_TYPE_ERASER;
            if (penErasing) {
                erasedNow = new ArrayList<>();
                erasedIdx = new ArrayList<>();
                eraseAt(e.getX(ai), e.getY(ai));
            } else {
                curN = 0;
                addPoint(e, ai, -1);
            }
            invalidate();
            return true;
        }

        if (penId >= 0) {
            int pi = e.findPointerIndex(penId);
            if (pi < 0) { cancelPen(); return true; }
            if (am == MotionEvent.ACTION_MOVE) {
                int hs = e.getHistorySize();
                if (penErasing) {
                    for (int h = 0; h < hs; h++) eraseAt(e.getHistoricalX(pi, h), e.getHistoricalY(pi, h));
                    eraseAt(e.getX(pi), e.getY(pi));
                } else {
                    for (int h = 0; h < hs; h++) addPoint(e, pi, h);
                    addPoint(e, pi, -1);
                }
                invalidate();
            } else if ((am == MotionEvent.ACTION_UP || am == MotionEvent.ACTION_POINTER_UP) && e.getPointerId(ai) == penId) {
                if (penErasing) endErase(); else { addPoint(e, pi, -1); commitStroke(); }
                penId = -1;
                invalidate();
            } else if (am == MotionEvent.ACTION_CANCEL) {
                cancelPen();
            }
            return true;
        }

        return handleFinger(e, am);
    }

    private boolean handleFinger(MotionEvent e, int am) {
        taps.onTouchEvent(e);
        scaler.onTouchEvent(e);
        switch (am) {
            case MotionEvent.ACTION_DOWN:
                fingerDownX = lastFX = e.getX();
                fingerDownY = lastFY = e.getY();
                fingerMoved = false; multiFinger = false; scaling = false;
                break;
            case MotionEvent.ACTION_POINTER_DOWN:
                multiFinger = true;
                lastFX = focusX(e); lastFY = focusY(e);
                break;
            case MotionEvent.ACTION_POINTER_UP:
                lastFX = focusX(e, e.getActionIndex()); lastFY = focusY(e, e.getActionIndex());
                break;
            case MotionEvent.ACTION_MOVE: {
                float fx = focusX(e), fy = focusY(e);
                float dx = fx - lastFX, dy = fy - lastFY;
                if (Math.abs(e.getX() - fingerDownX) > 12 || Math.abs(e.getY() - fingerDownY) > 12) fingerMoved = true;
                // arrastar: com 2 dedos sempre; com 1 dedo só se a folha estiver ampliada
                if (multiFinger || zoom > 1.01f) {
                    panX += dx; panY += dy;
                    updateMatrix();
                    invalidate();
                }
                lastFX = fx; lastFY = fy;
                break;
            }
            case MotionEvent.ACTION_UP: {
                float dx = e.getX() - fingerDownX, dy = e.getY() - fingerDownY;
                if (!multiFinger && zoom <= 1.01f && Math.abs(dx) > getWidth() * 0.18f && Math.abs(dx) > 1.6f * Math.abs(dy)) {
                    if (listener != null) listener.onSwipePage(dx < 0 ? 1 : -1);
                }
                if (multiFinger || zoom > 1.01f || scaling) { cacheValid = false; invalidate(); }
                scaling = false; multiFinger = false; fingerMoved = false;
                break;
            }
            case MotionEvent.ACTION_CANCEL:
                scaling = false; multiFinger = false; fingerMoved = false;
                cacheValid = false; invalidate();
                break;
            default:
                break;
        }
        return true;
    }

    private static float focusX(MotionEvent e) { return focusX(e, -1); }
    private static float focusY(MotionEvent e) { return focusY(e, -1); }
    private static float focusX(MotionEvent e, int skip) {
        float s = 0; int n = 0;
        for (int i = 0; i < e.getPointerCount(); i++) if (i != skip) { s += e.getX(i); n++; }
        return n > 0 ? s / n : e.getX();
    }
    private static float focusY(MotionEvent e, int skip) {
        float s = 0; int n = 0;
        for (int i = 0; i < e.getPointerCount(); i++) if (i != skip) { s += e.getY(i); n++; }
        return n > 0 ? s / n : e.getY();
    }

    // ---------- escrever ----------

    private void addPoint(MotionEvent e, int pi, int h) {
        float sx = h < 0 ? e.getX(pi) : e.getHistoricalX(pi, h);
        float sy = h < 0 ? e.getY(pi) : e.getHistoricalY(pi, h);
        float pr = h < 0 ? e.getPressure(pi) : e.getHistoricalPressure(pi, h);
        float tilt = h < 0 ? e.getAxisValue(MotionEvent.AXIS_TILT, pi) : e.getHistoricalAxisValue(MotionEvent.AXIS_TILT, pi, h);
        tmp2[0] = sx; tmp2[1] = sy;
        inv.mapPoints(tmp2);
        float x = tmp2[0], y = tmp2[1];
        final int S = Model.STRIDE;
        if (curN > 0) {
            float lx = cur[(curN - 1) * S], ly = cur[(curN - 1) * S + 1];
            if (Math.abs(x - lx) < 0.35f && Math.abs(y - ly) < 0.35f) return;   // ponto repetido
        }
        if ((curN + 1) * S > cur.length) cur = Arrays.copyOf(cur, cur.length * 2);
        cur[curN * S] = x;
        cur[curN * S + 1] = y;
        cur[curN * S + 2] = Math.max(0f, Math.min(1f, pr));
        cur[curN * S + 3] = tilt;
        curN++;
    }

    private void commitStroke() {
        if (curN <= 0) return;
        Model.Stroke s = new Model.Stroke(tool, color, size, Arrays.copyOf(cur, curN * Model.STRIDE));
        page.strokes.add(s);
        ArrayList<Model.Stroke> one = new ArrayList<>();
        one.add(s);
        push(new Op(true, one, null));
        // desenha só o traço novo na imagem guardada (rápido)
        if (cache != null && cacheValid && view.equals(cacheM)) {
            Canvas cc = new Canvas(cache);
            cc.save();
            cc.concat(cacheM);
            cc.clipRect(0, 0, Model.PAGE_W, Model.PAGE_H);
            Pens.draw(cc, s, paint, path);
            cc.restore();
        } else {
            cacheValid = false;
        }
        curN = 0;
        if (listener != null) listener.onPageEdited();
    }

    private void cancelPen() {
        if (penErasing) endErase();
        curN = 0;
        penId = -1;
        penErasing = false;
        eraseX = eraseY = Float.NaN;
        invalidate();
    }

    // ---------- apagar ----------

    private void eraseAt(float sx, float sy) {
        tmp2[0] = sx; tmp2[1] = sy;
        inv.mapPoints(tmp2);
        float x = tmp2[0], y = tmp2[1];
        eraseX = x; eraseY = y;
        float r = eraserRadius();
        boolean any = false;
        for (int i = page.strokes.size() - 1; i >= 0; i--) {
            Model.Stroke s = page.strokes.get(i);
            if (hits(s, x, y, r)) {
                page.strokes.remove(i);
                erasedNow.add(s);
                erasedIdx.add(i);
                any = true;
            }
        }
        if (any) cacheValid = false;
    }

    private void endErase() {
        if (erasedNow != null && !erasedNow.isEmpty()) {
            push(new Op(false, erasedNow, erasedIdx));
            if (listener != null) listener.onPageEdited();
        }
        erasedNow = null;
        erasedIdx = null;
        penErasing = false;
        eraseX = eraseY = Float.NaN;
        invalidate();
    }

    private boolean hits(Model.Stroke s, float x, float y, float r) {
        s.bounds(box);
        float pad = r + Pens.base(s.tool, s.size);
        if (x < box[0] - pad || x > box[2] + pad || y < box[1] - pad || y > box[3] + pad) return false;
        final int S = Model.STRIDE;
        int n = s.count();
        float lim = r + Pens.base(s.tool, s.size) * 0.5f;
        float lim2 = lim * lim;
        if (n == 1) {
            float dx = s.p[0] - x, dy = s.p[1] - y;
            return dx * dx + dy * dy <= lim2;
        }
        for (int i = 1; i < n; i++) {
            if (segDist2(x, y, s.p[(i - 1) * S], s.p[(i - 1) * S + 1], s.p[i * S], s.p[i * S + 1]) <= lim2) return true;
        }
        return false;
    }

    private static float segDist2(float px, float py, float ax, float ay, float bx, float by) {
        float vx = bx - ax, vy = by - ay;
        float wx = px - ax, wy = py - ay;
        float L = vx * vx + vy * vy;
        float t = L > 0 ? Math.max(0f, Math.min(1f, (wx * vx + wy * vy) / L)) : 0f;
        float dx = ax + t * vx - px, dy = ay + t * vy - py;
        return dx * dx + dy * dy;
    }

    /** apaga a página inteira (pode ser desfeito) */
    void clearPage() {
        if (page == null || page.strokes.isEmpty()) return;
        ArrayList<Model.Stroke> all = new ArrayList<>();
        ArrayList<Integer> idx = new ArrayList<>();
        for (int i = page.strokes.size() - 1; i >= 0; i--) { all.add(page.strokes.get(i)); idx.add(i); }
        page.strokes.clear();
        push(new Op(false, all, idx));
        cacheValid = false;
        invalidate();
        if (listener != null) listener.onPageEdited();
    }

    // ---------- desfazer / refazer ----------

    private void push(Op op) {
        list(undo).add(op);
        list(redo).clear();
        if (listener != null) listener.onHistoryChanged();
    }

    private ArrayList<Op> list(HashMap<Model.Page, ArrayList<Op>> m) {
        ArrayList<Op> l = m.get(page);
        if (l == null) { l = new ArrayList<>(); m.put(page, l); }
        return l;
    }

    boolean canUndo() { return page != null && !list(undo).isEmpty(); }
    boolean canRedo() { return page != null && !list(redo).isEmpty(); }

    void undo() {
        if (!canUndo()) return;
        Op op = list(undo).remove(list(undo).size() - 1);
        apply(op, true);
        list(redo).add(op);
        after();
    }

    void redo() {
        if (!canRedo()) return;
        Op op = list(redo).remove(list(redo).size() - 1);
        apply(op, false);
        list(undo).add(op);
        after();
    }

    private void apply(Op op, boolean reverse) {
        boolean removing = op.add == reverse;   // desfazer um "acrescentar" = tirar; refazer um "apagar" = tirar
        if (removing) {
            if (op.add) {
                for (Model.Stroke s : op.strokes) page.strokes.remove(s);
            } else {
                for (int k = 0; k < op.strokes.size(); k++) page.strokes.remove(op.strokes.get(k));
            }
        } else {
            if (op.add) {
                page.strokes.addAll(op.strokes);
            } else {
                for (int k = op.strokes.size() - 1; k >= 0; k--) {
                    int at = Math.min(op.idx.get(k), page.strokes.size());
                    page.strokes.add(at, op.strokes.get(k));
                }
            }
        }
    }

    private void after() {
        cacheValid = false;
        invalidate();
        if (listener != null) { listener.onPageEdited(); listener.onHistoryChanged(); }
    }
}
