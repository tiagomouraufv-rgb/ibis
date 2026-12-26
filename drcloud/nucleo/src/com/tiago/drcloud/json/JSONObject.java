package com.tiago.drcloud.json;

import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Objeto JSON. Mesmos nomes de método da biblioteca org.json, só com o que o Dr Cloud usa.
 * É próprio porque a do Android e a do PC tratam erros de formas diferentes, e o que é assinado precisa sair igual nos dois.
 */
public final class JSONObject {
    final Map<String, Object> m = new LinkedHashMap<>();

    public JSONObject() {}

    public JSONObject(String s) {
        m.putAll(Leitor.objeto(s).m);
    }

    static Object valor(Object o) {
        if (o == null || o instanceof String || o instanceof Boolean || o instanceof JSONObject || o instanceof JSONArray) return o;
        if (o instanceof Integer || o instanceof Short || o instanceof Byte) return ((Number) o).longValue();
        if (o instanceof Long || o instanceof Double) return o;
        if (o instanceof Iterable) return new JSONArray((Iterable<?>) o);
        if (o instanceof Map) {
            JSONObject j = new JSONObject();
            for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) j.put(String.valueOf(e.getKey()), e.getValue());
            return j;
        }
        throw new JSONException("tipo sem suporte: " + o.getClass());
    }

    static <T> T como(Object o, Class<T> c) {
        if (!c.isInstance(o)) throw new JSONException("tipo inesperado");
        return c.cast(o);
    }

    /** Valor null tira a chave. */
    public JSONObject put(String k, Object o) {
        if (o == null) m.remove(k);
        else m.put(k, valor(o));
        return this;
    }

    public Object opt(String k) {
        return m.get(k);
    }

    public Object get(String k) {
        Object o = m.get(k);
        if (o == null) throw new JSONException("falta " + k);
        return o;
    }

    public boolean has(String k) {
        return m.containsKey(k);
    }

    public Object remove(String k) {
        return m.remove(k);
    }

    public int length() {
        return m.size();
    }

    public Iterator<String> keys() {
        return m.keySet().iterator();
    }

    public Iterable<String> chaves() {
        return new java.util.ArrayList<>(m.keySet());
    }

    public String getString(String k) {
        return como(get(k), String.class);
    }

    public long getLong(String k) {
        return como(get(k), Number.class).longValue();
    }

    public JSONObject getJSONObject(String k) {
        return como(get(k), JSONObject.class);
    }

    public JSONArray getJSONArray(String k) {
        return como(get(k), JSONArray.class);
    }

    public String optString(String k) {
        return optString(k, "");
    }

    public String optString(String k, String d) {
        Object o = m.get(k);
        return o instanceof String ? (String) o : d;
    }

    public long optLong(String k) {
        Object o = m.get(k);
        return o instanceof Number ? ((Number) o).longValue() : 0;
    }

    public boolean optBoolean(String k) {
        return Boolean.TRUE.equals(m.get(k));
    }

    public JSONObject optJSONObject(String k) {
        Object o = m.get(k);
        return o instanceof JSONObject ? (JSONObject) o : null;
    }

    public JSONArray optJSONArray(String k) {
        Object o = m.get(k);
        return o instanceof JSONArray ? (JSONArray) o : null;
    }

    @Override public String toString() {
        StringBuilder s = new StringBuilder();
        escreve(s, this);
        return s.toString();
    }

    static void escreve(StringBuilder s, Object o) {
        if (o instanceof JSONObject) {
            char v = '{';
            for (Map.Entry<String, Object> e : ((JSONObject) o).m.entrySet()) {
                s.append(v);
                texto(s, e.getKey());
                s.append(':');
                escreve(s, e.getValue());
                v = ',';
            }
            if (v == '{') s.append(v);
            s.append('}');
        } else if (o instanceof JSONArray) {
            char v = '[';
            for (Object x : ((JSONArray) o).l) {
                s.append(v);
                escreve(s, x);
                v = ',';
            }
            if (v == '[') s.append(v);
            s.append(']');
        } else if (o instanceof String) texto(s, (String) o);
        else s.append(o);
    }

    private static void texto(StringBuilder s, String t) {
        s.append('"');
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (c == '"' || c == '\\') s.append('\\').append(c);
            else if (c < 32 || c == 0x2028 || c == 0x2029) s.append(String.format("\\u%04x", (int) c));
            else s.append(c);
        }
        s.append('"');
    }
}
