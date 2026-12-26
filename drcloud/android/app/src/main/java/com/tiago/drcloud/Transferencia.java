package com.tiago.drcloud;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.util.Log;

/** Mantém o app vivo enquanto envia ou baixa, mesmo com a tela apagada. */
public class Transferencia extends Service {
    private static volatile boolean precisa;

    static void liga(Context c, boolean sim) {
        precisa = sim;
        try {
            // desliga com um segundo aviso, e não com stopService: o Android derruba o app que chama e desiste antes de mostrar o aviso
            c.startForegroundService(new Intent(c, Transferencia.class));
        } catch (IllegalStateException emSegundoPlano) {
            Log.w(Central.TAG, "transferência", emSegundoPlano);
        }
    }

    @Override public int onStartCommand(Intent i, int f, int id) {
        startForeground(2, Central.de(this).notificacao(true, "Transferindo arquivos", "Pode usar o aparelho normalmente."), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
        if (!precisa) stopSelf(id);
        return START_NOT_STICKY;
    }

    /** O Android limita este tipo de serviço a 6 horas por dia. */
    @Override public void onTimeout(int id, int tipo) {
        stopSelf();
    }

    @Override public IBinder onBind(Intent i) {
        return null;
    }
}
