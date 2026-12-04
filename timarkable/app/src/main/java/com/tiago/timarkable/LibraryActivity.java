package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.GridView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.TextView;
import android.widget.Toast;

import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;

/** Página inicial: pastas e cadernos (como "Meus arquivos" do reMarkable). */
public class LibraryActivity extends Activity {

    /** um item da grade: pasta ou caderno */
    private static final class Item {
        Store.Folder folder;
        Store.Meta nb;
    }

    private final List<Item> items = new ArrayList<>();
    private final List<Store.Meta> allNotebooks = new ArrayList<>();
    private List<Store.Folder> allFolders = new ArrayList<>();
    private String cur = "";
    private Adapter adapter;
    private TextView empty, title, back;
    private GridView grid;
    private TextView syncBar;
    private final java.util.concurrent.ExecutorService io = java.util.concurrent.Executors.newSingleThreadExecutor();
    private Object backCallback;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        cur = getSharedPreferences("caneta", MODE_PRIVATE).getString("pasta_atual", "");
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setFitsSystemWindows(true);

        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(10), dp(14), dp(14), dp(10));
        back = new TextView(this);
        back.setText("‹");
        back.setTextSize(30);
        back.setTextColor(Color.BLACK);
        back.setPadding(dp(8), 0, dp(10), dp(4));
        back.setOnClickListener(v -> goUp());
        head.addView(back);
        title = new TextView(this);
        title.setTextSize(24);
        title.setSingleLine(true);
        title.setEllipsize(android.text.TextUtils.TruncateAt.START);
        title.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        title.setTextColor(Color.BLACK);
        title.setPadding(dp(8), 0, 0, 0);
        head.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        head.addView(pillButton("+  Pasta", false, v -> newFolder()));
        View sp = new View(this);
        head.addView(sp, new LinearLayout.LayoutParams(dp(8), 1));
        head.addView(pillButton("+  Caderno", true, v -> newNotebook()));
        root.addView(head);

        View line = new View(this);
        line.setBackgroundColor(0xFFDDDDDD);
        root.addView(line, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        syncBar = new TextView(this);
        syncBar.setText("Ligar a sincronização com o reMarkable  ›");
        syncBar.setTextColor(Color.BLACK);
        syncBar.setTextSize(15);
        syncBar.setPadding(dp(18), dp(12), dp(18), dp(12));
        syncBar.setBackgroundColor(0xFFF1F1F1);
        syncBar.setOnClickListener(v -> new AlertDialog.Builder(this)
                .setTitle("Sincronizar com o reMarkable")
                .setMessage("O app troca cadernos com o reMarkable pela pasta \"Timarkable\" "
                        + "do celular, que o Syncthing sincroniza.\n\nNa próxima tela, ative \"Permitir acesso para gerenciar todos os arquivos\" e volte.")
                .setPositiveButton("Abrir", (d, w) -> Exporter.askAccess(this))
                .setNegativeButton("Agora não", null)
                .show());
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
        grid.setVerticalSpacing(dp(16));
        grid.setHorizontalSpacing(dp(14));
        grid.setPadding(dp(16), dp(16), dp(16), dp(16));
        grid.setClipToPadding(false);
        adapter = new Adapter();
        grid.setAdapter(adapter);
        grid.setOnItemClickListener((p, v, pos, id) -> {
            Item it = items.get(pos);
            if (it.folder != null) enter(it.folder.id); else open(it.nb.id);
        });
        grid.setOnItemLongClickListener((p, v, pos, id) -> {
            Item it = items.get(pos);
            if (it.folder != null) folderOptions(it.folder); else options(it.nb);
            return true;
        });
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        applyColumns();

        setContentView(root);
    }

    /** colunas da grade: celular, Fold aberto, tablet */
    private void applyColumns() {
        int sw = getResources().getConfiguration().smallestScreenWidthDp;
        grid.setColumnWidth(dp(sw >= 840 ? 190 : sw >= 600 ? 165 : 150));
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        applyColumns();
        adapter.notifyDataSetChanged();
    }

    private TextView pillButton(String s, boolean dark, View.OnClickListener l) {
        TextView add = new TextView(this);
        add.setText(s);
        add.setTextSize(15);
        add.setTextColor(dark ? Color.WHITE : Color.BLACK);
        add.setPadding(dp(14), dp(9), dp(14), dp(9));
        GradientDrawable g = new GradientDrawable();
        g.setColor(dark ? Color.BLACK : Color.WHITE);
        g.setStroke(dp(1), Color.BLACK);
        g.setCornerRadius(dp(20));
        add.setBackground(g);
        add.setOnClickListener(l);
        return add;
    }

    @Override
    protected void onResume() {
        super.onResume();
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
                if (r.any() || sent > 0) reload();
            });
        });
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
        Store.Folder f = folderById(cur);
        enter(f == null ? "" : f.parent);
    }

    /** voltar (gesto ou botão) sobe uma pasta; na pasta inicial, fecha o app */
    private void updateBack() {
        boolean inside = !cur.isEmpty();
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
        if (!cur.isEmpty()) goUp(); else super.onBackPressed();
    }

    private void reload() {
        allFolders = Store.folders(this);
        if (!cur.isEmpty() && folderById(cur) == null) cur = "";
        allNotebooks.clear();
        allNotebooks.addAll(Store.list(this));
        items.clear();
        for (Store.Folder f : allFolders) if (f.parent.equals(cur)) { Item it = new Item(); it.folder = f; items.add(it); }
        for (Store.Meta m : allNotebooks) {
            String p = m.parent == null ? "" : m.parent;
            if (!p.isEmpty() && folderById(p) == null) p = "";        // pasta que não existe mais: fica no início
            if (p.equals(cur)) { Item it = new Item(); it.nb = m; items.add(it); }
        }
        title.setText(cur.isEmpty() ? "Timarkable move" : path(cur));
        empty.setText(cur.isEmpty() ? "Nenhum caderno ainda.\nToque em \"+ Caderno\" para começar." : "Pasta vazia.");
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
        names.add("Início (fora das pastas)");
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
        new AlertDialog.Builder(this)
                .setTitle(cur.isEmpty() ? "Novo caderno" : "Novo caderno em \"" + path(cur) + "\"")
                .setView(box)
                .setPositiveButton("Criar", (d, w) -> {
                    String n = name.getText().toString().trim();
                    if (n.isEmpty()) n = "Caderno " + (allNotebooks.size() + 1);
                    int sel = rg.getCheckedRadioButtonId() - 1000;
                    String key = (sel >= 0 && sel < Templates.KEYS.length) ? Templates.KEYS[sel] : "blank";
                    Model.Notebook nb = Model.Notebook.create(n, key);
                    nb.parent = cur;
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
                .setItems(new String[]{"Abrir", "Renomear", "Mover para…", "Excluir"}, (d, which) -> {
                    if (which == 0) open(m.id);
                    else if (which == 1) rename(m);
                    else if (which == 2) pickFolder("Mover \"" + m.name + "\" para", null, to -> {
                        try { Store.move(this, m.id, to); } catch (Exception e) {
                            Toast.makeText(this, "Não consegui mover: " + e.getMessage(), Toast.LENGTH_LONG).show();
                        }
                        reload();
                        if (Exporter.hasAccess()) io.execute(() -> Importer.exportPending(getApplicationContext()));
                    });
                    else confirmDelete(m);
                })
                .show();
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
                .setMessage("O caderno e todas as páginas serão apagados deste celular. Não dá para desfazer.")
                .setPositiveButton("Excluir", (d, w) -> { Store.delete(this, m.id); reload(); })
                .setNegativeButton("Cancelar", null)
                .show();
    }

    private int dp(float v) { return Math.round(v * getResources().getDisplayMetrics().density); }

    private final class Adapter extends BaseAdapter {
        @Override public int getCount() { return items.size(); }
        @Override public Object getItem(int i) { return items.get(i); }
        @Override public long getItemId(int i) { return i; }

        @Override
        public View getView(int pos, View conv, ViewGroup parent) {
            LinearLayout cell;
            ImageView img;
            TextView icon, name, info;
            if (conv instanceof LinearLayout) {
                cell = (LinearLayout) conv;
                img = (ImageView) cell.getChildAt(0);
                icon = (TextView) cell.getChildAt(1);
                name = (TextView) cell.getChildAt(2);
                info = (TextView) cell.getChildAt(3);
            } else {
                cell = new LinearLayout(LibraryActivity.this);
                cell.setOrientation(LinearLayout.VERTICAL);
                img = new ImageView(LibraryActivity.this);
                img.setScaleType(ImageView.ScaleType.FIT_XY);
                img.setAdjustViewBounds(true);
                GradientDrawable g = new GradientDrawable();
                g.setColor(Color.WHITE);
                g.setStroke(dp(1), 0xFF000000);
                img.setBackground(g);
                img.setPadding(dp(1), dp(1), dp(1), dp(1));
                cell.addView(img, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                icon = new TextView(LibraryActivity.this);
                icon.setGravity(Gravity.CENTER);
                icon.setTextSize(64);
                icon.setTextColor(Color.BLACK);
                GradientDrawable fg = new GradientDrawable();
                fg.setColor(0xFFF4F4F4);
                fg.setCornerRadius(dp(10));
                fg.setStroke(dp(1), 0xFF000000);
                icon.setBackground(fg);
                cell.addView(icon, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
                name = new TextView(LibraryActivity.this);
                name.setTextColor(Color.BLACK);
                name.setTextSize(15);
                name.setMaxLines(2);
                name.setPadding(0, dp(6), 0, 0);
                cell.addView(name);
                info = new TextView(LibraryActivity.this);
                info.setTextColor(0xFF777777);
                info.setTextSize(12);
                cell.addView(info);
            }
            Item it = items.get(pos);
            int colW = Math.max(dp(100), grid.getColumnWidth() > 0 ? grid.getColumnWidth() : dp(150));
            if (it.folder != null) {
                img.setVisibility(View.GONE);
                icon.setVisibility(View.VISIBLE);
                icon.setText("📁");
                icon.setMinimumHeight(colW * 3 / 4);
                name.setText(it.folder.name);
                int n = countIn(it.folder.id);
                info.setText(n == 0 ? "vazia" : n + (n == 1 ? " item" : " itens"));
            } else {
                Store.Meta m = it.nb;
                icon.setVisibility(View.GONE);
                img.setVisibility(View.VISIBLE);
                name.setText(m.name);
                info.setText(DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(m.modified)) + " · " + m.pages + (m.pages == 1 ? " página" : " páginas"));
                Bitmap bm = m.thumb != null && m.thumb.exists() ? BitmapFactory.decodeFile(m.thumb.getPath()) : null;
                if (bm != null) img.setImageBitmap(bm);
                else img.setImageDrawable(null);
                img.setMinimumHeight(colW * 4 / 3);
            }
            return cell;
        }
    }
}
