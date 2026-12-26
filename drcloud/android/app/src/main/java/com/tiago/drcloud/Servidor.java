package com.tiago.drcloud;

import android.annotation.SuppressLint;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** Mantém o celular servidor ligado o dia todo, com a tela apagada. */
public class Servidor extends Service {
    private PowerManager.WakeLock acordado;
    private WifiManager.WifiLock wifi;
    private WifiManager.MulticastLock farol;
    private ScheduledExecutorService relogio;
    private boolean ia = true;
    private long procurou;

    static void liga(Context c) {
        if (!Central.de(c).ehServidor()) return;
        try {
            c.startForegroundService(new Intent(c, Servidor.class));
        } catch (IllegalStateException e) {
            Log.w(Central.TAG, "servidor", e);
        }
    }

    @SuppressLint("WakelockTimeout") // é um servidor: precisa responder a qualquer hora
    @SuppressWarnings("deprecation") // o modo de baixa latência só vale com a tela acesa
    @Override public void onCreate() {
        WifiManager w = getSystemService(WifiManager.class);
        acordado = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "drcloud:servidor");
        acordado.acquire();
        wifi = w.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "drcloud:servidor");
        wifi.acquire();
        // sem isto, o Android descarta a pergunta "quem é servidor aqui?" que os outros aparelhos fazem na rede
        farol = w.createMulticastLock("drcloud:servidor");
        farol.acquire();
        relogio = Executors.newSingleThreadScheduledExecutor();
        relogio.scheduleWithFixedDelay(this::cuida, 0, 30, TimeUnit.SECONDS);
    }

    private android.app.Notification aviso(boolean vai) {
        return Central.de(this).notificacao(true, vai ? "Servidor ligado" : "O servidor precisa de ajuda", vai ? "Deixe este celular na tomada e no Wi-Fi." : "Toque para abrir e conferir as permissões.");
    }

    @Override public int onStartCommand(Intent i, int f, int id) {
        startForeground(1, aviso(ia), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        return START_STICKY;
    }

    private void cuida() {
        Central x = Central.de(this);
        boolean vai;
        try {
            x.abreServico();
            vai = true;
            if (System.currentTimeMillis() - procurou > 12 * 3600000L) {
                procurou = System.currentTimeMillis();
                // servidor fica longe da mão: se o Android deixar, atualiza sem perguntar
                x.atualizacao.procura(getPackageManager().canRequestPackageInstalls());
            }
        } catch (IOException | GeneralSecurityException | RuntimeException e) {
            Log.w(Central.TAG, "servidor", e);
            vai = false;
        }
        if (vai != ia) {
            ia = vai;
            getSystemService(NotificationManager.class).notify(1, aviso(vai));
        }
    }

    @Override public void onDestroy() {
        relogio.shutdownNow();
        Central.de(this).fechaServico();
        farol.release();
        wifi.release();
        acordado.release();
    }

    @Override public IBinder onBind(Intent i) {
        return null;
    }
}
