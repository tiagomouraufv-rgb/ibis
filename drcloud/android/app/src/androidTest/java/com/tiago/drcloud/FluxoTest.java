package com.tiago.drcloud;

import static org.junit.Assert.*;

import android.app.Instrumentation;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.MediaStore;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import androidx.test.uiautomator.By;
import androidx.test.uiautomator.UiDevice;
import androidx.test.uiautomator.UiObject2;
import androidx.test.uiautomator.Until;

import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Farol;
import com.tiago.drcloud.nucleo.Identidade;
import com.tiago.drcloud.nucleo.Servico;
import com.tiago.drcloud.nucleo.Util;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** O app de verdade em um Android simulado, tocando nos botões. Cada teste começa com o app limpo (testes/simulado.sh). */
@RunWith(AndroidJUnit4.class)
public class FluxoTest {
    private static final String MESTRA = "exemplo-de-mestra", PAR = "exemplo-par";
    private static final Cliente.Selo SELO = new Cliente.Selo() {
        @Override public byte[] fecha(byte[] b) { return b; }
        @Override public byte[] abre(byte[] b) { return b; }
    };

    private final Instrumentation in = InstrumentationRegistry.getInstrumentation();
    private final Context c = in.getTargetContext();
    private final UiDevice u = UiDevice.getInstance(in);
    private MainActivity tela;
    private int foto;

    private String sh(String s) throws Exception {
        try (ParcelFileDescriptor p = in.getUiAutomation().executeShellCommand(s); ParcelFileDescriptor.AutoCloseInputStream i = new ParcelFileDescriptor.AutoCloseInputStream(p)) {
            return new String(Util.tudo(i, 1 << 20));
        }
    }

    private String js(String s) throws Exception {
        ArrayBlockingQueue<String> r = new ArrayBlockingQueue<>(1);
        in.runOnMainSync(() -> tela.web.evaluateJavascript("String(" + s + ")", r::offer));
        String v = r.poll(10, TimeUnit.SECONDS);
        return v == null ? "" : String.valueOf(new org.json.JSONTokener(v).nextValue());
    }

    private static String q(String s) {
        return org.json.JSONObject.quote(s);
    }

    private void espera(String oque, String condicao) throws Exception {
        android.util.Log.i("FluxoTest", oque);
        for (long fim = System.currentTimeMillis() + 60000; System.currentTimeMillis() < fim; ) {
            if (js(condicao).equals("true")) return;
            Thread.sleep(300);
        }
        captura("faltou");
        fail(oque + ". Tela: " + js("document.body.innerText"));
    }

    private void ve(String texto) throws Exception {
        espera("não apareceu \"" + texto + "\"", "document.body.innerText.includes(" + q(texto) + ")");
    }

    private void toca(String texto) throws Exception {
        for (long fim = System.currentTimeMillis() + 30000; System.currentTimeMillis() < fim; ) {
            if (js("(()=>{const b=[...document.querySelectorAll('button:not([disabled])')].filter(x=>x.innerText.includes(" + q(texto) + ")).pop();if(!b)return 'nao';b.click();return 'sim'})()").equals("sim")) {
                Thread.sleep(400);
                return;
            }
            Thread.sleep(300);
        }
        captura("faltou");
        fail("sem botão \"" + texto + "\". Tela: " + js("document.body.innerText"));
    }

    private void preenche(String... campos) throws Exception {
        espera("sem o campo " + campos[0], "!!document.querySelector('.dialogo [name=" + campos[0] + "]')");
        for (int i = 0; i < campos.length; i += 2) js("document.querySelector('.dialogo [name=" + campos[i] + "]').value=" + q(campos[i + 1]));
    }

    private void confirma() throws Exception {
        js("document.querySelector('.dialogo form,.dialogo').querySelector('.botoes button:last-child').click()");
        Thread.sleep(400);
    }

    /** Toque de verdade na tela: o Android só abre o seletor de arquivos assim. A página pode se redesenhar no meio. */
    private void dedo(String comeco) throws Exception {
        for (int i = 0; i < 20; i++) try {
            UiObject2 b = u.wait(Until.findObject(By.textStartsWith(comeco)), 5000);
            if (b != null) {
                b.click();
                return;
            }
        } catch (androidx.test.uiautomator.StaleObjectException deNovo) { }
        captura("faltou");
        fail("não achei \"" + comeco + "\" para tocar");
    }

