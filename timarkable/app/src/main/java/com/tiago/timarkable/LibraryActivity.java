package com.tiago.timarkable;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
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
import java.util.List;

/** Tela inicial: os cadernos, do mais recente para o mais antigo. */
public class LibraryActivity extends Activity {

    private final List<Store.Meta> items = new ArrayList<>();
    private Adapter adapter;
    private TextView empty;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        root.setFitsSystemWindows(true);

        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(18), dp(14), dp(14), dp(10));
        TextView title = new TextView(this);
        title.setText("Timarkable move");
        title.setTextSize(26);
        title.setTypeface(Typeface.create(Typeface.SERIF, Typeface.NORMAL));
        title.setTextColor(Color.BLACK);
        head.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        TextView add = new TextView(this);
        add.setText("+  Caderno");
        add.setTextSize(15);
        add.setTextColor(Color.WHITE);
        add.setPadding(dp(14), dp(9), dp(14), dp(9));
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.BLACK);
        g.setCornerRadius(dp(20));
        add.setBackground(g);
        add.setOnClickListener(v -> newNotebook());
        head.addView(add);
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
                .setMessage("O app troca cadernos com o reMarkable pelas pastas \"Timarkable\" (ida) e \"TimarkableVolta\" (volta) "
                        + "do celular, que o Syncthing sincroniza.\n\nNa próxima tela, ative \"Permitir acesso para gerenciar todos os arquivos\" e volte.")
                .setPositiveButton("Abrir", (d, w) -> Exporter.askAccess(this))
                .setNegativeButton("Agora não", null)
                .show());
        root.addView(syncBar);

        empty = new TextView(this);
        empty.setText("Nenhum caderno ainda.\nToque em \"+ Caderno\" para começar.");
        empty.setGravity(Gravity.CENTER);
        empty.setTextColor(0xFF666666);
        empty.setTextSize(16);
        empty.setPadding(dp(20), dp(60), dp(20), dp(20));
        root.addView(empty);

        GridView grid = new GridView(this);
        grid.setNumColumns(GridView.AUTO_FIT);
        grid.setColumnWidth(dp(150));
        grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setVerticalSpacing(dp(16));
        grid.setHorizontalSpacing(dp(14));
        grid.setPadding(dp(16), dp(16), dp(16), dp(16));
        grid.setClipToPadding(false);
        adapter = new Adapter();
        grid.setAdapter(adapter);
        grid.setOnItemClickListener((p, v, pos, id) -> open(items.get(pos).id));
        grid.setOnItemLongClickListener((p, v, pos, id) -> { options(items.get(pos)); return true; });
        root.addView(grid, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));

        setContentView(root);
    }

    private TextView syncBar;
    private final java.util.concurrent.ExecutorService io = java.util.concurrent.Executors.newSingleThreadExecutor();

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

    private void reload() {
        items.clear();
        items.addAll(Store.list(this));
        empty.setVisibility(items.isEmpty() ? View.VISIBLE : View.GONE);
        adapter.notifyDataSetChanged();
    }

    private void open(String id) {
        startActivity(new Intent(this, EditorActivity.class).putExtra("id", id));
    }

    private void newNotebook() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        EditText name = new EditText(this);
        name.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        name.setText("Caderno " + (items.size() + 1));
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
                .setTitle("Novo caderno")
                .setView(box)
                .setPositiveButton("Criar", (d, w) -> {
                    String n = name.getText().toString().trim();
                    if (n.isEmpty()) n = "Caderno " + (items.size() + 1);
                    int sel = rg.getCheckedRadioButtonId() - 1000;
                    String key = (sel >= 0 && sel < Templates.KEYS.length) ? Templates.KEYS[sel] : "blank";
                    Model.Notebook nb = Model.Notebook.create(n, key);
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
                .setItems(new String[]{"Abrir", "Renomear", "Excluir"}, (d, which) -> {
                    if (which == 0) open(m.id);
                    else if (which == 1) rename(m);
                    else confirmDelete(m);
                })
                .show();
    }

    private void rename(Store.Meta m) {
        EditText name = new EditText(this);
        name.setText(m.name);
        name.setSelectAllOnFocus(true);
        LinearLayout box = new LinearLayout(this);
        box.setPadding(dp(20), dp(8), dp(20), 0);
        box.addView(name, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        new AlertDialog.Builder(this)
                .setTitle("Renomear")
                .setView(box)
                .setPositiveButton("OK", (d, w) -> {
                    String n = name.getText().toString().trim();
                    if (n.isEmpty()) return;
                    try { Store.rename(this, m.id, n); } catch (Exception e) {
                        Toast.makeText(this, "Não consegui renomear: " + e.getMessage(), Toast.LENGTH_LONG).show();
                    }
                    reload();
                })
                .setNegativeButton("Cancelar", null)
                .show();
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
            TextView name, info;
            if (conv instanceof LinearLayout) {
                cell = (LinearLayout) conv;
                img = (ImageView) cell.getChildAt(0);
                name = (TextView) cell.getChildAt(1);
                info = (TextView) cell.getChildAt(2);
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
            Store.Meta m = items.get(pos);
            name.setText(m.name);
            info.setText(DateFormat.getDateInstance(DateFormat.SHORT).format(new Date(m.modified)) + " · " + m.pages + (m.pages == 1 ? " página" : " páginas"));
            Bitmap bm = m.thumb != null && m.thumb.exists() ? BitmapFactory.decodeFile(m.thumb.getPath()) : null;
            if (bm != null) img.setImageBitmap(bm);
            else img.setImageDrawable(null);
            img.setMinimumHeight(dp(150) * 4 / 3);
            return cell;
        }
    }
}
