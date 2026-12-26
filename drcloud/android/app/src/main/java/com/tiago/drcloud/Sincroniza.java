package com.tiago.drcloud;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.util.Log;

import java.io.IOException;
import java.security.GeneralSecurityException;

/** De 15 em 15 minutos, mais ou menos, pergunta aos servidores se há novidade: é assim que o alerta de aparelho novo chega com o app fechado. */
public class Sincroniza extends JobService {
    static void agenda(Context c) {
        JobScheduler s = c.getSystemService(JobScheduler.class);
        if (!Central.de(c).modo().equals("usa") || s.getPendingJob(1) != null) return;
        s.schedule(new JobInfo.Builder(1, new ComponentName(c, Sincroniza.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15 * 60000L).setPersisted(true).build());
    }

    @Override public boolean onStartJob(JobParameters p) {
        Central.EQUIPE.execute(() -> {
            try {
                Central.de(this).cliente().sincroniza();
                Central.de(this).local().edicao().confere();
            } catch (IOException | GeneralSecurityException | RuntimeException e) {
                Log.w(Central.TAG, "sincroniza", e);
            }
            jobFinished(p, false);
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters p) {
        return false; // é periódico: volta sozinho
    }
}
