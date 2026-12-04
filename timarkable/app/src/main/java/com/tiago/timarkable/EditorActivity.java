package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.text.TextPaint;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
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
    private View barLine;
    private HorizontalScrollView selBar;
    private TextView btnPen, btnEraser, btnLasso, btnText, btnUndo, btnRedo, pageLabel, btnShow;
    private SharedPreferences prefs;
    private Dialog sheet;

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
        pv.tool = Math.min(Pens.NAMES.length - 1, prefs.getInt("tool", Pens.BALLPOINT));
        pv.color = prefs.getInt("color", 0);
        pv.size = prefs.getInt("size", 1);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.HORIZONTAL);
        root.setBackgroundColor(Color.WHITE);

        ScrollView barScroll = new ScrollView(this);
        barScroll.setFillViewport(true);
        barScroll.setVerticalScrollBarEnabled(false);
        bar = buildBar();
        barScroll.addView(bar, new ScrollView.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(barScroll, new LinearLayout.LayoutParams(dp(54), ViewGroup.LayoutParams.MATCH_PARENT));
        barLine = new View(this);
        barLine.setBackgroundColor(0xFFDDDDDD);
        root.addView(barLine, new LinearLayout.LayoutParams(dp(1), ViewGroup.LayoutParams.MATCH_PARENT));

        FrameLayout area = new FrameLayout(this);
        area.addView(pv, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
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
        selBar.setVisibility(View.GONE);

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
            if (pv.mode != PageView.PEN) { pv.setMode(PageView.PEN); updateButtons(); } else showPenMenu();
        });
        l.addView(btnPen, sq());
        btnEraser = button("⌫", v -> {
            if (pv.mode != PageView.ERASER && pv.mode != PageView.ERASE_AREA) { pv.setMode(PageView.ERASER); updateButtons(); }
            else showEraserMenu();
        });
        l.addView(btnEraser, sq());
        btnLasso = button("◌", v -> {
            if (pv.mode != PageView.LASSO) { pv.setMode(PageView.LASSO); updateButtons(); toast("Laço: circule os traços com a caneta"); }
            else showLassoMenu();
        });
        l.addView(btnLasso, sq());
        btnText = button("Aa", v -> showTextEditor());
        btnText.setTextSize(18);
        btnText.setTypeface(Typeface.SERIF);
        l.addView(btnText, sq());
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
        pageLabel.setOnClickListener(v -> showPagesOverview());
        l.addView(pageLabel, new LinearLayout.LayoutParams(dp(54), ViewGroup.LayoutParams.WRAP_CONTENT));
        l.addView(button("▼", v -> nextPage()), sq());
        l.addView(button("▤", v -> showPagesOverview()), sq());
        l.addView(button("▦", v -> showPageMenu()), sq());
        l.addView(button("«", v -> setBarVisible(false)), sq());
        return l;
    }

    private void setBarVisible(boolean on) {
        ((View) bar.getParent()).setVisibility(on ? View.VISIBLE : View.GONE);
        barLine.setVisibility(on ? View.VISIBLE : View.GONE);
        btnShow.setVisibility(on ? View.GONE : View.VISIBLE);
        prefs.edit().putBoolean("barra", on).apply();
    }

    private void updateButtons() {
        if (pv == null || nb == null || btnPen == null) return;
        int col = Pens.color(pv.color);
        mark(btnPen, pv.mode == PageView.PEN);
        mark(btnEraser, pv.mode == PageView.ERASER || pv.mode == PageView.ERASE_AREA);
        mark(btnLasso, pv.mode == PageView.LASSO);
        if (pv.mode == PageView.PEN) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(0xFF000000);
            g.setCornerRadius(dp(8));
            g.setStroke(dp(3), col == 0xFF000000 || col == 0xFFFFFFFF ? 0xFF000000 : col);
            btnPen.setBackground(g);
        }
        btnEraser.setText(pv.mode == PageView.ERASE_AREA ? "⌧" : "⌫");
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

    // ---------- barra da seleção (laço) ----------

    private HorizontalScrollView buildSelectionBar() {
        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        l.setPadding(dp(8), dp(6), dp(8), dp(6));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE);
        g.setCornerRadius(dp(22));
        g.setStroke(dp(1), 0xFF000000);
        l.setBackground(g);
        l.addView(chipBtn("Duplicar", v -> pv.duplicateSelection()), chipLp());
        l.addView(chipBtn("Copiar", v -> { pv.copySelection(); toast("Copiado"); }), chipLp());
        l.addView(chipBtn("Recortar", v -> pv.cutSelection()), chipLp());
        l.addView(chipBtn("Apagar", v -> pv.deleteSelection()), chipLp());
        l.addView(chipBtn("Cor", v -> showSelectionColorMenu()), chipLp());
        l.addView(chipBtn("Espessura", v -> showSelectionSizeMenu()), chipLp());
        l.addView(chipBtn("✕", v -> pv.clearSelection()), chipLp());
        hs.addView(l);
        hs.setElevation(dp(6));
        return hs;
    }

    private TextView chipBtn(String s, View.OnClickListener l) {
        TextView t = chip(s, false);
        t.setOnClickListener(l);
        return t;
    }

    @Override
    public void onSelectionChanged(boolean has) {
        selBar.setVisibility(has ? View.VISIBLE : View.GONE);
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

    // ---------- menus (abrem embaixo, com rolagem: cabem em qualquer tela) ----------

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
            lp.width = dp(34); lp.height = dp(34);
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
        box.addView(hint("Também apaga segurando o botão da S Pen."));
        box.addView(chipGrid(new String[]{"Apagar traços", "Apagar área (laço)", "Apagar a página inteira"},
                pv.mode == PageView.ERASE_AREA ? 1 : 0, k -> {
                    closeSheet();
                    if (k == 0) pv.setMode(PageView.ERASER);
                    else if (k == 1) { pv.setMode(PageView.ERASE_AREA); toast("Circule com a caneta o que quer apagar"); }
                    else confirm("Apagar a página inteira?", "Dá para desfazer com ↶.", () -> pv.clearPage());
                    updateButtons();
                }));
        showSheet(box);
    }

    private void showLassoMenu() {
        LinearLayout box = panel();
        box.addView(title("Laço"));
        box.addView(hint("Circule os traços com a caneta. Arraste dentro do quadro para mover; "
                + "arraste a bolinha do canto para mudar o tamanho."));
        if (PageView.canPaste()) {
            TextView paste = chip("Colar", false);
            paste.setOnClickListener(v -> { closeSheet(); pv.paste(); });
            box.addView(paste, chipLp());
        }
        showSheet(box);
    }

    private void showPageMenu() {
        LinearLayout box = panel();
        Model.Page pg = nb.pages.get(pageIdx);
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
        showSheet(box);
    }

    private View chipGrid(String[] names, int selected, IntPick pick) {
        GridLayout g = new GridLayout(this);
        int w = getResources().getDisplayMetrics().widthPixels;
        g.setColumnCount(w < dp(420) ? 2 : 3);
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

    /** painel que sobe de baixo, com rolagem */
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
            w.setGravity(Gravity.BOTTOM);
            WindowManager.LayoutParams lp = w.getAttributes();
            lp.width = WindowManager.LayoutParams.MATCH_PARENT;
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
        pv.setMode(PageView.PEN);
        prefs.edit().putInt("tool", pv.tool).putInt("color", pv.color).putInt("size", pv.size).apply();
        updateButtons();
    }

    // ---------- texto digitado ----------

    private void showTextEditor() {
        final Model.Page pg = nb.pages.get(pageIdx);
        LinearLayout box = panel();
        box.addView(title("Texto da página"));
        box.addView(hint("Cada linha é um parágrafo. Os botões mudam o estilo da linha onde está o cursor."));
        final EditText et = new EditText(this);
        et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        et.setText(pg.text);
        et.setMinLines(4);
        et.setMaxLines(12);
        et.setGravity(Gravity.TOP | Gravity.START);
        et.setTypeface(Typeface.SERIF);
        box.addView(et, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        String[] st = {"Normal", "Título", "Negrito", "• Lista", "☐ Caixa", "☑ Marcada"};
        final int[] codes = {Model.P_PLAIN, Model.P_HEADING, Model.P_BOLD, Model.P_BULLET, Model.P_CHECK, Model.P_CHECKED};
        box.addView(chipGrid(st, -1, k -> setLineStyle(et, codes[k])));
        LinearLayout r = row(box);
        TextView ok = chip("Pronto", true);
        ok.setOnClickListener(v -> {
            pg.text = et.getText().toString();
            closeSheet();
            pv.refresh();
            edited();
        });
        r.addView(ok, chipLp());
        TextView cancel = chip("Cancelar", false);
        cancel.setOnClickListener(v -> closeSheet());
        r.addView(cancel, chipLp());
        showSheet(box);
        if (sheet != null && sheet.getWindow() != null) {
            sheet.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        }
        et.requestFocus();
        et.setSelection(et.getText().length());
    }

    /** troca o estilo (prefixo) da linha onde está o cursor */
    private void setLineStyle(EditText et, int style) {
        String s = et.getText().toString();
        int cur = Math.max(0, et.getSelectionStart());
        int a = s.lastIndexOf('\n', Math.max(0, cur - 1));
        a = (cur == 0) ? 0 : a + 1;
        int b = s.indexOf('\n', cur);
        if (b < 0) b = s.length();
        String line = s.substring(a, b);
        Model.Para p = Model.parseLine(line);
        String body = p.text;
        String nl = style == Model.P_BOLD ? "**" + body + "**" : Model.prefix(style) + body;
        et.getText().replace(a, b, nl);
        et.setSelection(Math.min(et.getText().length(), a + nl.length() - (style == Model.P_BOLD ? 2 : 0)));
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
                Exporter.export(getApplicationContext(), snap);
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
        Model.Page last = nb.pages.get(pageIdx);
        if (!last.strokes.isEmpty() || (last.text != null && !last.text.isEmpty())) insertPage(pageIdx + 1, null);
    }

    private void insertPage(int at, Model.Page p) {
        if (p == null) {
            p = new Model.Page();
            p.template = nb.pages.get(Math.min(pageIdx, nb.pages.size() - 1)).template;
        }
        nb.pages.add(at, p);
        edited();
        showPage(at);
        toast("Página " + (at + 1));
    }

    private void duplicatePage(int i) {
        Model.Page src = nb.pages.get(i);
        Model.Page p = new Model.Page();
        p.template = src.template;
        p.text = src.text;
        p.strokes.addAll(src.strokes);
        insertPage(i + 1, p);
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
            nb.pages.remove(i);
            edited();
            showPage(Math.min(i, nb.pages.size() - 1));
        });
    }

    /** todas as páginas em miniatura: toque abre; toque longo mostra opções */
    private void showPagesOverview() {
        LinearLayout box = panel();
        box.addView(title(nb.name + " — " + nb.pages.size() + (nb.pages.size() == 1 ? " página" : " páginas")));
        GridLayout g = new GridLayout(this);
        int sw = getResources().getDisplayMetrics().widthPixels;
        int cols = Math.max(2, sw / dp(120));
        g.setColumnCount(cols);
        int tw = (sw - dp(40)) / cols - dp(8);
        int th = (int) (tw * Model.PAGE_H / Model.PAGE_W);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        TextPaint tp = new TextPaint(Paint.ANTI_ALIAS_FLAG);
        Path path = new Path();
        for (int i = 0; i < nb.pages.size(); i++) {
            final int k = i;
            Bitmap bm = Bitmap.createBitmap(Math.max(1, tw), Math.max(1, th), Bitmap.Config.ARGB_8888);
            Canvas c = new Canvas(bm);
            float s = tw / Model.PAGE_W;
            c.scale(s, s);
            Model.Page pg = nb.pages.get(i);
            Templates.draw(c, pg.template, paint);
            TextLayer.draw(c, pg, tp);
            for (Model.Stroke st : pg.strokes) Pens.draw(c, st, paint, path);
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
                    else if (w == 3) { pageIdx = i; duplicatePage(i); }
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
        if (android.os.Build.VERSION.SDK_INT < 30) return;
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    // ---------- peças da interface ----------

    private interface Action { void run(); }

    private void confirm(String t, String msg, Action yes) {
        new AlertDialog.Builder(this)
                .setTitle(t)
                .setMessage(msg)
                .setPositiveButton("Sim", (d, w) -> yes.run())
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void toast(String s) { Toast.makeText(this, s, Toast.LENGTH_SHORT).show(); }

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
        box.setPadding(dp(18), dp(12), dp(18), dp(18));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.WHITE);
        float r = dp(16);
        g.setCornerRadii(new float[]{r, r, r, r, 0, 0, 0, 0});
        g.setStroke(dp(1), 0xFF000000);
        box.setBackground(g);
        return box;
    }

    private TextView title(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(14);
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setTextColor(Color.BLACK);
        t.setPadding(0, dp(10), 0, dp(4));
        return t;
    }

    private TextView hint(String s) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextColor(0xFF555555);
        t.setTextSize(13);
        t.setPadding(0, 0, 0, dp(6));
        return t;
    }

    private TextView chip(String s, boolean on) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(15);
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(12), dp(8), dp(12), dp(8));
        GradientDrawable g = new GradientDrawable();
        g.setCornerRadius(dp(18));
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
}
