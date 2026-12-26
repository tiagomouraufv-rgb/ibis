package com.tiago.drcloud;

import android.content.Context;
import android.content.Intent;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.File;

/** Só roda quando o testes/simulado.sh passa um APK mais novo. A instalação encerra este processo; quem confere é o script. */
@RunWith(AndroidJUnit4.class)
public class AtualizaTest {
    @Test public void instalaPorCima() throws Exception {
        String apk = InstrumentationRegistry.getArguments().getString("apk");
        org.junit.Assume.assumeNotNull(apk);
        Context c = InstrumentationRegistry.getInstrumentation().getTargetContext();
        InstrumentationRegistry.getInstrumentation().startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        Thread.sleep(2000);
        Instalador.instala(c, new File(c.getFilesDir(), apk));
        Thread.sleep(60000);
    }
}
