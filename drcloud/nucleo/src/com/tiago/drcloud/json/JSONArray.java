package com.tiago.drcloud.json;

import java.util.ArrayList;
import java.util.List;

/** Lista JSON. Mesmos nomes de método da biblioteca org.json, só com o que o Dr Cloud usa. */
public final class JSONArray {
    final List<Object> l;

    public JSONArray() {
        l = new ArrayList<>();
    }

    JSONArray(List<Object> l) {
        this.l = l;
    }

    public JSONArray(Iterable<?> i) {
        this();
        for (Object o : i) put(o);
    }

    public JSONArray(String s) {
        this(new JSONArray[]{Leitor.lista(s)});
    }

    private JSONArray(JSONArray[] a) {
        l = a[0].l;
    }

    public JSONArray put(Object o) {
        l.add(JSONObject.valor(o));
        return this;
    }

    public JSONArray put(int i, Object o) {
        while (l.size() <= i) l.add(null);
        l.set(i, JSONObject.valor(o));
        return this;
    }

    public int length() {
        return l.size();
    }

    public Object get(int i) {
        if (i < 0 || i >= l.size() || l.get(i) == null) throw new JSONException("falta o item " + i);
        return l.get(i);
    }

    public String getString(int i) {
        return JSONObject.como(get(i), String.class);
    }

    public long getLong(int i) {
        return JSONObject.como(get(i), Number.class).longValue();
    }

    public JSONObject getJSONObject(int i) {
        return JSONObject.como(get(i), JSONObject.class);
    }

    public List<JSONObject> objetos() {
        List<JSONObject> r = new ArrayList<>();
        for (int i = 0; i < l.size(); i++) r.add(getJSONObject(i));
        return r;
    }

    public List<String> textos() {
        List<String> r = new ArrayList<>();
        for (int i = 0; i < l.size(); i++) r.add(getString(i));
        return r;
    }

    @Override public String toString() {
        StringBuilder s = new StringBuilder();
        JSONObject.escreve(s, this);
        return s.toString();
    }
}
