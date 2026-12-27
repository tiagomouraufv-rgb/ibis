package com.tiago.drcloud.nucleo;

import static org.junit.Assert.*;

import com.tiago.drcloud.json.JSONArray;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import org.junit.After;
import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import javax.net.ssl.SSLSocket;

/** Dois servidores e vários aparelhos de verdade, na mesma máquina, com a rede e a cifra reais. */
public class NuvemTest {
    static final String MESTRA = "exemplo-de-mestra", PAR = "exemplo-par";
    @Rule public TemporaryFolder t = new TemporaryFolder();
    private final List<AutoCloseable> fim = new ArrayList<>();
    private int farol;

    @Before public void porta() throws IOException {
        try (java.net.DatagramSocket s = new java.net.DatagramSocket()) {
            farol = s.getLocalPort();
        }
    }

    @After public void fecha() throws Exception {
        for (AutoCloseable c : fim) c.close();
    }

    static class Avisos implements Cliente.Dono, Servico.Dono {
        final List<String> l = Collections.synchronizedList(new ArrayList<>());

        @Override public void avisa(String a, String b) {
            l.add(a + ": " + b);
        }

        @Override public void mudou() { }

        boolean tem(String s) {
            return l.toString().contains(s);
        }
    }

    static final class Srv {
        Servico s;
        File pasta;
        Identidade id;
        Avisos avisos = new Avisos();
    }

    static final class Apa {
        Cliente c;
        File pasta;
        Identidade id;
        Avisos avisos = new Avisos();
    }

    /** Selo de teste: um XOR, só para garantir que tudo passa por ele. */
    static final Cliente.Selo SELO = new Cliente.Selo() {
        @Override public byte[] fecha(byte[] b) {
            byte[] r = b.clone();
            for (int i = 0; i < r.length; i++) r[i] ^= 0x5a;
            return r;
        }

        @Override public byte[] abre(byte[] b) {
            return fecha(b);
        }
    };

    Srv servidor(String nome) throws Exception {
        Srv s = new Srv();
        s.pasta = t.newFolder();
        s.id = Identidade.nova();
        liga(s, nome, 0);
        return s;
    }

    void liga(Srv s, String nome, int porta) throws Exception {
        s.s = new Servico(s.pasta, s.id, nome, porta, farol, s.avisos);
        fim.add(s.s);
    }

    Apa aparelho(String nome) throws Exception {
        Apa a = new Apa();
        a.pasta = t.newFolder();
        a.id = Identidade.nova();
        a.c = new Cliente(a.pasta, a.id, SELO, nome, "Teste", farol, a.avisos);
        return a;
    }

    static String codigo(Srv s) {
        return "drcloud:c?" + Util.letras(s.s.abreJanela().segredo) + "&127.0.0.1:" + s.s.porta();
    }

    static String codigo(Convite c, Srv s) {
        return "drcloud:c?" + Util.letras(c.segredo) + "&127.0.0.1:" + s.s.porta();
    }

    static byte[] bytes(int n) {
        byte[] b = new byte[n];
        new java.util.Random(n).nextBytes(b);
        return b;
    }

    static byte[] le(Cliente c, String id, long de, long ate) throws IOException {
        try (InputStream in = c.abre(id, null, de, ate)) {
            return Util.tudo(in, 100 << 20);
        }
    }

    static void recusa(String trecho, Coisa c) throws Exception {
        try {
            c.faz();
        } catch (IOException e) {
            assertTrue(e.getMessage(), e.getMessage().contains(trecho));
            return;
        }
        fail("devia recusar: " + trecho);
    }

    interface Coisa {
        void faz() throws Exception;
    }

    Srv s1, s2;
    Apa cel, tab;

    /** Celular cria a nuvem com dois servidores e adiciona o tablet com a senha de pareamento. */
    String monta() throws Exception {
        s1 = servidor("Fold 4");
        s2 = servidor("Note 10");
        cel = aparelho("Celular");
        String rec = cel.c.cria(MESTRA, PAR);
        cel.c.incluiServidor(codigo(s1), "");
        cel.c.incluiServidor(codigo(s2), "");
        tab = aparelho("Tablet");
        tab.c.entra(codigo(cel.c.convida(), s1), PAR);
        return rec;
    }

    @Test public void usoCompleto() throws Exception {
        monta();
        assertEquals(2, tab.c.sincroniza());
        // aceito no Fold 4, vale no Note 10 sem fazer mais nada
        assertTrue(s2.s.elenco().ativo(tab.id.digital));
        assertTrue(s1.avisos.tem("Tablet foi adicionado"));
        assertTrue(s2.avisos.tem("Tablet foi adicionado"));
        cel.c.sincroniza();
        assertTrue(cel.avisos.tem("Tablet foi adicionado"));
        assertEquals(1, cel.c.alertas().size());
        cel.c.leu(cel.c.alertas().get(0).getString("id"));
        assertEquals(0, cel.c.alertas().size());
        assertEquals("quem entrou não recebe alerta dele mesmo", 0, tab.c.alertas().size());

        String curso = cel.c.criaPasta("", "Curso"), aula = cel.c.criaPasta(curso, "Eletromagnetismo");
        for (int n : new int[]{0, 1, Cifra.BLOCO - 1, Cifra.BLOCO, Cifra.BLOCO + 1, 64 * Cifra.BLOCO, 64 * Cifra.BLOCO + 1, 9_000_000}) {
            byte[] b = bytes(n);
            String id = cel.c.envia(new ByteArrayInputStream(b), "Aula ção " + n + ".mp4", aula, n, null);
            tab.c.sincroniza();
            JSONObject f = tab.c.ve(id);
            assertEquals(n, f.getLong("tam"));
            assertEquals("Aula ção " + n + ".mp4", f.getString("nome"));
            assertArrayEquals(b, le(tab.c, id, 0, n));
            // pular para o meio, como em um vídeo
            for (int[] r : new int[][]{{n / 3, n / 2}, {Math.max(0, n - 10), n}, {n / 2, n / 2}, {Math.min(n, Cifra.BLOCO), n}})
                assertArrayEquals(Arrays.copyOfRange(b, r[0], Math.max(r[0], r[1])), le(tab.c, id, r[0], Math.max(r[0], r[1])));
        }
        assertEquals(8, tab.c.lista(aula, false, "").size());
        assertEquals("[Curso, Eletromagnetismo]", tab.c.caminho(aula).stream().map(o -> o.getString("nome")).collect(Collectors.toList()).toString());
        assertEquals(8, tab.c.lista("", false, "CAO").size());

        // registro da semana: os dois aparecem, sem nome de arquivo
        JSONObject reg = cel.c.registro();
        assertEquals(2, reg.getJSONArray("servidores").length());
        JSONObject sem = reg.getJSONObject("semanas").getJSONObject(reg.getJSONObject("semanas").keys().next());
        assertTrue(sem.getJSONObject(cel.id.digital).getLong("enviou") > 9_000_000);
        assertTrue(sem.getJSONObject(tab.id.digital).getLong("recebeu") > 9_000_000);
        assertFalse(reg.toString().contains("Aula"));
    }

    @Test public void servidorNaoLeNada() throws Exception {
        String rec = monta();
        String pasta = cel.c.criaPasta("", "PASTASECRETA");
        String id = cel.c.envia(new ByteArrayInputStream("CONTEUDOSECRETO".getBytes()), "NOMESECRETO.txt", pasta, 15, null);
        cel.c.guarda(id, null);
        byte[] k = new JSONObject(new String(SELO.abre(Files.readAllBytes(new File(cel.pasta, "cofre.bin").toPath())), StandardCharsets.UTF_8)).getString("chave").getBytes();
        for (File d : new File[]{s1.pasta, s2.pasta, cel.pasta}) try (Stream<Path> l = Files.walk(d.toPath())) {
            for (Path p : l.filter(Files::isRegularFile).collect(Collectors.toList())) {
                String s = new String(Files.readAllBytes(p), StandardCharsets.ISO_8859_1);
                for (String x : new String[]{"SECRET", MESTRA, PAR, rec.replace("-", ""), rec, new String(k)}) assertFalse(p + " mostra " + x, s.contains(x));
            }
        }
    }

