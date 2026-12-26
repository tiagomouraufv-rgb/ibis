package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

/**
 * Backup em HD externo e a volta dele. Cada HD tem o seu jeito, escolhido na primeira vez:
 *   comum    pastas e arquivos normais, que abrem em qualquer computador ("Arquivos"); o que mudou vai para "Versões anteriores"
 *   cifrado  os arquivos como estão nos servidores; só abrem no Dr Cloud desta nuvem, ou com a chave de recuperação
 * Nada é apagado do HD: o que sai da nuvem continua nele.
 */
public final class Copia {
    public static final String PASTA = "Backup Dr Cloud";
    private static final String FICHA = "drcloud-backup.json", ARQUIVOS = "Arquivos", ANTIGOS = "Versões anteriores";
    private static final long LIMITE_FAT = (4L << 30) - 1;

    /** Conta o andamento e diz se é para parar. */
    public interface Passo {
        /** Devolve false para parar. */
        boolean andou(long bytes, String oque);
    }

    /** Abre um arquivo do HD para conferir, de preferência lendo do próprio disco e não da memória do computador. */
    public interface Leitor {
        InputStream abre(File f) throws IOException;
    }

    private final Cliente c;
    private final Leitor leitor;
    private final File fResumo;
    /** {id do HD: {nome, modo, ultimo, quantos, tam, faltou, tem: {arquivo da nuvem: começo do sha}}}: para saber, sem o HD, o que ele tem. */
    private JSONObject resumo = new JSONObject();

    public Copia(Cliente c, File pasta, Leitor leitor) throws IOException {
        this.leitor = leitor;
        this.c = c;
        fResumo = new File(pasta, "hds.json");
        if (fResumo.isFile()) try {
            resumo = new JSONObject(new String(Util.leArquivo(fResumo), StandardCharsets.UTF_8));
        } catch (JSONException estragado) { }
    }

    /** Um HD aberto: a ficha dele, onde fica e o índice do que há nele. */
    private static final class Hd {
        File raiz;
        JSONObject ficha;
        /** {arquivo da nuvem: {c (caminho), arq, tam, sha, mudou, m (hora no HD)}}. */
        JSONObject indice = new JSONObject();
        /** Versões que saíram do lugar em um HD cifrado: [{c, arq, tam, sha, mudou}]. */
        JSONArray antigos = new JSONArray();
        boolean cifrado;

        String id() {
            return ficha.getString("id");
        }
    }

    private static JSONObject fichaDe(File disco) {
        try {
            return new JSONObject(new String(Util.leArquivo(new File(new File(disco, PASTA), FICHA)), StandardCharsets.UTF_8));
        } catch (IOException | JSONException semBackup) {
            return null;
        }
    }

    /** O que mostrar de cada disco ligado, e os HDs conhecidos que não estão ligados. discos: {caminho: nome}. */
    public synchronized JSONObject tela(Map<String, String> discos) throws IOException {
        List<JSONObject> l = new ArrayList<>();
        Set<String> aqui = new HashSet<>();
        for (Map.Entry<String, String> d : discos.entrySet()) {
            File f = new File(d.getKey());
            JSONObject o = new JSONObject().put("onde", d.getKey()).put("disco", d.getValue()).put("livre", f.getUsableSpace()).put("total", f.getTotalSpace()), k = fichaDe(f);
            if (k != null) {
                aqui.add(k.getString("id"));
                poeResumo(o.put("id", k.getString("id")).put("nome", k.getString("nome")).put("modo", k.getString("modo")).put("desta", !k.getString("modo").equals("cifrado") || !c.naNuvem() || k.optString("nuvem").equals(c.elenco().nuvem)));
            }
            l.add(o);
        }
        for (String id : resumo.chaves()) if (!aqui.contains(id)) {
            JSONObject r = resumo.getJSONObject(id);
            l.add(poeResumo(new JSONObject().put("id", id).put("nome", r.optString("nome")).put("modo", r.optString("modo"))));
        }
        int sem = 0, total = 0;
        if (c.naNuvem()) for (JSONObject f : c.todos()) {
            total++;
            boolean tem = false;
            for (String id : resumo.chaves()) tem |= f.getString("sha").startsWith(resumo.getJSONObject(id).getJSONObject("tem").optString(f.getString("id"), "-"));
            if (!tem) sem++;
        }
        return new JSONObject().put("discos", l).put("semCopia", sem).put("arquivos", total);
    }

