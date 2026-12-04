package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;

import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Página inicial no jeito do reMarkable (Paper Pro Move): menu lateral (Meus arquivos, Favoritos, Lixeira),
 * título grande, botões de buscar, ordenar, grade/lista e criar; pastas e cadernos com miniatura,
 * data e a situação da sincronização com o reMarkable.
 */
public class LibraryActivity extends Activity {

    private static final int V_FILES = 0, V_FAV = 1, V_TRASH = 2;

    /** um item: pasta ou caderno */
    private static final class Item {
        Store.Folder folder;
        Store.Meta nb;
    }

    private final List<Item> items = new ArrayList<>();
    private final List<Store.Meta> allNotebooks = new ArrayList<>();
    private List<Store.Folder> allFolders = new ArrayList<>();
    private String cur = "";
    private int view = V_FILES;
    private boolean listMode = false;
    private int sort = 0;               // 0 = mais recentes, 1 = nome
    private String query = "";
    private Adapter adapter;
    private TextView empty, title, crumb, back, btnView, emptyTrash;
    private EditText search;
    private GridView grid;
    private TextView syncBar;
    private SharedPreferences prefs;
    private final java.util.concurrent.ExecutorService io = java.util.concurrent.Executors.newSingleThreadExecutor();
    private Object backCallback;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences("biblioteca", MODE_PRIVATE);
        cur = getSharedPreferences("caneta", MODE_PRIVATE).getString("pasta_atual", "");
        listMode = prefs.getBoolean("lista", false);
        sort = prefs.getInt("ordem", 0);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setFitsSystemWindows(true);

