package com.tiago.drcloud;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.google.zxing.integration.android.IntentIntegrator;
import com.google.zxing.integration.android.IntentResult;

import java.io.IOException;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

/** A única tela. O desenho dela está em drcloud/web, o mesmo do PC. */
public class MainActivity extends Activity {
    private static final int ARQUIVOS = 71;

    WebView web;
    private Central central;
    private String casa = "";
    private boolean pronta, esperandoInstalar;
    private String linkPendente = "";
    private ValueCallback<Uri[]> escolha;
    private volatile ArrayBlockingQueue<String> qr;
    private View cheia;
    private WebChromeClient.CustomViewCallback saiDaCheia;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        central = Central.de(this);
        web = new WebView(this);
        int fundo = getColor(R.color.fundo);
        web.setBackgroundColor(fundo);
        setContentView(web);
        View pai = (View) web.getParent();
        pai.setBackgroundColor(fundo);
        pai.setOnApplyWindowInsetsListener((v, i) -> {
            Insets s = cheia != null ? Insets.NONE : i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(s.left, s.top, s.right, s.bottom);
            return WindowInsets.CONSUMED;
        });
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // só para ler o arquivo que a pessoa escolheu enviar
        s.setMediaPlaybackRequiresUserGesture(false); // o vídeo só toca quando a página manda, e ela só manda com um toque
        web.setWebViewClient(new Paginas());
        web.setWebChromeClient(new Extras());
        if (b == null) link(getIntent());
        central.tela = this;
        Servidor.liga(this);
        Vizinhos.liga(this);
        Sincroniza.agenda(this);
        abre();
    }

    private void abre() {
        try {
            casa = central.local().endereco();
            web.loadUrl(casa);
        } catch (IOException e) {
            Log.e(Central.TAG, "telas", e);
            finish();
        }
    }

    /** A tela só carrega o que o próprio app serve: nada da internet. */
    private final class Paginas extends WebViewClient {
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            return !r.getUrl().toString().startsWith(casa);
        }

        @Override public void onPageFinished(WebView v, String u) {
            pronta = true;
            if (!linkPendente.isEmpty()) mostraLink();
        }

        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            recreate();
            return true;
        }
    }

    private final class Extras extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> volta, FileChooserParams p) {
            if (escolha != null) escolha.onReceiveValue(null);
            escolha = volta;
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(i, ARQUIVOS);
                return true;
            } catch (ActivityNotFoundException e) {
                escolha = null;
                return false;
            }
        }

        /** Vídeo em tela cheia, deitado. */
        @SuppressLint("SourceLockedOrientationActivity")
        @Override public void onShowCustomView(View v, CustomViewCallback volta) {
            if (cheia != null) {
                volta.onCustomViewHidden();
                return;
            }
            cheia = v;
            saiDaCheia = volta;
            v.setBackgroundColor(Color.BLACK);
            ((ViewGroup) web.getParent()).addView(v, new ViewGroup.LayoutParams(-1, -1));
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            WindowInsetsController k = getWindow().getInsetsController();
            if (k != null) {
                k.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                k.hide(WindowInsets.Type.systemBars());
            }
            ((View) web.getParent()).requestApplyInsets();
        }

        @Override public void onHideCustomView() {
            if (cheia == null) return;
            ((ViewGroup) web.getParent()).removeView(cheia);
            cheia = null;
            saiDaCheia.onCustomViewHidden();
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            WindowInsetsController k = getWindow().getInsetsController();
            if (k != null) k.show(WindowInsets.Type.systemBars());
            ((View) web.getParent()).requestApplyInsets();
        }
    }

    @Override protected void onResume() {
        super.onResume();
        central.tela = this;
        boolean instala = esperandoInstalar && getPackageManager().canRequestPackageInstalls();
        esperandoInstalar = false;
        Central.EQUIPE.execute(() -> central.atualizacao.procura(instala)); // toda vez que o app abre
        web.evaluateJavascript("window.mudou&&mudou()", null);
    }

    @Override protected void onDestroy() {
        if (central.tela == this) central.tela = null;
        web.destroy();
        super.onDestroy();
    }

    @SuppressLint("GestureBackNavigation")
    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (cheia != null) {
            web.getWebChromeClient().onHideCustomView();
            return;
        }
        web.evaluateJavascript("window.voltar?voltar():false", r -> {
            if (!"true".equals(r)) moveTaskToBack(true);
        });
    }

    // ---------- link de arquivo tocado em outro app ----------

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        link(i);
        if (pronta && !linkPendente.isEmpty()) mostraLink();
    }

    private void link(Intent i) {
        String l = Intent.ACTION_VIEW.equals(i.getAction()) ? i.getDataString() : null;
        if (l != null && l.matches("drcloud:a\\?[0-9a-f]{32}(&t=\\d{1,6})?")) linkPendente = l;
    }

    private void mostraLink() {
        web.evaluateJavascript("abreLink('" + linkPendente + "')", null);
        linkPendente = "";
    }

    // ---------- permissões ----------

    void permite(String qual) {
        runOnUiThread(() -> {
            Uri eu = Uri.parse("package:" + getPackageName());
            switch (qual) {
                case "arquivos": vai(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, eu), new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION)); break;
                case "avisos":
                    // se já foi negado antes, o Android não pergunta de novo: só pelas configurações
                    if (Build.VERSION.SDK_INT >= 33 && !getPreferences(MODE_PRIVATE).getBoolean("pediuAvisos", false)) {
                        getPreferences(MODE_PRIVATE).edit().putBoolean("pediuAvisos", true).apply();
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
                    } else vai(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName()), new Intent(Settings.ACTION_SETTINGS));
                    break;
                case "bateria": bateria(eu); break;
                case "instalar":
                    esperandoInstalar = true;
                    vai(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, eu), new Intent(Settings.ACTION_SECURITY_SETTINGS));
                    break;
                default:
            }
        });
    }

    @SuppressLint("BatteryLife") // o servidor precisa responder com a tela apagada; não vai para a Play Store
    private void bateria(Uri eu) {
        vai(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, eu), new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
    }

    private void vai(Intent i, Intent reserva) {
        try {
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            startActivity(reserva);
        }
    }

    // ---------- QR code e escolha de arquivos ----------

    /** Abre a câmera e espera a leitura. Devolve null se a pessoa desistir. Não chamar da linha da tela. */
    String leQr() {
        ArrayBlockingQueue<String> q = new ArrayBlockingQueue<>(1);
        qr = q;
        runOnUiThread(() -> new IntentIntegrator(this).setDesiredBarcodeFormats(IntentIntegrator.QR_CODE).setPrompt("Aponte para o QR code do outro aparelho").setBeepEnabled(false).setOrientationLocked(false).initiateScan());
        try {
            String r = q.poll(5, TimeUnit.MINUTES);
            return r == null || r.isEmpty() ? null : r;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        }
    }

    @Override protected void onActivityResult(int k, int r, Intent d) {
        super.onActivityResult(k, r, d);
        if (k == ARQUIVOS) {
            Uri[] l = null;
            if (r == RESULT_OK && d != null) {
                ClipData c = d.getClipData();
                if (c != null) {
                    l = new Uri[c.getItemCount()];
                    for (int i = 0; i < l.length; i++) l[i] = c.getItemAt(i).getUri();
                } else if (d.getData() != null) l = new Uri[]{d.getData()};
            }
            if (escolha != null) escolha.onReceiveValue(l);
            escolha = null;
            return;
        }
        IntentResult q = IntentIntegrator.parseActivityResult(k, r, d);
        ArrayBlockingQueue<String> espera = qr;
        if (q != null && espera != null) espera.offer(q.getContents() == null ? "" : q.getContents());
    }
}
