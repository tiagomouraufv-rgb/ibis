package com.tiago.drcloud;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

import com.tiago.drcloud.nucleo.Ponte;

import java.util.Arrays;
import java.util.List;

/**
 * Por onde o Glaux e o Paperleaf deste aparelho pedem para usar a nuvem. Só devolve o endereço local (127.0.0.1) da
 * área daquele app. Quem prova qual app está pedindo é o Android, e só vale app com a mesma assinatura deste.
 */
public final class Porta extends ContentProvider {
    private String quem(Context c) {
        int uid = Binder.getCallingUid();
        PackageManager p = c.getPackageManager();
        if (p.checkSignatures(uid, Process.myUid()) != PackageManager.SIGNATURE_MATCH) return null;
        String[] l = p.getPackagesForUid(uid);
        if (l == null) return null;
        List<String> n = Arrays.asList(l);
        return n.contains("com.tiago.leitorpesquisa") ? Ponte.GLAUX : n.contains("com.tiago.paperleaf") ? Ponte.PAPERLEAF : null;
    }

    private static Bundle diz(String chave, String texto) {
        Bundle b = new Bundle();
        b.putString(chave, texto);
        return b;
    }

    /** "novo": a pessoa acabou de tocar em "Usar o Dr Cloud" no outro app. "pega": o app já ligado voltou. */
    @Override public Bundle call(String metodo, String arg, Bundle extras) {
        Context c = getContext();
        String app = quem(c);
        if (app == null) throw new SecurityException("app desconhecido");
        if (!metodo.equals("novo") && !metodo.equals("pega")) return null;
        long id = Binder.clearCallingIdentity();
        try {
            Central ce = Central.de(c);
            if (!ce.modo().equals("usa")) return diz("erro", ce.modo().isEmpty() ? "Abra o Dr Cloud neste aparelho e entre na sua nuvem primeiro." : "Este aparelho é um servidor do Dr Cloud. Use o " + app + " em outro aparelho da sua nuvem.");
            if (!ce.cliente().naNuvem()) return diz("erro", "Abra o Dr Cloud neste aparelho e entre na sua nuvem primeiro.");
            String base = ce.local().ponte(ce, 0).endereco(app, metodo.equals("novo"));
            return base == null ? diz("erro", "O " + app + " não está ligado ao Dr Cloud. Toque em “Usar o Dr Cloud”.") : diz("base", base);
        } catch (Exception e) {
            return diz("erro", e.getMessage() == null ? "O Dr Cloud não abriu." : e.getMessage());
        } finally {
            Binder.restoreCallingIdentity(id);
        }
    }

    @Override public boolean onCreate() { return true; }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