    @Test public void arquivoAdulteradoNoServidorEPercebido() throws Exception {
        monta();
        int n = 5 * Cifra.BLOCO + 100;
        String id = cel.c.envia(new ByteArrayInputStream(bytes(n)), "medidas.csv", "", n, null);
        Srv s = s1.s.deposito().blobs().isEmpty() ? s2 : s1;
        String b = s.s.deposito().blobs().keySet().iterator().next();
        File f = new File(s.pasta, "arquivos/" + b.substring(0, 2) + "/" + b);
        byte[] bom = Files.readAllBytes(f.toPath());
        // um bit trocado
        try (RandomAccessFile o = new RandomAccessFile(f, "rw")) {
            o.seek(2L * Cifra.CHEIO + 500);
            o.write(bom[2 * Cifra.CHEIO + 500] ^ 1);
        }
        assertEquals(Cifra.BLOCO, le(cel.c, id, 0, Cifra.BLOCO).length);
        recusa("alterado", () -> le(cel.c, id, 0, n));
        // dois blocos trocados de lugar
        byte[] x = bom.clone();
        System.arraycopy(bom, 0, x, Cifra.CHEIO, Cifra.CHEIO);
        System.arraycopy(bom, Cifra.CHEIO, x, 0, Cifra.CHEIO);
        Files.write(f.toPath(), x);
        recusa("alterado", () -> le(cel.c, id, 0, n));
        recusa("alterado", () -> cel.c.guarda(id, null));
        Files.write(f.toPath(), bom);
        assertArrayEquals(bytes(n), le(cel.c, id, 0, n));
    }

    @Test public void senhaErradaCincoVezesCancela() throws Exception {
        monta();
        Convite v = cel.c.convida();
        Apa x = aparelho("Intruso");
        String c = codigo(v, s1);
        recusa("Restam 4", () -> x.c.entra(c, "errada-1"));
        recusa("Restam 3", () -> x.c.entra(c, "errada-2"));
        recusa("Restam 2", () -> x.c.entra(c, "errada-3"));
        recusa("Resta 1", () -> x.c.entra(c, "errada-4"));
        recusa("cancelado", () -> x.c.entra(c, "errada-5"));
        recusa("não vale mais", () -> x.c.entra(c, PAR));
        assertFalse(s1.s.elenco().ativo(x.id.digital));
        assertTrue(s1.avisos.tem("Erraram a senha"));
        tab.c.sincroniza();
        assertTrue(tab.avisos.tem("Erraram a senha"));
        // sem código não há o que tentar, mesmo com a senha certa
        recusa("não vale mais", () -> x.c.entra("drcloud:c?AAAABBBBCCCCDDDD&127.0.0.1:" + s1.s.porta(), PAR));
        // a senha mestra também adiciona, e o código só serve uma vez
        Convite v2 = cel.c.convida();
        x.c.entra(codigo(v2, s2), MESTRA);
        Apa y = aparelho("Outro");
        recusa("não vale mais", () -> y.c.entra(codigo(v2, s2), PAR));
    }

    @Test public void desligarValeEmTodosELimpaOAparelho() throws Exception {
        monta();
        String id = cel.c.envia(new ByteArrayInputStream(bytes(300000)), "a.bin", "", 300000, null);
        tab.c.sincroniza();
        tab.c.guarda(id, null);
        cel.c.sincroniza();
        cel.c.esqueceMestra();
        recusa("Digite a senha mestra", () -> cel.c.desliga(tab.id.digital, ""));
        recusa("Senha mestra errada", () -> cel.c.desliga(tab.id.digital, PAR));
        // o Note 10 está fora do ar na hora do desligamento
        int p2 = s2.s.porta();
        s2.s.close();
        cel.c.desliga(tab.id.digital, MESTRA);
        assertFalse(s1.s.elenco().ativo(tab.id.digital));
        liga(s2, "Note 10", p2);
        assertTrue("ainda não soube", s2.s.elenco().ativo(tab.id.digital));
        s2.s.fala(); // conversa entre servidores, sem nenhum aparelho por perto
        assertFalse(s2.s.elenco().ativo(tab.id.digital));

        for (Srv s : new Srv[]{s1, s2}) {
            Ligacao l = new Ligacao(tab.id, "127.0.0.1:" + s.s.porta(), s.id.digital);
            for (String c : new String[]{"/estado", "/fichas", "/arquivos", "/registro"}) recusa("desligado", () -> l.pega(c));
            String b = "0123456789abcdef0123456789abcdef";
            recusa("desligado", () -> l.trecho(b, 0, 10));
            recusa("desligado", () -> l.pedaco(b, 0, new byte[4], 4, Util.shaHex(new byte[4])));
        }
        tab.c.sincroniza();
        assertFalse(tab.c.naNuvem());
        assertTrue(tab.c.expulso().contains("desligado"));
        assertEquals(0, new File(tab.pasta, "guardados").list().length);
        assertFalse(new File(tab.pasta, "cofre.bin").exists());
        // com a mesma identidade não volta, nem com código e senha certos
        recusa("Não foi possível", () -> tab.c.entra(codigo(cel.c.convida(), s1), PAR));
    }

    @Test public void listaDeAparelhosNaoAceitaFalsificacao() throws Exception {
        monta();
        Identidade ladrao = Identidade.nova();
        Elenco e = s1.s.elenco();
        JSONObject corpo = new JSONObject().put("tipo", "aparelho").put("nuvem", e.nuvem).put("t", System.currentTimeMillis()).put("cert", Util.b64(ladrao.certificado.getEncoded())).put("nome", "x");
        // assinado por ele mesmo, por um aparelho comum dizendo ser a mestra, e por um servidor sem convite
        assertFalse(e.junta(Elenco.assina(corpo, ladrao.chave, ladrao.digital)));
        assertFalse(e.junta(Elenco.assina(corpo, tab.id.chave, "mestra")));
        assertFalse(e.junta(Elenco.assina(corpo, tab.id.chave, tab.id.digital)));
        assertFalse(e.junta(Elenco.assina(corpo, s2.id.chave, s2.id.digital)));
        // servidor reaproveitando o convite de outro aparelho
        for (JSONObject o : e.eventos()) {
            JSONObject c = new JSONObject(o.getString("c"));
            if (c.has("convite")) assertFalse(e.junta(Elenco.assina(new JSONObject(corpo.toString()).put("convite", c.getJSONObject("convite")), s2.id.chave, s2.id.digital)));
        }
        // aparelho comum tentando desligar outro ou mudar ajuste sem a senha mestra
        assertFalse(e.junta(Elenco.assina(new JSONObject().put("tipo", "desliga").put("nuvem", e.nuvem).put("t", 1).put("alvo", cel.id.digital), tab.id.chave, tab.id.digital)));
        assertFalse(e.junta(Elenco.assina(new JSONObject().put("tipo", "desliga").put("nuvem", e.nuvem).put("t", 1).put("alvo", s1.id.digital), s2.id.chave, s2.id.digital)));
        // texto mudado depois de assinado
        for (JSONObject o : e.eventos()) assertFalse(e.junta(new JSONObject(o.toString()).put("c", o.getString("c").replace("Tablet", "Tablex").replace("Celular", "Celulax").replace("Fold", "Folx").replace("Note", "Nota") + " ")));
        assertEquals(2, e.membros().stream().filter(m -> !m.servidor).count());
        // e pela rede, desconhecido não lê nem a lista
        Ligacao l = new Ligacao(ladrao, "127.0.0.1:" + s1.s.porta(), s1.id.digital);
        for (String c : new String[]{"/estado", "/fichas", "/arquivos", "/registro"}) recusa("não é desta nuvem", () -> l.pega(c));
        recusa("não é desta nuvem", () -> l.manda("/eventos", new JSONObject().put("tenho", new JSONArray())));
        recusa("não vale mais", () -> l.manda("/apresenta", new JSONObject().put("id", "x").put("prova", "x")));
        recusa("código novo", () -> l.manda("/adota", new JSONObject().put("eventos", e.eventos())));
        // aparelho da nuvem, mas sem a mestra, não apaga arquivos de vez
        Ligacao lt = new Ligacao(tab.id, "127.0.0.1:" + s1.s.porta(), s1.id.digital);
        JSONObject ordem = new JSONObject().put("tipo", "apagar").put("nuvem", e.nuvem).put("t", 1).put("arquivos", new JSONArray());
        recusa("senha mestra", () -> lt.manda("/apagar", new JSONObject().put("ordem", Elenco.assina(ordem, tab.id.chave, "mestra"))));
    }

