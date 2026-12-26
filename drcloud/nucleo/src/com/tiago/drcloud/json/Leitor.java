package com.tiago.drcloud.json;

/** Lê texto JSON. Tudo o que chega pela rede passa por aqui: qualquer coisa fora do formato vira {@link JSONException}. */
final class Leitor {
    private final String s;
    private int i, fundo;

    private Leitor(String s) {
        this.s = s;
    }

    static JSONObject objeto(String s) {
        return JSONObject.como(inteiro(s), JSONObject.class);
    }

    static JSONArray lista(String s) {
        return JSONObject.como(inteiro(s), JSONArray.class);
    }

    private static Object inteiro(String s) {
        Leitor l = new Leitor(s);
        Object o = l.valor();
        l.espaco();
        if (l.i < s.length()) throw new JSONException("sobra texto");
        return o;
    }

    private void espaco() {
        while (i < s.length() && " \t\r\n".indexOf(s.charAt(i)) >= 0) i++;
    }

    private char olha() {
        if (i >= s.length()) throw new JSONException("texto cortado");
        return s.charAt(i);
    }

    private void espera(char c) {
        espaco();
        if (olha() != c) throw new JSONException("esperava " + c);
        i++;
    }

    private Object valor() {
        espaco();
        char c = olha();
        if (c == '"') return texto();
        if (c == '{' || c == '[') {
            if (++fundo > 64) throw new JSONException("fundo demais");
            Object o = c == '{' ? objeto() : lista();
            fundo--;
            return o;
        }
        int a = i;
        while (i < s.length() && ",]} \t\r\n".indexOf(s.charAt(i)) < 0) i++;
        String t = s.substring(a, i);
        switch (t) {
            case "true": return true;
            case "false": return false;
            case "null": return null;
            default:
        }
        try {
            if (t.matches("-?\\d{1,18}")) return Long.parseLong(t);
            return Double.parseDouble(t);
        } catch (NumberFormatException e) {
            throw new JSONException("número inválido");
        }
    }

    private JSONObject objeto() {
        JSONObject o = new JSONObject();
        espera('{');
        espaco();
        if (olha() == '}') {
            i++;
            return o;
        }
        while (true) {
            espaco();
            String k = texto();
            espera(':');
            o.put(k, valor());
            espaco();
            char c = olha();
            i++;
            if (c == '}') return o;
            if (c != ',') throw new JSONException("objeto malformado");
        }
    }

    private JSONArray lista() {
        JSONArray a = new JSONArray();
        espera('[');
        espaco();
        if (olha() == ']') {
            i++;
            return a;
        }
        while (true) {
            a.put(valor());
            espaco();
            char c = olha();
            i++;
            if (c == ']') return a;
            if (c != ',') throw new JSONException("lista malformada");
        }
    }

    private String texto() {
        espera('"');
        StringBuilder b = new StringBuilder();
        while (true) {
            char c = olha();
            i++;
            if (c == '"') return b.toString();
            if (c != '\\') {
                b.append(c);
                continue;
            }
            c = olha();
            i++;
            switch (c) {
                case 'n': b.append('\n'); break;
                case 't': b.append('\t'); break;
                case 'r': b.append('\r'); break;
                case 'b': b.append('\b'); break;
                case 'f': b.append('\f'); break;
                case 'u':
                    if (i + 4 > s.length()) throw new JSONException("texto cortado");
                    try {
                        b.append((char) Integer.parseInt(s.substring(i, i + 4), 16));
                    } catch (NumberFormatException e) {
                        throw new JSONException("letra inválida");
                    }
                    i += 4;
                    break;
                default: b.append(c);
            }
        }
    }
}
