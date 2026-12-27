package com.tiago.drcloud;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Depois de religar o celular ou de atualizar o app, o servidor volta sozinho. */
public class Receptor extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) {
            Servidor.liga(c);
            Vizinhos.liga(c);
            Sincroniza.agenda(c);
        } else if (Instalador.RESPOSTA.equals(a)) Instalador.respondeu(c, i);
    }
}