    private JSONObject poeResumo(JSONObject o) {
        JSONObject r = resumo.optJSONObject(o.getString("id"));
        return r == null ? o : o.put("ultimo", r.optLong("ultimo")).put("quantos", r.optLong("quantos")).put("tam", r.optLong("tam")).put("faltou", r.optLong("faltou"));
    }

    /** Prepara um HD para receber backup. */
    public void cadastra(File disco, String nome, boolean cifrado) throws IOException {
        if (fichaDe(disco) != null) throw new Cliente.Aviso("Este HD já tem um backup do Dr Cloud.");
        File r = new File(disco, PASTA);
        if (!r.isDirectory() && !r.mkdirs()) throw new Cliente.Aviso("O Windows não deixou criar a pasta no HD. Ele está protegido contra gravação?");
        String n = nome.replaceAll("\\p{Cntrl}", " ").trim();
        JSONObject f = new JSONObject().put("v", 1).put("id", Util.hex(Util.sorteia(8))).put("nome", n.isEmpty() ? "HD" : n).put("modo", cifrado ? "cifrado" : "comum");
        if (cifrado) f.put("nuvem", c.elenco().nuvem);
        Util.gravaArquivo(new File(r, FICHA), Util.utf(f.toString()));
        if (cifrado) guardaNuvem(r);
    }

    /** A lista assinada e o cofre da nuvem: com a chave de recuperação, este HD basta para começar de novo. */
    private void guardaNuvem(File r) throws IOException {
        Util.gravaArquivo(new File(r, "nuvem.json"), Util.utf(new JSONArray(c.elenco().eventos()).toString()));
    }

    /** Lê a nuvem guardada em um HD cifrado, para a recuperação. */
    public static List<JSONObject> nuvemDe(File disco) throws IOException {
        File f = new File(new File(disco, PASTA), "nuvem.json");
        if (!f.isFile()) throw new Cliente.Aviso("Não achei um backup cifrado do Dr Cloud neste HD.");
        return new JSONArray(new String(Util.leArquivo(f), StandardCharsets.UTF_8)).objetos();
    }

    private Hd abre(File disco) throws IOException {
        Hd h = new Hd();
        h.ficha = fichaDe(disco);
        if (h.ficha == null) throw new Cliente.Aviso("Não achei o backup neste HD. Ele ainda está ligado?");
        h.raiz = new File(disco, PASTA);
        h.cifrado = h.ficha.getString("modo").equals("cifrado");
        if (h.cifrado && !h.ficha.optString("nuvem").equals(c.elenco().nuvem)) throw new Cliente.Aviso("Este HD foi cifrado por outra nuvem.");
        File i = new File(h.raiz, h.cifrado ? "indice.bin" : "indice.json");
        if (i.isFile()) {
            byte[] b = Util.leArquivo(i);
            JSONObject o;
            try {
                o = new JSONObject(new String(h.cifrado ? c.abreDoHd(b) : b, StandardCharsets.UTF_8));
            } catch (JSONException estragado) {
                throw new Cliente.Aviso("A lista de arquivos deste HD está estragada.");
            }
            h.indice = o.getJSONObject("arquivos");
            h.antigos = o.getJSONArray("antigos");
        }
        return h;
    }

    private void gravaIndice(Hd h) throws IOException {
        byte[] b = Util.utf(new JSONObject().put("arquivos", h.indice).put("antigos", h.antigos).toString());
        Util.gravaArquivo(new File(h.raiz, h.cifrado ? "indice.bin" : "indice.json"), h.cifrado ? c.fechaParaHd(b) : b);
    }