        // barra de cima: menu, ícones à direita
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(6), dp(8), dp(8), 0);
        top.addView(icon("☰", v -> showDrawer()));
        back = icon("‹", v -> goUp());
        back.setTextSize(30);
        top.addView(back);
        View gap = new View(this);
        top.addView(gap, new LinearLayout.LayoutParams(0, 1, 1f));
        top.addView(icon("⌕", v -> toggleSearch()));
        top.addView(icon("⇅", v -> chooseSort()));
        btnView = icon(listMode ? "▦" : "☷", v -> {
            listMode = !listMode;
            prefs.edit().putBoolean("lista", listMode).apply();
            btnView.setText(listMode ? "▦" : "☷");
            applyColumns();
            adapter.notifyDataSetChanged();
        });
        top.addView(btnView);
        TextView plus = icon("＋", v -> createMenu());
        plus.setTypeface(Typeface.DEFAULT_BOLD);
        top.addView(plus);
        root.addView(top);

        // título grande (como "My files") e o caminho das pastas
        title = new TextView(this);
        title.setTextSize(30);
        title.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        title.setTextColor(Color.BLACK);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        title.setPadding(dp(20), dp(4), dp(20), 0);
        root.addView(title);
        crumb = new TextView(this);
        crumb.setTextSize(13);
        crumb.setTextColor(0xFF777777);
        crumb.setSingleLine(true);
        crumb.setEllipsize(android.text.TextUtils.TruncateAt.START);
        crumb.setPadding(dp(20), 0, dp(20), dp(6));
        root.addView(crumb);

        search = new EditText(this);
        search.setHint("Buscar pelo nome");
        search.setSingleLine(true);
        search.setVisibility(View.GONE);
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b2, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b2, int c) { }
            @Override public void afterTextChanged(Editable s) { query = s.toString().trim(); reload(); }
        });
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sl.setMargins(dp(16), 0, dp(16), dp(4));
        root.addView(search, sl);

        emptyTrash = new TextView(this);
        emptyTrash.setText("Os cadernos ficam aqui por " + Store.TRASH_DAYS + " dias.   Esvaziar a lixeira ›");
        emptyTrash.setTextColor(Color.BLACK);
        emptyTrash.setTextSize(14);
        emptyTrash.setPadding(dp(20), dp(8), dp(20), dp(8));
        emptyTrash.setBackgroundColor(0xFFF1F1F1);
        emptyTrash.setOnClickListener(v -> confirmEmptyTrash());
        emptyTrash.setVisibility(View.GONE);
        root.addView(emptyTrash);

        View line = new View(this);
        line.setBackgroundColor(0xFFDDDDDD);
        root.addView(line, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        syncBar = new TextView(this);
        syncBar.setText("Ligar a sincronização com o reMarkable  ›");
        syncBar.setTextColor(Color.BLACK);
        syncBar.setTextSize(15);
        syncBar.setPadding(dp(18), dp(12), dp(18), dp(12));
        syncBar.setBackgroundColor(0xFFF1F1F1);
        syncBar.setOnClickListener(v -> askAccess());
        root.addView(syncBar);

        empty = new TextView(this);
        empty.setGravity(Gravity.CENTER);
        empty.setTextColor(0xFF666666);
        empty.setTextSize(16);
        empty.setPadding(dp(20), dp(60), dp(20), dp(20));
        root.addView(empty);

        grid = new GridView(this);
        grid.setNumColumns(GridView.AUTO_FIT);
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setVerticalSpacing(dp(18));
        grid.setHorizontalSpacing(dp(16));
        grid.setPadding(dp(16), dp(14), dp(16), dp(16));
        grid.setClipToPadding(false);
        grid.setSelector(new ColorDrawable(Color.TRANSPARENT));
        adapter = new Adapter();
        grid.setAdapter(adapter);
        grid.setOnItemClickListener((p, v, pos, id) -> {
            Item it = items.get(pos);
            if (view == V_TRASH) trashOptions(it.nb);
            else if (it.folder != null) enter(it.folder.id);
            else open(it.nb.id);
        });
        grid.setOnItemLongClickListener((p, v, pos, id) -> {
            Item it = items.get(pos);
            if (view == V_TRASH) trashOptions(it.nb);
            else if (it.folder != null) folderOptions(it.folder);
            else options(it.nb);
            return true;
        });
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        applyColumns();

        setContentView(root);
    }

    /** colunas: celular, Fold aberto, tablet; no modo lista, uma coluna */
    private void applyColumns() {
        if (listMode) { grid.setNumColumns(1); grid.setVerticalSpacing(dp(2)); return; }
        grid.setNumColumns(GridView.AUTO_FIT);
        grid.setVerticalSpacing(dp(18));
        int sw = getResources().getConfiguration().smallestScreenWidthDp;
        grid.setColumnWidth(dp(sw >= 840 ? 180 : sw >= 600 ? 160 : 140));
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyColumns();
        adapter.notifyDataSetChanged();
    }

    private TextView icon(String s, View.OnClickListener l) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(24);
        t.setTextColor(Color.BLACK);
        t.setGravity(Gravity.CENTER);
        t.setMinWidth(dp(46));
        t.setMinHeight(dp(46));
        t.setOnClickListener(l);
        return t;
    }

    @Override
    protected void onResume() {
        super.onResume();
        io.execute(() -> Store.purgeOld(getApplicationContext()));
        reload();
        syncBar.setVisibility(Exporter.hasAccess() ? View.GONE : View.VISIBLE);
        if (!Exporter.hasAccess()) return;
        // troca com o reMarkable: traz o que veio dele e manda o que ainda não foi
        io.execute(() -> {
            Importer.Report r = Importer.run(getApplicationContext());
            int sent = Importer.exportPending(getApplicationContext());
            try { Exporter.exportFolders(getApplicationContext()); } catch (Exception ignored) { }
            runOnUiThread(() -> {
                if (r.any()) {
                    StringBuilder sb = new StringBuilder("Do reMarkable: ");
                    if (r.created > 0) sb.append(r.created).append(" novo(s) ");
                    if (r.updated > 0) sb.append(r.updated).append(" atualizado(s) ");
                    if (r.conflicts > 0) sb.append(r.conflicts).append(" com mudança dos dois lados (cópia \"(do reMarkable)\")");
                    Toast.makeText(this, sb.toString().trim(), Toast.LENGTH_LONG).show();
                }
                if (!r.errors.isEmpty()) Toast.makeText(this, "Não consegui ler: " + r.errors.get(0), Toast.LENGTH_LONG).show();
                reload();
            });
        });
    }

    private void askAccess() {
        new AlertDialog.Builder(this)
                .setTitle("Sincronizar com o reMarkable")
                .setMessage("O app troca cadernos com o reMarkable pela pasta \"Timarkable\" "
                        + "do celular, que o Syncthing sincroniza.\n\nNa próxima tela, ative \"Permitir acesso para gerenciar todos os arquivos\" e volte.")
                .setPositiveButton("Abrir", (d, w) -> Exporter.askAccess(this))
                .setNegativeButton("Agora não", null)
                .show();
    }

    // ---------- menu lateral ----------

    private void showDrawer() {
        Dialog d = new Dialog(this);
        d.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.WHITE);
        box.setPadding(dp(8), dp(24), dp(8), dp(16));
        TextView brand = new TextView(this);
        brand.setText("Timarkable move");
        brand.setTextSize(22);
        brand.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        brand.setTextColor(Color.BLACK);
        brand.setPadding(dp(16), 0, dp(16), dp(18));
        box.addView(brand);
        box.addView(drawerItem("▤   Meus arquivos", view == V_FILES, () -> { d.dismiss(); setView(V_FILES); }));
        box.addView(drawerItem("☆   Favoritos", view == V_FAV, () -> { d.dismiss(); setView(V_FAV); }));
        box.addView(drawerItem("🗑   Lixeira", view == V_TRASH, () -> { d.dismiss(); setView(V_TRASH); }));
        View sep = new View(this);
        sep.setBackgroundColor(0xFFDDDDDD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1));
        lp.setMargins(dp(12), dp(10), dp(12), dp(10));
        box.addView(sep, lp);
        box.addView(drawerItem("⇄   Sincronização com o reMarkable", false, () -> { d.dismiss(); showSyncInfo(); }));
        View fill = new View(this);
        box.addView(fill, new LinearLayout.LayoutParams(1, 0, 1f));
        TextView ver = new TextView(this);
        String vn = "";
        try { vn = getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception ignored) { }
        ver.setText("versão " + vn);
        ver.setTextColor(0xFF888888);
        ver.setPadding(dp(16), 0, dp(16), 0);
        box.addView(ver);
        d.setContentView(box);
        Window w = d.getWindow();
        if (w != null) {
            w.setGravity(Gravity.START | Gravity.TOP);
            WindowManager.LayoutParams p = w.getAttributes();
            p.width = Math.min(dp(300), (int) (getResources().getDisplayMetrics().widthPixels * 0.85f));
            p.height = WindowManager.LayoutParams.MATCH_PARENT;
            p.dimAmount = 0.25f;
            w.setAttributes(p);
            w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            w.setBackgroundDrawable(new ColorDrawable(Color.WHITE));
        }
        d.show();
    }

    private TextView drawerItem(String s, boolean on, Runnable r) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(17);
        t.setTextColor(on ? Color.WHITE : Color.BLACK);
        t.setPadding(dp(16), dp(13), dp(16), dp(13));
        if (on) {
            GradientDrawable g = new GradientDrawable();
            g.setColor(Color.BLACK);
            g.setCornerRadius(dp(10));
            t.setBackground(g);
        }
        t.setOnClickListener(v -> r.run());
        return t;
    }

    private void setView(int v) {
        view = v;
        query = "";
        search.setText("");
        search.setVisibility(View.GONE);
        reload();
    }

    private void showSyncInfo() {
        int sent = 0, waiting = 0, notSent = 0;
        for (Store.Meta m : allNotebooks) {
            int st = status(m);
            if (st == 2) sent++; else if (st == 1) waiting++; else if (st == 0) notSent++;
        }
        String msg = !Exporter.hasAccess()
                ? "O app ainda não tem acesso à pasta Timarkable. Toque em \"Ligar\" para liberar."
                : (Exporter.enabled(this) ? "Envio automático: ligado.\n\n" : "Envio automático: desligado (use \"Enviar agora\" no caderno).\n\n")
                + "✓  " + sent + " já no reMarkable\n"
                + "↑  " + waiting + " na pasta, esperando o reMarkable importar (ponha a tela dele para dormir e acordar)\n"
                + "•  " + notSent + " ainda não enviados\n\n"
                + "No reMarkable, cadernos com a etiqueta \"Timarkable\" vêm para cá quando a tela dele dorme.";
        AlertDialog.Builder bd = new AlertDialog.Builder(this).setTitle("Sincronização").setMessage(msg);
        if (!Exporter.hasAccess()) bd.setPositiveButton("Ligar", (d, w) -> Exporter.askAccess(this));
        else bd.setPositiveButton("Enviar pendentes agora", (d, w) -> io.execute(() -> {
            int k = Importer.exportPending(getApplicationContext());
            runOnUiThread(() -> { Toast.makeText(this, k == 0 ? "Nada pendente" : k + " caderno(s) na pasta", Toast.LENGTH_SHORT).show(); reload(); });
        }));
        bd.setNegativeButton("Fechar", null).show();
    }

    /**
     * situação com o reMarkable: 2 = já está lá; 1 = na pasta, esperando o reMarkable; 0 = não enviado;
     * -1 = sem acesso à pasta
     */
    private int status(Store.Meta m) {
        if (!Exporter.hasAccess()) return -1;
        if (Importer.exported(this, m.id) != m.modified) return 0;
        return Importer.received(m.id) == m.modified ? 2 : 1;
    }

    // ---------- busca, ordem, criar ----------

    private void toggleSearch() {
        boolean on = search.getVisibility() != View.VISIBLE;
        search.setVisibility(on ? View.VISIBLE : View.GONE);
        if (on) {
            search.requestFocus();
            android.view.inputmethod.InputMethodManager imm = (android.view.inputmethod.InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            if (imm != null) imm.showSoftInput(search, 0);
        } else {
            search.setText("");
        }
    }

    private void chooseSort() {
        new AlertDialog.Builder(this)
                .setTitle("Ordenar")
                .setSingleChoiceItems(new String[]{"Mais recentes primeiro", "Nome (A–Z)"}, sort, (d, w) -> {
                    sort = w;
                    prefs.edit().putInt("ordem", sort).apply();
                    d.dismiss();
                    reload();
                })
                .show();
    }

    private void createMenu() {
        if (view == V_TRASH) setView(V_FILES);
        new AlertDialog.Builder(this)
                .setTitle("Criar")
                .setItems(new String[]{"Caderno", "Pasta"}, (d, w) -> { if (w == 0) newNotebook(); else newFolder(); })
                .show();
    }

    // ---------- pastas: navegação ----------

    private Store.Folder folderById(String id) {
        for (Store.Folder f : allFolders) if (f.id.equals(id)) return f;
        return null;
    }

    private String path(String id) {
        StringBuilder sb = new StringBuilder();
        HashMap<String, Boolean> seen = new HashMap<>();
        Store.Folder f = folderById(id);
        while (f != null && seen.put(f.id, Boolean.TRUE) == null) {
            sb.insert(0, sb.length() == 0 ? f.name : f.name + " / ");
            f = f.parent.isEmpty() ? null : folderById(f.parent);
        }
        return sb.toString();
    }

    private void enter(String id) {
        cur = id == null ? "" : id;
        getSharedPreferences("caneta", MODE_PRIVATE).edit().putString("pasta_atual", cur).apply();
        reload();
    }

    private void goUp() {
        if (view != V_FILES) { setView(V_FILES); return; }
        Store.Folder f = folderById(cur);
        enter(f == null ? "" : f.parent);
    }

    /** voltar (gesto ou botão) sobe uma pasta / volta a "Meus arquivos"; no início, fecha o app */
    private void updateBack() {
        boolean inside = !cur.isEmpty() || view != V_FILES;
        back.setVisibility(inside ? View.VISIBLE : View.GONE);
        if (Build.VERSION.SDK_INT >= 33) {
            android.window.OnBackInvokedDispatcher d = getOnBackInvokedDispatcher();
            if (inside && backCallback == null) {
                android.window.OnBackInvokedCallback cb = this::goUp;
                d.registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
                backCallback = cb;
            } else if (!inside && backCallback != null) {
                d.unregisterOnBackInvokedCallback((android.window.OnBackInvokedCallback) backCallback);
                backCallback = null;
            }
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (!cur.isEmpty() || view != V_FILES) goUp(); else super.onBackPressed();
    }

    private void reload() {
        allFolders = Store.folders(this);
        if (!cur.isEmpty() && folderById(cur) == null) cur = "";
        allNotebooks.clear();
        allNotebooks.addAll(Store.list(this));
        items.clear();
        String q = query.toLowerCase(Locale.ROOT);
        List<Store.Meta> nbs = new ArrayList<>();
        if (view == V_TRASH) {
            nbs.addAll(Store.trash(this));
        } else if (view == V_FAV) {
            for (Store.Meta m : allNotebooks) if (m.fav) nbs.add(m);
        } else if (!q.isEmpty()) {
            for (Store.Folder f : allFolders) if (f.name.toLowerCase(Locale.ROOT).contains(q)) { Item it = new Item(); it.folder = f; items.add(it); }
            for (Store.Meta m : allNotebooks) if (m.name.toLowerCase(Locale.ROOT).contains(q)) nbs.add(m);
        } else {
            for (Store.Folder f : allFolders) if (f.parent.equals(cur)) { Item it = new Item(); it.folder = f; items.add(it); }
            for (Store.Meta m : allNotebooks) {
                String p = m.parent == null ? "" : m.parent;
                if (!p.isEmpty() && folderById(p) == null) p = "";        // pasta que não existe mais: fica no início
                if (p.equals(cur)) nbs.add(m);
            }
        }
        if (view != V_FILES || !q.isEmpty()) {
            if (view == V_FAV || view == V_TRASH) items.clear();
        }
        if (sort == 1) {
            Collections.sort(nbs, (a, b2) -> a.name.compareToIgnoreCase(b2.name));
        }
        for (Store.Meta m : nbs) { Item it = new Item(); it.nb = m; items.add(it); }

        if (view == V_FAV) { title.setText("Favoritos"); crumb.setText("Toque longo num caderno para marcar ou desmarcar"); }
        else if (view == V_TRASH) { title.setText("Lixeira"); crumb.setText(""); }
        else if (!q.isEmpty()) { title.setText("Busca"); crumb.setText("\"" + query + "\""); }
        else { title.setText(cur.isEmpty() ? "Meus arquivos" : folderById(cur).name); crumb.setText(cur.isEmpty() ? "" : "Meus arquivos / " + path(cur)); }
        crumb.setVisibility(crumb.getText().length() == 0 ? View.GONE : View.VISIBLE);
        emptyTrash.setVisibility(view == V_TRASH && !items.isEmpty() ? View.VISIBLE : View.GONE);
        empty.setText(view == V_TRASH ? "A lixeira está vazia." : view == V_FAV ? "Nenhum favorito ainda.\nToque longo num caderno ▸ Favorito."
                : !q.isEmpty() ? "Nada com esse nome." : cur.isEmpty() ? "Nenhum caderno ainda.\nToque em ＋ para começar." : "Pasta vazia.");
        empty.setVisibility(items.isEmpty() ? View.VISIBLE : View.GONE);
        updateBack();
        adapter.notifyDataSetChanged();
    }

    private void open(String id) {
        startActivity(new Intent(this, EditorActivity.class).putExtra("id", id));
    }

    private int countIn(String folderId) {
        int n = 0;
        for (Store.Folder f : allFolders) if (f.parent.equals(folderId)) n++;
        for (Store.Meta m : allNotebooks) if (folderId.equals(m.parent)) n++;
        return n;
    }

    // ---------- pastas: criar, renomear, mover, excluir ----------

    private void saveFolders(List<Store.Folder> fs) {
        try {
            Store.saveFolders(this, fs);
        } catch (Exception e) {
            Toast.makeText(this, "Não consegui gravar as pastas: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
        io.execute(() -> { try { Exporter.exportFolders(getApplicationContext()); } catch (Exception ignored) { } });
        reload();
    }

    private void newFolder() {
        askName("Nova pasta", "Pasta " + (allFolders.size() + 1), n -> {
            Store.Folder f = new Store.Folder();
            f.id = UUID.randomUUID().toString();
            f.name = n;
            f.parent = cur;
            f.modified = System.currentTimeMillis();
            List<Store.Folder> fs = Store.folders(this);
            fs.add(f);
            saveFolders(fs);
        });
    }

    private void folderOptions(Store.Folder f) {
        new AlertDialog.Builder(this)
                .setTitle("📁 " + f.name)
                .setItems(new String[]{"Abrir", "Renomear", "Mover para…", "Excluir"}, (d, w) -> {
                    if (w == 0) enter(f.id);
                    else if (w == 1) askName("Renomear pasta", f.name, n -> changeFolder(f.id, n, null));
                    else if (w == 2) pickFolder("Mover \"" + f.name + "\" para", f.id, to -> changeFolder(f.id, null, to));
                    else confirmDeleteFolder(f);
                })
                .show();
    }

    private void changeFolder(String id, String name, String parent) {
        List<Store.Folder> fs = Store.folders(this);
        for (Store.Folder x : fs) if (x.id.equals(id)) {
            if (name != null) x.name = name;
            if (parent != null) x.parent = parent;
            x.modified = System.currentTimeMillis();
        }
        saveFolders(fs);
    }

    private void confirmDeleteFolder(Store.Folder f) {
        int n = countIn(f.id);
        new AlertDialog.Builder(this)
                .setTitle("Excluir a pasta \"" + f.name + "\"?")
                .setMessage(n == 0 ? "A pasta está vazia."
                        : "Os " + n + " itens de dentro não são apagados: vão para " + (f.parent.isEmpty() ? "o início" : "\"" + path(f.parent) + "\"") + ".")
                .setPositiveButton("Excluir", (d, w) -> {
                    List<Store.Folder> fs = Store.folders(this);
                    List<Store.Folder> keep = new ArrayList<>();
                    for (Store.Folder x : fs) {
                        if (x.id.equals(f.id)) continue;
                        if (x.parent.equals(f.id)) { x.parent = f.parent; x.modified = System.currentTimeMillis(); }
                        keep.add(x);
                    }
                    for (Store.Meta m : allNotebooks) if (f.id.equals(m.parent)) {
                        try { Store.move(this, m.id, f.parent); } catch (Exception ignored) { }
                    }
                    Exporter.removeFolder(f.id);
                    saveFolders(keep);
                    if (Exporter.hasAccess()) io.execute(() -> Importer.exportPending(getApplicationContext()));
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private interface Pick { void pick(String s); }

    /** escolhe a pasta de destino (sem deixar uma pasta entrar nela mesma) */
    private void pickFolder(String t, String movingFolder, Pick ok) {
        final List<String> ids = new ArrayList<>();
        final List<String> names = new ArrayList<>();
        ids.add("");
        names.add("Meus arquivos (fora das pastas)");
        for (Store.Folder f : allFolders) {
            if (movingFolder != null && isInside(f.id, movingFolder)) continue;
            ids.add(f.id);
            names.add("📁 " + path(f.id));
        }
        new AlertDialog.Builder(this)
                .setTitle(t)
                .setItems(names.toArray(new String[0]), (d, w) -> ok.pick(ids.get(w)))
                .setNegativeButton("Cancelar", null)
                .show();
    }

    /** a pasta `id` é `ancestor` ou fica dentro dela? */
    private boolean isInside(String id, String ancestor) {
        HashMap<String, Boolean> seen = new HashMap<>();
        String x = id;
        while (x != null && !x.isEmpty() && seen.put(x, Boolean.TRUE) == null) {
            if (x.equals(ancestor)) return true;
            Store.Folder f = folderById(x);
            x = f == null ? null : f.parent;
        }
        return false;
    }

    private void askName(String t, String initial, Pick ok) {
        EditText name = new EditText(this);
        name.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        name.setText(initial);
        name.setSelectAllOnFocus(true);
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        box.addView(name, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(this)
                .setTitle(t)
                .setView(box)
                .setPositiveButton("OK", (d, w) -> {
                    String n = name.getText().toString().trim();
                    if (!n.isEmpty()) ok.pick(n);
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    // ---------- cadernos ----------

    private void newNotebook() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        EditText name = new EditText(this);
        name.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        name.setText("Caderno " + (allNotebooks.size() + 1));
        name.setSelectAllOnFocus(true);
        box.addView(name);
        TextView t = new TextView(this);
        t.setText("Modelo das páginas");
        t.setPadding(0, dp(12), 0, dp(4));
        t.setTextColor(Color.BLACK);
        box.addView(t);
        RadioGroup rg = new RadioGroup(this);
        String last = getSharedPreferences("caneta", MODE_PRIVATE).getString("modelo", "blank");
        for (int i = 0; i < Templates.KEYS.length; i++) {
            RadioButton r = new RadioButton(this);
            r.setText(Templates.NAMES[i]);
            r.setId(1000 + i);
            rg.addView(r);
            if (Templates.KEYS[i].equals(last)) r.setChecked(true);
        }
        box.addView(rg);
        android.widget.ScrollView sv = new android.widget.ScrollView(this);
        sv.addView(box);
        new AlertDialog.Builder(this)
                .setTitle(cur.isEmpty() || view != V_FILES ? "Novo caderno" : "Novo caderno em \"" + path(cur) + "\"")
                .setView(sv)
                .setPositiveButton("Criar", (d, w) -> {
                    String n = name.getText().toString().trim();
                    if (n.isEmpty()) n = "Caderno " + (allNotebooks.size() + 1);
                    int sel = rg.getCheckedRadioButtonId() - 1000;
                    String key = (sel >= 0 && sel < Templates.KEYS.length) ? Templates.KEYS[sel] : "blank";
                    Model.Notebook nb = Model.Notebook.create(n, key);
                    nb.parent = view == V_FILES ? cur : "";
                    try {
                        Store.save(this, nb);
                        open(nb.id);
                    } catch (Exception e) {
                        Toast.makeText(this, "Não consegui criar: " + e.getMessage(), Toast.LENGTH_LONG).show();
                    }
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void options(Store.Meta m) {
        new AlertDialog.Builder(this)
                .setTitle(m.name)
                .setItems(new String[]{"Abrir", m.fav ? "★ Tirar dos favoritos" : "☆ Favorito", "Renomear", "Mover para…",
                        "Exportar PDF e compartilhar", "Excluir (vai para a lixeira)"}, (d, which) -> {
                    if (which == 0) open(m.id);
                    else if (which == 1) { Store.setFavorite(this, m.id, !m.fav); reload(); }
                    else if (which == 2) rename(m);
                    else if (which == 3) pickFolder("Mover \"" + m.name + "\" para", null, to -> {
                        try { Store.move(this, m.id, to); } catch (Exception e) {
                            Toast.makeText(this, "Não consegui mover: " + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                        reload();
                        if (Exporter.hasAccess()) io.execute(() -> Importer.exportPending(getApplicationContext()));
                    });
                    else if (which == 4) exportPdf(m);
                    else confirmDelete(m);
                })
                .show();
    }

    private void exportPdf(Store.Meta m) {
        Toast.makeText(this, "Gerando o PDF…", Toast.LENGTH_SHORT).show();
        io.execute(() -> {
            try {
                Model.Notebook n = Store.load(getApplicationContext(), m.id);
                android.net.Uri u = ExportShare.pdf(getApplicationContext(), n);
                runOnUiThread(() -> {
                    Toast.makeText(this, "Salvo em Downloads/Timarkable", Toast.LENGTH_SHORT).show();
                    try { ExportShare.share(this, u, "application/pdf"); } catch (Exception ignored) { }
                });
            } catch (Exception e) {
                runOnUiThread(() -> Toast.makeText(this, "Não consegui exportar: " + e.getMessage(), Toast.LENGTH_LONG).show());
            }
        });
    }

    private void rename(Store.Meta m) {
        askName("Renomear", m.name, n -> {
            try { Store.rename(this, m.id, n); } catch (Exception e) {
                Toast.makeText(this, "Não consegui renomear: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
            reload();
        });
    }

    private void confirmDelete(Store.Meta m) {
        new AlertDialog.Builder(this)
                .setTitle("Excluir \"" + m.name + "\"?")
                .setMessage("O caderno vai para a Lixeira e pode ser restaurado por " + Store.TRASH_DAYS + " dias. "
                        + "No reMarkable ele continua, até ser apagado lá.")
                .setPositiveButton("Excluir", (d, w) -> {
                    try { Store.toTrash(this, m.id); } catch (Exception e) {
                        Toast.makeText(this, "Não consegui: " + e.getMessage(), Toast.LENGTH_LONG).show();
                    }
                    reload();
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private void trashOptions(Store.Meta m) {
        long days = m.deleted > 0 ? Math.max(0, Store.TRASH_DAYS - (System.currentTimeMillis() - m.deleted) / (24L * 3600_000L)) : Store.TRASH_DAYS;
        new AlertDialog.Builder(this)
                .setTitle(m.name)
                .setMessage("Será apagado de vez em " + days + (days == 1 ? " dia." : " dias."))
                .setPositiveButton("Restaurar", (d, w) -> {
                    try { Store.restore(this, m.id); Toast.makeText(this, "Restaurado em Meus arquivos", Toast.LENGTH_SHORT).show(); }
                    catch (Exception e) { Toast.makeText(this, "Não consegui: " + e.getMessage(), Toast.LENGTH_LONG).show(); }
                    reload();
                })
                .setNeutralButton("Apagar de vez", (d, w) -> new AlertDialog.Builder(this)
                        .setTitle("Apagar \"" + m.name + "\" de vez?")
                        .setMessage("Não dá para desfazer.")
                        .setPositiveButton("Apagar", (x, y) -> { Store.purge(this, m.id); reload(); })
                        .setNegativeButton("Cancelar", null)
                        .show())
                .setNegativeButton("Fechar", null)
                .show();
    }

    private void confirmEmptyTrash() {
        new AlertDialog.Builder(this)
                .setTitle("Esvaziar a lixeira?")
                .setMessage("Os " + items.size() + " cadernos da lixeira serão apagados de vez. Não dá para desfazer.")
                .setPositiveButton("Esvaziar", (d, w) -> {
                    for (Store.Meta m : Store.trash(this)) Store.purge(this, m.id);
                    reload();
                })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    // ---------- grade / lista ----------

    private final class Adapter extends BaseAdapter {
        @Override public int getCount() { return items.size(); }
        @Override public Object getItem(int i) { return items.get(i); }
        @Override public long getItemId(int i) { return i; }
        @Override public int getViewTypeCount() { return 2; }
        @Override public int getItemViewType(int i) { return listMode ? 1 : 0; }

        @Override
        public View getView(int pos, View conv, ViewGroup parent) {
            Item it = items.get(pos);
            return listMode ? row(it, conv) : card(it, conv);
        }

        private String statusMark(Store.Meta m) {
            if (view == V_TRASH) return "";
            int st = status(m);
            return st == 2 ? "  ✓" : st == 1 ? "  ↑" : st == 0 ? "  •" : "";
        }

        private String info(Store.Meta m) {
            if (view == V_TRASH && m.deleted > 0) return "excluído em " + DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(m.deleted));
            return DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(m.modified)) + " · " + m.pages + (m.pages == 1 ? " pág." : " págs.") + statusMark(m);
        }

        private View card(Item it, View conv) {
            LinearLayout cell;
            FrameLayout frame;
            ImageView img;
            TextView icon, star, name, info;
            if (conv != null && conv.getTag() instanceof Object[] && ((Object[]) conv.getTag()).length == 6) {
                Object[] h = (Object[]) conv.getTag();
                cell = (LinearLayout) conv; frame = (FrameLayout) h[0]; img = (ImageView) h[1]; icon = (TextView) h[2];
                star = (TextView) h[3]; name = (TextView) h[4]; info = (TextView) h[5];
            } else {
                cell = new LinearLayout(LibraryActivity.this);
                cell.setOrientation(LinearLayout.VERTICAL);
                frame = new FrameLayout(LibraryActivity.this);
                img = new ImageView(LibraryActivity.this);
                img.setScaleType(ImageView.ScaleType.FIT_XY);
                GradientDrawable g = new GradientDrawable();
                g.setColor(Color.WHITE);
                g.setStroke(dp(1), 0xFF000000);
                g.setCornerRadius(dp(4));
                img.setBackground(g);
                img.setPadding(dp(1), dp(1), dp(1), dp(1));
                frame.addView(img, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                icon = new TextView(LibraryActivity.this);
                icon.setGravity(Gravity.CENTER);
                icon.setTextSize(56);
                icon.setTextColor(Color.BLACK);
                GradientDrawable fg = new GradientDrawable();
                fg.setColor(0xFFF2F2F2);
                fg.setCornerRadius(dp(8));
                icon.setBackground(fg);
                frame.addView(icon, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
                star = new TextView(LibraryActivity.this);
                star.setText("★");
                star.setTextSize(16);
                star.setTextColor(Color.BLACK);
                FrameLayout.LayoutParams stl = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
                stl.setMargins(0, dp(4), dp(8), 0);
                frame.addView(star, stl);
                cell.addView(frame, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(10)));
                name = new TextView(LibraryActivity.this);
                name.setTextColor(Color.BLACK);
                name.setTextSize(14);
                name.setMaxLines(2);
                name.setPadding(0, dp(6), 0, 0);
                cell.addView(name);
                info = new TextView(LibraryActivity.this);
                info.setTextColor(0xFF777777);
                info.setTextSize(11);
                cell.addView(info);
                cell.setTag(new Object[]{frame, img, icon, star, name, info});
            }
            int colW = grid.getColumnWidth() > 0 ? grid.getColumnWidth() : dp(140);
            LinearLayout.LayoutParams fl = (LinearLayout.LayoutParams) frame.getLayoutParams();
            fl.height = colW * 4 / 3;
            frame.setLayoutParams(fl);
            if (it.folder != null) {
                img.setVisibility(View.GONE);
                icon.setVisibility(View.VISIBLE);
                icon.setText("📁");
                star.setVisibility(View.GONE);
                name.setText(it.folder.name);
                int n = countIn(it.folder.id);
                info.setText(n == 0 ? "vazia" : n + (n == 1 ? " item" : " itens"));
            } else {
                Store.Meta m = it.nb;
                icon.setVisibility(View.GONE);
                img.setVisibility(View.VISIBLE);
                star.setVisibility(m.fav && view != V_TRASH ? View.VISIBLE : View.GONE);
                name.setText(m.name);
                info.setText(info(m));
                Bitmap bm = m.thumb != null && m.thumb.exists() ? BitmapFactory.decodeFile(m.thumb.getPath()) : null;
                if (bm != null) img.setImageBitmap(bm); else img.setImageDrawable(null);
            }
            return cell;
        }

        private View row(Item it, View conv) {
            LinearLayout r;
            ImageView img;
            TextView name, info;
            if (conv != null && conv.getTag() instanceof Object[] && ((Object[]) conv.getTag()).length == 3) {
                Object[] h = (Object[]) conv.getTag();
                r = (LinearLayout) conv; img = (ImageView) h[0]; name = (TextView) h[1]; info = (TextView) h[2];
            } else {
                r = new LinearLayout(LibraryActivity.this);
                r.setOrientation(LinearLayout.HORIZONTAL);
                r.setGravity(Gravity.CENTER_VERTICAL);
                r.setPadding(dp(4), dp(8), dp(4), dp(8));
                img = new ImageView(LibraryActivity.this);
                img.setScaleType(ImageView.ScaleType.FIT_CENTER);
                GradientDrawable g = new GradientDrawable();
                g.setColor(Color.WHITE);
                g.setStroke(dp(1), 0xFF000000);
                img.setBackground(g);
                r.addView(img, new LinearLayout.LayoutParams(dp(42), dp(56)));
                LinearLayout col = new LinearLayout(LibraryActivity.this);
                col.setOrientation(LinearLayout.VERTICAL);
                col.setPadding(dp(14), 0, 0, 0);
                name = new TextView(LibraryActivity.this);
                name.setTextColor(Color.BLACK);
                name.setTextSize(16);
                name.setSingleLine(true);
                name.setEllipsize(android.text.TextUtils.TruncateAt.END);
                col.addView(name);
                info = new TextView(LibraryActivity.this);
                info.setTextColor(0xFF777777);
                info.setTextSize(12);
                col.addView(info);
                r.addView(col, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
                r.setTag(new Object[]{img, name, info});
            }
            if (it.folder != null) {
                img.setImageDrawable(null);
                img.setBackgroundColor(0xFFF2F2F2);
                name.setText("📁  " + it.folder.name);
                int n = countIn(it.folder.id);
                info.setText(n == 0 ? "vazia" : n + (n == 1 ? " item" : " itens"));
            } else {
                Store.Meta m = it.nb;
                GradientDrawable g = new GradientDrawable();
                g.setColor(Color.WHITE);
                g.setStroke(dp(1), 0xFF000000);
                img.setBackground(g);
                name.setText((m.fav && view != V_TRASH ? "★ " : "") + m.name);
                info.setText(info(m));
                Bitmap bm = m.thumb != null && m.thumb.exists() ? BitmapFactory.decodeFile(m.thumb.getPath()) : null;
                if (bm != null) img.setImageBitmap(bm); else img.setImageDrawable(null);
            }
            return r;
        }
    }
}
