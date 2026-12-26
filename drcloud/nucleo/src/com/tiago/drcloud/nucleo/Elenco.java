package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * A lista única de aparelhos da nuvem. Ela é um diário de acontecimentos assinados ("entrou", "saiu", "mudou o ajuste"),
 * igual em todos os servidores e aparelhos: quem recebe um acontecimento confere a assinatura e repassa.
 *
 * Quem pode o quê:
 *  - a chave mestra (só abre com a senha mestra) inclui servidores, desliga aparelhos e muda ajustes;
 *  - um servidor registra a entrada de um aparelho, mas só junto com um convite assinado por um aparelho que já era da nuvem;
 *  - um servidor também desliga quem ficou parado, se essa opção estiver ligada, e registra avisos.
 * Um aparelho desligado nunca volta com a mesma identidade.
 */
public final class Elenco {
    public static final class Membro {
        public String digital, nome, sistema, saiuPor = "";
        public boolean servidor;
        public PublicKey chave;
        public long entrou, saiu;

        public boolean ativo() {
            return saiu == 0;
        }
    }

    public static final long VALIDADE = 10 * 60000L;

    /** O número da nuvem é o resumo do primeiro acontecimento: não dá para trocar o começo da história. */
    public final String nuvem;
    private final Map<String, JSONObject> todos = new LinkedHashMap<>();
    private final Map<String, JSONObject> corpos = new HashMap<>();
    private Map<String, Membro> membros = new LinkedHashMap<>();
    private Map<String, String> ajustes = new HashMap<>();
    private List<JSONObject> avisos = new ArrayList<>();
    private JSONObject cofre;
    private final PublicKey mestra;

