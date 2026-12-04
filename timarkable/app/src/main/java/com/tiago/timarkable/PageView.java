package com.tiago.timarkable;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.DashPathEffect;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Path;
import android.text.TextPaint;
import android.view.GestureDetector;
import android.view.MotionEvent;
import android.view.ScaleGestureDetector;
import android.view.View;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.IdentityHashMap;

/**
 * A folha onde se escreve.
 * - S Pen: escreve, apaga (botão da caneta ou borracha), apaga uma área, ou laça traços (laço).
 * - Laço: com traços selecionados, a caneta arrasta a seleção (dentro do quadro) ou muda o tamanho
 *   (bolinha do canto); as outras ações (copiar, recortar, colar, duplicar, apagar, cor, espessura)
 *   ficam na barra que aparece embaixo.
 * - Dedo: deslizar para o lado troca de página; pinça amplia; com a folha ampliada, um dedo arrasta;
 *   toque duplo volta ao tamanho normal. O dedo nunca risca.
 * - Os traços prontos ficam numa imagem guardada (cache); só o que está em andamento é redesenhado.
 */
public class PageView extends View {

    interface Listener {
        void onPageEdited();
        void onSwipePage(int dir);
        void onHistoryChanged();
        void onSelectionChanged(boolean has);
        void onMatrixChanged();
        void onTextTap(float x, float y);
        void onLinkArea(float x, float y, float w, float h);
        void onLinkTap(Model.Link l);
        void onLinkLongPress(Model.Link l);
    }

    static final int PEN = 0, ERASER = 1, ERASE_AREA = 2, LASSO = 3, TEXT = 4, LINK = 5;

    private static final int BG = 0xFFE6E6E6;

    private Model.Page page;
    private Listener listener;

    int tool = Pens.BALLPOINT, color = 0, size = 1;
    int mode = PEN;
    /** camada em que se escreve (as outras ficam como estão) */
    int layer = 0;
    /** enquanto o texto é editado na caixa de edição, a folha não desenha o texto (para não aparecer duas vezes) */
    boolean textHidden = false;
    /** parte de baixo da tela coberta pelo teclado: a folha pode subir para o texto aparecer */
    private int bottomInset = 0;
    private final Paint linkPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint linkText = new Paint(Paint.ANTI_ALIAS_FLAG);

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint textPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final Paint bmpPaint = new Paint(Paint.FILTER_BITMAP_FLAG);
    private final Paint cursorPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dashPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint handlePaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();

    private final Matrix view = new Matrix(), inv = new Matrix();
    private float zoom = 1f, panX = 0f, panY = 0f;
    /** área da página atual (folha + o que passou dela); panX/panY = onde fica o canto dela na tela */
    private final float[] ext = {0f, 0f, Model.PAGE_W, Model.PAGE_H};

    private Bitmap cache;
    private final Matrix cacheM = new Matrix();
    private boolean cacheValid = false;

    // caneta em andamento
    private float[] cur = new float[Model.STRIDE * 512];
    private int curN = 0;
    private int penId = -1;
    private int penAction = 0;              // 1 escrever, 2 apagar, 3 laço/área, 4 mover seleção, 5 redimensionar seleção
    private float eraseX = Float.NaN, eraseY = Float.NaN;
    private ArrayList<Model.Stroke> erasedNow;
    private ArrayList<Integer> erasedIdx;

    // seleção (laço)
    private final ArrayList<Model.Stroke> sel = new ArrayList<>();
    private final IdentityHashMap<Model.Stroke, Boolean> selSet = new IdentityHashMap<>();
    private final float[] selBox = new float[4];
    private final Matrix selM = new Matrix();
    private float dragX0, dragY0;
    private static final ArrayList<Model.Stroke> clipboard = new ArrayList<>();
    private final ArrayList<Model.Image> selImg = new ArrayList<>();
    private final IdentityHashMap<Model.Image, Boolean> selImgSet = new IdentityHashMap<>();
    private static final ArrayList<Model.Image> clipImg = new ArrayList<>();
    private int pasteCount = 0;

    // gestos de dedo
    private final ScaleGestureDetector scaler;
    private final GestureDetector taps;
    private float fingerDownX, fingerDownY, lastFX, lastFY;
    private boolean fingerMoved = false, scaling = false, multiFinger = false;

