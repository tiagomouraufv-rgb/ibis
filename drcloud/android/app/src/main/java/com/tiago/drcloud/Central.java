package com.tiago.drcloud;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.util.Log;
import android.webkit.MimeTypeMap;

import androidx.core.content.FileProvider;

import com.tiago.drcloud.json.JSONObject;
import com.tiago.drcloud.nucleo.Atualizacao;
import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Farol;
import com.tiago.drcloud.nucleo.Local;
import com.tiago.drcloud.nucleo.Ponte;
import com.tiago.drcloud.nucleo.Servico;
import com.tiago.drcloud.nucleo.Util;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.GeneralSecurityException;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** O lado Android do Dr Cloud: o que as telas pedem e o que as várias partes do app compartilham. */
final class Central implements Local.Casca, Cliente.Dono, Servico.Dono {
    static final String TAG = "DrCloud";
    static final ExecutorService EQUIPE = Executors.newCachedThreadPool();
    private static final String CANAL = "ligada", CANAL_AVISO = "seguranca";

    private static Central eu;

    final Context c;
    final Atualizacao atualizacao;
    private final SharedPreferences ajustes;
    private Cofre cofre;
    private Cliente cliente;
    private Local local;
    volatile Servico servico;
    volatile MainActivity tela;

    static synchronized Central de(Context c) {
        if (eu == null) eu = new Central(c.getApplicationContext());
        return eu;
    }

