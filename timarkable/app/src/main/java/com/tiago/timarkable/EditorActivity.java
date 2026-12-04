package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.OpenableColumns;
import android.text.Editable;
import android.text.InputType;
import android.text.Layout;
import android.text.TextPaint;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Tela de escrever: barra de ferramentas à esquerda (como no reMarkable) e a folha.
 * O tamanho das peças muda com o aparelho: celular, Fold aberto ou tablet.
 * O texto digitado é escrito direto na folha (como no reMarkable), com teclado físico ou da tela.
 */
public class EditorActivity extends Activity implements PageView.Listener {

    private static final int REQ_FILE = 41;
    private static final int REQ_IMAGE = 42;
    private static final int[] TEXT_SIZES = {20, 26, 34, 42, 52, 64, 80};

    private Model.Notebook nb;
    private int pageIdx = 0;
    private PageView pv;
    private EditText et;
    private LinearLayout bar;
    private View barLine, barScroll;
    private HorizontalScrollView selBar, fmtBar;
    private TextView btnPen, btnEraser, btnLasso, btnText, btnLayers, btnLink, btnUndo, btnRedo, pageLabel, btnShow;
    private TextView fBold, fItal, fUnder, fSize, selFormula;
    private final TextView[] fPara = new TextView[6];
    private SharedPreferences prefs;
    private Dialog sheet;

    /** 0 = celular, 1 = Fold aberto, 2 = tablet */
    private int kind = 0;
    private boolean textMode = false;
    private boolean selfEdit = false;
    private int enterAt = -1;
    private int imeBottom = 0;
    private float[] pendingLink;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private final Runnable saveSoon = this::saveNow;
    private boolean dirty = false;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("caneta", MODE_PRIVATE);
        String id = getIntent().getStringExtra("id");
        try {
            nb = Store.load(this, id);
        } catch (Exception e) {
            Toast.makeText(this, "Não consegui abrir o caderno: " + e.getMessage(), Toast.LENGTH_LONG).show();
            finish();
            return;
        }
        int want = getIntent().getIntExtra("pagina", -1);
        pageIdx = want >= 0 ? want : prefs.getInt("pagina_" + nb.id, 0);
        pageIdx = Math.max(0, Math.min(nb.pages.size() - 1, pageIdx));

