package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.net.ssl.HttpsURLConnection;

/** Procura versão nova na página do GitHub, baixa e confere o arquivo. Instalar é com cada sistema. */
public final class Atualizacao {
    public interface Instalador {
        void instala(File f) throws Exception;
    }

    private static final String ENDERECO = "https://github.com/tiagomouraufv-rgb/ibis/releases/download/drcloud-atual/versao.json";

    private final long minha;
    private final String qual;
    private final File destino;
    private final Instalador instalador;
    private final AtomicBoolean ocupado = new AtomicBoolean();
    /** "", procurando, nova, baixando, instalando, atual, erro */
    private volatile String situacao = "", versao = "", notas = "";
    private volatile int porcento;

    /** qual: "apk" ou "pc". */
    public Atualizacao(long versaoInstalada, String qual, File destino, Instalador instalador) {
        minha = versaoInstalada;
        this.qual = qual;
        this.destino = destino;
        this.instalador = instalador;
    }

    public JSONObject tela() {
        return new JSONObject().put("situacao", situacao).put("nova", versao).put("notas", notas).put("porcento", porcento);
    }

    public void situacao(String s) {
        situacao = s;
    }

    public String situacao() {
        return situacao;
    }

    private static HttpsURLConnection abre(String u) throws IOException {
        if (!u.startsWith("https://")) throw new IOException("endereço sem cadeado");
        HttpsURLConnection c = (HttpsURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) throw new IOException("resposta " + c.getResponseCode());
        return c;
    }

    /** Demora: chamar fora da tela. Só instala se "instalar" for true. */
    public void procura(boolean instalar) {
        if (!ocupado.compareAndSet(false, true)) return;
        try {
            situacao = "procurando";
            JSONObject j;
            try (InputStream in = abre(ENDERECO).getInputStream()) {
                j = new JSONObject(new String(Util.tudo(in, 1 << 16), StandardCharsets.UTF_8));
            }
            if (j.getLong("versionCode") <= minha) {
                situacao = "atual";
                return;
            }
            versao = j.getString("versionName");
            notas = j.optString("notas");
            situacao = "nova";
            if (instalar) baixa(j.getJSONObject(qual));
        } catch (Exception e) {
            situacao = "erro";
        } finally {
            ocupado.set(false);
        }
    }

    private void baixa(JSONObject j) throws Exception {
        situacao = "baixando";
        HttpsURLConnection h = abre(j.getString("url"));
        long total = j.getLong("tam"), feito = 0;
        MessageDigest d = Util.sha();
        try (InputStream in = h.getInputStream(); FileOutputStream o = new FileOutputStream(destino)) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) {
                o.write(b, 0, n);
                d.update(b, 0, n);
                feito += n;
                porcento = (int) (100 * feito / total);
            }
        }
        if (!Util.igual(j.getString("sha256"), Util.hex(d.digest()))) {
            destino.delete();
            throw new IOException("O arquivo baixado não confere.");
        }
        situacao = "instalando";
        instalador.instala(destino);
    }
}
