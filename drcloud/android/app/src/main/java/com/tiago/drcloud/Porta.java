package com.tiago.drcloud;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

import com.tiago.drcloud.nucleo.Ponte;
import com.tiago.drcloud.nucleo.Util;

import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Por onde os outros apps deste aparelho pedem para usar a nuvem. Só devolve o endereço local (127.0.0.1) da área
 * daquele app. Quem prova qual app está pedindo é o Android. App com a mesma assinatura deste (Glaux, Paperleaf) entra
 * com um toque; app de outra assinatura (MathTi, Cursos) só entra depois que a pessoa permite na tela do Dr Cloud.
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

    /** Os que têm outra assinatura: pacote -> nome do app. */
    private static final Map<String, String> OUTROS = new HashMap<>();
    static {
        OUTROS.put("com.tiago.folhadecalculo", Ponte.MATHTI);
        OUTROS.put("br.ufv.tiago.cursos", Ponte.CURSOS);
    }

    /** {app, certificado} de um app conhecido com outra assinatura; null se não for um deles. */
    private String[] outro(Context c) {
        PackageManager p = c.getPackageManager();
        String[] l = p.getPackagesForUid(Binder.getCallingUid());
        if (l == null || l.length != 1 || !OUTROS.containsKey(l[0])) return null;
        try {
            SigningInfo s = p.getPackageInfo(l[0], PackageManager.GET_SIGNING_CERTIFICATES).signingInfo;
            Signature[] a = s == null || s.hasMultipleSigners() ? null : s.getApkContentsSigners();
            return a == null || a.length != 1 ? null : new String[]{OUTROS.get(l[0]), Util.hex(Util.sha().digest(a[0].toByteArray()))};
        } catch (PackageManager.NameNotFoundException e) {
            return null;
        }
    }

    private static Bundle diz(String chave, String texto) {
        Bundle b = new Bundle();
        b.putString(chave, texto);
        return b;
    }

    /** "novo": a pessoa acabou de tocar em "Usar o Dr Cloud" no outro app. "pega": o app já ligado voltou. */
    @Override public Bundle call(String metodo, String arg, Bundle extras) {
        Context c = getContext();
        String[] o = quem(c) == null ? outro(c) : null;
        String app = o == null ? quem(c) : o[0];
        if (app == null) throw new SecurityException("app desconhecido");
        if (!metodo.equals("novo") && !metodo.equals("pega")) return null;
        long id = Binder.clearCallingIdentity();
        try {
            Central ce = Central.de(c);
            if (!ce.modo().equals("usa")) return diz("erro", ce.modo().isEmpty() ? "Abra o Dr Cloud neste aparelho e entre na sua nuvem primeiro." : "Este aparelho é um servidor do Dr Cloud. Use o " + app + " em outro aparelho da sua nuvem.");
            if (!ce.cliente().naNuvem()) return diz("erro", "Abra o Dr Cloud neste aparelho e entre na sua nuvem primeiro.");
            String base = o == null ? ce.ponte().endereco(app, metodo.equals("novo")) : ce.ponte().enderecoDe(app, o[1]);
            if (base == null && metodo.equals("novo")) return diz("codigo", ce.ponte().pedeCom(app, o[1]));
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