    /** Um intruso na rede repassa tudo entre o aparelho novo e o servidor, com o certificado dele no meio. */
    @Test public void intrusoNoMeioNaoConsegueEntrar() throws Exception {
        monta();
        Identidade meio = Identidade.nova();
        Ligacao real = new Ligacao(meio, "127.0.0.1:" + s1.s.porta(), null);
        List<String> viu = Collections.synchronizedList(new ArrayList<>());
        Http h = new Http(Tls.servidor(meio), 0, p -> {
            JSONObject j = p.metodo.equals("POST") ? p.json() : null;
            viu.add(String.valueOf(j));
            try {
                return Http.Resposta.json(200, j == null ? real.pega(p.caminho) : real.manda(p.caminho, j));
            } catch (Ligacao.Recusado r) {
                return Http.Resposta.json(r.codigo, r.resposta);
            }
        });
        fim.add(h::fecha);
        Convite v = cel.c.convida();
        Apa novo = aparelho("Novo");
        recusa("Senha errada", () -> novo.c.entra("drcloud:c?" + Util.letras(v.segredo) + "&127.0.0.1:" + h.numero(), PAR));
        assertFalse(s1.s.elenco().ativo(meio.digital));
        assertFalse(viu.toString().contains(Util.letras(v.segredo)));
        assertFalse(viu.toString().contains(PAR));
        // o mesmo golpe na hora de incluir um servidor
        Srv s3 = servidor("Terceiro");
        Ligacao real3 = new Ligacao(meio, "127.0.0.1:" + s3.s.porta(), null);
        Http h3 = new Http(Tls.servidor(meio), 0, p -> {
            try {
                return Http.Resposta.json(200, p.metodo.equals("POST") ? real3.manda(p.caminho, p.json()) : real3.pega(p.caminho));
            } catch (Ligacao.Recusado r) {
                return Http.Resposta.json(r.codigo, r.resposta);
            }
        });
        fim.add(h3::fecha);
        recusa("não confere", () -> cel.c.incluiServidor("drcloud:c?" + Util.letras(s3.s.abreJanela().segredo) + "&127.0.0.1:" + h3.numero(), MESTRA));
        assertNull(s3.s.elenco());
        // servidor falso no endereço conhecido: o aparelho nem conversa
        assertNull(Ligacao.acha(cel.id, s1.id.digital, new JSONObject().put("ips", Collections.singletonList("127.0.0.1")).put("p", h.numero()), 9));
    }

    @Test public void soTls13ComCertificado() throws Exception {
        monta();
        InetAddress aqui = InetAddress.getByName("127.0.0.1");
        for (String versao : new String[]{"TLSv1.2", "TLSv1.3"}) {
            javax.net.ssl.SSLContext c = javax.net.ssl.SSLContext.getInstance("TLS");
            // 1.2 com certificado, 1.3 sem certificado: nenhum dos dois pode funcionar
            c.init(null, new javax.net.ssl.TrustManager[]{new javax.net.ssl.X509TrustManager() {
                @Override public void checkClientTrusted(java.security.cert.X509Certificate[] x, String a) { }
                @Override public void checkServerTrusted(java.security.cert.X509Certificate[] x, String a) { }
                @Override public java.security.cert.X509Certificate[] getAcceptedIssuers() { return new java.security.cert.X509Certificate[0]; }
            }}, null);
            try (SSLSocket s = (SSLSocket) c.getSocketFactory().createSocket(aqui, s1.s.porta())) {
                s.setEnabledProtocols(new String[]{versao});
                s.setSoTimeout(4000);
                s.getOutputStream().write("GET /estado HTTP/1.1\r\n\r\n".getBytes());
                assertTrue(versao, s.getInputStream().read() < 0);
            } catch (IOException esperado) { }
        }
        try (Socket s = new Socket(aqui, s1.s.porta())) {
            s.setSoTimeout(4000);
            s.getOutputStream().write("GET /estado HTTP/1.1\r\n\r\n".getBytes());
            byte[] b = new byte[200];
            int n = Math.max(0, s.getInputStream().read(b));
            assertFalse(new String(b, 0, n, StandardCharsets.ISO_8859_1).contains("HTTP"));
        } catch (IOException esperado) { }
    }

    @Test public void chaveDeRecuperacao() throws Exception {
        String rec = monta();
        String id = cel.c.envia(new ByteArrayInputStream(bytes(200000)), "tese.pdf", "", 200000, null);
        // perdeu tudo: aparelho novo, código na tela do servidor e a chave de papel
        Apa novo = aparelho("Celular novo");
        recusa("alguma letra", () -> novo.c.recupera(codigo(s1), rec.substring(0, rec.length() - 1) + (rec.endsWith("A") ? "B" : "A"), "outra-mestra-boa", "outra-par"));
        recusa("não é a desta nuvem", () -> novo.c.recupera(codigo(s1), aparelho("z").c.cria(MESTRA, PAR), "outra-mestra-boa", "outra-par"));
        String rec2 = novo.c.recupera(codigo(s1), rec.toLowerCase(), "outra-mestra-boa", "outra-par");
        assertEquals(2, novo.c.sincroniza());
        assertArrayEquals(bytes(200000), le(novo.c, id, 0, 200000));
        novo.c.desliga(cel.id.digital, "outra-mestra-boa");
        assertFalse(s1.s.elenco().ativo(cel.id.digital));
        // a chave e as senhas antigas deixam de valer
        Apa outro = aparelho("Outro");
        recusa("trocada depois", () -> outro.c.recupera(codigo(s1), rec, "mais-uma-mestra", "mais-uma"));
        recusa("Senha errada", () -> outro.c.entra(codigo(novo.c.convida(), s1), PAR));
        outro.c.entra(codigo(novo.c.convida(), s1), "outra-par");
        assertNotEquals(rec, rec2);
    }

    @Test public void trocaDeSenhas() throws Exception {
        monta();
        cel.c.esqueceMestra();
        recusa("errada", () -> cel.c.trocaPareamento(PAR, "novo-par"));
        cel.c.trocaPareamento(MESTRA, "novo-par");
        recusa("diferentes", () -> cel.c.trocaPareamento("", MESTRA));
        tab.c.sincroniza(); // o convite pode sair de qualquer aparelho
        Apa x = aparelho("X");
        recusa("Senha errada", () -> x.c.entra(codigo(tab.c.convida(), s1), PAR));
        x.c.entra(codigo(tab.c.convida(), s1), "novo-par");
        cel.c.sincroniza();
        cel.c.trocaSenhas(MESTRA, "mestra-numero-2", "par-numero-2");
        tab.c.sincroniza();
        recusa("errada", () -> tab.c.mestra(MESTRA));
        assertNotNull(tab.c.mestra("mestra-numero-2"));
        recusa("pelo menos 10", () -> cel.c.trocaSenhas("mestra-numero-2", "curta", "par-numero-2"));
    }

