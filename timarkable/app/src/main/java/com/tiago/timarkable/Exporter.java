package com.tiago.timarkable;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;

/**
 * Leva o caderno ao reMarkable: grava, numa pasta do celular sincronizada pelo Syncthing, os arquivos
 * exatamente como o reMarkable guarda um caderno:
 *   <id>.metadata, <id>.content e <id>/<página>.rm   (+ <id>.timarkable, que marca que veio deste app)
 * Do outro lado, um script no reMarkable copia esses arquivos para a biblioteca dele.
 */
final class Exporter {
    static final String FOLDER = "Timarkable";

    /** pasta única sincronizada com o reMarkable (Syncthing, "Enviar e receber") */
    static File base() {
        return new File(Environment.getExternalStorageDirectory(), FOLDER);
    }

    /** o que o celular manda ao reMarkable */
    static File folder() {
        return new File(base(), "para-remarkable");
    }

    /** limpa o que versões antigas gravavam direto na raiz da pasta (só arquivos criados pelo próprio app) */
    static void cleanOldLayout() {
        File[] fs = base().listFiles();
        if (fs == null) return;
        for (File f : fs) {
            String n = f.getName();
            if (n.endsWith(".timarkable") || n.endsWith(".content") || n.endsWith(".metadata")) {
                String id = n.substring(0, n.lastIndexOf('.'));
                f.delete();
                File d = new File(base(), id);
                File[] rms = d.listFiles();
                if (rms != null) for (File r : rms) if (r.getName().endsWith(".rm")) r.delete();
                d.delete();
            }
        }
    }

    static boolean hasAccess() {
        return Build.VERSION.SDK_INT >= 30 && Environment.isExternalStorageManager();
    }

    /** abre a tela do Android onde se libera o acesso aos arquivos para este app */
    static void askAccess(Context c) {
        if (Build.VERSION.SDK_INT < 30) return;
        try {
            c.startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                    Uri.parse("package:" + c.getPackageName())));
        } catch (Exception e) {
            c.startActivity(new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION));
        }
    }

    static boolean enabled(Context c) {
        return c.getSharedPreferences("caneta", Context.MODE_PRIVATE).getBoolean("enviar_rm", true);
    }

    static void setEnabled(Context c, boolean on) {
        c.getSharedPreferences("caneta", Context.MODE_PRIVATE).edit().putBoolean("enviar_rm", on).apply();
    }

    /** grava o caderno na pasta (chamar fora da linha da interface) */
    static synchronized void export(Context c, Model.Notebook n) throws Exception {
        if (!hasAccess()) throw new Exception("sem acesso aos arquivos");
        cleanOldLayout();
        File root = folder();
        if (!root.exists() && !root.mkdirs()) throw new Exception("não consegui criar a pasta " + root);
        File pages = new File(root, n.id);
        if (!pages.exists() && !pages.mkdirs()) throw new Exception("não consegui criar a pasta " + pages);

        HashSet<String> keep = new HashSet<>();
        for (Model.Page pg : n.pages) {
            String name = pg.id + ".rm";
            keep.add(name);
            // figuras da página: PNGs numa subpasta com o id da página (como o reMarkable 3.28+)
            HashSet<String> files = new HashSet<>();
            for (Model.Layer l : pg.layers) for (Model.Image im : l.images) files.add(im.file);
            File pd = new File(pages, pg.id);
            if (!files.isEmpty()) {
                keep.add(pg.id);
                if (!pd.exists() && !pd.mkdirs()) throw new Exception("não consegui criar a pasta " + pd);
                for (String fn : files) {
                    File src = Figures.file(c, fn), dst = new File(pd, fn);
                    if (src.exists() && (!dst.exists() || dst.length() != src.length())) Figures.copy(src, dst);
                }
            }
            File[] olds = pd.listFiles();
            if (olds != null) for (File f : olds) if (!files.contains(f.getName())) f.delete();
            if (files.isEmpty()) pd.delete();
            writeBytes(new File(pages, name), RmWriter.page(pg, n.author));
        }
        // páginas excluídas no celular saem da pasta também
        File[] old = pages.listFiles();
        if (old != null) for (File f : old) {
            if (keep.contains(f.getName())) continue;
            if (f.getName().endsWith(".rm")) f.delete();
            else if (f.isDirectory()) { File[] in = f.listFiles(); if (in != null) for (File x : in) x.delete(); f.delete(); }
        }

        // pastas do app viram pastas no reMarkable (o caderno aparece dentro delas)
        writeFolders(c, root);
        writeBytes(new File(root, n.id + ".content"), RmWriter.contentJson(n).getBytes(StandardCharsets.UTF_8));
        writeBytes(new File(root, n.id + ".metadata"), RmWriter.metadataJson(n).getBytes(StandardCharsets.UTF_8));
        // por último: o aviso de "caderno pronto" com a hora da versão (o script do reMarkable lê este)
        writeBytes(new File(root, n.id + ".timarkable"),
                ("{\"modified\": " + n.modified + ", \"name\": " + RmWriter.q(n.name) + "}\n").getBytes(StandardCharsets.UTF_8));
        Importer.markExported(c, n.id, n.modified);
    }

    private static void writeFolders(Context c, File root) throws Exception {
        for (Store.Folder f : Store.folders(c)) {
            writeBytes(new File(root, f.id + ".metadata"), RmWriter.folderMetadataJson(f.name, f.parent, Math.max(1, f.modified)).getBytes(StandardCharsets.UTF_8));
            writeBytes(new File(root, f.id + ".content"), "{}\n".getBytes(StandardCharsets.UTF_8));
            writeBytes(new File(root, f.id + ".timarkable"), ("{\"modified\": " + Math.max(1, f.modified) + ", \"pasta\": 1, \"name\": " + RmWriter.q(f.name) + "}\n").getBytes(StandardCharsets.UTF_8));
        }
    }

    /** pastas criadas/renomeadas/movidas no app (sem caderno mudado junto) */
    static synchronized void exportFolders(Context c) throws Exception {
        if (!hasAccess() || !enabled(c)) return;
        File root = folder();
        if (!root.exists() && !root.mkdirs()) throw new Exception("não consegui criar a pasta " + root);
        writeFolders(c, root);
    }

    /** pasta excluída no app: some da pasta de envio (no reMarkable ela fica, vazia, até ser apagada lá) */
    static synchronized void removeFolder(String id) {
        for (String ext : new String[]{".timarkable", ".metadata", ".content"}) new File(folder(), id + ext).delete();
    }

    private static void writeBytes(File f, byte[] data) throws Exception {
        // nome de arquivo temporário que o Syncthing ignora sozinho (".syncthing.*.tmp")
        File tmp = new File(f.getParentFile(), ".syncthing." + f.getName() + ".tmp");
        try (FileOutputStream os = new FileOutputStream(tmp)) {
            os.write(data);
            os.getFD().sync();
        }
        if (!tmp.renameTo(f)) {
            f.delete();
            if (!tmp.renameTo(f)) throw new Exception("não consegui gravar " + f.getName());
        }
    }

    private Exporter() { }
}