    // desfazer/refazer: um histórico por página. Cada passo tira uns traços e põe outros, numa camada.
    private final class Op {
        final ArrayList<Model.Stroke> removed, added;
        final ArrayList<Integer> idx;
        final Model.Layer lay = activeLayer();
        final ArrayList<Model.Image> imgRemoved = new ArrayList<>(), imgAdded = new ArrayList<>();
        final ArrayList<Integer> imgIdx = new ArrayList<>();
        Op(ArrayList<Model.Stroke> removed, ArrayList<Integer> idx, ArrayList<Model.Stroke> added) {
            this.removed = removed != null ? removed : new ArrayList<>();
            this.idx = idx != null ? idx : new ArrayList<>();
            this.added = added != null ? added : new ArrayList<>();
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
        dashPaint.setStyle(Paint.Style.STROKE);
        dashPaint.setColor(0xFF000000);
        dashPaint.setStrokeWidth(2.5f);
        dashPaint.setPathEffect(new DashPathEffect(new float[]{14f, 10f}, 0f));
        handlePaint.setStyle(Paint.Style.FILL);
        handlePaint.setColor(0xFF000000);
        linkPaint.setStyle(Paint.Style.STROKE);
        linkPaint.setColor(0xFF2D62D3);
        linkPaint.setStrokeWidth(3f);
        linkPaint.setPathEffect(new DashPathEffect(new float[]{10f, 8f}, 0f));
        linkText.setColor(0xFF2D62D3);
        linkText.setTextSize(26f);
        scaler = new ScaleGestureDetector(c, new ScaleGestureDetector.SimpleOnScaleGestureListener() {
            @Override public boolean onScaleBegin(ScaleGestureDetector d) { scaling = true; return true; }
            @Override public boolean onScale(ScaleGestureDetector d) {
                float nz = Math.max(1f, Math.min(5f, zoom * d.getScaleFactor()));
                float f = nz / zoom;
                float fx = d.getFocusX(), fy = d.getFocusY();
                float cx = getWidth() / 2f, cy = getHeight() / 2f;
                panX = fx - (fx - panX) * f;
                panY = fy - (fy - panY) * f;
                zoom = nz;
                updateMatrix();
                invalidate();
                return true;
            }
        });
        scaler.setQuickScaleEnabled(false);
        taps = new GestureDetector(c, new GestureDetector.SimpleOnGestureListener() {
            @Override public boolean onSingleTapConfirmed(MotionEvent e) {
                tmp2[0] = e.getX(); tmp2[1] = e.getY();
                inv.mapPoints(tmp2);
                Model.Link l = linkAt(tmp2[0], tmp2[1]);
                if (l != null && listener != null) { listener.onLinkTap(l); return true; }
                if (mode == TEXT && listener != null) listener.onTextTap(tmp2[0], tmp2[1]);
                return true;
            }
            @Override public void onLongPress(MotionEvent e) {
                tmp2[0] = e.getX(); tmp2[1] = e.getY();
                inv.mapPoints(tmp2);
                Model.Link l = linkAt(tmp2[0], tmp2[1]);
                if (l != null && listener != null) listener.onLinkLongPress(l);
            }
            @Override public boolean onDoubleTap(MotionEvent e) {
                if (zoom != 1f) {
                    zoom = 1f;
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
        clearSelection();
        page = p;
        layer = Math.max(0, Math.min(layer, p.layers.size() - 1));
        zoom = 1f; panX = 0f; panY = 0f;
        p.extent(ext);
        updateMatrix();
        cacheValid = false;
        invalidate();
    }

    Model.Page getPage() { return page; }

    void refresh() { recalcExtent(); cacheValid = false; invalidate(); }

    /** a área da página muda quando se escreve fora da folha ou abaixo dela */
    private void recalcExtent() {
        if (page == null) return;
        float a = ext[0], b = ext[1], c = ext[2], d = ext[3];
        page.extent(ext);
        if (a != ext[0] || b != ext[1] || c != ext[2] || d != ext[3]) { updateMatrix(); cacheValid = false; }
    }

    /** a página é mais alta que a tela (rola com um dedo) */
    private boolean tall() {
        return (ext[3] - ext[1]) * scale() > getHeight() - bottomInset + 1f;
    }

    void setMode(int m) {
        if (m != LASSO) clearSelection();
        mode = m;
        invalidate();
    }

    void setLayer(int k) {
        clearSelection();
        layer = Math.max(0, Math.min(k, page.layers.size() - 1));
        refresh();
        if (listener != null) listener.onHistoryChanged();
    }

    Model.Layer activeLayer() {
        if (page == null) return null;
        layer = Math.max(0, Math.min(layer, page.layers.size() - 1));
        return page.layers.get(layer);
    }

    private ArrayList<Model.Stroke> strokes() { return activeLayer().strokes; }

    /** escala e deslocamento da folha na tela (para a caixa de texto acompanhar) */
    void pageTransform(float[] out) {
        float[] v = new float[9];
        view.getValues(v);
        out[0] = v[Matrix.MSCALE_X]; out[1] = v[Matrix.MTRANS_X]; out[2] = v[Matrix.MTRANS_Y];
    }

    /** centro da parte visível da folha (medidas da página) */
    float[] visibleCenter() {
        float[] p = {getWidth() / 2f, (getHeight() - bottomInset) / 2f};
        inv.mapPoints(p);
        p[0] = Math.max(0f, Math.min(Model.PAGE_W, p[0]));
        p[1] = Math.max(0f, Math.min(ext[3] - 200f, p[1]));
        return p;
    }

    void setBottomInset(int px) {
        if (px == bottomInset) return;
        bottomInset = Math.max(0, px);
        updateMatrix();
        invalidate();
    }

    /** move a folha para a linha y (medida da página) ficar visível acima do teclado */
    void showPageY(float top, float bottom) {
        float[] v = new float[9];
        view.getValues(v);
        float sc = v[Matrix.MSCALE_X], ty = v[Matrix.MTRANS_Y];
        float hv = getHeight() - bottomInset, m = 24f * getResources().getDisplayMetrics().density;
        float sb = ty + bottom * sc, st = ty + top * sc;
        if (sb > hv - m) panY -= sb - (hv - m);
        else if (st < m) panY += m - st;
        else return;
        updateMatrix();
        invalidate();
    }

    Model.Link linkAt(float x, float y) {
        if (page == null) return null;
        for (int i = page.links.size() - 1; i >= 0; i--) {
            Model.Link l = page.links.get(i);
            if (x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h) return l;
        }
        return null;
    }

    // ---------- geometria ----------

    private void updateMatrix() {
        int w = getWidth(), h = getHeight();
        if (w == 0 || h == 0) return;
        float ew = ext[2] - ext[0], eh = ext[3] - ext[1];
        // a largura da página cabe na tela; a altura da folha também (uma página mais alta rola)
        float s0 = Math.min(w / ew, h / Model.PAGE_H);
        float sc = s0 * zoom;
        float pw = ew * sc, ph = eh * sc;
        float hv = h - bottomInset;
        float tx = pw > w ? Math.min(0f, Math.max(w - pw, panX)) : (w - pw) / 2f;
        float ty = ph > hv ? Math.min(0f, Math.max(hv - ph, panY)) : (h - ph) / 2f;
        panX = tx;
        panY = ty;
        view.setScale(sc, sc);
        view.postTranslate(tx - ext[0] * sc, ty - ext[1] * sc);
        view.invert(inv);
        if (listener != null) listener.onMatrixChanged();
    }

    /** arrastando para cima no fim da página: ela ganha espaço embaixo */
    private void pullBottom(float dy) {
        if (page == null || dy >= 0) return;
        float sc = scale();
        float hv = getHeight() - bottomInset;
        float ph = (ext[3] - ext[1]) * sc;
        float minTy = Math.min(hv - ph, (getHeight() - ph) / 2f);
        if (panY < minTy) {
            page.extraBottom += (minTy - panY) / Math.max(0.01f, sc);
            page.extent(ext);
            cacheValid = false;
        }
    }

    private float scale() {
        float[] v = new float[9];
        view.getValues(v);
        return v[Matrix.MSCALE_X];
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
        cc.clipRect(ext[0], ext[1], ext[2], ext[3]);
        Templates.draw(cc, page.template, paint, ext);
        if (!textHidden) TextLayer.draw(cc, page, textPaint);
        for (Model.Layer l : page.layers) {
            if (!l.visible) continue;
            for (Model.Image im : l.images) if (!selImgSet.containsKey(im)) Figures.draw(cc, getContext(), im, bmpPaint);
            for (Model.Stroke s : l.strokes) if (!selSet.containsKey(s)) Pens.draw(cc, s, paint, path);
        }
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
        canvas.clipRect(ext[0], ext[1], ext[2], ext[3]);
        // seleção (com o deslocamento/tamanho em andamento)
        if (hasSelection()) {
            canvas.save();
            canvas.concat(selM);
            for (Model.Image im : selImg) Figures.draw(canvas, getContext(), im, bmpPaint);
            for (Model.Stroke s : sel) Pens.draw(canvas, s, paint, path);
            canvas.restore();
            float[] r = {selBox[0], selBox[1], selBox[2], selBox[3]};
            selM.mapPoints(r);
            float k = 1f / scale();
            dashPaint.setStrokeWidth(2.5f * k);
            canvas.drawRect(Math.min(r[0], r[2]), Math.min(r[1], r[3]), Math.max(r[0], r[2]), Math.max(r[1], r[3]), dashPaint);
            canvas.drawCircle(r[2], r[3], 14f * k, handlePaint);
            // alça de girar, acima do quadro
            float cx = (selBox[0] + selBox[2]) / 2f, top = selBox[1] - 50f * k;
            float[] h = {cx, top, cx, selBox[1]};
            selM.mapPoints(h);
            canvas.drawLine(h[0], h[1], h[2], h[3], dashPaint);
            canvas.drawCircle(h[0], h[1], 12f * k, handlePaint);
        }
        // links da página
        for (Model.Link l : page.links) {
            float k = 1f / scale();
            linkPaint.setStrokeWidth(3f * k);
            canvas.drawRect(l.x, l.y, l.x + l.w, l.y + l.h, linkPaint);
            linkText.setTextSize(Math.max(20f, 24f * k));
            canvas.drawText("🔗 " + (l.label == null ? "" : l.label), l.x + 6f, l.y - 8f, linkText);
        }
        if (penAction == 7 && curN >= 2) {
            float x0 = cur[0], y0 = cur[1], x1 = cur[Model.STRIDE], y1 = cur[Model.STRIDE + 1];
            canvas.drawRect(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), linkPaint);
        }
        if (curN > 0) {
            if (penAction == 1) {
                Pens.drawPoints(canvas, tool, color, size, cur, curN, paint, path);
            } else if (penAction == 3) {
                path.reset();
                path.moveTo(cur[0], cur[1]);
                for (int i = 1; i < curN; i++) path.lineTo(cur[i * Model.STRIDE], cur[i * Model.STRIDE + 1]);
                dashPaint.setStrokeWidth(2.5f / scale());
                canvas.drawPath(path, dashPaint);
            }
        }
        if (penAction == 2 && !Float.isNaN(eraseX)) canvas.drawCircle(eraseX, eraseY, eraserRadius(), cursorPaint);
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
            penDown(e, ai);
            invalidate();
            return true;
        }

        if (penId >= 0) {
            int pi = e.findPointerIndex(penId);
            if (pi < 0) { cancelPen(); return true; }
            if (am == MotionEvent.ACTION_MOVE) {
                penMove(e, pi);
                invalidate();
            } else if ((am == MotionEvent.ACTION_UP || am == MotionEvent.ACTION_POINTER_UP) && e.getPointerId(ai) == penId) {
                penUp(e, pi);
                penId = -1;
                invalidate();
            } else if (am == MotionEvent.ACTION_CANCEL) {
                cancelPen();
            }
            return true;
        }

        return handleFinger(e, am);
    }

    private void penDown(MotionEvent e, int ai) {
        boolean btn = (e.getButtonState() & (MotionEvent.BUTTON_STYLUS_PRIMARY | MotionEvent.BUTTON_SECONDARY)) != 0;
        boolean erasing = mode == ERASER || btn || e.getToolType(ai) == MotionEvent.TOOL_TYPE_ERASER;
        tmp2[0] = e.getX(ai); tmp2[1] = e.getY(ai);
        inv.mapPoints(tmp2);
        float x = tmp2[0], y = tmp2[1];

        if (mode == TEXT && !erasing) {
            penAction = 6; dragX0 = x; dragY0 = y; return;
        }
        if (mode == LINK && !erasing) {
            penAction = 7;
            curN = 2;
            cur[0] = x; cur[1] = y; cur[Model.STRIDE] = x; cur[Model.STRIDE + 1] = y;
            return;
        }
        if (hasSelection() && !erasing) {
            float k = 1f / scale();
            float hr = 40f * k;
            float cxr = (selBox[0] + selBox[2]) / 2f, topr = selBox[1] - 50f * k;
            if (Math.abs(x - cxr) < hr && Math.abs(y - topr) < hr) {
                penAction = 8; dragX0 = x; dragY0 = y; selM.reset(); return;
            }
            if (Math.abs(x - selBox[2]) < hr && Math.abs(y - selBox[3]) < hr) {
                penAction = 5; dragX0 = x; dragY0 = y; selM.reset(); return;
            }
            float pad = 12f * k;
            if (x >= selBox[0] - pad && x <= selBox[2] + pad && y >= selBox[1] - pad && y <= selBox[3] + pad) {
                penAction = 4; dragX0 = x; dragY0 = y; selM.reset(); return;
            }
            clearSelection();
        }

        curN = 0;
        if (erasing) {
            penAction = 2;
            erasedNow = new ArrayList<>();
            erasedIdx = new ArrayList<>();
            eraseAt(e.getX(ai), e.getY(ai));
        } else if (mode == LASSO || mode == ERASE_AREA) {
            penAction = 3;
            addPoint(e, ai, -1);
        } else {
            penAction = 1;
            addPoint(e, ai, -1);
        }
    }

    private void penMove(MotionEvent e, int pi) {
        int hs = e.getHistorySize();
        switch (penAction) {
            case 1:
            case 3:
                for (int h = 0; h < hs; h++) addPoint(e, pi, h);
                addPoint(e, pi, -1);
                break;
            case 2:
                for (int h = 0; h < hs; h++) eraseAt(e.getHistoricalX(pi, h), e.getHistoricalY(pi, h));
                eraseAt(e.getX(pi), e.getY(pi));
                break;
            case 7: {
                tmp2[0] = e.getX(pi); tmp2[1] = e.getY(pi);
                inv.mapPoints(tmp2);
                cur[Model.STRIDE] = tmp2[0]; cur[Model.STRIDE + 1] = tmp2[1];
                break;
            }
            case 4:
            case 5:
            case 8: {
                tmp2[0] = e.getX(pi); tmp2[1] = e.getY(pi);
                inv.mapPoints(tmp2);
                selM.reset();
                if (penAction == 4) {
                    selM.setTranslate(tmp2[0] - dragX0, tmp2[1] - dragY0);
                } else if (penAction == 8) {
                    float cx = (selBox[0] + selBox[2]) / 2f, cy = (selBox[1] + selBox[3]) / 2f;
                    double a0 = Math.atan2(dragY0 - cy, dragX0 - cx), a1 = Math.atan2(tmp2[1] - cy, tmp2[0] - cx);
                    selM.setRotate((float) Math.toDegrees(a1 - a0), cx, cy);
                } else {
                    float ax = selBox[0], ay = selBox[1];
                    float d0 = (float) Math.hypot(dragX0 - ax, dragY0 - ay);
                    float d1 = (float) Math.hypot(tmp2[0] - ax, tmp2[1] - ay);
                    float f = d0 > 1f ? Math.max(0.1f, Math.min(10f, d1 / d0)) : 1f;
                    selM.setScale(f, f, ax, ay);
                }
                break;
            }
            default:
                break;
        }
    }

    private void penUp(MotionEvent e, int pi) {
        switch (penAction) {
            case 1:
                addPoint(e, pi, -1);
                commitStroke();
                break;
            case 2:
                endErase();
                break;
            case 3:
                addPoint(e, pi, -1);
                finishLasso();
                break;
            case 4:
            case 5:
            case 8:
                applySelTransform();
                break;
            case 6:
                if (listener != null) listener.onTextTap(dragX0, dragY0);
                break;
            case 7: {
                float x0 = Math.min(cur[0], cur[Model.STRIDE]), y0 = Math.min(cur[1], cur[Model.STRIDE + 1]);
                float w = Math.abs(cur[Model.STRIDE] - cur[0]), h = Math.abs(cur[Model.STRIDE + 1] - cur[1]);
                if (w < 20f || h < 20f) { x0 -= 60f; y0 -= 30f; w = 120f; h = 60f; }
                curN = 0;
                penAction = 0;
                invalidate();
                if (listener != null) listener.onLinkArea(x0, y0, w, h);
                return;
            }
            default:
                break;
        }
        penAction = 0;
        curN = 0;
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
                lastFX = focusX(e, -1); lastFY = focusY(e, -1);
                break;
            case MotionEvent.ACTION_POINTER_UP:
                lastFX = focusX(e, e.getActionIndex()); lastFY = focusY(e, e.getActionIndex());
                break;
            case MotionEvent.ACTION_MOVE: {
                float fx = focusX(e, -1), fy = focusY(e, -1);
                float dx = fx - lastFX, dy = fy - lastFY;
                if (Math.abs(e.getX() - fingerDownX) > 12 || Math.abs(e.getY() - fingerDownY) > 12) fingerMoved = true;
                if (multiFinger || zoom > 1.01f) {
                    panX += dx; panY += dy;
                    pullBottom(dy);
                    updateMatrix();
                    invalidate();
                } else if (fingerMoved && Math.abs(e.getY() - fingerDownY) > Math.abs(e.getX() - fingerDownX)) {
                    // um dedo na vertical: rola a página; puxando além do fim, a página cresce (como no reMarkable)
                    panY += dy;
                    pullBottom(dy);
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
                if (multiFinger || zoom > 1.01f || scaling || fingerMoved) { cacheValid = false; invalidate(); }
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
            if (Math.abs(x - lx) < 0.35f && Math.abs(y - ly) < 0.35f) return;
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
        if (!activeLayer().visible) { activeLayer().visible = true; cacheValid = false; }
        strokes().add(s);
        ArrayList<Model.Stroke> one = new ArrayList<>();
        one.add(s);
        push(new Op(null, null, one));
        if (cache != null && cacheValid && view.equals(cacheM)) {
            Canvas cc = new Canvas(cache);
            cc.save();
            cc.concat(cacheM);
            cc.clipRect(ext[0], ext[1], ext[2], ext[3]);
            Pens.draw(cc, s, paint, path);
            cc.restore();
        } else {
            cacheValid = false;
        }
        curN = 0;
        recalcExtent();
        if (listener != null) listener.onPageEdited();
    }

    private void cancelPen() {
        if (penAction == 2) endErase();
        if (penAction == 4 || penAction == 5 || penAction == 8) selM.reset();
        curN = 0;
        penId = -1;
        penAction = 0;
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
        ArrayList<Model.Stroke> st = strokes();
        for (int i = st.size() - 1; i >= 0; i--) {
            Model.Stroke s = st.get(i);
            if (hits(s, x, y, r)) {
                st.remove(i);
                erasedNow.add(s);
                erasedIdx.add(i);
                any = true;
            }
        }
        if (any) cacheValid = false;
    }

    private void endErase() {
        if (erasedNow != null && !erasedNow.isEmpty()) {
            push(new Op(erasedNow, erasedIdx, null));
            if (listener != null) listener.onPageEdited();
        }
        erasedNow = null;
        erasedIdx = null;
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

    /** apaga a camada inteira desta página (pode ser desfeito) */
    void clearPage() {
        if (page == null) return;
        Model.Layer L = activeLayer();
        if (L.strokes.isEmpty() && L.images.isEmpty()) return;
        clearSelection();
        removeItems(new ArrayList<>(L.strokes), null, new ArrayList<>(L.images), null);
    }

    // ---------- laço e seleção ----------

    private void finishLasso() {
        final int S = Model.STRIDE;
        if (curN < 1) return;
        float minX = Float.MAX_VALUE, minY = Float.MAX_VALUE, maxX = -Float.MAX_VALUE, maxY = -Float.MAX_VALUE;
        for (int i = 0; i < curN; i++) {
            minX = Math.min(minX, cur[i * S]); maxX = Math.max(maxX, cur[i * S]);
            minY = Math.min(minY, cur[i * S + 1]); maxY = Math.max(maxY, cur[i * S + 1]);
        }
        // toque curto (sem desenhar o laço): seleciona a figura tocada
        if (curN < 3 || (maxX - minX < 24f && maxY - minY < 24f)) {
            if (mode != LASSO) return;
            ArrayList<Model.Image> imgs = activeLayer().images;
            for (int i = imgs.size() - 1; i >= 0; i--) {
                if (pointInPoly(cur[0], cur[1], imgs.get(i).q)) {
                    ArrayList<Model.Image> one = new ArrayList<>();
                    one.add(imgs.get(i));
                    select(new ArrayList<>(), one);
                    return;
                }
            }
            return;
        }
        float[] poly = new float[curN * 2];
        for (int i = 0; i < curN; i++) { poly[i * 2] = cur[i * S]; poly[i * 2 + 1] = cur[i * S + 1]; }
        ArrayList<Model.Stroke> inside = new ArrayList<>();
        for (Model.Stroke st : strokes()) {
            int n = st.count(), in = 0;
            for (int i = 0; i < n; i++) if (pointInPoly(st.p[i * S], st.p[i * S + 1], poly)) in++;
            if (n > 0 && in * 2 >= n) inside.add(st);
        }
        ArrayList<Model.Image> insideImg = new ArrayList<>();
        for (Model.Image im : activeLayer().images) if (pointInPoly(im.cx(), im.cy(), poly)) insideImg.add(im);
        if (inside.isEmpty() && insideImg.isEmpty()) return;
        if (mode == ERASE_AREA) {
            removeItems(inside, null, insideImg, null);
        } else {
            select(inside, insideImg);
        }
    }

    private static boolean pointInPoly(float x, float y, float[] poly) {
        boolean in = false;
        int n = poly.length / 2;
        for (int i = 0, j = n - 1; i < n; j = i++) {
            float xi = poly[i * 2], yi = poly[i * 2 + 1], xj = poly[j * 2], yj = poly[j * 2 + 1];
            if ((yi > y) != (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi + 1e-9f) + xi) in = !in;
        }
        return in;
    }

    private void select(ArrayList<Model.Stroke> strokes) { select(strokes, new ArrayList<>()); }

    private void select(ArrayList<Model.Stroke> strokes, ArrayList<Model.Image> imgs) {
        sel.clear();
        selSet.clear();
        selImg.clear();
        selImgSet.clear();
        sel.addAll(strokes);
        for (Model.Stroke st : strokes) selSet.put(st, Boolean.TRUE);
        selImg.addAll(imgs);
        for (Model.Image im : imgs) selImgSet.put(im, Boolean.TRUE);
        updateSelBox();
        selM.reset();
        cacheValid = false;
        invalidate();
        if (listener != null) listener.onSelectionChanged(hasSelection());
    }

    void clearSelection() {
        if (!hasSelection()) return;
        sel.clear();
        selSet.clear();
        selImg.clear();
        selImgSet.clear();
        selM.reset();
        cacheValid = false;
        invalidate();
        if (listener != null) listener.onSelectionChanged(false);
    }

    boolean hasSelection() { return !sel.isEmpty() || !selImg.isEmpty(); }

    /** a única coisa selecionada, se for uma figura (para editar a fórmula) */
    Model.Image selectedImage() { return sel.isEmpty() && selImg.size() == 1 ? selImg.get(0) : null; }

    private void updateSelBox() {
        float minX = Float.MAX_VALUE, minY = Float.MAX_VALUE, maxX = -Float.MAX_VALUE, maxY = -Float.MAX_VALUE;
        for (Model.Stroke st : sel) {
            st.bounds(box);
            float w = Pens.base(st.tool, st.size);
            minX = Math.min(minX, box[0] - w); minY = Math.min(minY, box[1] - w);
            maxX = Math.max(maxX, box[2] + w); maxY = Math.max(maxY, box[3] + w);
        }
        for (Model.Image im : selImg) {
            im.bounds(box);
            minX = Math.min(minX, box[0]); minY = Math.min(minY, box[1]);
            maxX = Math.max(maxX, box[2]); maxY = Math.max(maxY, box[3]);
        }
        selBox[0] = minX; selBox[1] = minY; selBox[2] = maxX; selBox[3] = maxY;
    }

    private static Model.Stroke transformed(Model.Stroke st, Matrix m, int tool, int color, int size) {
        float[] p = Arrays.copyOf(st.p, st.p.length);
        if (m != null) {
            float[] xy = new float[2];
            for (int i = 0; i < p.length; i += Model.STRIDE) {
                xy[0] = p[i]; xy[1] = p[i + 1];
                m.mapPoints(xy);
                p[i] = xy[0]; p[i + 1] = xy[1];
            }
        }
        return new Model.Stroke(tool, color, size, p);
    }

    private static Model.Image transformed(Model.Image im, Matrix m) {
        Model.Image c = im.copy();
        if (m != null) m.mapPoints(c.q);
        return c;
    }

    private static ArrayList<Model.Image> transformedImgs(ArrayList<Model.Image> src, Matrix m) {
        ArrayList<Model.Image> out = new ArrayList<>();
        for (Model.Image im : src) out.add(transformed(im, m));
        return out;
    }

    /** troca a seleção por uma nova (movida, com outra cor, etc.), num passo só de desfazer */
    private void replaceSelection(Matrix m, int newColor, int newSize) {
        if (!hasSelection()) return;
        if (m == null && sel.isEmpty()) return;          // cor/espessura não valem para figuras
        ArrayList<Model.Stroke> added = new ArrayList<>();
        for (Model.Stroke st : sel) {
            added.add(transformed(st, m, st.tool, newColor < 0 ? st.color : newColor, newSize < 0 ? st.size : newSize));
        }
        ArrayList<Model.Image> remI = null, addI = null;
        if (m != null && !selImg.isEmpty()) { remI = new ArrayList<>(selImg); addI = transformedImgs(selImg, m); }
        ArrayList<Model.Image> keep = addI != null ? addI : new ArrayList<>(selImg);
        removeItems(new ArrayList<>(sel), added, remI, addI);
        select(added, keep);
    }

    private void removeStrokes(ArrayList<Model.Stroke> rem, ArrayList<Model.Stroke> add) {
        removeItems(rem, add, null, null);
    }

    /** tira traços/figuras da camada (guardando onde estavam) e acrescenta outros no fim; registra para desfazer */
    private void removeItems(ArrayList<Model.Stroke> rem, ArrayList<Model.Stroke> add,
                             ArrayList<Model.Image> remI, ArrayList<Model.Image> addI) {
        ArrayList<Model.Stroke> removed = new ArrayList<>();
        ArrayList<Integer> idx = new ArrayList<>();
        IdentityHashMap<Object, Boolean> set = new IdentityHashMap<>();
        if (rem != null) for (Model.Stroke st : rem) set.put(st, Boolean.TRUE);
        ArrayList<Model.Stroke> st = strokes();
        for (int i = st.size() - 1; i >= 0; i--) {
            Model.Stroke x = st.get(i);
            if (set.containsKey(x)) { st.remove(i); removed.add(x); idx.add(i); }
        }
        if (add != null) st.addAll(add);
        Op op = new Op(removed, idx, add);
        if (remI != null) for (Model.Image im : remI) set.put(im, Boolean.TRUE);
        ArrayList<Model.Image> imgs = activeLayer().images;
        for (int i = imgs.size() - 1; i >= 0; i--) {
            Model.Image x = imgs.get(i);
            if (set.containsKey(x)) { imgs.remove(i); op.imgRemoved.add(x); op.imgIdx.add(i); }
        }
        if (addI != null) { imgs.addAll(addI); op.imgAdded.addAll(addI); }
        push(op);
        cacheValid = false;
        recalcExtent();
        invalidate();
        if (listener != null) listener.onPageEdited();
    }

    private void applySelTransform() {
        if (selM.isIdentity()) return;
        Matrix m = new Matrix(selM);
        selM.reset();
        replaceSelection(m, -1, -1);
    }

    /** põe uma figura na camada marcada e deixa selecionada (para mover, mudar o tamanho, girar) */
    void addImage(Model.Image im) {
        if (page == null) return;
        clearSelection();
        ArrayList<Model.Image> one = new ArrayList<>();
        one.add(im);
        removeItems(new ArrayList<>(), null, null, one);
        select(new ArrayList<>(), one);
    }

    /** troca uma figura por outra no mesmo lugar (fórmula editada) */
    void replaceImage(Model.Image old, Model.Image now) {
        if (page == null) return;
        clearSelection();
        ArrayList<Model.Image> a = new ArrayList<>(), b = new ArrayList<>();
        a.add(old); b.add(now);
        removeItems(new ArrayList<>(), null, a, b);
        select(new ArrayList<>(), b);
    }

    /** leva a seleção para outra camada (dois passos de desfazer) */
    void moveSelectionToLayer(int target) {
        if (!hasSelection() || page == null) return;
        target = Math.max(0, Math.min(target, page.layers.size() - 1));
        if (target == layer) return;
        ArrayList<Model.Stroke> moving = new ArrayList<>(sel);
        ArrayList<Model.Image> movingI = new ArrayList<>(selImg);
        clearSelection();
        removeItems(moving, null, movingI, null);
        layer = target;
        removeItems(new ArrayList<>(), moving, null, movingI);
        select(moving, movingI);
        if (listener != null) listener.onHistoryChanged();
    }

    void deleteSelection() {
        if (!hasSelection()) return;
        ArrayList<Model.Stroke> old = new ArrayList<>(sel);
        ArrayList<Model.Image> oldI = new ArrayList<>(selImg);
        clearSelection();
        removeItems(old, null, oldI, null);
    }

    void recolorSelection(int colorIdx) { replaceSelection(null, colorIdx, -1); }

    void resizeSelectionThickness(int sizeIdx) { replaceSelection(null, -1, sizeIdx); }

    void copySelection() {
        if (!hasSelection()) return;
        clipboard.clear();
        clipImg.clear();
        for (Model.Stroke st : sel) clipboard.add(transformed(st, null, st.tool, st.color, st.size));
        for (Model.Image im : selImg) clipImg.add(im.copy());
        pasteCount = 0;
    }

    void cutSelection() { copySelection(); deleteSelection(); }

    void duplicateSelection() {
        if (!hasSelection()) return;
        Matrix m = new Matrix();
        m.setTranslate(40f, 40f);
        ArrayList<Model.Stroke> add = new ArrayList<>();
        for (Model.Stroke st : sel) add.add(transformed(st, m, st.tool, st.color, st.size));
        ArrayList<Model.Image> addI = transformedImgs(selImg, m);
        clearSelection();
        removeItems(new ArrayList<>(), add, null, addI);
        select(add, addI);
    }

    static boolean canPaste() { return !clipboard.isEmpty() || !clipImg.isEmpty(); }

    void paste() {
        if (!canPaste() || page == null) return;
        pasteCount++;
        Matrix m = new Matrix();
        m.setTranslate(30f * pasteCount, 30f * pasteCount);
        ArrayList<Model.Stroke> add = new ArrayList<>();
        for (Model.Stroke st : clipboard) add.add(transformed(st, m, st.tool, st.color, st.size));
        ArrayList<Model.Image> addI = transformedImgs(clipImg, m);
        clearSelection();
        removeItems(new ArrayList<>(), add, null, addI);
        select(add, addI);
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
        clearSelection();
        Op op = list(undo).remove(list(undo).size() - 1);
        ArrayList<Model.Stroke> st = op.lay.strokes;
        for (Model.Stroke x : op.added) st.remove(x);
        for (int k = op.removed.size() - 1; k >= 0; k--) {
            int at = Math.min(op.idx.get(k), st.size());
            st.add(at, op.removed.get(k));
        }
        ArrayList<Model.Image> im = op.lay.images;
        for (Model.Image x : op.imgAdded) im.remove(x);
        for (int k = op.imgRemoved.size() - 1; k >= 0; k--) {
            int at = Math.min(op.imgIdx.get(k), im.size());
            im.add(at, op.imgRemoved.get(k));
        }
        list(redo).add(op);
        after();
    }

    void redo() {
        if (!canRedo()) return;
        clearSelection();
        Op op = list(redo).remove(list(redo).size() - 1);
        for (Model.Stroke x : op.removed) op.lay.strokes.remove(x);
        op.lay.strokes.addAll(op.added);
        for (Model.Image x : op.imgRemoved) op.lay.images.remove(x);
        op.lay.images.addAll(op.imgAdded);
        list(undo).add(op);
        after();
    }

    private void after() {
        cacheValid = false;
        recalcExtent();
        invalidate();
        if (listener != null) { listener.onPageEdited(); listener.onHistoryChanged(); }
    }
}
