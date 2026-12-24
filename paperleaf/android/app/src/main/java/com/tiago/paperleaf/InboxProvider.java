package com.tiago.paperleaf;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Caixa de entrada: o Leitor de Pesquisa grava aqui os pacotes que manda (dados-chave, notas, figuras).
 * Só aceita apps com a mesma assinatura. A única leitura é "indice": quais DOIs e itens já estão no Paperleaf.
 */
public class InboxProvider extends ContentProvider {
    static final String PERMISSAO = "com.tiago.paperleaf.ENVIAR";

    static File pasta(Context c) {
        File d = new File(c.getFilesDir(), "inbox");
        //noinspection ResultOfMethodCallIgnored
        d.mkdirs();
        return d;
    }

    static File indice(Context c) { return new File(c.getFilesDir(), "indice.json"); }

    /** O que há no Leitor deste aparelho (títulos e sumários), para o Paperleaf montar links. Não é um pacote. */
    static final String LISTA = "leitor-indice";
    static File doLeitor(Context c) { return new File(c.getFilesDir(), LISTA + ".json"); }

    static boolean nomeOk(String n) { return n != null && n.matches("[A-Za-z0-9_-]{1,80}"); }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        String n = uri.getLastPathSegment();
        if (getContext() != null && "indice".equals(n) && "r".equals(mode)) return ParcelFileDescriptor.open(indice(getContext()), ParcelFileDescriptor.MODE_READ_ONLY);
        if (getContext() == null || !nomeOk(n) || !mode.startsWith("w")) throw new FileNotFoundException("pedido inválido");
        // grava com outro nome; só vale depois do aviso "pronto", para nunca ler um pacote pela metade
        return ParcelFileDescriptor.open(new File(pasta(getContext()), n + ".parte"),
                ParcelFileDescriptor.MODE_WRITE_ONLY | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE);
    }

    @Override
    public Bundle call(String method, String arg, Bundle extras) {
        Context c = getContext();
        // o Android não confere a permissão do provider em call(): tem que ser feito aqui
        if (c == null || c.checkCallingOrSelfPermission(PERMISSAO) != PackageManager.PERMISSION_GRANTED) throw new SecurityException("sem permissão");
        if (!"pronto".equals(method) || !nomeOk(arg)) throw new IllegalArgumentException("pedido inválido");
        File f = new File(pasta(c), arg + ".parte");
        if (LISTA.equals(arg)) {
            if (!f.renameTo(doLeitor(c))) throw new IllegalStateException("não consegui guardar");
            return Bundle.EMPTY;
        }
        if (!f.renameTo(new File(pasta(c), arg + ".json"))) throw new IllegalStateException("não consegui guardar");
        MainActivity.chegou();
        return Bundle.EMPTY;
    }

    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return "application/json"; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
