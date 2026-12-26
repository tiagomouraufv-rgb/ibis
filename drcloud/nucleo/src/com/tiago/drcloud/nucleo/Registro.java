package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;

/**
 * Quem trocou dados com este servidor, por dia: quantas vezes, quanto enviou e quanto recebeu.
 * De propósito, não diz quais arquivos. Guarda 26 semanas.
 */
public final class Registro {
    private final File f;
    /** {"dias": {"2026-12-26": {digital: [pedidos, enviou, recebeu]}}, "vistos": {digital: ms}} */
    private JSONObject dias = new JSONObject(), vistos = new JSONObject();
    private boolean mudou;

    public Registro(File f) {
        this.f = f;
        if (f.isFile()) try {
            JSONObject o = new JSONObject(new String(Util.leArquivo(f), StandardCharsets.UTF_8));
            dias = o.getJSONObject("dias");
            vistos = o.getJSONObject("vistos");
        } catch (IOException | JSONException estragado) { }
    }

    private static String hoje() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());
    }

    public synchronized void passou(String digital, long enviou, long recebeu) {
        String d = hoje();
        if (!dias.has(d)) dias.put(d, new JSONObject());
        JSONObject x = dias.getJSONObject(d);
        com.tiago.drcloud.json.JSONArray v = x.optJSONArray(digital);
        if (v == null) x.put(digital, v = new com.tiago.drcloud.json.JSONArray(java.util.Arrays.asList(0L, 0L, 0L)));
        v.put(0, v.getLong(0) + 1).put(1, v.getLong(1) + enviou).put(2, v.getLong(2) + recebeu);
        vistos.put(digital, System.currentTimeMillis());
        mudou = true;
    }

    public synchronized long visto(String digital) {
        return vistos.optLong(digital);
    }

    public synchronized JSONObject vistos() {
        return new JSONObject(vistos.toString());
    }

    public synchronized JSONObject dias() {
        return new JSONObject(dias.toString());
    }

    public synchronized void grava() throws IOException {
        if (!mudou) return;
        List<String> l = new ArrayList<>();
        for (Iterator<String> i = dias.keys(); i.hasNext(); ) l.add(i.next());
        Collections.sort(l);
        for (int i = 0; i < l.size() - 182; i++) dias.remove(l.get(i));
        Util.gravaArquivo(f, Util.utf(new JSONObject().put("dias", dias).put("vistos", vistos).toString()));
        mudou = false;
    }
}