    @Test public void versoesLixeiraEReligar() throws Exception {
        monta();
        String id = cel.c.envia(new ByteArrayInputStream("um".getBytes()), "nota.txt", "", 2, null);
        assertEquals(id, cel.c.envia(new ByteArrayInputStream("dois".getBytes()), "NOTA.txt", "", 4, null));
        tab.c.sincroniza();
        assertEquals("dois", new String(le(tab.c, id, 0, 4)));
        String velha = tab.c.ve(id).getJSONArray("velhas").getJSONObject(0).getString("arq");
        try (InputStream in = tab.c.abre(id, velha, 0, 2)) {
            assertEquals("um", new String(Util.tudo(in, 10)));
        }
        String p = tab.c.criaPasta("", "P");
        tab.c.muda(id, "Nota nova.txt", p);
        tab.c.lixeira(p, true);
        cel.c.sincroniza();
        assertEquals(0, cel.c.lista("", false, "").size());
        assertEquals("dentro de pasta apagada não aparece na busca", 0, cel.c.lista("", false, "nota").size());
        cel.c.lixeira(p, false);
        assertEquals(1, cel.c.lista(p, false, "").size());
        cel.c.lixeira(id, true);
        cel.c.esqueceMestra();
        recusa("Digite", () -> cel.c.esvazia(""));
        assertEquals(2, s1.s.deposito().blobs().size() + s2.s.deposito().blobs().size());
        assertEquals(1, cel.c.esvazia(MESTRA));
        assertEquals(0, s1.s.deposito().blobs().size() + s2.s.deposito().blobs().size());

        // tudo continua lá depois de fechar e abrir o servidor e o app
        String id2 = cel.c.envia(new ByteArrayInputStream(bytes(70000)), "fica.bin", "", 70000, null);
        int porta1 = s1.s.porta(), porta2 = s2.s.porta();
        s1.s.close();
        s2.s.close();
        assertEquals(0, tab.c.sincroniza());
        Cliente de_novo = new Cliente(cel.pasta, cel.id, SELO, "Celular", "Teste", farol, cel.avisos);
        assertFalse(de_novo.ve(id2).optBoolean("abre"));
        assertEquals("mostra onde está mesmo com tudo desligado", 1, de_novo.ve(id2).getJSONArray("em").length());
        String offline = de_novo.criaPasta("", "Feita sem rede");
        liga(s1, "Fold 4", porta1);
        liga(s2, "Note 10", porta2);
        assertEquals(2, de_novo.sincroniza());
        tab.c.sincroniza();
        assertEquals("Feita sem rede", tab.c.ve(offline).getString("nome"));
        assertArrayEquals(bytes(70000), le(tab.c, id2, 0, 70000));
        de_novo.guarda(id2, null);
        s1.s.close();
        s2.s.close();
        assertArrayEquals("sem servidor nenhum", bytes(70000), le(de_novo, id2, 0, 70000));
        recusa("desligado ou fora da rede", () -> le(tab.c, id2, 0, 70000));
    }

    @Test public void envioContinuaQuandoOServidorCai() throws Exception {
        monta();
        int porta1 = s1.s.porta(), porta2 = s2.s.porta(), n = 20_000_000;
        byte[] b = bytes(n);
        Thread[] quem = new Thread[1];
        String id = cel.c.envia(new ByteArrayInputStream(b), "grande.mp4", "", n, feito -> {
            if (quem[0] == null) {
                s1.s.close();
                s2.s.close();
                (quem[0] = new Thread(() -> {
                    try {
                        Thread.sleep(1500);
                        liga(s1, "Fold 4", porta1);
                        liga(s2, "Note 10", porta2);
                    } catch (Exception e) {
                        throw new IllegalStateException(e);
                    }
                })).start();
            }
            return true;
        });
        tab.c.sincroniza();
        assertArrayEquals(b, le(tab.c, id, 0, n));
        recusa("cancelado", () -> cel.c.envia(new ByteArrayInputStream(b), "c.bin", "", n, x -> false));
        recusa("não foi lido até o fim", () -> cel.c.envia(new ByteArrayInputStream(b), "d.bin", "", n + 1, null));
        tab.c.sincroniza();
        assertEquals(1, tab.c.lista("", false, "").size());
    }

    @Test public void desligaSozinhoQuemFicaParado() throws Exception {
        monta();
        long daqui40 = System.currentTimeMillis() + 40 * 86400000L;
        s1.s.fala();
        s1.s.desligaParados(daqui40);
        assertTrue("vem desativado", s1.s.elenco().ativo(tab.id.digital));
        cel.c.ajusta("parado", "30", MESTRA);
        s1.s.desligaParados(System.currentTimeMillis());
        assertTrue(s1.s.elenco().ativo(tab.id.digital));
        s1.s.desligaParados(daqui40);
        assertTrue("sem falar com o outro servidor há mais de um dia, não arrisca", s1.s.elenco().ativo(tab.id.digital));
        long limite = System.currentTimeMillis() + 30 * 86400000L + 3600000L;
        s2.s.close();
        // só um servidor na lista ativa: pode decidir
        cel.c.desliga(s2.id.digital, MESTRA);
        s1.s.desligaParados(limite);
        assertFalse(s1.s.elenco().ativo(tab.id.digital));
    }

    @Test public void jsonEstranhoNaoDerruba() {
        for (String s : new String[]{"", "{", "[1,", "{\"a\":}", "{\"a\" 1}", "{} x", "\"\\u12\"", "{\"a\":1e}", "nul", new String(new char[90]).replace('\0', '[')})
            try {
                new JSONObject(s);
                fail(s);
            } catch (JSONException certo) { }
        JSONObject o = new JSONObject().put("ção \"\\\n\u2028", "x\t\u0001😀").put("n", -5L).put("l", Arrays.asList("a", true)).put("d", 0.5);
        assertEquals(o.toString(), new JSONObject(o.toString()).toString());
        assertEquals("letras", "AZ29", Util.letras(Util.deLetras("az29az29az29az29", 10)).substring(0, 4));
        assertNull(Convite.le("ABCD"));
        assertEquals("2026-12-21", Cliente.semana("2026-12-26"));
        assertEquals("2026-12-21", Cliente.semana("2026-12-27"));
        assertEquals("2026-12-28", Cliente.semana("2026-12-28"));
    }

    @Test public void umErroDeSenhaGastaUmaTentativaSo() throws Exception {
        monta();
        Apa novo = aparelho("Novo");
        // o mesmo servidor em dois endereços, como acontece com Wi-Fi e Tailscale
        String c = codigo(cel.c.convida(), s1) + ",127.0.0.2:" + s1.s.porta() + ",127.0.0.1:" + s2.s.porta();
        recusa("Restam 4", () -> novo.c.entra(c, "errada"));
        recusa("Restam 3", () -> novo.c.entra(c, "errada"));
        novo.c.entra(c, PAR);
        assertTrue(novo.c.naNuvem());
    }

    // ---------- 0.2 ----------

    /** Espera até 15 s: a cópia entre servidores acontece por trás. */
    void espera(String oque, java.util.concurrent.Callable<Boolean> c) throws Exception {
        for (int i = 0; i < 75; i++) {
            if (c.call()) return;
            Thread.sleep(200);
        }
        fail(oque);
    }

    String manda(Cliente c, String pasta, String nome, String texto) throws IOException {
        byte[] b = texto.getBytes(StandardCharsets.UTF_8);
        return c.envia(new ByteArrayInputStream(b), nome, pasta, b.length, null);
    }

    static String texto(File f) throws IOException {
        return new String(Files.readAllBytes(f.toPath()), StandardCharsets.UTF_8);
    }

    static String texto(Cliente c, String id) throws IOException {
        return new String(le(c, id, 0, c.ve(id).getLong("tam")), StandardCharsets.UTF_8);
    }

    @Test public void espelhaPorPasta() throws Exception {
        monta();
        String p = cel.c.criaPasta("", "Pesquisa"), sub = cel.c.criaPasta(p, "2026");
        int n = 9_000_000;
        String dentro = cel.c.envia(new ByteArrayInputStream(bytes(n)), "medidas.bin", sub, n, null), fora = manda(cel.c, "", "fora.txt", "só em um");
        cel.c.espelhaPasta(p, true);
        espera("a pasta devia estar nos dois", () -> {
            tab.c.sincroniza();
            return tab.c.ve(dentro).getJSONArray("em").length() == 2;
        });
        assertEquals(1, tab.c.ve(fora).getJSONArray("em").length());
        assertTrue(tab.c.ve(sub).optBoolean("espelhado"));
        assertEquals(0, tab.c.espelho().getLong("faltam"));
        // qualquer um dos dois sozinho basta
        for (Srv s : new Srv[]{s1, s2}) {
            int porta = s.s.porta();
            s.s.close();
            tab.c.sincroniza();
            assertArrayEquals(bytes(n), le(tab.c, dentro, 0, n));
            liga(s, s == s1 ? "Fold 4" : "Note 10", porta);
            tab.c.sincroniza();
        }
        // a nuvem inteira, com a senha mestra
        cel.c.esqueceMestra();
        recusa("Digite", () -> cel.c.ajusta("espelho", "1", ""));
        cel.c.ajusta("espelho", "1", MESTRA);
        espera("tudo devia estar nos dois", () -> {
            cel.c.sincroniza();
            return cel.c.ve(fora).getJSONArray("em").length() == 2;
        });
        // um servidor não pode fingir ser aparelho: ler sim, escrever não
        Ligacao l = new Ligacao(s1.id, "127.0.0.1:" + s2.s.porta(), s2.id.digital);
        recusa("não", () -> l.manda("/copia", new JSONObject().put("de", s1.id.digital).put("ids", new JSONArray())));
        recusa("Só os aparelhos", () -> l.pedaco("0123456789abcdef0123456789abcdef", 0, new byte[4], 4, Util.shaHex(new byte[4])));
    }