        pv = new PageView(this);
        pv.setListener(this);
        pv.tool = Math.min(Pens.NAMES.length - 1, prefs.getInt("tool", Pens.BALLPOINT));
        pv.color = prefs.getInt("color", 0);
        pv.size = prefs.getInt("size", 1);
        et = makeTextBox();

        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING);
        } else {
            getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN);
        }
        buildUi();
        showPage(pageIdx);
    }

    /** Fold abrindo/fechando, girar a tela, ligar teclado: refaz a tela sem fechar o caderno */
    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        closeSheet();
        buildUi();
        updateButtons();
        updateFormatBar();
    }

    private void detectKind() {
        int sw = getResources().getConfiguration().smallestScreenWidthDp;
        kind = sw >= 840 ? 2 : sw >= 600 ? 1 : 0;
    }

    private int btnDp() { return kind == 2 ? 54 : kind == 1 ? 50 : 44; }

    private void buildUi() {
        detectKind();
        detach(pv);
        detach(et);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.HORIZONTAL);
        root.setBackgroundColor(Color.WHITE);

        ScrollView bs = new ScrollView(this);
        bs.setFillViewport(true);
        bs.setVerticalScrollBarEnabled(false);
        bar = buildBar();
        bs.addView(bar, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        barScroll = bs;
        root.addView(bs, new LinearLayout.LayoutParams(dp(btnDp() + (kind == 0 ? 10 : 16)), ViewGroup.LayoutParams.MATCH_PARENT));
        barLine = new View(this);
        barLine.setBackgroundColor(0xFFDDDDDD);
        root.addView(barLine, new LinearLayout.LayoutParams(dp(1), ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout area = new FrameLayout(this);
        area.setClipChildren(true);
        area.addView(pv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        area.addView(et, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.START));
        et.setVisibility(textMode ? View.VISIBLE : View.GONE);

        btnShow = button("»", v -> setBarVisible(true));
        btnShow.setBackground(round(0xFFFFFFFF, 0xFF000000));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(46), dp(46), Gravity.TOP | Gravity.START);
        lp.setMargins(dp(10), dp(10), 0, 0);
        area.addView(btnShow, lp);
        btnShow.setVisibility(View.GONE);

        selBar = buildSelectionBar();
        FrameLayout.LayoutParams sl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        sl.setMargins(dp(8), 0, dp(8), dp(16));
        area.addView(selBar, sl);
        selBar.setVisibility(pv.hasSelection() ? View.VISIBLE : View.GONE);

        fmtBar = buildFormatBar();
        FrameLayout.LayoutParams fl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        fl.setMargins(dp(8), dp(10), dp(8), 0);
        area.addView(fmtBar, fl);
        fmtBar.setVisibility(textMode ? View.VISIBLE : View.GONE);

        root.addView(area, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));

        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((v, ins) -> {
                imeBottom = ins.getInsets(WindowInsets.Type.ime()).bottom;
                pv.setBottomInset(textMode ? imeBottom : 0);
                if (textMode) et.post(this::showCaret);
                return ins;
            });
        }

        setContentView(root);
        hideSystemBars();
        setBarVisible(prefs.getBoolean("barra", true));
        pv.post(this::placeTextBox);
    }

    private static void detach(View v) {
        if (v != null && v.getParent() instanceof ViewGroup) ((ViewGroup) v.getParent()).removeView(v);
    }

    // ---------- barra ----------

    private LinearLayout buildBar() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        l.setGravity(Gravity.CENTER_HORIZONTAL);
        l.setBackgroundColor(Color.WHITE);
        l.setPadding(0, dp(6), 0, dp(6));

        l.addView(button("☰", v -> { saveNow(); finish(); }), sq());
        btnPen = button("✎", v -> {
            if (pv.mode != PageView.PEN || textMode) setTool(PageView.PEN); else showPenMenu();
        });
        l.addView(btnPen, sq());
        btnEraser = button("⌫", v -> {
            if (pv.mode != PageView.ERASER && pv.mode != PageView.ERASE_AREA) setTool(PageView.ERASER);
            else showEraserMenu();
        });
        l.addView(btnEraser, sq());
        btnLasso = button("◌", v -> {
            if (pv.mode != PageView.LASSO) { setTool(PageView.LASSO); toast("Laço: circule os traços com a caneta"); }
            else showLassoMenu();
        });
        l.addView(btnLasso, sq());
        btnText = button("Aa", v -> { if (textMode) setTool(PageView.PEN); else enterTextMode(-1, -1); });
        btnText.setTextSize(kind == 0 ? 18 : 20);
        btnText.setTypeface(Typeface.SERIF);
        l.addView(btnText, sq());
        btnLayers = button("◫", v -> showLayersMenu());
        l.addView(btnLayers, sq());
        btnLink = button("🔗", v -> {
            if (pv.mode != PageView.LINK) { setTool(PageView.LINK); toast("Link: desenhe com a caneta um retângulo sobre o que vai virar link"); }
            else setTool(PageView.PEN);
        });
        btnLink.setTextSize(kind == 0 ? 18 : 20);
        l.addView(btnLink, sq());
        l.addView(button("🖼", v -> showInsertMenu()), sq());
        btnUndo = button("↶", v -> { if (textMode) textUndo(false); else pv.undo(); });
        l.addView(btnUndo, sq());
        btnRedo = button("↷", v -> { if (textMode) textUndo(true); else pv.redo(); });
        l.addView(btnRedo, sq());

        View gap = new View(this);
        l.addView(gap, new LinearLayout.LayoutParams(1, 0, 1f));

        l.addView(button("▲", v -> showPage(pageIdx - 1)), sq());
        pageLabel = new TextView(this);
        pageLabel.setGravity(Gravity.CENTER);
        pageLabel.setTextSize(kind == 0 ? 12 : 14);
        pageLabel.setTextColor(Color.BLACK);
        pageLabel.setOnClickListener(v -> showPagesOverview());
        l.addView(pageLabel, new LinearLayout.LayoutParams(dp(btnDp() + 10), ViewGroup.LayoutParams.WRAP_CONTENT));
        l.addView(button("▼", v -> nextPage()), sq());
        l.addView(button("▤", v -> showPagesOverview()), sq());
        l.addView(button("▦", v -> showPageMenu()), sq());
        l.addView(button("«", v -> setBarVisible(false)), sq());
        return l;
    }

    private void setBarVisible(boolean on) {
        barScroll.setVisibility(on ? View.VISIBLE : View.GONE);
        barLine.setVisibility(on ? View.VISIBLE : View.GONE);
        btnShow.setVisibility(on ? View.GONE : View.VISIBLE);
        prefs.edit().putBoolean("barra", on).apply();
    }

    /** troca de ferramenta (sai do modo de texto, se estiver nele) */
    private void setTool(int mode) {
        if (textMode && mode != PageView.TEXT) exitTextMode();
        pv.setMode(mode);
        updateButtons();
    }

    private void updateButtons() {
        if (pv == null || nb == null || btnPen == null) return;
        int col = Pens.color(pv.color);
        mark(btnPen, pv.mode == PageView.PEN && !textMode);
        mark(btnEraser, pv.mode == PageView.ERASER || pv.mode == PageView.ERASE_AREA);
        mark(btnLasso, pv.mode == PageView.LASSO);
        mark(btnText, textMode);
        mark(btnLink, pv.mode == PageView.LINK);
        mark(btnLayers, false);
        if (pv.mode == PageView.PEN && !textMode) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(0xFF000000);
            g.setCornerRadius(dp(8));
            g.setStroke(dp(3), col == 0xFF000000 || col == 0xFFFFFFFF ? 0xFF000000 : col);
            btnPen.setBackground(g);
        }
        btnEraser.setText(pv.mode == PageView.ERASE_AREA ? "⌧" : "⌫");
        boolean u = textMode || pv.canUndo();
        boolean r = textMode || pv.canRedo();
        btnUndo.setAlpha(u ? 1f : 0.3f);
        btnRedo.setAlpha(r ? 1f : 0.3f);
        Model.Page pg = page();
        btnLayers.setText(pg.layers.size() > 1 ? "◫" + (pv.layer + 1) : "◫");
        pageLabel.setText((pageIdx + 1) + "\n/" + nb.pages.size());
    }

    private void mark(TextView t, boolean on) {
        if (on) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(0xFF000000);
            g.setCornerRadius(dp(8));
            t.setBackground(g);
            t.setTextColor(Color.WHITE);
        } else {
            t.setBackground(null);
            t.setTextColor(Color.BLACK);
        }
    }

    private Model.Page page() { return nb.pages.get(Math.max(0, Math.min(pageIdx, nb.pages.size() - 1))); }

    // ---------- barra da seleção (laço) ----------

    private HorizontalScrollView buildSelectionBar() {
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout l = pill();
        l.addView(chipBtn("Duplicar", v -> pv.duplicateSelection()), chipLp());
        l.addView(chipBtn("Copiar", v -> { pv.copySelection(); toast("Copiado"); }), chipLp());
        l.addView(chipBtn("Recortar", v -> pv.cutSelection()), chipLp());
        l.addView(chipBtn("Apagar", v -> pv.deleteSelection()), chipLp());
        l.addView(chipBtn("Cor", v -> showSelectionColorMenu()), chipLp());
        l.addView(chipBtn("Espessura", v -> showSelectionSizeMenu()), chipLp());
        l.addView(chipBtn("Mover p/ camada", v -> showMoveToLayer()), chipLp());
        selFormula = chipBtn("Editar fórmula", v -> {
            Model.Image im = pv.selectedImage();
            if (im != null && im.latex != null) showFormulaEditor(im);
        });
        l.addView(selFormula, chipLp());
        l.addView(chipBtn("✕", v -> pv.clearSelection()), chipLp());
        hs.addView(l);
        hs.setElevation(dp(6));
        return hs;
    }

    private LinearLayout pill() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        l.setPadding(dp(8), dp(6), dp(8), dp(6));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE);
        g.setCornerRadius(dp(22));
        g.setStroke(dp(1), 0xFF000000);
        l.setBackground(g);
        return l;
    }

    private TextView chipBtn(String s, View.OnClickListener l) {
        TextView t = chip(s, false);
        t.setOnClickListener(l);
        return t;
    }

    @Override
    public void onSelectionChanged(boolean has) {
        if (selBar != null) selBar.setVisibility(has ? View.VISIBLE : View.GONE);
        if (selFormula != null) {
            Model.Image im = has ? pv.selectedImage() : null;
            selFormula.setVisibility(im != null && im.latex != null ? View.VISIBLE : View.GONE);
        }
    }

    private void showSelectionColorMenu() {
        LinearLayout box = panel();
        box.addView(title("Cor da seleção"));
        box.addView(colorGrid(-1, k -> { pv.recolorSelection(k); closeSheet(); }));
        showSheet(box);
    }

    private void showSelectionSizeMenu() {
        LinearLayout box = panel();
        box.addView(title("Espessura da seleção"));
        LinearLayout r = row(box);
        for (int i = 0; i < 3; i++) {
            final int s = i;
            TextView c = chip(Pens.SIZE_NAMES[i], false);
            c.setOnClickListener(v -> { pv.resizeSelectionThickness(s); closeSheet(); });
            r.addView(c, chipLp());
        }
        showSheet(box);
    }

    /** leva os traços selecionados para outra camada (recorta e cola na camada escolhida) */
    private void showMoveToLayer() {
        Model.Page pg = page();
        if (pg.layers.size() < 2) { toast("Esta página tem uma camada só. Crie outra em ◫."); return; }
        LinearLayout box = panel();
        box.addView(title("Mover a seleção para a camada"));
        String[] names = new String[pg.layers.size()];
        for (int i = 0; i < names.length; i++) names[i] = pg.layers.get(names.length - 1 - i).name;
        box.addView(chipGrid(names, names.length - 1 - pv.layer, k -> {
            closeSheet();
            int target = names.length - 1 - k;
            if (target == pv.layer) return;
            pv.moveSelectionToLayer(target);
            updateButtons();
            toast("Na camada \"" + pg.layers.get(target).name + "\"");
        }));
        showSheet(box);
    }

    // ---------- menus ----------

    private interface IntPick { void pick(int k); }

    private View colorGrid(int selected, IntPick pick) {
        GridLayout g = new GridLayout(this);
        g.setColumnCount(8);
        for (int i = 0; i < Pens.COLORS.length; i++) {
            final int k = i;
            TextView c = new TextView(this);
            c.setBackground(round(Pens.COLORS[i], selected == i ? 0xFF000000 : 0xFFBBBBBB));
            c.setText(selected == i ? "✓" : "");
            c.setTextColor(Pens.onColor(Pens.COLORS[i]));
            c.setGravity(Gravity.CENTER);
            c.setContentDescription(Pens.COLOR_NAMES[i]);
            c.setOnClickListener(v -> pick.pick(k));
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.width = dp(kind == 0 ? 34 : 40); lp.height = lp.width;
            lp.setMargins(dp(4), dp(4), dp(4), dp(4));
            g.addView(c, lp);
        }
        return g;
    }

    private void showPenMenu() {
        LinearLayout box = panel();
        box.addView(title("Caneta"));
        box.addView(chipGrid(Pens.NAMES, pv.tool, k -> { pv.tool = k; savePen(); closeSheet(); }));
        box.addView(title("Espessura"));
        box.addView(chipGrid(Pens.SIZE_NAMES, pv.size, k -> { pv.size = k; savePen(); closeSheet(); }));
        box.addView(title("Cor"));
        box.addView(colorGrid(pv.color, k -> { pv.color = k; savePen(); closeSheet(); }));
        showSheet(box);
    }

    private void showEraserMenu() {
        LinearLayout box = panel();
        box.addView(title("Borracha"));
        box.addView(hint("Também apaga segurando o botão da S Pen. Apaga só na camada marcada em ◫."));
        box.addView(chipGrid(new String[]{"Apagar traços", "Apagar área (laço)", "Apagar a página inteira"},
                pv.mode == PageView.ERASE_AREA ? 1 : 0, k -> {
                    closeSheet();
                    if (k == 0) setTool(PageView.ERASER);
                    else if (k == 1) { setTool(PageView.ERASE_AREA); toast("Circule com a caneta o que quer apagar"); }
                    else confirm("Apagar a camada inteira desta página?", "Dá para desfazer com ↶.", () -> pv.clearPage());
                    updateButtons();
                }));
        showSheet(box);
    }

    private void showLassoMenu() {
        LinearLayout box = panel();
        box.addView(title("Laço"));
        box.addView(hint("Circule os traços com a caneta. Arraste dentro do quadro para mover; "
                + "a bolinha do canto muda o tamanho; a bolinha de cima gira."));
        if (PageView.canPaste()) {
            TextView paste = chip("Colar", false);
            paste.setOnClickListener(v -> { closeSheet(); pv.paste(); });
            box.addView(paste, chipLp());
        }
        showSheet(box);
    }

    private void showPageMenu() {
        LinearLayout box = panel();
        Model.Page pg = page();
        box.addView(title("Modelo desta página"));
        int cur = 0;
        for (int i = 0; i < Templates.KEYS.length; i++) if (Templates.KEYS[i].equals(pg.template)) cur = i;
        box.addView(chipGrid(Templates.NAMES, cur, k -> {
            pg.template = Templates.KEYS[k];
            prefs.edit().putString("modelo", pg.template).apply();
            pv.refresh();
            edited();
            closeSheet();
        }));

        box.addView(title("reMarkable"));
        boolean on = Exporter.enabled(this);
        box.addView(chipGrid(new String[]{on ? "✓ Enviar sempre" : "Enviar sempre", "Enviar agora"}, on ? 0 : -1, k -> {
            closeSheet();
            if (!Exporter.hasAccess()) { askFolderAccess(); return; }
            if (k == 0) {
                Exporter.setEnabled(this, !Exporter.enabled(this));
                if (Exporter.enabled(this)) sendNow(); else toast("Envio automático desligado");
            } else {
                sendNow();
            }
        }));

        box.addView(title("Páginas"));
        box.addView(chipGrid(new String[]{"Nova página depois desta", "Duplicar esta página", "Ver todas as páginas", "Excluir esta página"}, -1, k -> {
            closeSheet();
            if (k == 0) insertPage(pageIdx + 1, null);
            else if (k == 1) duplicatePage(pageIdx);
            else if (k == 2) showPagesOverview();
            else if (nb.pages.size() > 1) confirmDeletePage(pageIdx);
            else toast("O caderno precisa de pelo menos uma página");
        }));

        box.addView(title("Exportar e compartilhar"));
        box.addView(hint("O arquivo fica em Downloads/Timarkable e o Android oferece para onde mandar."));
        box.addView(chipGrid(new String[]{"Caderno em PDF", "Esta página em PNG"}, -1, k -> {
            closeSheet();
            exportShare(k == 0);
        }));
        showSheet(box);
    }

    private void exportShare(boolean pdf) {
        if (textMode) page().text = RichEdit.fromSpanned(et.getText());
        final Model.Notebook snap = nb.snapshot();
        final int idx = pageIdx;
        toast(pdf ? "Gerando o PDF…" : "Gerando a imagem…");
        io.execute(() -> {
            try {
                android.net.Uri u = pdf ? ExportShare.pdf(getApplicationContext(), snap) : ExportShare.png(getApplicationContext(), snap, idx);
                ui.post(() -> {
                    toast("Salvo em Downloads/Timarkable");
                    try { ExportShare.share(this, u, pdf ? "application/pdf" : "image/png"); } catch (Exception e) { toast("Não consegui abrir o compartilhar"); }
                });
            } catch (Exception e) {
                ui.post(() -> toast("Não consegui exportar: " + e.getMessage()));
            }
        });
    }

    private int sheetWidth() {
        int w = getResources().getDisplayMetrics().widthPixels;
        return kind == 0 ? w : Math.min(dp(kind == 2 ? 620 : 540), (int) (w * 0.9f));
    }

    private View chipGrid(String[] names, int selected, IntPick pick) {
        GridLayout g = new GridLayout(this);
        int cols = Math.max(2, Math.min(4, (sheetWidth() - dp(36)) / dp(kind == 0 ? 150 : 170)));
        g.setColumnCount(cols);
        for (int i = 0; i < names.length; i++) {
            final int k = i;
            TextView c = chip(names[i], i == selected);
            c.setOnClickListener(v -> pick.pick(k));
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.setMargins(0, dp(3), dp(6), dp(3));
            g.addView(c, lp);
        }
        return g;
    }

    /** celular: painel que sobe de baixo; Fold aberto e tablet: janela no meio (como no reMarkable) */
    private void showSheet(View content) {
        closeSheet();
        Dialog d = new Dialog(this);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        ScrollView sv = new ScrollView(this);
        sv.addView(content);
        d.setContentView(sv);
        Window w = d.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            WindowManager.LayoutParams lp = w.getAttributes();
            if (kind == 0) {
                w.setGravity(Gravity.BOTTOM);
                lp.width = WindowManager.LayoutParams.MATCH_PARENT;
            } else {
                w.setGravity(Gravity.CENTER);
                lp.width = sheetWidth();
                content.setBackground(roundBox(true));
            }
            lp.height = WindowManager.LayoutParams.WRAP_CONTENT;
            lp.dimAmount = 0.15f;
            w.setAttributes(lp);
            w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        }
        d.setOnDismissListener(x -> { if (sheet == d) sheet = null; updateButtons(); });
        sheet = d;
        d.show();
    }

    private void closeSheet() {
        if (sheet != null) { Dialog d = sheet; sheet = null; d.dismiss(); }
        updateButtons();
    }

    private void savePen() {
        setTool(PageView.PEN);
        prefs.edit().putInt("tool", pv.tool).putInt("color", pv.color).putInt("size", pv.size).apply();
        updateButtons();
    }

    // ---------- camadas ----------

    private void showLayersMenu() {
        final Model.Page pg = page();
        LinearLayout box = panel();
        box.addView(title("Camadas desta página"));
        box.addView(hint("Você escreve na camada marcada. O olho mostra ou esconde a camada. "
                + "A de cima fica por cima das outras. O texto digitado é um só para a página toda."));
        for (int i = pg.layers.size() - 1; i >= 0; i--) {
            final int k = i;
            Model.Layer L = pg.layers.get(i);
            LinearLayout r = new LinearLayout(this);
            r.setOrientation(LinearLayout.HORIZONTAL);
            r.setGravity(Gravity.CENTER_VERTICAL);
            r.setPadding(0, dp(3), 0, dp(3));
            TextView eye = chip(L.visible ? "👁" : "—", false);
            eye.setContentDescription(L.visible ? "Esconder" : "Mostrar");
            eye.setOnClickListener(v -> {
                L.visible = !L.visible;
                pv.refresh();
                edited();
                showLayersMenu();
            });
            r.addView(eye, chipLp());
            TextView name = chip(L.name + "  (" + L.strokes.size() + (L.images.isEmpty() ? "" : " + " + L.images.size() + " fig.") + ")", k == pv.layer);
            name.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
            name.setOnClickListener(v -> {
                if (!L.visible) { L.visible = true; edited(); }
                pv.setLayer(k);
                closeSheet();
                updateButtons();
                toast("Escrevendo na camada \"" + L.name + "\"");
            });
            LinearLayout.LayoutParams nl = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            nl.setMargins(0, dp(3), dp(6), dp(3));
            r.addView(name, nl);
            TextView more = chip("⋯", false);
            more.setOnClickListener(v -> layerOptions(k));
            r.addView(more, chipLp());
            box.addView(r);
        }
        TextView add = chip("+ Nova camada", false);
        add.setOnClickListener(v -> {
            int n = pg.layers.size() + 1;
            pg.layers.add(new Model.Layer("Camada " + n));
            pv.setLayer(pg.layers.size() - 1);
            pv.refresh();
            edited();
            showLayersMenu();
        });
        box.addView(add, chipLp());
        showSheet(box);
    }

    private void layerOptions(int k) {
        final Model.Page pg = page();
        Model.Layer L = pg.layers.get(k);
        closeSheet();
        new AlertDialog.Builder(this)
                .setTitle(L.name)
                .setItems(new String[]{"Renomear", "Subir (ficar por cima)", "Descer", "Duplicar", "Juntar com a de baixo", "Excluir"}, (d, w) -> {
                    if (w == 0) {
                        askText("Nome da camada", L.name, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES, s -> {
                            if (!s.isEmpty()) { L.name = s; edited(); }
                            showLayersMenu();
                        });
                        return;
                    } else if (w == 1 || w == 2) {
                        int to = w == 1 ? k + 1 : k - 1;
                        if (to < 0 || to >= pg.layers.size()) { showLayersMenu(); return; }
                        Model.Layer other = pg.layers.get(to);
                        pg.layers.set(to, L);
                        pg.layers.set(k, other);
                        if (pv.layer == k) pv.layer = to; else if (pv.layer == to) pv.layer = k;
                    } else if (w == 3) {
                        Model.Layer c = new Model.Layer(L.name + " (cópia)");
                        c.visible = L.visible;
                        c.strokes.addAll(L.strokes);
                        for (Model.Image im : L.images) c.images.add(im.copy());
                        pg.layers.add(k + 1, c);
                    } else if (w == 4) {
                        if (k == 0) { toast("Não há camada embaixo desta"); showLayersMenu(); return; }
                        pg.layers.get(k - 1).strokes.addAll(L.strokes);
                        pg.layers.get(k - 1).images.addAll(L.images);
                        pg.layers.remove(k);
                        if (pv.layer >= k) pv.layer = Math.max(0, pv.layer - 1);
                    } else {
                        if (pg.layers.size() == 1) { toast("A página precisa de pelo menos uma camada"); showLayersMenu(); return; }
                        confirm("Excluir \"" + L.name + "\"?", "Os traços desta camada serão apagados.", () -> {
                            pg.layers.remove(k);
                            if (pv.layer >= k) pv.layer = Math.max(0, pv.layer - 1);
                            pv.setLayer(pv.layer);
                            pv.refresh();
                            edited();
                            showLayersMenu();
                        });
                        return;
                    }
                    pv.setLayer(pv.layer);
                    pv.refresh();
                    edited();
                    showLayersMenu();
                })
                .show();
    }

    // ---------- texto digitado, direto na folha ----------

    /** caixa de texto do tamanho da área de texto do reMarkable (936 de largura), desenhada em escala sobre a folha */
    private EditText makeTextBox() {
        EditText e = new EditText(this) {
            @Override
            protected void onMeasure(int w, int h) {
                super.onMeasure(MeasureSpec.makeMeasureSpec((int) RichEdit.W, MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED));
            }

            @Override
            protected void onSelectionChanged(int a, int b) {
                super.onSelectionChanged(a, b);
                if (fmtBar != null) updateFormatBar();
            }
        };
        e.setBackground(null);
        e.setPadding(0, 0, 0, 0);
        e.setTypeface(Typeface.SERIF);
        e.setTextSize(TypedValue.COMPLEX_UNIT_PX, RichEdit.BASE);
        e.setTextColor(Color.BLACK);
        e.setLineSpacing(0f, RichEdit.LINE);
        e.setIncludeFontPadding(false);
        e.setFallbackLineSpacing(false);
        e.setBreakStrategy(Layout.BREAK_STRATEGY_SIMPLE);
        e.setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE);
        e.setGravity(Gravity.TOP | Gravity.START);
        e.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        e.setHorizontallyScrolling(false);
        e.setMinHeight((int) (RichEdit.BASE * RichEdit.LINE * 3));
        e.setHighlightColor(0x5533B5E5);
        e.setVisibility(View.GONE);
        e.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                enterAt = (!selfEdit && count == 1 && before == 0 && start < s.length() && s.charAt(start) == '\n') ? start : -1;
            }

            @Override
            public void afterTextChanged(Editable s) {
                if (selfEdit || !textMode) return;
                selfEdit = true;
                try {
                    RichEdit.normalize(s);
                    if (enterAt >= 0) continueParagraph(s, enterAt);
                } finally {
                    selfEdit = false;
                    enterAt = -1;
                }
                textChanged();
                et.post(EditorActivity.this::showCaret);
            }
        });
        return e;
    }

    /** depois de Enter: lista e caixa continuam; título e outros voltam ao normal; Enter em item vazio encerra a lista */
    private void continueParagraph(Editable s, int nl) {
        int prev = RichEdit.paraStyleAt(s, nl);
        int pa = RichEdit.paraStart(s, nl);
        int next = Model.P_PLAIN;
        if (prev == Model.P_BULLET || prev == Model.P_CHECK || prev == Model.P_CHECKED) {
            if (pa == nl) RichEdit.setParaStyle(s, pa, pa, Model.P_PLAIN);
            else next = prev == Model.P_CHECKED ? Model.P_CHECK : prev;
        }
        if (nl + 1 <= s.length()) RichEdit.setParaStyle(s, nl + 1, nl + 1, next);
    }

    /** o texto da caixa vira o texto da página */
    private void textChanged() {
        page().text = RichEdit.fromSpanned(et.getText());
        edited();
    }

    private void placeTextBox() {
        if (pv == null || et == null) return;
        float[] t = new float[3];
        pv.pageTransform(t);
        float s = t[0];
        if (s <= 0f) return;
        et.setPivotX(0f);
        et.setPivotY(0f);
        et.setScaleX(s);
        et.setScaleY(s);
        et.setTranslationX(t[1] + RichEdit.X * s);
        et.setTranslationY(t[2] + RichEdit.Y * s);
    }

    /** a linha do cursor fica visível (acima do teclado) */
    private void showCaret() {
        if (!textMode) return;
        Layout l = et.getLayout();
        if (l == null) return;
        int off = Math.max(0, Math.min(et.length(), et.getSelectionEnd()));
        int line = l.getLineForOffset(off);
        pv.showPageY(RichEdit.Y + l.getLineTop(line), RichEdit.Y + l.getLineBottom(line));
    }

    /** entra no modo de texto; (px, py) é o ponto tocado na folha, ou (-1, -1) para o fim do texto */
    private void enterTextMode(float px, float py) {
        if (!textMode) {
            closeSheet();
            pv.clearSelection();
            textMode = true;
            pv.setMode(PageView.TEXT);
            loadTextBox();
            et.setVisibility(View.VISIBLE);
            fmtBar.setVisibility(View.VISIBLE);
            pv.textHidden = true;
            pv.refresh();
            pv.setBottomInset(imeBottom);
            placeTextBox();
        }
        et.requestFocus();
        int off = et.length();
        if (px >= 0 && et.getLayout() != null) {
            float lx = px - RichEdit.X, ly = py - RichEdit.Y;
            Layout l = et.getLayout();
            if (ly <= l.getHeight() && lx >= -40f) {
                int line = l.getLineForVertical((int) Math.max(0f, ly));
                off = l.getOffsetForHorizontal(line, Math.max(0f, lx));
            }
        }
        et.setSelection(Math.max(0, Math.min(et.length(), off)));
        showKeyboard();
        updateButtons();
        updateFormatBar();
        et.post(this::showCaret);
    }

    private void loadTextBox() {
        selfEdit = true;
        try {
            et.setText(RichEdit.toSpannable(page().text), TextView.BufferType.EDITABLE);
        } finally {
            selfEdit = false;
        }
    }

    private void exitTextMode() {
        if (!textMode) return;
        page().text = RichEdit.fromSpanned(et.getText());
        textMode = false;
        hideKeyboard();
        et.clearFocus();
        et.setVisibility(View.GONE);
        fmtBar.setVisibility(View.GONE);
        pv.textHidden = false;
        pv.setBottomInset(0);
        pv.refresh();
        updateButtons();
    }

    private void showKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) et.post(() -> imm.showSoftInput(et, InputMethodManager.SHOW_IMPLICIT));
    }

    private void hideKeyboard() {
        InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (imm != null) imm.hideSoftInputFromWindow(et.getWindowToken(), 0);
    }

    /** desfazer/refazer do texto: o mesmo do Ctrl+Z / Ctrl+Shift+Z da caixa */
    private void textUndo(boolean redo) {
        int meta = KeyEvent.META_CTRL_ON | (redo ? KeyEvent.META_SHIFT_ON : 0);
        KeyEvent ev = new KeyEvent(0, 0, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_Z, 0, meta);
        et.onKeyShortcut(KeyEvent.KEYCODE_Z, ev);
        updateButtons();
    }

    // barra de formatação (aparece em cima quando se está digitando)

    private HorizontalScrollView buildFormatBar() {
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout l = pill();
        fBold = chipBtn("B", v -> fmtToggle(RichEdit.Bold.class));
        fBold.setTypeface(Typeface.DEFAULT_BOLD);
        l.addView(fBold, chipLp());
        fItal = chipBtn("I", v -> fmtToggle(RichEdit.Ital.class));
        fItal.setTypeface(Typeface.create(Typeface.SERIF, Typeface.ITALIC));
        l.addView(fItal, chipLp());
        fUnder = chipBtn("U", v -> fmtToggle(RichEdit.Under.class));
        fUnder.setPaintFlags(fUnder.getPaintFlags() | Paint.UNDERLINE_TEXT_FLAG);
        l.addView(fUnder, chipLp());
        l.addView(chipBtn("A−", v -> fmtSize(-1)), chipLp());
        fSize = chip("34", false);
        fSize.setOnClickListener(v -> showSizeMenu());
        l.addView(fSize, chipLp());
        l.addView(chipBtn("A+", v -> fmtSize(+1)), chipLp());
        l.addView(chipBtn("Cor", v -> showTextColorMenu()), chipLp());
        String[] ps = {"Normal", "Título", "Subtítulo", "• Lista", "☐", "☑"};
        int[] codes = {Model.P_PLAIN, Model.P_HEADING, Model.P_BOLD, Model.P_BULLET, Model.P_CHECK, Model.P_CHECKED};
        for (int i = 0; i < ps.length; i++) {
            final int c = codes[i];
            fPara[i] = chipBtn(ps[i], v -> fmtPara(c));
            l.addView(fPara[i], chipLp());
        }
        l.addView(chipBtn("⌨", v -> showKeyboard()), chipLp());
        TextView done = chip("✓ Pronto", true);
        done.setOnClickListener(v -> setTool(PageView.PEN));
        l.addView(done, chipLp());
        hs.addView(l);
        hs.setElevation(dp(6));
        return hs;
    }

    private void updateFormatBar() {
        if (!textMode || fBold == null || et == null) return;
        Editable e = et.getText();
        int a = Math.max(0, et.getSelectionStart()), b = Math.max(0, et.getSelectionEnd());
        int x = Math.min(a, b), y = Math.max(a, b);
        int probe = Math.max(0, x == y ? x - 1 : x);
        setChip(fBold, has(e, probe, RichEdit.Bold.class));
        setChip(fItal, has(e, probe, RichEdit.Ital.class));
        setChip(fUnder, has(e, probe, RichEdit.Under.class));
        fSize.setText(String.valueOf(RichEdit.sizeAt(e, x == y ? x : x + 1)));
        int ps = RichEdit.paraStyleAt(e, x);
        int[] codes = {Model.P_PLAIN, Model.P_HEADING, Model.P_BOLD, Model.P_BULLET, Model.P_CHECK, Model.P_CHECKED};
        for (int i = 0; i < codes.length; i++) if (fPara[i] != null) setChip(fPara[i], codes[i] == ps);
        updateButtons();
    }

    private static boolean has(Editable e, int pos, Class<?> k) {
        if (pos >= e.length()) return false;
        for (Object o : e.getSpans(pos, pos + 1, k)) if (e.getSpanStart(o) <= pos && e.getSpanEnd(o) > pos) return true;
        return false;
    }

    private void setChip(TextView t, boolean on) {
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(18));
        g.setColor(on ? 0xFF000000 : 0xFFFFFFFF);
        g.setStroke(dp(1), 0xFF000000);
        t.setBackground(g);
        t.setTextColor(on ? Color.WHITE : Color.BLACK);
    }

    /** sem seleção e sem palavra no cursor, não há o que formatar */
    private boolean hasTarget() {
        int a = et.getSelectionStart(), b = et.getSelectionEnd();
        if (a != b) return true;
        CharSequence s = et.getText();
        boolean ok = (a > 0 && Character.isLetterOrDigit(s.charAt(a - 1))) || (a < s.length() && Character.isLetterOrDigit(s.charAt(a)));
        if (!ok) toast("Selecione o texto (ou ponha o cursor numa palavra)");
        return ok;
    }

    private void fmtToggle(Class<?> kindOf) {
        if (!textMode || !hasTarget()) return;
        RichEdit.toggle(et.getText(), et.getSelectionStart(), et.getSelectionEnd(), kindOf);
        afterFormat();
    }

    private void fmtSize(int dir) {
        if (!textMode || !hasTarget()) return;
        int cur = RichEdit.sizeAt(et.getText(), Math.min(et.getSelectionStart(), et.getSelectionEnd()) + 1);
        int idx = 0;
        for (int i = 0; i < TEXT_SIZES.length; i++) if (TEXT_SIZES[i] <= cur) idx = i;
        idx = Math.max(0, Math.min(TEXT_SIZES.length - 1, idx + dir));
        RichEdit.setSize(et.getText(), et.getSelectionStart(), et.getSelectionEnd(), TEXT_SIZES[idx]);
        afterFormat();
    }

    private void showSizeMenu() {
        if (!textMode) return;
        String[] n = new String[TEXT_SIZES.length];
        for (int i = 0; i < n.length; i++) n[i] = TEXT_SIZES[i] + (TEXT_SIZES[i] == (int) RichEdit.BASE ? " (normal)" : "");
        final int a = et.getSelectionStart(), b = et.getSelectionEnd();
        LinearLayout box = panel();
        box.addView(title("Tamanho da letra"));
        box.addView(chipGrid(n, -1, k -> {
            closeSheet();
            et.setSelection(a, b);
            if (!hasTarget()) return;
            RichEdit.setSize(et.getText(), a, b, TEXT_SIZES[k]);
            afterFormat();
        }));
        showSheet(box);
    }

    private void showTextColorMenu() {
        if (!textMode) return;
        final int a = et.getSelectionStart(), b = et.getSelectionEnd();
        LinearLayout box = panel();
        box.addView(title("Cor do texto"));
        box.addView(colorGrid(-1, k -> {
            closeSheet();
            et.setSelection(a, b);
            if (!hasTarget()) return;
            RichEdit.setColor(et.getText(), a, b, Pens.COLORS[k]);
            afterFormat();
        }));
        showSheet(box);
    }

    private void fmtPara(int style) {
        if (!textMode) return;
        RichEdit.setParaStyle(et.getText(), et.getSelectionStart(), et.getSelectionEnd(), style);
        afterFormat();
    }

    private void afterFormat() {
        et.requestFocus();
        textChanged();
        updateFormatBar();
        et.post(this::showCaret);
    }

    /** teclado físico: atalhos e "comece a digitar e o texto vai para a folha" */
    @Override
    public boolean dispatchKeyEvent(KeyEvent ev) {
        if (ev.getAction() == KeyEvent.ACTION_DOWN && nb != null && sheet == null) {
            int k = ev.getKeyCode();
            if (textMode) {
                if (ev.isCtrlPressed() && !ev.isAltPressed()) {
                    if (k == KeyEvent.KEYCODE_B) { fmtToggle(RichEdit.Bold.class); return true; }
                    if (k == KeyEvent.KEYCODE_I) { fmtToggle(RichEdit.Ital.class); return true; }
                    if (k == KeyEvent.KEYCODE_U) { fmtToggle(RichEdit.Under.class); return true; }
                    if (k == KeyEvent.KEYCODE_EQUALS || k == KeyEvent.KEYCODE_PLUS || k == KeyEvent.KEYCODE_NUMPAD_ADD) { fmtSize(+1); return true; }
                    if (k == KeyEvent.KEYCODE_MINUS || k == KeyEvent.KEYCODE_NUMPAD_SUBTRACT) { fmtSize(-1); return true; }
                    if (k >= KeyEvent.KEYCODE_0 && k <= KeyEvent.KEYCODE_5) {
                        int[] codes = {Model.P_PLAIN, Model.P_HEADING, Model.P_BOLD, Model.P_BULLET, Model.P_CHECK, Model.P_CHECKED};
                        fmtPara(codes[k - KeyEvent.KEYCODE_0]);
                        return true;
                    }
                }
                if (k == KeyEvent.KEYCODE_ESCAPE) { setTool(PageView.PEN); return true; }
            } else {
                if (ev.isCtrlPressed() && k == KeyEvent.KEYCODE_Z) { if (ev.isShiftPressed()) pv.redo(); else pv.undo(); return true; }
                if (ev.isCtrlPressed() && k == KeyEvent.KEYCODE_Y) { pv.redo(); return true; }
                if (k == KeyEvent.KEYCODE_PAGE_DOWN) { nextPage(); return true; }
                if (k == KeyEvent.KEYCODE_PAGE_UP) { showPage(pageIdx - 1); return true; }
                int uc = ev.getUnicodeChar();
                boolean typing = !ev.isCtrlPressed() && !ev.isAltPressed() && !ev.isMetaPressed()
                        && ((uc != 0 && !Character.isISOControl(uc)) || k == KeyEvent.KEYCODE_ENTER);
                if (typing && ev.getDevice() != null && !ev.getDevice().isVirtual()) {
                    enterTextMode(-1, -1);
                    return et.dispatchKeyEvent(ev);
                }
            }
        }
        return super.dispatchKeyEvent(ev);
    }

    // ---------- figuras e fórmulas ----------

    private void showInsertMenu() {
        if (textMode) setTool(PageView.PEN);
        LinearLayout box = panel();
        box.addView(title("Inserir"));
        box.addView(hint("A figura entra na camada marcada e vai ao reMarkable como imagem (dá para mover lá também)."));
        box.addView(chipGrid(new String[]{"Figura do celular", "Fórmula (LaTeX)"}, -1, k -> {
            closeSheet();
            if (k == 0) {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("image/*");
                try { startActivityForResult(i, REQ_IMAGE); } catch (Exception e) { toast("Não consegui abrir o seletor de figuras"); }
            } else {
                showFormulaEditor(null);
            }
        }));
        showSheet(box);
    }

    private void insertPicture(Uri u) {
        toast("Preparando a figura…");
        io.execute(() -> {
            try {
                android.graphics.Bitmap b = Figures.decode(getApplicationContext(), u);
                String name = Figures.save(getApplicationContext(), b);
                int w = b.getWidth(), h = b.getHeight();
                ui.post(() -> placeImage(Figures.place(name, w, h, 1f, pv.visibleCenter()[0], pv.visibleCenter()[1])));
            } catch (Exception e) {
                ui.post(() -> toast("Não consegui abrir a figura: " + e.getMessage()));
            }
        });
    }

    private void placeImage(Model.Image im) {
        setTool(PageView.LASSO);
        pv.addImage(im);
        updateButtons();
        toast("Arraste para mover; a bolinha do canto muda o tamanho; a de cima gira");
    }

    /** editor de fórmula: texto com $...$, $$...$$, \( \), \[ \]; mostra a prévia enquanto se digita */
    private void showFormulaEditor(final Model.Image editing) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        TextView help = hint("Como no LaTeX: texto com $x^2$ no meio; $$...$$ ou \\[...\\] para a fórmula destacada; "
                + "\\(...\\) também vale. Sem nenhum $, tudo vira uma fórmula só.");
        box.addView(help);
        final EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        in.setTypeface(Typeface.MONOSPACE);
        in.setMinLines(3);
        in.setGravity(Gravity.TOP | Gravity.START);
        in.setText(editing != null && editing.latex != null ? editing.latex : "A área é $A = \\pi r^2$\n$$\\int_0^\\infty e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}$$");
        box.addView(in, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        final int[] color = {editing != null ? editing.latexColor : 0xFF000000};
        final int[] colors = {0xFF000000, Pens.COLORS[3], Pens.COLORS[4], Pens.COLORS[5]};
        LinearLayout cr = new LinearLayout(this);
        cr.setOrientation(LinearLayout.HORIZONTAL);
        cr.setPadding(0, dp(6), 0, dp(6));
        final TextView[] cs = new TextView[colors.length];
        final ImageView prev = new ImageView(this);
        final TextView err = new TextView(this);
        err.setTextColor(0xFFB00020);
        final Runnable[] update = new Runnable[1];
        for (int i = 0; i < colors.length; i++) {
            final int k = i;
            cs[i] = new TextView(this);
            cs[i].setBackground(round(colors[i], colors[i] == color[0] ? 0xFF000000 : 0xFFBBBBBB));
            cs[i].setText(colors[i] == color[0] ? "✓" : "");
            cs[i].setTextColor(Color.WHITE);
            cs[i].setGravity(Gravity.CENTER);
            cs[i].setOnClickListener(v -> {
                color[0] = colors[k];
                for (int j = 0; j < colors.length; j++) {
                    cs[j].setBackground(round(colors[j], j == k ? 0xFF000000 : 0xFFBBBBBB));
                    cs[j].setText(j == k ? "✓" : "");
                }
                update[0].run();
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(34), dp(34));
            lp.setMargins(0, 0, dp(8), 0);
            cr.addView(cs[i], lp);
        }
        box.addView(cr);
        prev.setAdjustViewBounds(true);
        prev.setScaleType(ImageView.ScaleType.FIT_START);
        prev.setMaxHeight(dp(220));
        GradientDrawable pb = new GradientDrawable();
        pb.setColor(Color.WHITE);
        pb.setStroke(dp(1), 0xFFCCCCCC);
        prev.setBackground(pb);
        prev.setPadding(dp(6), dp(6), dp(6), dp(6));
        box.addView(prev, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        box.addView(err);
        final android.graphics.Bitmap[] last = new android.graphics.Bitmap[1];
        final Runnable render = () -> {
            try {
                android.graphics.Bitmap b = Latex.render(this, in.getText().toString(), color[0]);
                last[0] = b;
                prev.setImageBitmap(b);
                err.setText("");
            } catch (Throwable e) {
                last[0] = null;
                err.setText(e.getMessage() == null ? e.toString() : e.getMessage());
            }
        };
        update[0] = () -> { ui.removeCallbacks(render); ui.postDelayed(render, 350); };
        in.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable s) { update[0].run(); }
        });
        ScrollView sv = new ScrollView(this);
        sv.addView(box);
        AlertDialog d = new AlertDialog.Builder(this)
                .setTitle(editing == null ? "Fórmula (LaTeX)" : "Editar fórmula")
                .setView(sv)
                .setPositiveButton(editing == null ? "Inserir" : "Salvar", null)
                .setNegativeButton("Cancelar", null)
                .create();
        d.setOnShowListener(x -> d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            ui.removeCallbacks(render);
            render.run();
            if (last[0] == null) return;                 // erro: fica aberto e mostra o motivo
            String src = in.getText().toString();
            try {
                android.graphics.Bitmap b = last[0];
                String name = Figures.save(this, b);
                if (editing == null) {
                    float[] c = pv.visibleCenter();
                    Model.Image im = Figures.place(name, b.getWidth(), b.getHeight(), Latex.PAGE_SCALE, c[0], c[1]);
                    im.latex = src;
                    im.latexColor = color[0];
                    d.dismiss();
                    placeImage(im);
                } else {
                    // mesma posição e giro; o tamanho acompanha o novo desenho
                    Model.Image now = editing.copy();
                    now.ref = Model.Image.newRef();
                    now.file = name;
                    now.latex = src;
                    now.latexColor = color[0];
                    android.graphics.Bitmap ob = Figures.get(this, editing.file);
                    if (ob != null) {
                        float sx = (float) b.getWidth() / ob.getWidth(), sy = (float) b.getHeight() / ob.getHeight();
                        float[] q = editing.q;
                        float ux = q[2] - q[0], uy = q[3] - q[1], vx = q[6] - q[0], vy = q[7] - q[1];
                        now.q[2] = q[0] + ux * sx; now.q[3] = q[1] + uy * sx;
                        now.q[6] = q[0] + vx * sy; now.q[7] = q[1] + vy * sy;
                        now.q[4] = q[0] + ux * sx + vx * sy; now.q[5] = q[1] + uy * sx + vy * sy;
                    }
                    d.dismiss();
                    pv.replaceImage(editing, now);
                }
            } catch (Exception e) {
                err.setText("Não consegui gravar: " + e.getMessage());
            }
        }));
        if (d.getWindow() != null) d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        d.show();
        render.run();
    }

    // ---------- links ----------

    @Override
    public void onLinkArea(float x, float y, float w, float h) {
        final float[] r = {x, y, w, h};
        new AlertDialog.Builder(this)
                .setTitle("Ligar esta área a…")
                .setItems(new String[]{"Uma página deste caderno", "Outro caderno", "Um site (endereço)", "Um arquivo do celular (PDF, etc.)"}, (d, k) -> {
                    if (k == 0) askPageThenLink(r, nb.id, nb.name, nb.pages.size());
                    else if (k == 1) pickNotebookThenLink(r);
                    else if (k == 2) askText("Endereço do site", "https://", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI, s -> {
                        if (s.isEmpty() || s.equals("https://")) return;
                        if (!s.contains("://")) s = "https://" + s;
                        String label = Uri.parse(s).getHost();
                        addLink(r, "url", s, 0, label == null ? s : label);
                    });
                    else {
                        pendingLink = r;
                        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        i.addCategory(Intent.CATEGORY_OPENABLE);
                        i.setType("*/*");
                        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/pdf", "application/epub+zip", "image/*", "*/*"});
                        try { startActivityForResult(i, REQ_FILE); } catch (Exception e) { toast("Não consegui abrir o seletor de arquivos"); }
                    }
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void pickNotebookThenLink(float[] r) {
        final List<Store.Meta> all = new ArrayList<>();
        for (Store.Meta m : Store.list(this)) if (!m.id.equals(nb.id)) all.add(m);
        if (all.isEmpty()) { toast("Não há outro caderno no app"); return; }
        String[] names = new String[all.size()];
        for (int i = 0; i < names.length; i++) names[i] = all.get(i).name;
        new AlertDialog.Builder(this)
                .setTitle("Qual caderno?")
                .setItems(names, (d, k) -> askPageThenLink(r, all.get(k).id, all.get(k).name, all.get(k).pages))
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void askPageThenLink(float[] r, String id, String name, int pages) {
        askText("Página de \"" + name + "\" (1 a " + pages + ")", "1", InputType.TYPE_CLASS_NUMBER, s -> {
            int p = 1;
            try { p = Integer.parseInt(s.trim()); } catch (Exception ignored) { }
            p = Math.max(1, Math.min(pages, p));
            String label = id.equals(nb.id) ? "pág. " + p : name + (p > 1 ? " · pág. " + p : "");
            addLink(r, "caderno", id, p - 1, label);
        });
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == REQ_IMAGE) {
            if (res == RESULT_OK && data != null && data.getData() != null) insertPicture(data.getData());
            return;
        }
        if (req != REQ_FILE || pendingLink == null) return;
        float[] r = pendingLink;
        pendingLink = null;
        if (res != RESULT_OK || data == null || data.getData() == null) return;
        Uri u = data.getData();
        try {
            getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) { }
        String label = "arquivo";
        try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst() && !c.isNull(0)) label = c.getString(0);
        } catch (Exception ignored) { }
        addLink(r, "arquivo", u.toString(), 0, label);
    }

    private void addLink(float[] r, String kindOf, String target, int pageNo, String label) {
        Model.Link l = new Model.Link();
        l.x = r[0]; l.y = r[1]; l.w = r[2]; l.h = r[3];
        l.kind = kindOf; l.target = target; l.page = pageNo; l.label = label;
        page().links.add(l);
        pv.refresh();
        edited();
        setTool(PageView.PEN);
        toast("Link criado. Toque nele com o dedo para abrir; toque longo para mudar.");
    }

    @Override
    public void onLinkTap(Model.Link l) {
        if ("caderno".equals(l.kind)) {
            if (nb.id.equals(l.target)) { showPage(l.page); return; }
            if (!new java.io.File(Store.dir(this, l.target), "caderno.json").exists()) {
                toast("Esse caderno não está no celular (foi excluído ou ainda não veio do reMarkable)");
                return;
            }
            saveNow();
            startActivity(new Intent(this, EditorActivity.class).putExtra("id", l.target).putExtra("pagina", l.page));
        } else if ("url".equals(l.kind)) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(l.target))); }
            catch (Exception e) { toast("Não consegui abrir o endereço"); }
        } else {
            try {
                Uri u = Uri.parse(l.target);
                Intent i = new Intent(Intent.ACTION_VIEW);
                String type = getContentResolver().getType(u);
                i.setDataAndType(u, type == null ? "*/*" : type);
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                startActivity(i);
            } catch (Exception e) {
                toast("Não consegui abrir o arquivo (ele foi movido ou apagado?)");
            }
        }
    }

    @Override
    public void onLinkLongPress(Model.Link l) {
        new AlertDialog.Builder(this)
                .setTitle("🔗 " + (l.label == null ? "" : l.label))
                .setItems(new String[]{"Abrir", "Mudar o nome", "Excluir o link"}, (d, k) -> {
                    if (k == 0) onLinkTap(l);
                    else if (k == 1) askText("Nome do link", l.label == null ? "" : l.label, InputType.TYPE_CLASS_TEXT, s -> {
                        l.label = s; pv.refresh(); edited();
                    });
                    else { page().links.remove(l); pv.refresh(); edited(); }
                })
                .show();
    }

    @Override
    public void onTextTap(float x, float y) {
        enterTextMode(x, y);
    }

    @Override
    public void onMatrixChanged() {
        placeTextBox();
    }

    // ---------- reMarkable ----------

    private void askFolderAccess() {
        new AlertDialog.Builder(this)
                .setTitle("Liberar a pasta Timarkable")
                .setMessage("Para levar os cadernos ao reMarkable, o app grava os arquivos na pasta \"Timarkable\" "
                        + "do celular, que o Syncthing sincroniza com o reMarkable.\n\n"
                        + "Na próxima tela, ative \"Permitir acesso para gerenciar todos os arquivos\" e volte para o app.")
                .setPositiveButton("Abrir", (d, w) -> Exporter.askAccess(this))
                .setNegativeButton("Agora não", null)
                .show();
    }

    /** antes de enviar: avisa dos cadernos ligados que também precisam ir, e dos arquivos que não vão */
    private void sendNow() {
        if (textMode) page().text = RichEdit.fromSpanned(et.getText());
        ArrayList<String> others = new ArrayList<>();
        ArrayList<String> otherNames = new ArrayList<>();
        ArrayList<String> files = new ArrayList<>();
        java.util.HashMap<String, Store.Meta> metas = new java.util.HashMap<>();
        for (Store.Meta m : Store.list(this)) metas.put(m.id, m);
        for (Model.Page pg : nb.pages) for (Model.Link l : pg.links) {
            if ("caderno".equals(l.kind) && !nb.id.equals(l.target)) {
                Store.Meta m = metas.get(l.target);
                if (m != null && !others.contains(m.id) && Importer.exported(this, m.id) != m.modified) {
                    others.add(m.id);
                    otherNames.add(m.name);
                }
            } else if ("arquivo".equals(l.kind) && !files.contains(l.label)) {
                files.add(l.label);
            }
        }
        if (others.isEmpty() && files.isEmpty()) { doSend(others); return; }
        StringBuilder msg = new StringBuilder();
        if (!others.isEmpty()) {
            msg.append("Este caderno tem link para:\n");
            for (String n : otherNames) msg.append("  • ").append(n).append('\n');
            msg.append("Esse(s) caderno(s) ainda não estão no reMarkable na versão atual. Envie junto para eles também estarem lá.\n\n");
        }
        if (!files.isEmpty()) {
            msg.append("Links para arquivos do celular (");
            msg.append(android.text.TextUtils.join(", ", files));
            msg.append("): esses arquivos não vão ao reMarkable pelo app. Se quiser o arquivo lá, mande-o ao reMarkable por outro caminho.\n\n");
        }
        msg.append("Os links funcionam aqui no app; no reMarkable eles não aparecem como links.");
        AlertDialog.Builder b = new AlertDialog.Builder(this).setTitle("Antes de enviar").setMessage(msg.toString());
        if (!others.isEmpty()) {
            b.setPositiveButton("Enviar junto", (d, w) -> doSend(others));
            b.setNeutralButton("Só este", (d, w) -> doSend(new ArrayList<>()));
        } else {
            b.setPositiveButton("Enviar", (d, w) -> doSend(new ArrayList<>()));
        }
        b.setNegativeButton("Cancelar", null).show();
    }

    private void doSend(List<String> alsoIds) {
        final Model.Notebook snap = nb.snapshot();
        final ArrayList<String> extra = new ArrayList<>(alsoIds);
        dirty = false;
        ui.removeCallbacks(saveSoon);
        io.execute(() -> {
            try {
                Store.save(getApplicationContext(), snap);
                Exporter.export(getApplicationContext(), snap);
                int n = 0;
                for (String id : extra) {
                    Exporter.export(getApplicationContext(), Store.load(getApplicationContext(), id));
                    n++;
                }
                final int k = n;
                ui.post(() -> Toast.makeText(this, "Pronto" + (k > 0 ? " (+" + k + " caderno" + (k > 1 ? "s" : "") + " ligado" + (k > 1 ? "s" : "") + ")" : "")
                        + " — o Syncthing leva ao reMarkable", Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                ui.post(() -> Toast.makeText(this, "Não consegui: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        });
    }

    // ---------- páginas ----------

    private void showPage(int i) {
        if (i < 0 || i >= nb.pages.size()) return;
        if (textMode) page().text = RichEdit.fromSpanned(et.getText());
        pageIdx = i;
        pv.setPage(nb.pages.get(i));
        if (textMode) {
            loadTextBox();
            pv.textHidden = true;
            pv.setBottomInset(imeBottom);
            pv.refresh();
            et.setSelection(et.length());
        }
        prefs.edit().putInt("pagina_" + nb.id, i).apply();
        updateButtons();
        updateFormatBar();
    }

    private void nextPage() {
        if (pageIdx < nb.pages.size() - 1) { showPage(pageIdx + 1); return; }
        if (!page().isEmpty()) insertPage(pageIdx + 1, null);
    }

    private void insertPage(int at, Model.Page p) {
        if (p == null) {
            p = new Model.Page();
            p.template = page().template;
        }
        nb.pages.add(at, p);
        edited();
        showPage(at);
        toast("Página " + (at + 1));
    }

    private void duplicatePage(int i) {
        insertPage(i + 1, nb.pages.get(i).copy());
    }

    private void movePage(int from, int to) {
        if (to < 0 || to >= nb.pages.size() || from == to) return;
        Model.Page p = nb.pages.remove(from);
        nb.pages.add(to, p);
        edited();
        showPage(to);
    }

    private void confirmDeletePage(int i) {
        confirm("Excluir a página " + (i + 1) + "?", "A página e tudo o que está escrito nela serão apagados.", () -> {
            if (textMode) exitTextMode();
            nb.pages.remove(i);
            edited();
            showPage(Math.min(i, nb.pages.size() - 1));
        });
    }

    /** todas as páginas em miniatura: toque abre; toque longo mostra opções */
    private void showPagesOverview() {
        if (textMode) page().text = RichEdit.fromSpanned(et.getText());
        LinearLayout box = panel();
        box.addView(title(nb.name + " — " + nb.pages.size() + (nb.pages.size() == 1 ? " página" : " páginas")));
        GridLayout g = new GridLayout(this);
        int sw = sheetWidth();
        int cols = Math.max(2, sw / dp(kind == 0 ? 120 : 140));
        g.setColumnCount(cols);
        int tw = (sw - dp(40)) / cols - dp(8);
        int th = (int) (tw * Model.PAGE_H / Model.PAGE_W);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        Path path = new Path();
        for (int i = 0; i < nb.pages.size(); i++) {
            final int k = i;
            Model.Page pg = nb.pages.get(i);
            Bitmap full = Render.bitmap(this, pg, Math.max(1, tw), false);
            Bitmap bm = full;
            LinearLayout cell = new LinearLayout(this);
            cell.setOrientation(LinearLayout.VERTICAL);
            cell.setGravity(Gravity.CENTER_HORIZONTAL);
            ImageView iv = new ImageView(this);
            iv.setImageBitmap(bm);
            GradientDrawable bd = new GradientDrawable();
            bd.setColor(Color.WHITE);
            bd.setStroke(dp(i == pageIdx ? 3 : 1), 0xFF000000);
            iv.setBackground(bd);
            iv.setPadding(dp(2), dp(2), dp(2), dp(2));
            cell.addView(iv, new LinearLayout.LayoutParams(tw, th));
            TextView n = new TextView(this);
            n.setText(String.valueOf(i + 1));
            n.setTextColor(Color.BLACK);
            n.setGravity(Gravity.CENTER);
            cell.addView(n);
            cell.setOnClickListener(v -> { closeSheet(); showPage(k); });
            cell.setOnLongClickListener(v -> { closeSheet(); pageOptions(k); return true; });
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.setMargins(dp(4), dp(4), dp(4), dp(8));
            g.addView(cell, lp);
        }
        box.addView(g);
        box.addView(hint("Toque para abrir. Toque longo: mover, duplicar ou excluir."));
        showSheet(box);
    }

    private void pageOptions(int i) {
        new AlertDialog.Builder(this)
                .setTitle("Página " + (i + 1))
                .setItems(new String[]{"Abrir", "Mover para antes", "Mover para depois", "Duplicar", "Excluir"}, (d, w) -> {
                    if (w == 0) showPage(i);
                    else if (w == 1) movePage(i, i - 1);
                    else if (w == 2) movePage(i, i + 1);
                    else if (w == 3) { showPage(i); duplicatePage(i); }
                    else if (nb.pages.size() > 1) confirmDeletePage(i);
                    else toast("O caderno precisa de pelo menos uma página");
                })
                .show();
    }

    // ---------- PageView.Listener ----------

    @Override public void onPageEdited() { edited(); }

    @Override public void onSwipePage(int dir) {
        if (dir > 0) nextPage(); else showPage(pageIdx - 1);
    }

    @Override public void onHistoryChanged() { updateButtons(); }

    // ---------- gravar ----------

    private void edited() {
        dirty = true;
        nb.modified = System.currentTimeMillis();
        ui.removeCallbacks(saveSoon);
        ui.postDelayed(saveSoon, 1500);
        updateButtons();
    }

    private void saveNow() {
        ui.removeCallbacks(saveSoon);
        if (!dirty || nb == null) return;
        dirty = false;
        final Model.Notebook snap = nb.snapshot();
        final boolean send = Exporter.enabled(this) && Exporter.hasAccess();
        io.execute(() -> {
            try {
                Store.save(getApplicationContext(), snap);
            } catch (Exception e) {
                ui.post(() -> Toast.makeText(this, "Erro ao gravar: " + e.getMessage(), Toast.LENGTH_LONG).show());
                return;
            }
            if (send) {
                try {
                    Exporter.export(getApplicationContext(), snap);
                } catch (Exception e) {
                    ui.post(() -> Toast.makeText(this, "Não consegui preparar para o reMarkable: " + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (textMode && nb != null) page().text = RichEdit.fromSpanned(et.getText());
        saveNow();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        closeSheet();
        io.shutdown();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT < 30) return;
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    // ---------- peças da interface ----------

    private interface Action { void run(); }
    private interface TextPick { void pick(String s); }

    private void confirm(String t, String msg, Action yes) {
        new AlertDialog.Builder(this)
                .setTitle(t)
                .setMessage(msg)
                .setPositiveButton("Sim", (d, w) -> yes.run())
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void askText(String t, String initial, int inputType, TextPick ok) {
        EditText in = new EditText(this);
        in.setInputType(inputType);
        in.setText(initial);
        in.setSelectAllOnFocus(true);
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        box.addView(in, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        AlertDialog d = new AlertDialog.Builder(this)
                .setTitle(t)
                .setView(box)
                .setPositiveButton("OK", (x, w) -> ok.pick(in.getText().toString().trim()))
                .setNegativeButton("Cancelar", null)
                .create();
        if (d.getWindow() != null) d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE);
        d.show();
        in.requestFocus();
    }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private LinearLayout.LayoutParams sq() {
        int s = dp(btnDp());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(s, s);
        lp.setMargins(0, dp(kind == 0 ? 3 : 4), 0, dp(kind == 0 ? 3 : 4));
        return lp;
    }

    private TextView button(String s, View.OnClickListener l) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(kind == 2 ? 26 : kind == 1 ? 24 : 22);
        t.setTextColor(Color.BLACK);
        t.setGravity(Gravity.CENTER);
        t.setOnClickListener(l);
        return t;
    }

    private GradientDrawable round(int fill, int stroke) {
        GradientDrawable g = new GradientDrawable();
        g.setShape(GradientDrawable.OVAL);
        g.setColor(fill);
        g.setStroke(dp(2), stroke);
        return g;
    }

    private GradientDrawable roundBox(boolean allCorners) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE);
        float r = dp(16);
        g.setCornerRadii(allCorners ? new float[]{r, r, r, r, r, r, r, r} : new float[]{r, r, r, r, 0, 0, 0, 0});
        g.setStroke(dp(1), 0xFF000000);
        return g;
    }

    private LinearLayout panel() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = kind == 0 ? 18 : 24;
        box.setPadding(dp(pad), dp(12), dp(pad), dp(18));
        box.setBackground(roundBox(false));
        return box;
    }

    private TextView title(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(kind == 0 ? 14 : 16);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(Color.BLACK);
        t.setPadding(0, dp(10), 0, dp(4));
        return t;
    }

    private TextView hint(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(0xFF555555);
        t.setTextSize(kind == 0 ? 13 : 14);
        t.setPadding(0, 0, 0, dp(6));
        return t;
    }

    private TextView chip(String s, boolean on) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(kind == 0 ? 15 : 16);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(12), dp(kind == 0 ? 8 : 10), dp(12), dp(kind == 0 ? 8 : 10));
        setChip(t, on);
        return t;
    }

    private LinearLayout.LayoutParams chipLp() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, dp(3), dp(6), dp(3));
        return lp;
    }

    private LinearLayout row(LinearLayout box) {
        LinearLayout r = new LinearLayout(this);
        r.setOrientation(LinearLayout.HORIZONTAL);
        box.addView(r);
        return r;
    }
}
