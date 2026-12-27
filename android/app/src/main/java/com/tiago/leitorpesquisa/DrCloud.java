package com.tiago.leitorpesquisa;

import android.content.ContentProviderClient;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;

/**
 * Pede ao app Dr Cloud o endereço local (127.0.0.1) da área deste app na nuvem. Só aceita resposta do Dr Cloud com a
 * mesma assinatura deste app. Enquanto a tela está aberta, a ligação fica presa para o Android não fechar o Dr Cloud.
 */
final class DrCloud {
    interface Resposta { void vem(String id, boolean ok, String texto); }

    private static final String APP = "com.tiago.drcloud";
    private final Context c;
    private final Resposta r;
    private ContentProviderClient preso;

    DrCloud(Context c, Resposta r) { this.c = c; this.r = r; }

    void pega(String id, boolean novo) {
        new Thread(() -> {
            try {
                if (c.getPackageManager().checkSignatures(c.getPackageName(), APP) != PackageManager.SIGNATURE_MATCH) { r.vem(id, false, "O Dr Cloud não está instalado neste aparelho."); return; }
                Bundle b = c.getContentResolver().call(Uri.parse("content://" + APP + ".apps"), novo ? "novo" : "pega", null, null);
                String base = b == null ? null : b.getString("base");
                if (base == null || !base.matches("http://127\\.0\\.0\\.1:\\d+/t/[0-9a-f]+/")) { r.vem(id, false, b == null || b.getString("erro") == null ? "O Dr Cloud não respondeu." : b.getString("erro")); return; }
                segura();
                r.vem(id, true, base);
            } catch (IllegalArgumentException velho) {
                r.vem(id, false, "Atualize o Dr Cloud neste aparelho.");
            } catch (Exception e) {
                r.vem(id, false, "O Dr Cloud não respondeu. Abra o app Dr Cloud e tente de novo.");
            }
        }, "drcloud").start();
    }

    private synchronized void segura() {
        // "unstable": se o Dr Cloud fechar (uma atualização, por exemplo), este app continua aberto
        if (preso != null) preso.close();
        preso = c.getContentResolver().acquireUnstableContentProviderClient(APP + ".apps");
    }

    synchronized void fim() {
        if (preso != null) preso.close();
        preso = null;
    }
}
