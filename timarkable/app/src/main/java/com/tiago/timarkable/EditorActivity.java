package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.PopupWindow;
import android.widget.TextView;
import android.widget.Toast;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Tela de escrever: barra de ferramentas à esquerda (como no reMarkable) e a folha. */
public class EditorActivity extends Activity implements PageView.Listener {

    private Model.Notebook nb;
    private int pageIdx = 0;
    private PageView pv;
    private LinearLayout bar;
    private TextView btnPen, btnEraser, btnUndo, btnRedo, pageLabel, btnShow;
    private SharedPreferences prefs;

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
        pageIdx = Math.max(0, Math.min(nb.pages.size() - 1, prefs.getInt("pagina_" + nb.id, 0)));

        pv = new PageView(this);
        pv.setListener(this);
        pv.tool = prefs.getInt("tool", Pens.BALLPOINT);
        pv.color = prefs.getInt("color", 0);
        pv.size = prefs.getInt("size", 1);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.HORIZONTAL);
        root.setBackgroundColor(Color.WHITE);
        bar = buildBar();
        root.addView(bar, new LinearLayout.LayoutParams(dp(54), ViewGroup.LayoutParams.MATCH_PARENT));
        View line = new View(this);
        line.setBackgroundColor(0xFFDDDDDD);
        root.addView(line, new LinearLayout.LayoutParams(dp(1), ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout area = new FrameLayout(this);
        area.addView(pv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        btnShow = button("»", v -> setBarVisible(true));
        btnShow.setBackground(round(0xFFFFFFFF, 0xFF000000));
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(dp(46), dp(46), Gravity.TOP | Gravity.START);
        lp.setMargins(dp(10), dp(10), 0, 0);
        area.addView(btnShow, lp);
        btnShow.setVisibility(View.GONE);
        root.addView(area, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.MATCH_PARENT, 1f));

        setContentView(root);
        hideSystemBars();
        setBarVisible(prefs.getBoolean("barra", true));
        showPage(pageIdx);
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
            if (pv.eraserMode) { pv.eraserMode = false; updateButtons(); } else showPenMenu(v);
        });
        l.addView(btnPen, sq());
        btnEraser = button("⌫", v -> {
            if (!pv.eraserMode) { pv.eraserMode = true; updateButtons(); } else showEraserMenu(v);
        });
        l.addView(btnEraser, sq());
        btnUndo = button("↶", v -> pv.undo());
        l.addView(btnUndo, sq());
        btnRedo = button("↷", v -> pv.redo());
        l.addView(btnRedo, sq());

        View gap = new View(this);
        l.addView(gap, new LinearLayout.LayoutParams(1, 0, 1f));

        l.addView(button("▲", v -> showPage(pageIdx - 1)), sq());
        pageLabel = new TextView(this);
        pageLabel.setGravity(Gravity.CENTER);
        pageLabel.setTextSize(12);
        pageLabel.setTextColor(Color.BLACK);
        l.addView(pageLabel, new LinearLayout.LayoutParams(dp(54), ViewGroup.LayoutParams.WRAP_CONTENT));
        l.addView(button("▼", v -> nextPage()), sq());
        l.addView(button("▦", this::showPageMenu), sq());
        l.addView(button("«", v -> setBarVisible(false)), sq());
        return l;
    }

    private void setBarVisible(boolean on) {
        bar.setVisibility(on ? View.VISIBLE : View.GONE);
        ViewGroup root = (ViewGroup) bar.getParent();
        if (root != null && root.getChildCount() > 1) root.getChildAt(1).setVisibility(on ? View.VISIBLE : View.GONE);
        btnShow.setVisibility(on ? View.GONE : View.VISIBLE);
        prefs.edit().putBoolean("barra", on).apply();
    }

    private void updateButtons() {
        int col = Pens.color(pv.color);
        mark(btnPen, !pv.eraserMode);
        mark(btnEraser, pv.eraserMode);
        // o botão da caneta mostra a cor atual (um anel colorido em volta)
        if (!pv.eraserMode) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(0xFF000000);
            g.setCornerRadius(dp(8));
            g.setStroke(dp(3), col == 0xFF000000 || col == 0xFFFFFFFF ? 0xFF000000 : col);
            btnPen.setBackground(g);
        }
        btnUndo.setAlpha(pv.canUndo() ? 1f : 0.3f);
        btnRedo.setAlpha(pv.canRedo() ? 1f : 0.3f);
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

    // ---------- menus ----------

    private void showPenMenu(View anchor) {
        LinearLayout box = panel();
        box.addView(title("Caneta"));
        LinearLayout tools = grid(box);
        for (int i = 0; i < Pens.NAMES.length; i++) {
            final int t = i;
            TextView c = chip(Pens.NAMES[i], pv.tool == i);
            c.setOnClickListener(v -> { pv.tool = t; savePen(); dismissPopup(); });
            tools = addToGrid(box, tools, c, 3);
        }
        box.addView(title("Espessura"));
        LinearLayout sizes = row(box);
        for (int i = 0; i < 3; i++) {
            final int s = i;
            TextView c = chip(Pens.SIZE_NAMES[i], pv.size == i);
            c.setOnClickListener(v -> { pv.size = s; savePen(); dismissPopup(); });
            sizes.addView(c, chipLp());
        }
        box.addView(title("Cor"));
        LinearLayout colors = row(box);
        for (int i = 0; i < Pens.COLORS.length; i++) {
            final int k = i;
            TextView c = new TextView(this);
            c.setBackground(round(Pens.COLORS[i], pv.color == i ? 0xFF000000 : 0xFFBBBBBB));
            c.setText(pv.color == i ? "✓" : "");
            c.setTextColor(Pens.onColor(Pens.COLORS[i]));
            c.setGravity(Gravity.CENTER);
            c.setContentDescription(Pens.COLOR_NAMES[i]);
            c.setOnClickListener(v -> { pv.color = k; savePen(); dismissPopup(); });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(30), dp(30));
            lp.setMargins(dp(3), dp(3), dp(3), dp(3));
            colors.addView(c, lp);
        }
        showPopup(box, anchor);
    }

    private void showEraserMenu(View anchor) {
        LinearLayout box = panel();
        box.addView(title("Borracha"));
        TextView hint = new TextView(this);
        hint.setText("Passe a caneta sobre os traços para apagar. Também apaga segurando o botão da S Pen.");
        hint.setTextColor(0xFF444444);
        hint.setTextSize(13);
        hint.setPadding(0, 0, 0, dp(8));
        box.addView(hint);
        TextView all = chip("Apagar a página inteira", false);
        all.setOnClickListener(v -> { dismissPopup(); pv.clearPage(); });
        box.addView(all, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        showPopup(box, anchor);
    }

    private void showPageMenu(View anchor) {
        LinearLayout box = panel();
        box.addView(title("Modelo desta página"));
        LinearLayout r = grid(box);
        Model.Page pg = nb.pages.get(pageIdx);
        for (int i = 0; i < Templates.KEYS.length; i++) {
            final String key = Templates.KEYS[i];
            TextView c = chip(Templates.NAMES[i], key.equals(pg.template));
            c.setOnClickListener(v -> {
                pg.template = key;
                prefs.edit().putString("modelo", key).apply();
                pv.refresh();
                edited();
                dismissPopup();
            });
            r = addToGrid(box, r, c, 2);
        }
        box.addView(title("Páginas"));
        LinearLayout r2 = row(box);
        TextView add = chip("Nova página depois desta", false);
        add.setOnClickListener(v -> { dismissPopup(); insertPage(pageIdx + 1); });
        r2.addView(add, chipLp());
        box.addView(title("reMarkable"));
        LinearLayout r4 = row(box);
        boolean on = Exporter.enabled(this);
        TextView auto = chip(on ? "✓ Enviar sempre" : "Enviar sempre", on);
        auto.setOnClickListener(v -> {
            dismissPopup();
            if (!Exporter.hasAccess()) { askFolderAccess(); return; }
            Exporter.setEnabled(this, !Exporter.enabled(this));
            if (Exporter.enabled(this)) sendNow();
            else Toast.makeText(this, "Envio automático desligado", Toast.LENGTH_SHORT).show();
        });
        r4.addView(auto, chipLp());
        TextView now = chip("Enviar agora", false);
        now.setOnClickListener(v -> { dismissPopup(); if (!Exporter.hasAccess()) askFolderAccess(); else sendNow(); });
        r4.addView(now, chipLp());
        if (nb.pages.size() > 1) {
            LinearLayout r3 = row(box);
            TextView del = chip("Excluir esta página", false);
            del.setOnClickListener(v -> { dismissPopup(); confirmDeletePage(); });
            r3.addView(del, chipLp());
        }
        showPopup(box, anchor);
    }

    private PopupWindow popup;

    private void showPopup(View content, View anchor) {
        dismissPopup();
        popup = new PopupWindow(content, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, true);
        popup.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        popup.setOutsideTouchable(true);
        popup.setElevation(dp(8));
        popup.showAsDropDown(anchor, dp(56), -anchor.getHeight());
    }

    private void dismissPopup() {
        if (popup != null) { popup.dismiss(); popup = null; }
        updateButtons();
    }

    private void savePen() {
        pv.eraserMode = false;
        prefs.edit().putInt("tool", pv.tool).putInt("color", pv.color).putInt("size", pv.size).apply();
        updateButtons();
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

    private void sendNow() {
        final Model.Notebook snap = nb.snapshot();
        dirty = false;
        ui.removeCallbacks(saveSoon);
        io.execute(() -> {
            try {
                Store.save(getApplicationContext(), snap);
                Exporter.export(snap);
                ui.post(() -> Toast.makeText(this, "Pronto na pasta " + Exporter.folder().getPath() + " — o Syncthing leva ao reMarkable", Toast.LENGTH_LONG).show());
            } catch (Exception e) {
                ui.post(() -> Toast.makeText(this, "Não consegui: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        });
    }

    // ---------- páginas ----------

    private void showPage(int i) {
        if (i < 0 || i >= nb.pages.size()) return;
        pageIdx = i;
        pv.setPage(nb.pages.get(i));
        prefs.edit().putInt("pagina_" + nb.id, i).apply();
        updateButtons();
    }

    private void nextPage() {
        if (pageIdx < nb.pages.size() - 1) { showPage(pageIdx + 1); return; }
        // na última página, "próxima" cria uma página nova (como no reMarkable)
        if (!nb.pages.get(pageIdx).strokes.isEmpty()) insertPage(pageIdx + 1);
    }

    private void insertPage(int at) {
        Model.Page p = new Model.Page();
        p.template = nb.pages.get(pageIdx).template;
        nb.pages.add(at, p);
        edited();
        showPage(at);
        Toast.makeText(this, "Página nova", Toast.LENGTH_SHORT).show();
    }

    private void confirmDeletePage() {
        new AlertDialog.Builder(this)
                .setTitle("Excluir a página " + (pageIdx + 1) + "?")
                .setMessage("A página e tudo o que está escrito nela serão apagados.")
                .setPositiveButton("Excluir", (d, w) -> {
                    nb.pages.remove(pageIdx);
                    edited();
                    showPage(Math.min(pageIdx, nb.pages.size() - 1));
                })
                .setNegativeButton("Cancelar", null)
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
                    Exporter.export(snap);
                } catch (Exception e) {
                    ui.post(() -> Toast.makeText(this, "Não consegui preparar para o reMarkable: " + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        saveNow();
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        io.shutdown();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        if (android.os.Build.VERSION.SDK_INT < 30) return;
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    // ---------- peças da interface ----------

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private LinearLayout.LayoutParams sq() {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(dp(44), dp(44));
        lp.setMargins(0, dp(3), 0, dp(3));
        return lp;
    }

    private TextView button(String s, View.OnClickListener l) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(22);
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

    private LinearLayout panel() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(14), dp(10), dp(14), dp(12));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE);
        g.setCornerRadius(dp(10));
        g.setStroke(dp(1), 0xFF000000);
        box.setBackground(g);
        return box;
    }

    private TextView title(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(13);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(Color.BLACK);
        t.setPadding(0, dp(8), 0, dp(4));
        return t;
    }

    private TextView chip(String s, boolean on) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(14);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(10), dp(7), dp(10), dp(7));
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(16));
        g.setColor(on ? 0xFF000000 : 0xFFFFFFFF);
        g.setStroke(dp(1), 0xFF000000);
        t.setBackground(g);
        t.setTextColor(on ? Color.WHITE : Color.BLACK);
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

    private LinearLayout grid(LinearLayout box) { return row(box); }

    /** acrescenta numa linha; a cada `perRow` itens abre outra linha */
    private LinearLayout addToGrid(LinearLayout box, LinearLayout r, View v, int perRow) {
        if (r.getChildCount() >= perRow) r = row(box);
        r.addView(v, chipLp());
        return r;
    }
}