    private static File noHd(Hd h, JSONObject i) {
        return h.cifrado ? cifrado(h, i.getString("arq")) : new File(new File(h.raiz, ARQUIVOS), i.getString("c"));
    }

    private static File cifrado(Hd h, String arq) {
        return new File(h.raiz, "cifrado/" + arq.substring(0, 2) + "/" + arq);
    }

    private static boolean noLugar(Hd h, JSONObject i) {
        File f = noHd(h, i);
        return f.isFile() && f.length() == (h.cifrado ? Cifra.tamCifrado(i.getLong("tam")) : i.getLong("tam"));
    }

    /** Dois arquivos podem ter o mesmo nome na nuvem (criados em aparelhos diferentes): no HD, o segundo ganha um número. */
    private static String livre(String caminho, Set<String> usados) {
        int b = caminho.lastIndexOf('/'), p = caminho.lastIndexOf('.');
        if (p <= b) p = caminho.length();
        String r = caminho;
        for (int i = 2; !usados.add(r.toLowerCase(Locale.ROOT)); i++) r = caminho.substring(0, p) + " (" + i + ")" + caminho.substring(p);
        return r;
    }

    /** Leva para o HD o que é novo ou mudou, relê cada cópia e diz o que aconteceu. */
    public synchronized String faz(File disco, Passo p, java.util.function.LongConsumer total) throws IOException {
        c.sincroniza();
        Hd h = abre(disco);
        List<JSONObject> nuvem = c.todos(), copiar = new ArrayList<>();
        String tipo;
        try {
            tipo = Files.getFileStore(h.raiz.toPath()).type();
        } catch (IOException naoDiz) {
            tipo = "";
        }
        boolean fat = tipo.toUpperCase(Locale.ROOT).startsWith("FAT") || tipo.equalsIgnoreCase("msdos") || tipo.equalsIgnoreCase("vfat");
        Set<String> usados = new HashSet<>();
        long bytes = 0;
        for (JSONObject f : nuvem) {
            String lugar = livre(f.getString("caminho"), usados);
            f.put("c", lugar);
            JSONObject i = h.indice.optJSONObject(f.getString("id"));
            if (i != null && i.getString("sha").equals(f.getString("sha")) && (h.cifrado || i.getString("c").equals(lugar)) && noLugar(h, i)) {
                i.put("c", lugar);
                continue;
            }
            copiar.add(f);
            boolean soMuda = !h.cifrado && i != null && i.getString("sha").equals(f.getString("sha")) && noLugar(h, i);
            if (!soMuda) bytes += f.getLong("tam");
        }
        total.accept(bytes * 2);
        if (bytes + (100L << 20) > h.raiz.getUsableSpace()) throw new Cliente.Aviso("Não cabe neste HD: faltam " + ((bytes - h.raiz.getUsableSpace()) / (1 << 20) + 101) + " MB livres.");
        int feitos = 0;
        long[] marca = {System.currentTimeMillis()};
        List<String> falhas = new ArrayList<>();
        try {
            // 1. o que só mudou de nome ou de pasta: sai tudo do lugar antigo e depois entra no novo (dois arquivos podem ter trocado de nome)
            Map<JSONObject, File> movidos = new HashMap<>();
            if (!h.cifrado) for (JSONObject f : copiar) {
                JSONObject i = h.indice.optJSONObject(f.getString("id"));
                if (i == null || i.getString("c").equals(f.getString("c")) || !noLugar(h, i)) continue;
                if (i.getString("sha").equals(f.getString("sha"))) {
                    File t = new File(h.raiz, "mudando-" + f.getString("id"));
                    Files.move(noHd(h, i).toPath(), t.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    movidos.put(f, t);
                } else guardaAntigo(h, noHd(h, i), i.getString("c"));
                h.indice.remove(f.getString("id"));
            }
            for (Map.Entry<JSONObject, File> m : movidos.entrySet()) {
                JSONObject i = item(m.getKey());
                File para = noHd(h, i);
                para.getParentFile().mkdirs();
                if (para.exists()) guardaAntigo(h, para, i.getString("c"));
                Files.move(m.getValue().toPath(), para.toPath());
                h.indice.put(m.getKey().getString("id"), i.put("m", para.lastModified()));
                copiar.remove(m.getKey());
                feitos++;
            }
            // 2. copia
            for (JSONObject f : copiar) {
                String nome = f.getString("nome"), lugar = f.getString("c");
                long tam = f.getLong("tam");
                JSONObject i = item(f), antes = h.indice.optJSONObject(f.getString("id"));
                File para = noHd(h, i), parte = new File(h.raiz, "copiando.parte");
                try {
                    para.getParentFile().mkdirs();
                    if (fat && Math.max(tam, h.cifrado ? Cifra.tamCifrado(tam) : 0) > LIMITE_FAT) throw new Cliente.Aviso("o HD está em FAT32, que não aceita arquivos de mais de 4 GB");
                    try (InputStream in = h.cifrado ? c.cru(f.getString("id")) : c.abre(f.getString("id"), null, 0, tam); FileOutputStream o = new FileOutputStream(parte)) {
                        byte[] b = new byte[1 << 16];
                        for (int n; (n = in.read(b)) > 0; ) {
                            o.write(b, 0, n);
                            if (!p.andou(n, "Copiando " + nome)) throw new Parou();
                        }
                        o.getFD().sync();
                    }
                    // relê do HD o que acabou de gravar
                    if (!Util.igual(sha(h, i, parte, p, "Conferindo " + nome), i.getString("sha"))) throw new Cliente.Aviso("a cópia não ficou igual");
                    if (para.exists() && !h.cifrado) guardaAntigo(h, para, lugar);
                    Files.move(parte.toPath(), para.toPath(), StandardCopyOption.REPLACE_EXISTING);
                    if (h.cifrado && antes != null && !antes.getString("arq").equals(i.getString("arq")) && !antes.getString("sha").equals(i.getString("sha"))) h.antigos.put(antes);
                    if (!h.cifrado) para.setLastModified(f.getLong("mudou"));
                    h.indice.put(f.getString("id"), i.put("m", para.lastModified()));
                    feitos++;
                } catch (Parou e) {
                    throw e;
                } catch (IOException | RuntimeException e) {
                    if (!h.raiz.isDirectory()) throw new Cliente.Aviso("O HD foi desligado no meio do backup. Ligue de novo e repita: ele continua de onde parou.");
                    falhas.add(nome + ": " + e.getMessage());
                } finally {
                    parte.delete();
                }
                if (System.currentTimeMillis() - marca[0] > 20000) {
                    gravaIndice(h);
                    marca[0] = System.currentTimeMillis();
                }
            }
        } finally {
            if (h.raiz.isDirectory()) gravaIndice(h);
            anota(h, nuvem, falhas.size());
        }
        if (h.cifrado) guardaNuvem(h.raiz);
        String r = feitos == 0 && falhas.isEmpty() ? "Nada novo: o HD já tinha tudo." : feitos + (feitos == 1 ? " arquivo copiado e conferido." : " arquivos copiados e conferidos.");
        return falhas.isEmpty() ? r : r + " " + falhas.size() + (falhas.size() == 1 ? " não foi: " : " não foram: ") + String.join("; ", falhas.subList(0, Math.min(5, falhas.size()))) + (falhas.size() > 5 ? "…" : ".");
    }

    private static JSONObject item(JSONObject f) {
        return new JSONObject().put("c", f.getString("c")).put("arq", f.getString("arq")).put("tam", f.getLong("tam")).put("sha", f.getString("sha")).put("mudou", f.getLong("mudou")).put("app", f.optBoolean("app"));
    }

    private static final class Parou extends IOException {
        Parou() {
            super("Cancelado.");
        }
    }

    private void anota(Hd h, List<JSONObject> nuvem, int faltou) throws IOException {
        JSONObject tem = new JSONObject();
        long quantos = 0, tam = 0;
        for (JSONObject f : nuvem) {
            JSONObject i = h.indice.optJSONObject(f.getString("id"));
            if (i == null) continue;
            tem.put(f.getString("id"), i.getString("sha").substring(0, 16));
            quantos++;
            tam += i.getLong("tam");
        }
        resumo.put(h.id(), new JSONObject().put("nome", h.ficha.getString("nome")).put("modo", h.ficha.getString("modo")).put("ultimo", System.currentTimeMillis()).put("quantos", quantos).put("tam", tam).put("faltou", nuvem.size() - quantos).put("tem", tem));
        Util.gravaArquivo(fResumo, Util.utf(resumo.toString()));
    }

    /** Tira o HD da lista deste PC. O que está nele fica como está. */
    public synchronized void esquece(String id) throws IOException {
        resumo.remove(id);
        Util.gravaArquivo(fResumo, Util.utf(resumo.toString()));
    }

    private static void guardaAntigo(Hd h, File f, String caminho) throws IOException {
        File d = new File(new File(new File(h.raiz, ANTIGOS), new SimpleDateFormat("yyyy-MM-dd HH'h'mm", Locale.ROOT).format(new Date())), caminho);
        d.getParentFile().mkdirs();
        String n = d.getName();
        for (int i = 2; d.exists(); i++) d = new File(d.getParentFile(), i + "-" + n);
        Files.move(f.toPath(), d.toPath());
    }

    /** SHA-256 do conteúdo, decifrando se for preciso. */
    private String sha(Hd h, JSONObject i, File f, Passo p, String oque) throws IOException {
        MessageDigest d = Util.sha();
        InputStream cru = leitor.abre(f);
        try (InputStream in = h != null && h.cifrado ? c.decifra(i.getString("arq"), i.getLong("tam"), cru) : cru) {
            byte[] b = new byte[1 << 16];
            for (int n; (n = in.read(b)) > 0; ) {
                d.update(b, 0, n);
                if (p != null && !p.andou(n, oque)) throw new Parou();
            }
        }
        return Util.hex(d.digest());
    }

    /** Relê o HD inteiro. O que estiver estragado sai da lista e é copiado de novo no próximo backup. */
    public synchronized String confere(File disco, Passo p, java.util.function.LongConsumer total) throws IOException {
        Hd h = abre(disco);
        long t = 0;
        for (String id : h.indice.chaves()) t += h.indice.getJSONObject(id).getLong("tam");
        total.accept(t);
        int bons = 0;
        List<String> ruins = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        for (String id : h.indice.chaves()) ids.add(id);
        for (String id : ids) {
            JSONObject i = h.indice.getJSONObject(id);
            boolean bom = false;
            try {
                bom = noLugar(h, i) && Util.igual(sha(h, i, noHd(h, i), p, "Conferindo " + i.getString("c")), i.getString("sha"));
            } catch (Parou e) {
                throw e;
            } catch (IOException estragado) {
                if (!h.raiz.isDirectory()) throw new Cliente.Aviso("O HD foi desligado no meio da conferência.");
            }
            if (bom) bons++;
            else {
                ruins.add(i.getString("c"));
                h.indice.remove(id);
            }
        }
        if (!ruins.isEmpty()) {
            gravaIndice(h);
            JSONObject r = resumo.optJSONObject(h.id());
            if (r != null) {
                JSONObject tem = new JSONObject();
                for (String id : h.indice.chaves()) tem.put(id, h.indice.getJSONObject(id).getString("sha").substring(0, 16));
                r.put("tem", tem).put("quantos", bons);
                Util.gravaArquivo(fResumo, Util.utf(resumo.toString()));
            }
        }
        return ruins.isEmpty() ? bons + (bons == 1 ? " arquivo conferido. Está perfeito." : " arquivos conferidos. Todos estão perfeitos.")
                : ruins.size() + (ruins.size() == 1 ? " arquivo está diferente ou sumiu" : " arquivos estão diferentes ou sumiram") + " no HD: " + String.join(", ", ruins.subList(0, Math.min(5, ruins.size()))) + ". Faça o backup de novo para copiar outra vez.";
    }

    // ---------- voltar do HD ----------

    /**
     * Compara o HD com a nuvem, pelo caminho: {itens: [{k, c, tam, mudou, estado}]}, em que estado é
     * "falta" (não está na nuvem, ou nenhum servidor tem mais), "diferente", "igual" ou "antiga" (versão anterior guardada no HD).
     */
    public synchronized JSONObject compara(File disco, Passo p) throws IOException {
        c.sincroniza();
        Hd h = abre(disco);
        List<JSONObject> l = new ArrayList<>();
        for (JSONObject o : itens(h, p).values()) l.add(new JSONObject().put("k", o.getString("k")).put("c", o.getString("c")).put("tam", o.getLong("tam")).put("mudou", o.getLong("mudou")).put("estado", o.getString("estado")));
        return new JSONObject().put("nome", h.ficha.getString("nome")).put("itens", l);
    }

    private Map<String, JSONObject> itens(Hd h, Passo p) throws IOException {
        Map<String, JSONObject> nuvem = new HashMap<>(), r = new TreeMap<>();
        for (JSONObject f : c.todos()) nuvem.put(f.getString("caminho").toLowerCase(Locale.ROOT), f);
        List<JSONObject> l = new ArrayList<>();
        if (h.cifrado) {
            for (String id : h.indice.chaves()) if (noLugar(h, h.indice.getJSONObject(id))) l.add(new JSONObject(h.indice.getJSONObject(id).toString()));
            for (JSONObject o : h.antigos.objetos()) if (noLugar(h, o)) l.add(new JSONObject(o.toString()).put("velho", true));
        } else {
            // vale o que está mesmo no HD: a pessoa pode ter mexido nele em outro computador
            Map<String, JSONObject> conhecidos = new HashMap<>();
            for (String id : h.indice.chaves()) conhecidos.put(h.indice.getJSONObject(id).getString("c"), h.indice.getJSONObject(id));
            anda(new File(h.raiz, ARQUIVOS), "", l);
            for (JSONObject o : l) {
                JSONObject i = conhecidos.get(o.getString("c"));
                if (i != null && i.getLong("tam") == o.getLong("tam") && Math.abs(i.optLong("m") - o.getLong("mudou")) < 2500) o.put("sha", i.getString("sha")).put("mudou", i.getLong("mudou")).put("app", i.optBoolean("app"));
                else {
                    JSONObject f = nuvem.get(o.getString("c").toLowerCase(Locale.ROOT));
                    // só gasta tempo lendo o arquivo se o tamanho não bastar para saber que é outro
                    if (f != null && f.getLong("tam") == o.getLong("tam")) o.put("sha", sha(null, null, noHd(h, o), p, "Comparando " + o.getString("c")));
                }
            }
        }
        for (JSONObject o : l) {
            JSONObject f = nuvem.get(o.getString("c").toLowerCase(Locale.ROOT));
            boolean igual = f != null && f.getString("sha").equals(o.optString("sha"));
            // dado de app: cada app já junta o que é novo; o do HD só serve se a nuvem não tiver um mais recente
            igual |= f != null && !f.optBoolean("perdido") && o.optBoolean("app") && f.getLong("mudou") >= o.getLong("mudou");
            o.put("estado", o.optBoolean("velho") ? "antiga" : f == null || igual && f.optBoolean("perdido") ? "falta" : igual ? "igual" : "diferente");
            String k = Util.shaHex(o.getString("c") + "\n" + o.optString("arq")).substring(0, 24);
            r.put(o.getString("c").toLowerCase(Locale.ROOT) + "\n" + k, o.put("k", k));
        }
        return r;
    }

    private static void anda(File d, String antes, List<JSONObject> l) {
        File[] x = d.listFiles();
        if (x == null) return;
        java.util.Arrays.sort(x);
        for (File f : x) {
            if (Files.isSymbolicLink(f.toPath())) continue;
            if (f.isDirectory()) anda(f, antes + f.getName() + "/", l);
            else l.add(new JSONObject().put("c", antes + f.getName()).put("tam", f.length()).put("mudou", f.lastModified()));
        }
    }

    /** Sobe os itens escolhidos (k de compara()). Pasta que não existir na nuvem é criada. */
    public synchronized String restaura(File disco, Set<String> quais, Passo p, java.util.function.LongConsumer total) throws IOException {
        Hd h = abre(disco);
        List<JSONObject> l = new ArrayList<>();
        long t = 0;
        for (JSONObject o : itens(h, p).values()) if (quais.contains(o.getString("k")) && !o.getString("estado").equals("igual")) {
            l.add(o);
            t += o.getLong("tam");
        }
        total.accept(t);
        Map<String, String> pastas = new HashMap<>();
        pastas.put("", "");
        int feitos = 0;
        List<String> falhas = new ArrayList<>();
        for (JSONObject o : l) {
            String cam = o.getString("c"), nome = cam.substring(cam.lastIndexOf('/') + 1);
            File f = noHd(h, o);
            try {
                String[] partes = cam.split("/");
                boolean app = o.optBoolean("app") && partes.length == 3;
                String sha = o.has("sha") ? o.getString("sha") : sha(null, null, f, null, "");
                InputStream cru = new BufferedInputStream(new FileInputStream(f), 1 << 17);
                long tam = o.getLong("tam");
                String pai = app ? "" : pasta(pastas, cam.contains("/") ? cam.substring(0, cam.lastIndexOf('/')) : "");
                if (!app && c.tiraDaLixeira(pai, Util.nomeSeguro(nome), sha)) p.andou(tam, "");
                else try (InputStream in = contado(h.cifrado ? c.decifra(o.getString("arq"), tam, cru) : cru, p, "Subindo " + nome)) {
                    if (app) {
                        // dado de app volta para o próprio app, que o junta com o que tem
                        c.gravaDoApp(partes[1], nome, in, tam);
                    } else c.restaura(pai, Util.nomeSeguro(nome), o.getLong("mudou"), sha, in, tam, null);
                }
                feitos++;
            } catch (Parou e) {
                throw e;
            } catch (IOException | RuntimeException e) {
                if (!h.raiz.isDirectory()) throw new Cliente.Aviso("O HD foi desligado no meio. O que já subiu continua na nuvem.");
                falhas.add(nome + ": " + e.getMessage());
            }
        }
        String r = feitos + (feitos == 1 ? " arquivo voltou para a nuvem." : " arquivos voltaram para a nuvem.");
        return falhas.isEmpty() ? r : r + " " + falhas.size() + (falhas.size() == 1 ? " não voltou: " : " não voltaram: ") + String.join("; ", falhas.subList(0, Math.min(5, falhas.size()))) + ".";
    }

    private String pasta(Map<String, String> feitas, String cam) throws IOException {
        String id = feitas.get(cam);
        if (id != null) return id;
        int b = cam.lastIndexOf('/');
        feitas.put(cam, id = c.criaPasta(pasta(feitas, b < 0 ? "" : cam.substring(0, b)), cam.substring(b + 1)));
        return id;
    }

    private static InputStream contado(InputStream in, Passo p, String oque) {
        return new java.io.FilterInputStream(in) {
            @Override public int read(byte[] b, int i, int n) throws IOException {
                int l = in.read(b, i, n);
                if (l > 0 && !p.andou(l, oque)) throw new Parou();
                return l;
            }
        };
    }
}