    private Central(Context c) {
        this.c = c;
        ajustes = c.getSharedPreferences("ajustes", Context.MODE_PRIVATE);
        long minha = 0;
        try {
            minha = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
        } catch (android.content.pm.PackageManager.NameNotFoundException impossivel) { }
        atualizacao = new Atualizacao(minha, "apk", new File(c.getCacheDir(), "nova.apk"), f -> Instalador.instala(c, f));
        limpa(new File(c.getCacheDir(), "abertos"));
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel(CANAL, "Nuvem ligada", NotificationManager.IMPORTANCE_LOW));
        m.createNotificationChannel(new NotificationChannel(CANAL_AVISO, "Segurança", NotificationManager.IMPORTANCE_HIGH));
    }

    private static void limpa(File d) {
        File[] l = d.listFiles();
        if (l != null) for (File f : l) limpa(f);
        d.delete();
    }

    /** As telas, servidas só para este aparelho. */
    synchronized Local local() throws IOException {
        if (local == null) local = new Local(this, 0);
        return local;
    }

    /** A porta dos outros apps. Número fixo, para os do navegador e do Termux acharem; se alguém já o usa, os aplicativos seguem com outro. */
    synchronized Ponte ponte() throws IOException {
        try {
            return local().ponte(this, Ponte.PORTA_PC);
        } catch (java.net.BindException ocupada) {
            Log.w(TAG, "porta " + Ponte.PORTA_PC, ocupada);
            return local().ponte(this, 0);
        }
    }

    /** Ficar acordado para os apps do navegador e do Termux. */
    boolean comVizinhos() {
        return modo().equals("usa") && ajustes.getBoolean("vizinhos", false);
    }

    synchronized Cofre cofre() throws IOException, GeneralSecurityException {
        if (cofre == null) cofre = new Cofre();
        return cofre;
    }

    static String nomeDoAparelho() {
        String m = android.os.Build.MODEL;
        return android.os.Build.MANUFACTURER.toLowerCase(Locale.ROOT).equals("samsung") ? "Samsung " + m : m;
    }

    // ---------- avisos ----------

    Notification notificacao(boolean fixa, String titulo, String texto) {
        return new Notification.Builder(c, fixa ? CANAL : CANAL_AVISO).setSmallIcon(R.drawable.ic_nuvem).setContentTitle(titulo).setContentText(texto).setStyle(new Notification.BigTextStyle().bigText(texto))
                .setOngoing(fixa).setAutoCancel(!fixa).setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).build();
    }

    @Override public void avisa(String titulo, String texto) {
        c.getSystemService(NotificationManager.class).notify(10 + (titulo + texto).hashCode() % 1000000, notificacao(false, titulo, texto));
    }

    @Override public void mudou() { }

    // ---------- o que as telas pedem ----------

    @Override public String sistema() {
        return "Android";
    }

    @Override public String versao() {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            return "";
        }
    }

    @Override public String modo() {
        return ajustes.getString("modo", "");
    }

    /** A nuvem aparece no app Arquivos do Android e no "Salvar em" dos outros apps. */
    boolean noArquivos() {
        return ajustes.getBoolean("noArquivos", true);
    }

    @Override public InputStream pagina(String nome) throws IOException {
        return c.getAssets().open(nome);
    }

    @Override public Servico servico() {
        return servico;
    }

    @Override public synchronized Cliente cliente() throws IOException, GeneralSecurityException {
        if (cliente == null) {
            cliente = new Cliente(pasta(), cofre().identidade(), cofre(), nomeDoAparelho(), "Android", Farol.PORTA, this);
        }
        return cliente;
    }

    static String tipo(String nome) {
        int p = nome.lastIndexOf('.');
        String m = p < 0 ? null : MimeTypeMap.getSingleton().getMimeTypeFromExtension(nome.substring(p + 1).toLowerCase(Locale.ROOT));
        return m == null ? "application/octet-stream" : m;
    }

    private static void copia(InputStream in, OutputStream o) throws IOException {
        byte[] b = new byte[1 << 16];
        for (int n; (n = in.read(b)) > 0; ) o.write(b, 0, n);
    }

    @Override public String salva(String nome, InputStream in) throws IOException {
        ContentResolver r = c.getContentResolver();
        ContentValues v = new ContentValues();
        v.put(MediaStore.Downloads.DISPLAY_NAME, Util.nomeSeguro(nome));
        v.put(MediaStore.Downloads.MIME_TYPE, tipo(nome));
        v.put(MediaStore.Downloads.IS_PENDING, 1);
        Uri u = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
        if (u == null) throw new IOException("O Android não deixou criar o arquivo.");
        try {
            try (OutputStream o = r.openOutputStream(u)) {
                if (o == null) throw new IOException("O Android não deixou criar o arquivo.");
                copia(in, o);
            }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            r.update(u, v, null, null);
        } catch (IOException | RuntimeException e) {
            r.delete(u, null, null);
            throw e;
        }
        return "Downloads.";
    }

    @Override public void abreFora(String nome, InputStream in) throws IOException {
        if (nome.toLowerCase(Locale.ROOT).endsWith(".apk")) throw new Cliente.Aviso("Este tipo de arquivo só pode ser baixado, não aberto daqui.");
        File d = new File(c.getCacheDir(), "abertos/" + Util.hex(Util.sorteia(6)));
        d.mkdirs();
        File f = new File(d, Util.nomeSeguro(nome));
        try (FileOutputStream o = new FileOutputStream(f)) {
            copia(in, o);
        }
        Uri u = FileProvider.getUriForFile(c, c.getPackageName() + ".arquivos", f);
        Intent i = new Intent(Intent.ACTION_VIEW).setDataAndType(u, tipo(nome)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
        } catch (android.content.ActivityNotFoundException e) {
            throw new Cliente.Aviso("Nenhum app deste aparelho abre este tipo de arquivo. Use Baixar.");
        }
    }

    private static void leva(Context c, Intent i) throws IOException {
        try {
            c.startActivity(i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (android.content.ActivityNotFoundException e) {
            throw new Cliente.Aviso("Nenhum app deste aparelho edita este tipo de arquivo.");
        }
    }

    @Override public void editaFora(File f) throws IOException {
        if (f.getName().toLowerCase(Locale.ROOT).endsWith(".apk")) throw new Cliente.Aviso("Este tipo de arquivo só pode ser baixado, não aberto daqui.");
        Uri u = FileProvider.getUriForFile(c, c.getPackageName() + ".arquivos", f);
        try {
            leva(c, new Intent(Intent.ACTION_EDIT).setDataAndType(u, tipo(f.getName())));
        } catch (Cliente.Aviso soAbre) {
            // vários editores (Word, por exemplo) só se apresentam para "abrir", mas salvam no mesmo lugar
            leva(c, new Intent(Intent.ACTION_VIEW).setDataAndType(u, tipo(f.getName())));
        }
    }

    @Override public File pasta() {
        File p = new File(c.getFilesDir(), "nuvem");
        p.mkdirs();
        return p;
    }

    private boolean transferindo, editando;
    private volatile boolean estavaNaNuvem;

    @Override public synchronized void ocupado(boolean sim) {
        transferindo = sim;
        Transferencia.liga(c, transferindo, editando);
    }

    @Override public synchronized void editando(boolean sim) {
        if (editando == sim) return;
        editando = sim;
        Transferencia.liga(c, transferindo, editando);
    }

    private MainActivity precisaDaTela() throws IOException {
        MainActivity t = tela;
        if (t == null) throw new Cliente.Aviso("Abra a tela do Dr Cloud e tente de novo.");
        return t;
    }

    boolean semLimiteDeBateria() {
        return c.getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(c.getPackageName());
    }

    @Override public JSONObject proprio(String acao, JSONObject j) throws Exception {
        JSONObject ok = new JSONObject();
        switch (acao) {
            case "modo": {
                String m = j.getString("modo");
                if (!modo().isEmpty() || !m.equals("usa") && !m.equals("guarda")) throw new Cliente.Aviso("A função deste aparelho já foi escolhida.");
                ajustes.edit().putString("modo", m).commit();
                Sincroniza.agenda(c);
                return ok;
            }
            case "permissoes": {
                boolean agora = modo().equals("usa") && cliente().naNuvem();
                if (agora != estavaNaNuvem) { // entrou na nuvem ou saiu dela: o app Arquivos refaz a lista de lugares
                    estavaNaNuvem = agora;
                    Documentos.avisaRaiz(c);
                }
                ok.put("avisos", c.getSystemService(NotificationManager.class).areNotificationsEnabled()).put("bateria", semLimiteDeBateria());
                return modo().equals("guarda") ? ok.put("arquivos", Environment.isExternalStorageManager()) : ok;
            }
            case "permite":
                precisaDaTela().permite(j.getString("qual"));
                return ok;
            case "ligaServidor":
                ligaServidor();
                return ok;
            case "noArquivos":
                if (j.has("sim")) {
                    ajustes.edit().putBoolean("noArquivos", j.optBoolean("sim")).commit();
                    Documentos.avisaRaiz(c);
                }
                return ok.put("sim", noArquivos());
            case "vizinhos":
                if (j.has("sim")) {
                    ajustes.edit().putBoolean("vizinhos", j.optBoolean("sim")).commit();
                    Vizinhos.liga(c);
                }
                return ok.put("sim", comVizinhos());
            case "lerQr": {
                String t = precisaDaTela().leQr();
                return t == null ? ok : ok.put("texto", t);
            }
            case "copia":
                c.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Dr Cloud", j.getString("texto")));
                return ok;
            case "atualizacao": return atualizacao.tela();
            case "procuraAtualizacao":
                EQUIPE.execute(() -> atualizacao.procura(false));
                return ok;
            case "atualiza":
                if (c.getPackageManager().canRequestPackageInstalls()) EQUIPE.execute(() -> atualizacao.procura(true));
                else precisaDaTela().permite("instalar");
                return ok;
            default: return null;
        }
    }

    // ---------- celular servidor ----------

    boolean ehServidor() {
        return modo().equals("guarda") && !ajustes.getString("pasta", "").isEmpty();
    }

    /** Os arquivos (cifrados) ficam na memória comum do celular quando ele deixa: assim sobrevivem a uma desinstalação. */
    private void ligaServidor() throws IOException, GeneralSecurityException {
        if (!modo().equals("guarda")) throw new Cliente.Aviso("Este aparelho não é um servidor.");
        String p = ajustes.getString("pasta", "");
        if (p.isEmpty()) p = Environment.isExternalStorageManager() ? new File(Environment.getExternalStorageDirectory(), "DrCloud").getPath() : new File(c.getFilesDir(), "servidor").getPath();
        else if (!p.startsWith(c.getFilesDir().getPath()) && !Environment.isExternalStorageManager()) throw new Cliente.Aviso("Permita \"Guardar na memória do celular\": é lá que os arquivos da nuvem estão.");
        ajustes.edit().putString("pasta", p).commit();
        abreServico();
        Servidor.liga(c);
    }

    synchronized Servico abreServico() throws IOException, GeneralSecurityException {
        if (servico == null) {
            File p = new File(ajustes.getString("pasta", ""));
            if (!p.isDirectory() && !p.mkdirs()) throw new IOException("Não consegui abrir a pasta da nuvem.");
            Util.gravaArquivo(new File(p, ".nomedia"), new byte[0]);
            servico = new Servico(p, cofre().identidade(), nomeDoAparelho(), Farol.PORTA, Farol.PORTA, this);
            Log.i(TAG, "servidor ligado");
        }
        return servico;
    }

    synchronized void fechaServico() {
        if (servico != null) servico.close();
        servico = null;
    }
}
