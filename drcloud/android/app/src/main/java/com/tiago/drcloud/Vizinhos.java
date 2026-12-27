package com.tiago.drcloud;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.util.Log;

import java.io.IOException;

/**
 * Mantém o Dr Cloud acordado para os apps que não são aplicativos Android: os que abrem no navegador (Docente Federal,
 * Residência FM) e no Termux (Bancada TeX). Só existe se a pessoa ligar em Ajustes; os aplicativos acordam o Dr Cloud sozinhos.
 */
public class Vizinhos extends Service {
    static void liga(Context c) {
        if (!Central.de(c).comVizinhos()) {
            c.stopService(new Intent(c, Vizinhos.class));
            return;
        }
        try {
            c.startForegroundService(new Intent(c, Vizinhos.class));
        } catch (IllegalStateException e) {
            Log.w(Central.TAG, "vizinhos", e);
        }
    }

    @Override public int onStartCommand(Intent i, int f, int id) {
        startForeground(3, Central.de(this).notificacao(true, "Pronto para os apps do navegador", "O Docente Federal, a Residência FM e a Bancada TeX acham a nuvem neste aparelho."), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        Central.EQUIPE.execute(() -> {
            try {
                Central.de(this).ponte();
            } catch (IOException e) {
                Log.w(Central.TAG, "vizinhos", e);
            }
        });
        return START_STICKY;
    }

    @Override public IBinder onBind(Intent i) {
        return null;
    }
}