    public Elenco(JSONObject primeiro) throws GeneralSecurityException {
        JSONObject c = new JSONObject(primeiro.getString("c"));
        if (!c.getString("tipo").equals("cria")) throw new GeneralSecurityException("não é o começo de uma nuvem");
        nuvem = Util.shaHex(primeiro.getString("c"));
        mestra = KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(Util.deB64(c.getString("mestra"))));
        if (!junta(primeiro)) throw new GeneralSecurityException("assinatura não confere");
    }

    public static Elenco de(Collection<JSONObject> eventos) throws GeneralSecurityException {
        Elenco e = null;
        for (JSONObject o : eventos) if (new JSONObject(o.getString("c")).optString("tipo").equals("cria")) {
            e = new Elenco(o);
            break;
        }
        if (e == null) throw new GeneralSecurityException("falta o começo da nuvem");
        e.juntaTodos(eventos);
        return e;
    }

    // ---------- escrever ----------

    public static JSONObject assina(JSONObject corpo, PrivateKey chave, String quem) throws GeneralSecurityException {
        String c = corpo.toString();
        return new JSONObject().put("c", c).put("p", quem).put("a", Util.b64(Identidade.assina(chave, Util.utf("Dr Cloud 1\n" + c))));
    }

    private static boolean assinado(JSONObject e, PublicKey chave) {
        try {
            return Identidade.confere(chave, Util.utf("Dr Cloud 1\n" + e.getString("c")), Util.deB64(e.getString("a")));
        } catch (JSONException | IllegalArgumentException x) {
            return false;
        }
    }

    public boolean daMestra(JSONObject e) {
        return e.optString("p").equals("mestra") && assinado(e, mestra);
    }

    /** Devolve true se era novo e foi aceito. */
    public boolean junta(JSONObject e) {
        return juntaTodos(java.util.Collections.singletonList(e)).size() == 1;
    }

    /** Guarda o que confere e devolve só o que era novidade. O que não se explica ainda é recusado; quem mandou tenta de novo. */
    public synchronized List<JSONObject> juntaTodos(Collection<JSONObject> chegaram) {
        Map<String, JSONObject> novos = new LinkedHashMap<>();
        for (JSONObject e : chegaram) {
            try {
                String c = e.getString("c"), id = Util.shaHex(c);
                if (c.length() > 60000 || todos.containsKey(id) || !(e.get("p") instanceof String) || !(e.get("a") instanceof String)) continue;
                corpos.put(id, new JSONObject(c));
                todos.put(id, new JSONObject().put("c", c).put("p", e.getString("p")).put("a", e.getString("a")));
                novos.put(id, todos.get(id));
            } catch (JSONException malformado) { }
        }
        if (novos.isEmpty()) return new ArrayList<>();
        Set<String> valem = refaz();
        for (String id : new ArrayList<>(novos.keySet())) if (!valem.contains(id)) {
            novos.remove(id);
            todos.remove(id);
            corpos.remove(id);
        }
        return new ArrayList<>(novos.values());
    }

    /** Relê a história inteira e devolve os acontecimentos que valem. */
    private Set<String> refaz() {
        List<String> ordem = new ArrayList<>(todos.keySet());
        ordem.sort((a, b) -> {
            int k = Long.compare(corpos.get(a).optLong("t"), corpos.get(b).optLong("t"));
            return k != 0 ? k : a.compareTo(b);
        });
        Map<String, Membro> m = new LinkedHashMap<>();
        Map<String, String> aj = new HashMap<>();
        Map<String, Long> saidas = new HashMap<>();
        Map<String, String> apelidos = new HashMap<>();
        List<JSONObject> av = new ArrayList<>();
        JSONObject cof = null;
        Set<String> valem = new HashSet<>(), convites = new HashSet<>();
        // 1. o que a chave mestra assinou não depende de mais ninguém
        for (String id : ordem) {
            JSONObject c = corpos.get(id);
            if (!daMestra(todos.get(id))) continue;
            String tipo = c.optString("tipo");
            if (tipo.equals("cria") ? !id.equals(nuvem) : !c.optString("nuvem").equals(nuvem)) continue;
            switch (tipo) {
                case "cria": case "cofre":
                    cof = c.optJSONObject("cofre");
                    break;
                case "servidor": case "aparelho":
                    if (!entra(m, c, tipo.equals("servidor"))) continue;
                    break;
                case "desliga":
                    saidas.merge(c.optString("alvo"), c.optLong("t"), Math::min);
                    break;
                case "ajuste":
                    aj.put(c.optString("chave"), c.optString("valor"));
                    break;
                case "nome":
                    apelidos.put(c.optString("alvo"), c.optString("nome"));
                    break;
                case "apagar": continue; // é uma ordem de uma vez só, não faz parte da lista
                default: continue;
            }
            valem.add(id);
        }
        // 2. o que os servidores e aparelhos assinaram, até não sobrar nada que se explique
        for (boolean andou = true; andou; ) {
            andou = false;
            for (String id : ordem) {
                if (valem.contains(id)) continue;
                JSONObject e = todos.get(id), c = corpos.get(id);
                Membro s = m.get(e.optString("p"));
                long t = c.optLong("t");
                if (s == null || !s.servidor || t >= saidas.getOrDefault(s.digital, Long.MAX_VALUE) || !c.optString("nuvem").equals(nuvem) || !assinado(e, s.chave)) continue;
                switch (c.optString("tipo")) {
                    case "aparelho":
                        String convite = convite(m, saidas, c.optJSONObject("convite"), t);
                        if (convite == null || convites.contains(convite) || !entra(m, c, false)) continue;
                        convites.add(convite);
                        break;
                    case "desliga":
                        Membro alvo = m.get(c.optString("alvo"));
                        if (alvo == null || alvo.servidor) continue;
                        alvo.saiuPor = "parado";
                        saidas.merge(alvo.digital, t, Math::min);
                        break;
                    case "aviso":
                        av.add(c);
                        break;
                    default: continue;
                }
                valem.add(id);
                andou = true;
            }
        }
        for (Membro x : m.values()) {
            x.saiu = saidas.getOrDefault(x.digital, 0L);
            x.nome = apelidos.getOrDefault(x.digital, x.nome);
        }
        membros = m;
        ajustes = aj;
        avisos = av;
        cofre = cof;
        return valem;
    }

    private static boolean entra(Map<String, Membro> m, JSONObject c, boolean servidor) {
        try {
            Membro x = new Membro();
            java.security.cert.X509Certificate cert = Identidade.certificado(Util.deB64(c.getString("cert")));
            x.digital = Tls.digital(cert);
            x.chave = cert.getPublicKey();
            x.nome = c.getString("nome");
            x.sistema = c.optString("sistema");
            x.entrou = c.getLong("t");
            x.servidor = servidor;
            Membro antes = m.get(x.digital);
            if (antes != null) {
                // celular que voltou a ser servidor depois de reinstalado, por exemplo: o papel não muda
                if (antes.servidor != servidor) return false;
                x.entrou = antes.entrou;
            }
            m.put(x.digital, x);
            return true;
        } catch (GeneralSecurityException | JSONException | IllegalArgumentException e) {
            return false;
        }
    }

    private String convite(Map<String, Membro> m, Map<String, Long> saidas, JSONObject v, long t) {
        if (v == null) return null;
        try {
            JSONObject c = new JSONObject(v.getString("c"));
            Membro quem = m.get(v.getString("p"));
            long feito = c.getLong("t");
            if (quem == null || quem.servidor || feito >= saidas.getOrDefault(quem.digital, Long.MAX_VALUE)) return null;
            // folga de alguns minutos para relógios que não batem
            if (!c.getString("tipo").equals("convite") || !c.getString("nuvem").equals(nuvem) || Math.abs(t - feito) > 2 * VALIDADE) return null;
            return assinado(v, quem.chave) ? c.getString("id") : null;
        } catch (JSONException e) {
            return null;
        }
    }

    // ---------- ler ----------

    public synchronized List<JSONObject> eventos() {
        return new ArrayList<>(todos.values());
    }

    public synchronized Set<String> ids() {
        return new HashSet<>(todos.keySet());
    }

    /** O que falta a quem já tem estes. */
    public synchronized List<JSONObject> faltam(Collection<String> tem) {
        Set<String> t = new HashSet<>(tem);
        List<JSONObject> l = new ArrayList<>();
        for (Map.Entry<String, JSONObject> e : todos.entrySet()) if (!t.contains(e.getKey())) l.add(e.getValue());
        return l;
    }

    public synchronized List<Membro> membros() {
        return new ArrayList<>(membros.values());
    }

    public synchronized Membro membro(String digital) {
        return membros.get(digital);
    }

    public boolean ativo(String digital) {
        Membro m = membro(digital);
        return m != null && m.ativo();
    }

    public List<Membro> servidores() {
        List<Membro> l = membros();
        l.removeIf(m -> !m.servidor || !m.ativo());
        return l;
    }

    public synchronized JSONObject cofre() {
        return cofre;
    }

    public synchronized String ajuste(String chave, String padrao) {
        return ajustes.getOrDefault(chave, padrao);
    }

    public synchronized List<JSONObject> avisos() {
        return new ArrayList<>(avisos);
    }
}
