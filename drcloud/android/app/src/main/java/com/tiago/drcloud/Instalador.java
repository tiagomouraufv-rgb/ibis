package com.tiago.drcloud;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.util.Log;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Instala a versão nova por cima, sem apagar nada. */
final class Instalador {
    static final String RESPOSTA = "com.tiago.drcloud.INSTALOU";

    private Instalador() {}

    static void instala(Context c, File f) throws IOException {
        try {
            PackageInstaller i = c.getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            // o Android só aceita se for o mesmo app, com a mesma assinatura
            p.setAppPackageName(c.getPackageName());
            if (Build.VERSION.SDK_INT >= 31) p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
            int id = i.createSession(p);
            try (PackageInstaller.Session s = i.openSession(id)) {
                try (InputStream in = new FileInputStream(f); OutputStream o = s.openWrite("app", 0, f.length())) {
                    byte[] b = new byte[1 << 16];
                    for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
                    s.fsync(o);
                }
                Intent r = new Intent(c, Receptor.class).setAction(RESPOSTA);
                s.commit(PendingIntent.getBroadcast(c, id, r, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0)).getIntentSender());
            }
        } finally {
            f.delete();
        }
    }

    @SuppressWarnings("deprecation")
    static void respondeu(Context c, Intent i) {
        Central x = Central.de(c);
        int s = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (s == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent pergunta = i.getParcelableExtra(Intent.EXTRA_INTENT);
            x.atualizacao.situacao("nova");
            if (x.tela != null && pergunta != null) c.startActivity(pergunta.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            else x.avisa("Tem versão nova", "Abra o Dr Cloud e toque em Atualizar agora.");
        } else if (s != PackageInstaller.STATUS_SUCCESS) {
            Log.w(Central.TAG, "instalação " + s + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            x.atualizacao.situacao(s == PackageInstaller.STATUS_FAILURE_ABORTED ? "nova" : "erro");
        }
    }
}
