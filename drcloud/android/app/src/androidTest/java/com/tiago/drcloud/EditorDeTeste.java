package com.tiago.drcloud;

import android.app.Activity;
import android.os.Bundle;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Um editor de outro aplicativo: lê o arquivo que o Dr Cloud mandou, acrescenta uma linha, salva e fecha. */
public class EditorDeTeste extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        try {
            byte[] x = new byte[1000];
            int n;
            try (InputStream in = getContentResolver().openInputStream(getIntent().getData())) {
                n = in.read(x);
            }
            try (OutputStream o = getContentResolver().openOutputStream(getIntent().getData(), "wt")) {
                o.write((new String(x, 0, n, StandardCharsets.UTF_8) + " + linha do editor").getBytes(StandardCharsets.UTF_8));
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        finish();
    }
}