    @Test public void edicaoSobeSozinha() throws Exception {
        monta();
        String id = manda(cel.c, "", "artigo.tex", "versão 1");
        Edicao e = new Edicao(cel.pasta, cel.c);
        File a = e.comeca(id, new ByteArrayInputStream("versão 1".getBytes(StandardCharsets.UTF_8)), cel.c.ve(id));
        assertEquals("artigo.tex", a.getName());
        assertEquals("abrir de novo dá o mesmo arquivo", a, e.comeca(id, new ByteArrayInputStream(new byte[0]), cel.c.ve(id)));
        // salva como os editores fazem: grava ao lado e troca
        File lado = new File(a.getParentFile(), "~tmp");
        Files.write(lado.toPath(), "versão 2".getBytes(StandardCharsets.UTF_8));
        Files.move(lado.toPath(), a.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        espera("a versão 2 devia subir", () -> {
            tab.c.sincroniza();
            return texto(tab.c, id).equals("versão 2");
        });
        assertEquals(1, tab.c.ve(id).getJSONArray("velhas").length());
        // sem servidor: fica esperando, e sobe quando o app abre de novo
        int p1 = s1.s.porta(), p2 = s2.s.porta();
        s1.s.close();
        s2.s.close();
        cel.c.sincroniza();
        Files.write(a.toPath(), "versão 3, sem rede".getBytes(StandardCharsets.UTF_8));
        String k = e.lista().get(0).getString("k");
        recusa("ainda não subiu", () -> e.termina(k, false));
        assertTrue(a.isFile());
        assertTrue(e.lista().get(0).optBoolean("falta"));
        e.fecha(); // o app foi fechado: daqui em diante quem vigia é a outra
        liga(s1, "Fold 4", p1);
        liga(s2, "Note 10", p2);
        cel.c.sincroniza();
        Edicao outra = new Edicao(cel.pasta, cel.c);
        espera("a versão 3 devia subir", () -> {
            tab.c.sincroniza();
            return texto(tab.c, id).equals("versão 3, sem rede");
        });
        // o tablet mudou o mesmo arquivo no meio: ninguém perde nada
        manda(tab.c, "", "artigo.tex", "do tablet");
        Files.write(a.toPath(), "do celular!!".getBytes(StandardCharsets.UTF_8));
        espera("as duas versões devem existir", () -> {
            tab.c.sincroniza();
            return tab.c.lista("", false, "").size() == 2;
        });
        assertEquals("do tablet", texto(tab.c, id));
        JSONObject nova = tab.c.lista("", false, "editado no Celular").get(0);
        assertEquals("do celular!!", texto(tab.c, nova.getString("id")));
        assertTrue(nova.getString("nome").endsWith(").tex"));
        espera("terminou de anotar", () -> !outra.lista().get(0).optBoolean("falta"));
        outra.termina(k, false);
        assertFalse(a.getParentFile().exists());
        assertTrue(outra.vazia());
        // versões antigas só saem com a senha mestra
        cel.c.sincroniza();
        cel.c.esqueceMestra();
        recusa("Digite", () -> cel.c.apagaVelhas(id, ""));
        cel.c.apagaVelhas(id, MESTRA);
        tab.c.sincroniza();
        assertNull(tab.c.ve(id).optJSONArray("velhas"));
        espera("os servidores deviam ficar só com as duas versões atuais", () -> {
            cel.c.sincroniza();
            return s1.s.deposito().blobs().size() + s2.s.deposito().blobs().size() == 2;
        });
    }

    @Test public void outroAppSalvaSemTerminei() throws Exception {
        monta();
        // o app Arquivos cria o arquivo vazio e só depois escreve nele
        String id = cel.c.envia(new ByteArrayInputStream(new byte[0]), "relatorio.txt", "", 0, null);
        assertEquals("", texto(cel.c, id));
        Edicao e = new Edicao(cel.pasta, cel.c);
        File a = e.comeca(id, new ByteArrayInputStream(new byte[0]), cel.c.ve(id), true);
        e.usa(a, true);
        Files.write(a.toPath(), "metade".getBytes(StandardCharsets.UTF_8));
        Thread.sleep(4500);
        assertEquals("aberto no outro app, não sobe pela metade", "", texto(cel.c, id));
        Files.write(a.toPath(), "metade e o resto".getBytes(StandardCharsets.UTF_8));
        e.usa(a, false);
        assertEquals("metade e o resto", texto(cel.c, id));
        assertTrue("a cópia sai daqui", e.vazia() && !a.exists());
        // sem servidor, fica guardado e sobe depois, sem ninguém tocar em nada
        int p1 = s1.s.porta(), p2 = s2.s.porta();
        File b = e.comeca(id, new ByteArrayInputStream(new byte[0]), cel.c.ve(id), true);
        e.usa(b, true);
        s1.s.close();
        s2.s.close();
        cel.c.sincroniza();
        Files.write(b.toPath(), "sem rede".getBytes(StandardCharsets.UTF_8));
        e.usa(b, false);
        assertTrue(b.isFile());
        liga(s1, "Fold 4", p1);
        liga(s2, "Note 10", p2);
        cel.c.sincroniza();
        espera("devia subir e sair daqui", () -> e.vazia() && texto(cel.c, id).equals("sem rede"));
    }

    @Test public void edicaoSomeQuandoOAparelhoEDesligado() throws Exception {
        monta();
        String id = manda(cel.c, "", "a.txt", "dado");
        tab.c.sincroniza();
        Edicao e = new Edicao(tab.pasta, tab.c);
        File a = e.comeca(id, new ByteArrayInputStream("dado".getBytes()), tab.c.ve(id));
        cel.c.sincroniza();
        cel.c.desliga(tab.id.digital, MESTRA);
        tab.c.sincroniza();
        espera("a cópia aberta devia sumir", () -> !a.exists() && e.vazia());
    }

    static final Copia.Passo VAI = (n, o) -> true;

    static Copia copia(Apa a) throws IOException {
        return new Copia(a.c, a.pasta, f -> new java.io.FileInputStream(f));
    }

    static java.util.Map<String, String> estados(Copia c, File hd) throws IOException {
        java.util.Map<String, String> m = new java.util.TreeMap<>();
        for (JSONObject o : c.compara(hd, VAI).getJSONArray("itens").objetos()) m.put(o.getString("c") + (o.getString("estado").equals("antiga") ? "*" : ""), o.getString("estado"));
        return m;
    }

    static java.util.Set<String> chaves(Copia c, File hd, String estado) throws IOException {
        return c.compara(hd, VAI).getJSONArray("itens").objetos().stream().filter(o -> o.getString("estado").equals(estado)).map(o -> o.getString("k")).collect(Collectors.toSet());
    }

    static JSONObject umHd(Copia c, File hd) throws IOException {
        return c.tela(Collections.singletonMap(hd.getPath(), "HD")).getJSONArray("discos").getJSONObject(0);
    }

    @Test public void backupComum() throws Exception {
        monta();
        String p = cel.c.criaPasta("", "Pesquisa"), a = manda(cel.c, p, "dados.csv", "1;2;3"), b = manda(cel.c, "", "b.txt", "bê"), d = manda(cel.c, "", "c.txt", "cê");
        cel.c.gravaDoApp("Glaux", "leitor-1.json", new ByteArrayInputStream("{}".getBytes()), 2);
        File hd = t.newFolder();
        Copia c = copia(cel);
        assertEquals(4, c.tela(Collections.emptyMap()).getLong("semCopia"));
        c.cadastra(hd, "HD azul", false);
        recusa("já tem", () -> c.cadastra(hd, "x", true));
        assertTrue(c.faz(hd, VAI, x -> { }).startsWith("4 arquivos copiados e conferidos"));
        File r = new File(hd, "Backup Dr Cloud/Arquivos");
        assertEquals("1;2;3", texto(new File(r, "Pesquisa/dados.csv")));
        assertEquals("{}", texto(new File(r, "Apps/Glaux/leitor-1.json")));
        assertTrue(c.faz(hd, VAI, x -> { }).startsWith("Nada novo"));
        assertEquals(0, c.tela(Collections.singletonMap(hd.getPath(), "HD")).getLong("semCopia"));
        assertEquals("HD azul", umHd(c, hd).getString("nome"));

        // um mudou de conteúdo, dois trocaram de nome, um foi para a lixeira
        manda(tab.c, "", "nada", "x");
        cel.c.sincroniza();
        manda(cel.c, p, "dados.csv", "1;2;3;4");
        cel.c.muda(b, "tmp.txt", null);
        cel.c.muda(d, "b.txt", null);
        cel.c.muda(b, "c.txt", null);
        assertEquals("só o novo e o mudado", 2, c.tela(Collections.emptyMap()).getLong("semCopia"));
        assertEquals("4 arquivos copiados e conferidos.", c.faz(hd, VAI, x -> { }));
        assertEquals("1;2;3;4", texto(new File(r, "Pesquisa/dados.csv")));
        assertEquals("cê", texto(new File(r, "b.txt")));
        assertEquals("bê", texto(new File(r, "c.txt")));
        File antigos = new File(hd, "Backup Dr Cloud/Versões anteriores");
        assertEquals("1;2;3", texto(new File(antigos.listFiles()[0], "Pesquisa/dados.csv")));
        assertEquals("nenhuma sobra no HD", 5, new File(hd, "Backup Dr Cloud").list().length + 1);
        cel.c.lixeira(a, true);
        c.faz(hd, VAI, x -> { });
        assertTrue("o que sai da nuvem fica no HD", new File(r, "Pesquisa/dados.csv").isFile());

        // o que há para restaurar
        Files.write(new File(r, "b.txt").toPath(), "mudado no HD em outro PC".getBytes(StandardCharsets.UTF_8));
        java.util.Map<String, String> e = estados(c, hd);
        assertEquals("{Apps/Glaux/leitor-1.json=igual, Pesquisa/dados.csv=falta, b.txt=diferente, c.txt=igual, nada=igual}", e.toString());
        assertEquals("2 arquivos voltaram para a nuvem.", c.restaura(hd, c.compara(hd, VAI).getJSONArray("itens").objetos().stream().map(o -> o.getString("k")).collect(Collectors.toSet()), VAI, x -> { }));
        tab.c.sincroniza();
        String volta = tab.c.lista(p, false, "").get(0).getString("id");
        assertEquals("estava na lixeira: volta o mesmo, e os links para ele continuam valendo", a, volta);
        assertEquals("1;2;3;4", texto(tab.c, volta));
        assertEquals("mudado no HD em outro PC", texto(tab.c, d));
        assertEquals("cê", new String(Util.tudo(tab.c.abre(d, tab.c.ve(d).getJSONArray("velhas").getJSONObject(0).getString("arq"), 0, 3), 10), StandardCharsets.UTF_8));

        // um arquivo estragado no HD aparece na conferência e é copiado de novo
        c.faz(hd, VAI, x -> { });
        File ruim = new File(r, "c.txt");
        long m = ruim.lastModified();
        Files.write(ruim.toPath(), "xx!".getBytes());
        ruim.setLastModified(m);
        assertTrue(c.confere(hd, VAI, x -> { }).startsWith("1 arquivo está diferente ou sumiu"));
        c.faz(hd, VAI, x -> { });
        assertEquals("bê", texto(ruim));
        assertTrue(c.confere(hd, VAI, x -> { }).contains("perfeitos"));
        // parar no meio não estraga
        manda(cel.c, "", "novo.bin", "zzz");
        recusa("Cancelado", () -> c.faz(hd, (x, o) -> false, x -> { }));
        assertFalse(new File(r, "novo.bin").exists());
        assertTrue(c.faz(hd, VAI, x -> { }).startsWith("1 arquivo copiado"));
    }

    @Test public void backupCifradoERecomecoDoZero() throws Exception {
        String rec = monta();
        String p = cel.c.criaPasta("", "PASTASECRETA"), id = manda(cel.c, p, "NOMESECRETO.txt", "CONTEUDOSECRETO um");
        int n = 3 * Cifra.BLOCO + 7;
        cel.c.envia(new ByteArrayInputStream(bytes(n)), "grande.bin", "", n, null);
        cel.c.gravaDoApp("Paperleaf", "dados.json", new ByteArrayInputStream("[1]".getBytes()), 3);
        File hd = t.newFolder();
        Copia c = copia(cel);
        c.cadastra(hd, "Cofre", true);
        assertTrue(c.faz(hd, VAI, x -> { }).startsWith("3 arquivos"));
        manda(cel.c, p, "NOMESECRETO.txt", "CONTEUDOSECRETO dois");
        c.faz(hd, VAI, x -> { });
        assertTrue(c.confere(hd, VAI, x -> { }).contains("perfeitos"));
        try (Stream<Path> l = Files.walk(hd.toPath())) {
            for (Path f : l.collect(Collectors.toList())) {
                assertFalse(f.toString().contains("SECRET"));
                if (Files.isRegularFile(f)) assertFalse(f + " mostra", new String(Files.readAllBytes(f), StandardCharsets.ISO_8859_1).contains("SECRET"));
            }
        }
        assertTrue(estados(c, hd).containsKey("PASTASECRETA/NOMESECRETO.txt*"));

        // os dois celulares servidores quebraram e o PC foi trocado: só restam o HD e a chave de papel
        s1.s.close();
        s2.s.close();
        Apa novo = aparelho("PC novo");
        recusa("alguma letra", () -> novo.c.recuperaDoHd(Copia.nuvemDe(hd), "AAAA", "mestra-nova-1", "par-novo-1"));
        novo.c.recuperaDoHd(Copia.nuvemDe(hd), rec, "mestra-nova-1", "par-novo-1");
        Srv s3 = servidor("Celular comprado");
        novo.c.incluiServidor(codigo(s3), "mestra-nova-1");
        Copia c2 = copia(novo);
        java.util.Map<String, String> e = estados(c2, hd);
        assertEquals("falta", e.get("PASTASECRETA/NOMESECRETO.txt"));
        assertEquals("falta", e.get("Apps/Paperleaf/dados.json"));
        assertEquals("3 arquivos voltaram para a nuvem.", c2.restaura(hd, chaves(c2, hd, "falta"), VAI, x -> { }));
        assertEquals("CONTEUDOSECRETO dois", texto(novo.c, novo.c.lista("", false, "nomesecreto").get(0).getString("id")));
        assertArrayEquals(bytes(n), le(novo.c, novo.c.lista("", false, "grande").get(0).getString("id"), 0, n));
        assertEquals(1, novo.c.listaDoApp("Paperleaf").length());
        // a versão anterior também volta, como versão do mesmo arquivo
        c2.restaura(hd, chaves(c2, hd, "antiga"), VAI, x -> { });
        assertEquals(1, novo.c.lista("", false, "nomesecreto").get(0).getJSONArray("velhas").length());
        assertEquals("CONTEUDOSECRETO dois", texto(novo.c, novo.c.lista("", false, "nomesecreto").get(0).getString("id")));
        // outra nuvem não abre este HD
        Apa estranho = aparelho("Estranho");
        estranho.c.cria("mestra-estranha", "par-estranho");
        recusa("outra nuvem", () -> copia(estranho).compara(hd, VAI));
    }

    @Test public void servidorQuebradoVoltaDoHd() throws Exception {
        monta();
        String a = manda(cel.c, "", "a.txt", "aaa");
        File hd = t.newFolder();
        Copia c = copia(cel);
        c.cadastra(hd, "HD", false);
        c.faz(hd, VAI, x -> { });
        Srv tinha = s1.s.deposito().blobs().isEmpty() ? s2 : s1;
        cel.c.desliga(tinha.id.digital, MESTRA);
        assertEquals(0, cel.c.ve(a).getJSONArray("em").length());
        assertEquals("{a.txt=falta}", estados(c, hd).toString());
        c.restaura(hd, chaves(c, hd, "falta"), VAI, x -> { });
        tab.c.sincroniza();
        assertEquals("o mesmo arquivo, com o mesmo link", "aaa", texto(tab.c, a));
    }

    @Test public void dadosDeAppsFicamSeparados() throws Exception {
        monta();
        cel.c.gravaDoApp("Glaux", "a.json", new ByteArrayInputStream("1".getBytes()), 1);
        tab.c.sincroniza();
        tab.c.gravaDoApp("Glaux", "b.json", new ByteArrayInputStream("22".getBytes()), 2);
        cel.c.sincroniza();
        cel.c.gravaDoApp("Glaux", "a.json", new ByteArrayInputStream("333".getBytes()), 3);
        tab.c.sincroniza();
        assertEquals(2, tab.c.listaDoApp("Glaux").length());
        assertEquals(0, tab.c.listaDoApp("Paperleaf").length());
        assertEquals("333", texto(tab.c, tab.c.fichaDoApp("Glaux", "a.json").getString("id")));
        String id = tab.c.fichaDoApp("Glaux", "a.json").getString("id");
        recusa("Só o próprio app", () -> tab.c.lixeira(id, true));
        recusa("Só o próprio app", () -> tab.c.muda(id, "x", null));
        for (String ruim : new String[]{"../x", "a/b", ".x", ""}) recusa("não é aceito", () -> tab.c.gravaDoApp("Glaux", ruim, new ByteArrayInputStream(new byte[0]), 0));
        tab.c.apagaDoApp("Glaux", "a.json");
        cel.c.sincroniza();
        assertEquals(1, cel.c.listaDoApp("Glaux").length());
        assertEquals("não aparece na busca", 0, cel.c.lista("", false, "json").size());
        espera("dado de app fica nos dois servidores", () -> {
            cel.c.sincroniza();
            return cel.c.ve(cel.c.fichaDoApp("Glaux", "b.json").getString("id")).getJSONArray("em").length() == 2;
        });
        // o que foi trocado ou apagado sai dos servidores só depois de 14 dias
        tab.c.sincroniza();
        long hoje = System.currentTimeMillis();
        int antes = s1.s.deposito().blobs().size();
        s1.s.deposito().cumpreDescartes(hoje + 13 * 86400000L);
        assertEquals(antes, s1.s.deposito().blobs().size());
        s1.s.deposito().cumpreDescartes(hoje + 15 * 86400000L);
        s2.s.deposito().cumpreDescartes(hoje + 15 * 86400000L);
        assertEquals(1, s1.s.deposito().blobs().size());
        assertEquals("22", texto(cel.c, cel.c.fichaDoApp("Glaux", "b.json").getString("id")));
        // arquivo comum não pode ser descartado por esse caminho
        String comum = manda(cel.c, "", "tese.txt", "tese");
        String arq = cel.c.ve(comum).getString("arq");
        for (Srv s : new Srv[]{s1, s2}) {
            new Ligacao(cel.id, "127.0.0.1:" + s.s.porta(), s.id.digital).manda("/descarta", new JSONObject().put("ids", new JSONArray().put(arq)));
            s.s.deposito().cumpreDescartes(hoje + 99 * 86400000L);
        }
        assertEquals("tese", texto(cel.c, comum));
    }

    // ---------- 0.3 ----------

    static final String SITE = "https://tiagomouraufv-rgb.github.io";

    /** {código, corpo, cabeçalho de origem permitida}. */
    static Object[] pede(String metodo, String url, String origem, byte[] corpo, String... cab) throws IOException {
        java.net.URL u = new java.net.URL(url);
        try (Socket s = new Socket(u.getHost(), u.getPort())) {
            s.setSoTimeout(20000);
            StringBuilder h = new StringBuilder(metodo + " " + u.getFile() + " HTTP/1.1\r\nHost: " + u.getHost() + ":" + u.getPort() + "\r\nConnection: close\r\n");
            if (origem != null) h.append("Origin: ").append(origem).append("\r\n");
            for (String c : cab) h.append(c).append("\r\n");
            if (corpo != null) h.append("Content-Length: ").append(corpo.length).append("\r\n");
            s.getOutputStream().write(h.append("\r\n").toString().getBytes(StandardCharsets.UTF_8));
            if (corpo != null) s.getOutputStream().write(corpo);
            String r = new String(Util.tudo(s.getInputStream(), 100 << 20), StandardCharsets.ISO_8859_1);
            int i = r.indexOf("\r\n\r\n");
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("Access-Control-Allow-Origin: (\\S+)").matcher(r.substring(0, i));
            return new Object[]{Integer.parseInt(r.substring(9, 12)), r.substring(i + 4), m.find() ? m.group(1) : ""};
        }
    }

    static Local.Casca casca(Apa a) {
        return new Local.Casca() {
            @Override public String sistema() { return "PC"; }
            @Override public String versao() { return "0"; }
            @Override public String modo() { return "usa"; }
            @Override public InputStream pagina(String n) { return null; }
            @Override public String salva(String n, InputStream in) { return ""; }
            @Override public void abreFora(String n, InputStream in) { }
            @Override public void editaFora(File f) { }
            @Override public File pasta() { return a.pasta; }
            @Override public Servico servico() { return null; }
            @Override public Cliente cliente() { return a.c; }
            @Override public JSONObject proprio(String x, JSONObject j) { return null; }
            @Override public void ocupado(boolean sim) { }
        };
    }

    @Test public void appsUsamANuvemPelaPonte() throws Exception {
        monta();
        Ponte p = new Ponte(casca(cel), cel.avisos, 0);
        fim.add(p);
        String raiz = "http://127.0.0.1:" + p.numero();
        // só as páginas dos apps chegam aqui
        assertEquals(403, pede("GET", raiz + "/ola", "https://exemplo.com", null)[0]);
        assertEquals(403, pede("GET", raiz + "/ola", null, null)[0]);
        assertEquals(403, pede("GET", raiz.replace("127.0.0.1", "localhost") + "/ola", SITE, null)[0]);
        Object[] ola = pede("GET", raiz + "/ola", SITE, null);
        assertEquals(200, ola[0]);
        assertEquals(SITE, ola[2]);
        assertEquals("", pede("GET", raiz + "/ola", "https://exemplo.com", null)[2]);
        assertEquals(200, pede("OPTIONS", raiz + "/t/x/app/a", SITE, null)[0]);
        // pedido, código na tela e permissão
        byte[] glaux = "{\"app\":\"Glaux\"}".getBytes();
        assertEquals(400, pede("POST", raiz + "/pede", SITE, "{\"app\":\"Outro\"}".getBytes())[0]);
        JSONObject ped = new JSONObject((String) pede("POST", raiz + "/pede", SITE, glaux)[1]);
        assertTrue(cel.avisos.tem(ped.getString("codigo")));
        assertTrue(new JSONObject((String) pede("GET", raiz + "/pedido/" + ped.getString("id"), SITE, null)[1]).optBoolean("espera"));
        p.responde(ped.getString("id"), false);
        assertTrue(new JSONObject((String) pede("GET", raiz + "/pedido/" + ped.getString("id"), SITE, null)[1]).optBoolean("acabou"));
        assertEquals(0, p.apps().size());
        ped = new JSONObject((String) pede("POST", raiz + "/pede", SITE, glaux)[1]);
        assertEquals(1, p.pedidos().size());
        p.responde(ped.getString("id"), true);
        String g = new JSONObject((String) pede("GET", raiz + "/pedido/" + ped.getString("id"), SITE, null)[1]).getString("base");
        assertTrue("o passe só sai uma vez", new JSONObject((String) pede("GET", raiz + "/pedido/" + ped.getString("id"), SITE, null)[1]).optBoolean("acabou"));
        assertFalse("o passe não fica em disco", texto(new File(cel.pasta, "ponte.json")).contains(g.substring(g.length() - 49, g.length() - 1)));
        String l = p.endereco("Paperleaf", true);
        // cada um na sua pasta
        assertEquals(200, pede("PUT", g + "app/arq-a~3~image%2Bpng", SITE, "abc".getBytes())[0]);
        assertEquals(400, pede("PUT", g + "envio/pl2-x.json", SITE, "abc".getBytes())[0]);
        assertEquals(200, pede("PUT", g + "envio/pl-envio-1.json", SITE, "{}".getBytes())[0]);
        assertEquals("abc", pede("GET", g + "app/arq-a~3~image%2Bpng", SITE, null)[1]);
        assertEquals(404, pede("GET", l + "app/arq-a~3~image%2Bpng", SITE, null)[0]);
        assertTrue(((String) pede("GET", l + "app", SITE, null)[1]).startsWith("[[\"pl-envio-1.json\","));
        assertEquals(404, pede("GET", l + "lista", SITE, null)[0]);
        assertEquals(200, pede("DELETE", l + "app/pl-envio-1.json", SITE, null)[0]);
        assertEquals("[]", pede("GET", l + "app", SITE, null)[1]);
        assertEquals("sem dizer de que página vem, só vídeo", 403, pede("GET", g + "app", null, null)[0]);
        // vídeo por trechos; o resto não sai por aqui
        String pasta = tab.c.criaPasta("", "Curso"), v = manda(tab.c, pasta, "aula 1.mp4", "0123456789"), n = manda(tab.c, pasta, "dados.csv", "1;2");
        cel.c.sincroniza();
        JSONObject lista = new JSONObject((String) pede("GET", g + "lista?pasta=" + pasta, SITE, null)[1]);
        assertEquals(2, lista.getJSONArray("itens").length());
        assertEquals(1, new JSONObject((String) pede("GET", g + "lista", SITE, null)[1]).getJSONArray("itens").length());
        Object[] trecho = pede("GET", g + "ver/" + v, null, null, "Range: bytes=3-5");
        assertEquals(206, trecho[0]);
        assertEquals("345", trecho[1]);
        assertEquals(404, pede("GET", g + "ver/" + n, null, null)[0]);
        assertEquals(404, pede("GET", g + "ver/" + cel.c.fichaDoApp("Glaux", "arq-a~3~image+png").getString("id"), null, null)[0]);
        assertEquals("o Paperleaf não vê os arquivos", 403, pede("GET", l + "ver/" + v, null, null)[0]);
        // continua ligado quando o programa abre de novo; desligado na tela, perde na hora
        p.close();
        Ponte q = new Ponte(casca(cel), cel.avisos, 0);
        fim.add(q);
        String g2 = g.replace(raiz, "http://127.0.0.1:" + q.numero());
        assertEquals(200, pede("GET", g2 + "app", SITE, null)[0]);
        assertNotNull("ligado uma vez no Android, volta sozinho", q.endereco("Paperleaf", false));
        for (JSONObject x : q.apps()) q.desliga(x.getString("id"));
        assertEquals(401, pede("GET", g2 + "app", SITE, null)[0]);
        assertNull(q.endereco("Paperleaf", false));
        // servidores desligados: erro, e não uma lista vazia
        String z = q.endereco("Glaux", true);
        s1.s.close();
        s2.s.close();
        cel.c.sincroniza();
        assertEquals(409, pede("GET", z + "app", SITE, null)[0]);
    }

    @Test public void appsDeOutraAssinaturaEsperamAPessoa() throws Exception {
        monta();
        Ponte p = new Ponte(casca(cel), cel.avisos, 0);
        fim.add(p);
        assertNull(p.enderecoDe("MathTi", "aa"));
        String codigo = p.pedeCom("MathTi", "aa");
        assertTrue(cel.avisos.tem(codigo));
        assertNull("ainda não permitido", p.enderecoDe("MathTi", "aa"));
        p.responde(p.pedidos().get(0).getString("id"), true);
        String g = p.enderecoDe("MathTi", "aa");
        assertEquals("[]", pede("GET", g + "app", SITE, null)[1]);
        assertNull("outro certificado não entra", p.enderecoDe("MathTi", "bb"));
        assertNull("nem pela porta dos apps de mesma assinatura", p.endereco("MathTi", false));
        p.close();
        Ponte q = new Ponte(casca(cel), cel.avisos, 0);
        fim.add(q);
        assertNotNull("continua permitido", q.enderecoDe("MathTi", "aa"));
        // programa que não é página: precisa do cabeçalho próprio
        String raiz = "http://127.0.0.1:" + q.numero(), eu = "X-DrCloud-Programa: 1";
        assertEquals(403, pede("POST", raiz + "/pede", null, "{\"app\":\"Bancada TeX\"}".getBytes())[0]);
        JSONObject ped = new JSONObject((String) pede("POST", raiz + "/pede", null, "{\"app\":\"Bancada TeX\"}".getBytes(), eu)[1]);
        q.responde(ped.getString("id"), true);
        String b = new JSONObject((String) pede("GET", raiz + "/pedido/" + ped.getString("id"), null, null, eu)[1]).getString("base");
        assertEquals(200, pede("PUT", b + "app/tese.tex", null, "abc".getBytes(), eu)[0]);
        assertTrue("a lista traz o resumo do conteúdo", ((String) pede("GET", b + "app", null, null, eu)[1]).contains(Util.hex(Util.sha().digest("abc".getBytes()))));
        assertEquals(403, pede("GET", b + "app", null, null)[0]);
        assertEquals("página de fora não consegue fingir", 403, pede("GET", b + "app", "https://exemplo.com", null, eu)[0]);
    }

    @Test public void cursosLeSoAPastaDasAulas() throws Exception {
        monta();
        Ponte p = new Ponte(casca(cel), cel.avisos, 0);
        fim.add(p);
        String g = p.endereco("Cursos", true);
        String aulas = tab.c.criaPasta("", "Aulas"), deu = tab.c.criaPasta(aulas, "Deutsch"), outra = tab.c.criaPasta("", "Pesquisa");
        String a = manda(tab.c, deu, "licao 1.json", "{}"), v = manda(tab.c, aulas, "aula.mp3", "0123"), x = manda(tab.c, outra, "dados.csv", "1;2");
        cel.c.sincroniza();
        assertEquals("a lista serve para escolher a pasta", 2, new JSONObject((String) pede("GET", g + "lista", SITE, null)[1]).getJSONArray("itens").length());
        assertEquals("antes de indicar, nada abre", 404, pede("GET", g + "ver/" + a, null, null)[0]);
        assertEquals(400, pede("PUT", g + "aulas", SITE, ("{\"pastas\":[\"" + v + "\"]}").getBytes())[0]);
        assertTrue(((String) pede("PUT", g + "aulas", SITE, ("{\"pastas\":[\"" + aulas + "\"]}").getBytes())[1]).contains(aulas));
        assertEquals("{}", pede("GET", g + "ver/" + a, null, null)[1]);
        assertEquals("12", pede("GET", g + "ver/" + v, null, null, "Range: bytes=1-2")[1]);
        assertEquals("fora da pasta das aulas não abre", 404, pede("GET", g + "ver/" + x, null, null)[0]);
        pede("PUT", g + "aulas", SITE, ("{\"pastas\":[\"" + deu + "\",\"" + outra + "\"]}").getBytes());
        assertEquals("uma pasta por curso", "1;2", pede("GET", g + "ver/" + x, null, null)[1]);
        assertEquals("a que saiu da lista fecha", 404, pede("GET", g + "ver/" + v, null, null)[0]);
        // o Cursos do PC é uma página aberta do disco; os outros apps não entram assim
        String raiz = "http://127.0.0.1:" + p.numero();
        assertEquals(200, pede("GET", g + "ver/" + x, "null", null)[0]);
        assertEquals(403, pede("POST", raiz + "/pede", "null", "{\"app\":\"Glaux\"}".getBytes())[0]);
        assertEquals(200, pede("POST", raiz + "/pede", "null", "{\"app\":\"Cursos\"}".getBytes())[0]);
        assertEquals(403, pede("GET", p.endereco("Glaux", true) + "app", "null", null)[0]);
        assertEquals(404, pede("PUT", g + "envio/pl-envio-1.json", SITE, "{}".getBytes())[0]);
        assertEquals("os outros apps não têm isto", 404, pede("GET", p.endereco("Paperleaf", true) + "aulas", SITE, null)[0]);
    }

    @Test public void muitosArquivosDeAppsSobemRapido() throws Exception {
        monta();
        for (int i = 0; i < 1500; i++) cel.c.criaPasta("", "p" + i);
        long t0 = System.currentTimeMillis();
        for (int i = 0; i < 300; i++) {
            byte[] b = ("nota " + i).getBytes();
            cel.c.gravaDoApp("Glaux", "doc-" + i + ".json", new ByteArrayInputStream(b), b.length);
        }
        long demorou = System.currentTimeMillis() - t0;
        assertTrue("300 arquivos em " + demorou + " ms", demorou < 30000);
        // o programa cai no meio, sem fechar direito: o que já subiu não some
        Cliente outro = new Cliente(cel.pasta, cel.id, SELO, "Celular", "Teste", farol, cel.avisos);
        assertEquals(300, outro.listaDoApp("Glaux").length());
        tab.c.sincroniza();
        assertEquals(300, tab.c.listaDoApp("Glaux").length());
        System.out.println("300 arquivos em " + demorou + " ms");
    }
}