    private void captura(String nome) throws Exception {
        Thread.sleep(700);
        Bitmap b = in.getUiAutomation().takeScreenshot();
        File d = new File(Environment.getExternalStorageDirectory(), "Download/telas-drcloud");
        d.mkdirs();
        try (FileOutputStream o = new FileOutputStream(new File(d, String.format(java.util.Locale.ROOT, "%s-%02d-%s.png", InstrumentationRegistry.getArguments().getString("prefixo", "x"), ++foto, nome)))) {
            b.compress(Bitmap.CompressFormat.PNG, 100, o);
        }
    }

    private void abre() throws Exception {
        sh("appops set " + c.getPackageName() + " MANAGE_EXTERNAL_STORAGE allow");
        sh("dumpsys deviceidle whitelist +" + c.getPackageName());
        if (android.os.Build.VERSION.SDK_INT >= 33) sh("pm grant " + c.getPackageName() + " android.permission.POST_NOTIFICATIONS");
        tela = (MainActivity) in.startActivitySync(new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK));
        ve("Para que serve este celular?");
    }

    private File pasta(String nome) {
        File f = new File(c.getCacheDir(), nome);
        f.mkdirs();
        return f;
    }

    private Cliente outro(String nome) throws Exception {
        return new Cliente(pasta(nome), Identidade.nova(), SELO, nome, "Teste", Farol.PORTA, (a, b) -> { });
    }

    /**
     * No simulador do Android 16, o decodificador de VP8 do próprio simulador derruba o simulador inteiro (não o app).
     * Lá o vídeo vai em AV1, que é decodificado dentro do Android; o caminho pela nuvem é o mesmo.
     */
    private byte[] video() throws Exception {
        try (InputStream i = in.getContext().getAssets().open(android.os.Build.VERSION.SDK_INT >= 34 ? "aula-av1.webm" : "aula.webm")) {
            return Util.tudo(i, 10 << 20);
        }
    }

    @Test public void usaANuvem() throws Exception {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, "aula.webm");
        v.put(MediaStore.Downloads.MIME_TYPE, "video/webm");
        Uri d = c.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        try (OutputStream o = c.getContentResolver().openOutputStream(d)) {
            o.write(video());
        }
        Servico s = new Servico(pasta("servidor"), Identidade.nova(), "Note 10", Farol.PORTA, Farol.PORTA, new Servico.Dono() {
            @Override public void avisa(String a, String b) { }
            @Override public void mudou() { }
        });
        abre();
        captura("funcao");
        toca("Usar a nuvem");
        ve("Criar uma nuvem nova");
        captura("entrada");
        toca("Criar uma nuvem nova");
        preenche("mestra", MESTRA, "mestra2", MESTRA, "pareamento", PAR, "pareamento2", PAR);
        captura("criar");
        confirma();
        ve("só aparece agora");
        captura("recuperacao");
        js("document.querySelector('.dialogo [name=ok]').checked=true");
        confirma();
        toca("Adicionar servidor");
        toca("Digitar o código");
        preenche("c", s.abreJanela().codigo());
        confirma();
        ve("Note 10");
        espera("servidor ligado", "S.est.ligados===1");
        captura("aparelhos");

        // enviar pelo seletor do Android
        toca("Arquivos");
        ve("Nada aqui ainda");
        dedo("Enviar arquivos");
        assertNotNull("arquivo no seletor", u.wait(Until.findObject(By.textStartsWith("aula")), 15000));
        captura("seletor");
        dedo("aula");
        espera("enviou", "[...document.querySelectorAll('.item')].some(x=>x.innerText.includes('aula.webm'))");
        assertEquals(1, s.deposito().blobs().size());
        captura("arquivos");
        toca("aula.webm");
        espera("vídeo aberto", "document.querySelector('video')&&document.querySelector('video').readyState>=1");
        js("document.querySelector('video').currentTime=45");
        espera("pulou para o meio", "!document.querySelector('video').seeking&&document.querySelector('video').readyState>=2&&document.querySelector('video').currentTime>44");
        js("(document.querySelector('video').muted=true)&&document.querySelector('video').play()");
        espera("vídeo anda", "document.querySelector('video').currentTime>47||!!document.querySelector('video').error");
        captura("video");
        assertEquals("erro no vídeo", "nada", js("document.querySelector('video').error?document.querySelector('video').error.code+' '+document.querySelector('video').error.message:'nada'"));
        String id = js("S.arq.id");
        toca("Baixar");
        ve("Salvo em Downloads");
        toca("Deixar disponível sem internet");
        ve("Tirar deste aparelho");

        // editar em outro aplicativo: o que ele salva sobe sozinho
        byte[] tex = "original".getBytes();
        String nota = Central.de(c).cliente().envia(new ByteArrayInputStream(tex), "artigo.tex", "", tex.length, null);
        toca("Voltar");
        toca("artigo.tex");
        toca("Editar");
        ve("em edição");
        ve("Salvo na nuvem às");
        captura("edicao");
        long novo = Central.de(c).cliente().ve(nota).getLong("tam");
        try (InputStream i = Central.de(c).cliente().abre(nota, null, 0, novo)) {
            assertEquals("original + linha do editor", new String(Util.tudo(i, 1000)));
        }
        assertTrue("fica vivo enquanto edita", sh("dumpsys activity services " + c.getPackageName()).contains("isForeground=true"));
        toca("Terminei");
        espera("terminou", "!S.est.edicoes.length");
        js("A.vai('')");

        documentos(id);

        // aparelho novo: alerta e corte
        Cliente x = outro("Tablet estranho");
        x.entra("drcloud:c?" + Util.letras(Central.de(c).cliente().convida().segredo) + "&127.0.0.1", PAR);
        assertEquals(3, x.lista("", false, "").size());
        js("A.ir('aparelhos')||atualizaTela(true)");
        ve("Não fui eu, desligar");
        captura("alerta");
        assertTrue("notificação do alerta", sh("dumpsys notification --noredact").contains("Tablet estranho"));
        toca("Não fui eu, desligar");
        confirma();
        for (int i = 0; i < 40 && x.naNuvem(); i++) {
            Thread.sleep(500);
            x.sincroniza();
        }
        assertFalse("aparelho desligado perde tudo", x.naNuvem());
        toca("Segurança");
        ve("Dias de uso");
        captura("seguranca");

        // servidor desligado: o que foi guardado continua abrindo, pelo link tocado em outro app
        s.close();
        sh("am start -a android.intent.action.VIEW -d drcloud:a?" + id + "&t=30"); // sem shell no meio: nada a escapar
        espera("link abre no ponto", "document.querySelector('video')&&document.querySelector('video').currentTime>=30");
        captura("link");
        toca("Ajustes");
        ve("Fora de casa");
        captura("ajustes");
    }

    private String le(Uri d) throws Exception {
        try (InputStream i = c.getContentResolver().openInputStream(d)) {
            return new String(Util.tudo(i, 1 << 20), "UTF-8");
        }
    }

    /** A nuvem no app Arquivos do Android: listar, abrir no meio, criar, salvar, renomear, mover, apagar e desligar. */
    private void documentos(String video) throws Exception {
        android.content.ContentResolver r = c.getContentResolver();
        Uri raiz = DocumentsContract.buildDocumentUri(Documentos.QUEM, Documentos.RAIZ);
        try (android.database.Cursor k = r.query(DocumentsContract.buildChildDocumentsUri(Documentos.QUEM, Documentos.RAIZ), null, null, null, null)) {
            assertEquals(2, k.getCount());
        }
        byte[] v = video();
        try (ParcelFileDescriptor p = r.openFileDescriptor(DocumentsContract.buildDocumentUri(Documentos.QUEM, video), "r"); FileInputStream i = new FileInputStream(p.getFileDescriptor())) {
            assertEquals(v.length, p.getStatSize());
            byte[] b = new byte[5000];
            for (int de : new int[]{v.length / 2, 100, v.length - 5000, 70000}) {
                i.getChannel().position(de);
                assertEquals(5000, Util.enche(i, b, 0, 5000));
                assertArrayEquals("trecho em " + de, java.util.Arrays.copyOfRange(v, de, de + 5000), b);
            }
        }
        Uri pasta = DocumentsContract.createDocument(r, raiz, DocumentsContract.Document.MIME_TYPE_DIR, "Dados"), a = DocumentsContract.createDocument(r, pasta, "text/plain", "medida");
        try (OutputStream o = r.openOutputStream(a, "wt")) {
            o.write("λ = 532 nm".getBytes("UTF-8"));
        }
        for (int i = 0; i < 40 && !le(a).equals("λ = 532 nm"); i++) Thread.sleep(300);
        assertEquals("λ = 532 nm", le(a));
        DocumentsContract.renameDocument(r, a, "laser.txt");
        DocumentsContract.moveDocument(r, a, pasta, raiz);
        String id = DocumentsContract.getDocumentId(a);
        assertEquals("laser.txt", Central.de(c).cliente().ve(id).getString("nome"));
        assertEquals("", Central.de(c).cliente().ve(id).optString("pai"));
        assertTrue(DocumentsContract.deleteDocument(r, a));
        assertTrue(Central.de(c).cliente().ve(id).optLong("lixo") > 0);

        // o app Arquivos de verdade
        sh("am start -a android.intent.action.VIEW -t vnd.android.document/root -d content://" + Documentos.QUEM + "/root/" + Documentos.RAIZ);
        boolean achou = u.wait(Until.hasObject(By.textStartsWith("aula")), 20000);
        captura("app-arquivos");
        assertTrue("a nuvem no app Arquivos", achou);
        sh("am start -n " + c.getPackageName() + "/.MainActivity");
        u.wait(Until.hasObject(By.pkg(c.getPackageName())), 10000);

        // desligar em Ajustes some com ela
        toca("Ajustes");
        ve("No app Arquivos do Android");
        captura("ajustes-arquivos");
        js("A.noArquivos()");
        for (int i = 0; i < 20 && Central.de(c).noArquivos(); i++) Thread.sleep(300);
        try (android.database.Cursor k = r.query(DocumentsContract.buildRootsUri(Documentos.QUEM), null, null, null, null)) {
            assertEquals(0, k.getCount());
        }
        assertThrows(java.io.FileNotFoundException.class, () -> r.openInputStream(DocumentsContract.buildDocumentUri(Documentos.QUEM, video)));
        js("A.noArquivos()");
        for (int i = 0; i < 20 && !Central.de(c).noArquivos(); i++) Thread.sleep(300);
    }

    private void toque(String texto) throws Exception {
        android.util.Log.i("FluxoTest", "toque: " + texto);
        for (int i = 0; i < 12; i++) try {
            UiObject2 b = u.wait(Until.findObject(By.text(java.util.regex.Pattern.compile(texto, java.util.regex.Pattern.DOTALL))), 4000);
            if (b == null) b = u.findObject(By.desc(java.util.regex.Pattern.compile(texto, java.util.regex.Pattern.DOTALL)));
            if (b != null) {
                b.click();
                Thread.sleep(700);
                return;
            }
        } catch (androidx.test.uiautomator.StaleObjectException deNovo) { }
        captura("faltou");
        fail("não achei \"" + texto + "\" para tocar. " + parados() + " Na tela: " + naTela());
    }

    /** O que cada parte do Dr Cloud estava fazendo: o servidor de teste e o app rodam neste mesmo processo. */
    private static String parados() {
        StringBuilder s = new StringBuilder("Parados: ");
        for (java.util.Map.Entry<Thread, StackTraceElement[]> e : Thread.getAllStackTraces().entrySet()) {
            StringBuilder t = new StringBuilder();
            int n = 0;
            for (StackTraceElement x : e.getValue()) if (n < 6 && (n == 0 || x.getClassName().startsWith("com.tiago"))) { t.append(' ').append(x.getFileName()).append(':').append(x.getMethodName()).append(':').append(x.getLineNumber()); n++; }
            if (n > 1) s.append('[').append(e.getKey().getName()).append(t).append("] ");
        }
        return s.toString();
    }

    /** Toca até aparecer o esperado: logo ao abrir, o botão já se vê mas ainda não responde. */
    private void toqueAte(String texto, String esperado) throws Exception {
        for (int i = 0; i < 5; i++) {
            toque(texto);
            if (u.wait(Until.hasObject(By.text(java.util.regex.Pattern.compile(esperado))), 8000)) return;
        }
        captura("faltou");
        fail("tocar em \"" + texto + "\" não abriu \"" + esperado + "\". Na tela: " + naTela());
    }

    private String naTela() throws Exception {
        java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
        u.dumpWindowHierarchy(o);
        StringBuilder b = new StringBuilder();
        java.util.regex.Matcher m = java.util.regex.Pattern.compile(" (?:text|content-desc)=\"([^\"]+)\"").matcher(o.toString("UTF-8"));
        while (m.find() && b.length() < 900) b.append(m.group(1), 0, Math.min(40, m.group(1).length())).append(" / ");
        return b.toString();
    }

    private void aparece(String texto) throws Exception {
        boolean sim = u.wait(Until.hasObject(By.text(java.util.regex.Pattern.compile(texto, java.util.regex.Pattern.DOTALL))), 60000);
        if (!sim) captura("faltou");
        assertTrue("não apareceu " + texto + (sim ? "" : ". Na tela: " + naTela()), sim);
    }

    /** O Glaux e o Paperleaf de verdade, instalados ao lado, ligados à nuvem pelos botões deles. */
    @Test public void appsUsamANuvem() throws Exception {
        // o leitor de PDF do Glaux pede um WebView mais novo que o de fábrica do Android 11 simulado (83); em aparelho de verdade a Play Store o atualiza
        int web = Integer.parseInt(android.webkit.WebView.getCurrentWebViewPackage().versionName.split("\\.")[0]);
        android.util.Log.i("FluxoTest", "WebView " + web);
        org.junit.Assume.assumeTrue("WebView " + web + " antigo demais para o Glaux", web >= 100);
        Servico s = new Servico(pasta("servidor"), Identidade.nova(), "Fold 4", Farol.PORTA, Farol.PORTA, new Servico.Dono() {
            @Override public void avisa(String a, String b) { }
            @Override public void mudou() { }
        });
        abre();
        toca("Usar a nuvem");
        ve("Criar uma nuvem nova");
        Cliente cli = Central.de(c).cliente();
        cli.cria(MESTRA, PAR);
        cli.incluiServidor("drcloud:c?" + s.abreJanela().codigo().replace("-", "").trim() + "&127.0.0.1", "");
        byte[] v = video();
        cli.envia(new ByteArrayInputStream(v), "aula.webm", "", v.length, null);

        sh("am start -n com.tiago.leitorpesquisa/.MainActivity");
        toque("Configurações");
        toque("Sincronização");
        toque("Dr Cloud");
        captura("glaux-antes");
        toque("Usar o Dr Cloud");
        aparece("Pronto: \\d.*");
        captura("glaux-ligado");
        assertTrue("dados do Glaux na nuvem", cli.listaDoApp("Glaux").length() > 0);
        toque("Fechar");
        toque("(?i)curso.*");
        toque("Anexar vídeo.*");
        toque("Inserir do Dr Cloud");
        for (int i = 0; i < 14; i++) { // DIAGNOSTICO
            if (!u.wait(Until.hasObject(By.text(java.util.regex.Pattern.compile(".*aula\\.webm.*", java.util.regex.Pattern.DOTALL))), 20000)) fail("volta " + i + " " + parados());
            android.util.Log.i("FluxoTest", "volta " + i);
            u.pressBack(); Thread.sleep(i % 2 == 0 ? 1000 : 9000 + 3000 * i);
            if (!u.hasObject(By.text("Inserir do Dr Cloud"))) toque("Anexar vídeo.*");
            toque("Inserir do Dr Cloud");
        }
        toque(".*aula\\.webm.*");
        toque("Guardar");
        captura("glaux-video");
        toque("Assistir ao vídeo aqui");
        Thread.sleep(4000);
        captura("glaux-video-tocando");
        assertFalse("o vídeo não tocou", u.hasObject(By.textStartsWith("Não tocou")));
        assertFalse("o vídeo não abriu", u.hasObject(By.desc("Assistir ao vídeo aqui")) || u.hasObject(By.text("Assistir ao vídeo aqui")));

        sh("am start -n com.tiago.paperleaf/.MainActivity");
        aparece("Sua biblioteca começa aqui"); // antes disso o topo já aparece, mas ainda não responde
        toque("Configurações");
        toque("Dr Cloud");
        toque("Usar o Dr Cloud");
        aparece("Última sincronização.*");
        captura("paperleaf-ligado");
        assertTrue("dados do Paperleaf na nuvem", cli.listaDoApp("Paperleaf").length() > 0);
        // desligado no Dr Cloud, o Glaux perde o acesso na hora
        sh("am start -n " + c.getPackageName() + "/.MainActivity");
        js("A.ir('ajustes')||atualizaTela(true)");
        ve("Apps ligados à nuvem");
        captura("apps-ligados");
        s.close();
    }

    /** O MathTi de verdade, que tem assinatura própria: a pessoa confere o código e permite na tela do Dr Cloud. */
    @Test public void mathtiUsaANuvem() throws Exception {
        int web = Integer.parseInt(android.webkit.WebView.getCurrentWebViewPackage().versionName.split("\\.")[0]);
        org.junit.Assume.assumeTrue("WebView " + web + " antigo demais", web >= 100);
        Servico s = new Servico(pasta("servidor"), Identidade.nova(), "Fold 4", Farol.PORTA, Farol.PORTA, new Servico.Dono() {
            @Override public void avisa(String a, String b) { }
            @Override public void mudou() { }
        });
        abre();
        toca("Usar a nuvem");
        ve("Criar uma nuvem nova");
        Cliente cli = Central.de(c).cliente();
        cli.cria(MESTRA, PAR);
        cli.incluiServidor("drcloud:c?" + s.abreJanela().codigo().replace("-", "").trim() + "&127.0.0.1", "");
        String mathti = "am start -n com.tiago.folhadecalculo/.MainActivity";
        sh(mathti);
        toqueAte("Nuvem e atualização", "Usar o Dr Cloud");
        toque("Usar o Dr Cloud");
        aparece(".*confira o código \\d{4}.*|Permitir");
        captura("mathti-codigo");
        toque("Permitir");
        captura("mathti-permitido");
        sh(mathti);
        aparece("Dr Cloud ligado.*");
        captura("mathti-ligado");
        s.close();
    }

    @Test public void guardaOsArquivos() throws Exception {
        abre();
        toca("Ser um servidor");
        ve("Preparar este servidor");
        captura("preparar");
        toca("Ligar o servidor");
        ve("À espera de uma nuvem");
        toca("Mostrar código");
        espera("código", "!!document.querySelector('.codigo')");
        captura("codigo");
        String codigo = js("document.querySelector('.codigo').textContent").replace("-", "").trim();
        Cliente x = outro("PC de teste");
        x.cria(MESTRA, PAR);
        x.incluiServidor("drcloud:c?" + codigo + "&127.0.0.1", "");
        byte[] v = video();
        String id = x.envia(new ByteArrayInputStream(v), "aula.webm", "", v.length, null);
        try (InputStream i = x.abre(id, null, 0, v.length)) {
            assertArrayEquals(v, Util.tudo(i, 10 << 20));
        }
        ve("Quem usa esta nuvem");
        ve("PC de teste");
        captura("ligado");
        File p = new File(Environment.getExternalStorageDirectory(), "DrCloud");
        assertTrue(p.isDirectory());
        confereCifrado(p, new String(v, 0, 60, "ISO-8859-1"));
        assertTrue(sh("dumpsys activity services " + c.getPackageName()).contains("isForeground=true"));
    }

    private static void confereCifrado(File f, String comeco) throws Exception {
        File[] l = f.listFiles();
        if (l != null) {
            for (File x : l) confereCifrado(x, comeco);
            return;
        }
        try (InputStream i = new FileInputStream(f)) {
            String t = new String(Util.tudo(i, 10 << 20), "ISO-8859-1");
            assertFalse(f.getPath(), t.contains(comeco) || t.contains("aula.webm"));
        }
    }
}
