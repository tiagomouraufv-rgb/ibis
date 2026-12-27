package com.tiago.paperleaf;

import android.Manifest;
import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.app.ActivityOptions;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.Display;
import android.view.DragAndDropPermissions;
import android.view.DragEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import androidx.core.content.FileProvider;
import androidx.webkit.WebViewAssetLoader;

import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Paperleaf: abre o app web (pasta assets/web) num WebView e oferece pontes nativas para salvar arquivos,
 * entrar na conta Google, usar o microfone e trocar dados com o Leitor de Pesquisa.
 * Nenhum servidor é aberto: os arquivos do app são entregues direto do APK.
 */
public class MainActivity extends Activity {

    private static final String HOST = "appassets.androidplatform.net";
    private static final String CHAVE = java.util.UUID.randomUUID().toString();   // nova a cada abertura do app
    private static final String START_URL = "https://" + HOST + "/assets/web/index.html";
    private static final String LEITOR = "com.tiago.leitorpesquisa";
    private static final int REQ_FILES = 1;
    private static final int REQ_SAVE = 2;
    private static final int REQ_AUDIO = 3;
    private static final int REQ_DRIVE = 4;
    private static final int REQ_CONTA = 41;
    private static final String DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private static final String ARRASTO = "application/x-leitor";   // trecho ou recorte arrastado do Leitor
    private static final String ROTA = "(home|art|nota|tema|tec)(/[A-Za-z0-9_-]{1,80})*(\\?[A-Za-z0-9_=&%.-]{0,200})?";
    private static WeakReference<MainActivity> aberta = new WeakReference<>(null);
    private static final List<WeakReference<MainActivity>> JANELAS = new CopyOnWriteArrayList<>();   // DeX, tela dividida

    private FrameLayout root;
    private WebView web;
    private WebViewAssetLoader assetLoader;
    private final Pasta pasta = new Pasta(this, this::jsCallback);
    private final DrCloud drcloud = new DrCloud(this, this::jsCallback);
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingPermission;
    private String pendingDriveId;
    private String pendingContaId;
    private byte[] pendingSaveBytes;
    private File pendingSaveFile;   // arquivo grande, já montado na pasta temporária
    private String pendingSaveId;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private Object backCallback;
    private View telaCheia;   // vídeo em tela cheia
    private WebChromeClient.CustomViewCallback fimTelaCheia;
    private String rota;   // página que um link do Leitor pediu para abrir

    /** Janela extra (JanelaActivity): o voltar, sem nada aberto, fecha a janela. */
    protected boolean janelaExtra() { return false; }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        aberta = new WeakReference<>(this);
        JANELAS.add(new WeakReference<>(this));
        root = new FrameLayout(this);
        web = new WebView(this);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        setupEdgeToEdge();

        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);   // permite inspecionar pelo chrome://inspect no PC
        }

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setUseWideViewPort(true);
        s.setSupportMultipleWindows(false);

        assetLoader = new WebViewAssetLoader.Builder()
                .setDomain(HOST)
                .addPathHandler("/assets/", new AssetHandler())
                .addPathHandler("/chave/", p -> chave())
                .addPathHandler("/pasta/", p -> pasta.ler(p))
                .build();
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        // a única página de fora é o vídeo do YouTube de uma nota; a ponte exige a chave (ver Bridge)
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setupBack();
        setupSoltar();
        lerRota(getIntent());
        String r = janelaExtra() ? getIntent().getStringExtra("rota") : null;
        web.loadUrl(START_URL + (r != null && r.matches(ROTA) ? "#/" + r : ""));
    }

    @Override
    protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        setIntent(i);
        if (lerRota(i)) js("window.__rota&&window.__rota()");
    }

    /** paperleaf://artigo|nota|tema|tecnica/ID?em=lugar, vindo do Leitor. */
    private synchronized boolean lerRota(Intent i) {
        Uri u = i == null || !Intent.ACTION_VIEW.equals(i.getAction()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0 ? null : i.getData();
        if (u == null || !"paperleaf".equals(u.getScheme()) || !InboxProvider.nomeOk(u.getLastPathSegment())) return false;
        String h = u.getHost(), q = u.getEncodedQuery();
        if (h == null || !h.matches("artigo|nota|tema|tecnica")) return false;
        rota = h + "/" + u.getLastPathSegment() + (q != null && q.matches("[A-Za-z0-9_=&%.-]{1,200}") ? "?" + q : "");
        return true;
    }

    /** Avisado pela caixa de entrada: chegou um pacote do Leitor. */
    static void chegou() {
        MainActivity a = aberta.get();
        if (a != null) a.js("window.__envio&&window.__envio()");
    }

    // ---------- tela inteira, respeitando barra de status, navegação e teclado ----------
    private void setupEdgeToEdge() {
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            w.setDecorFitsSystemWindows(false);
        } else {
            root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        w.setStatusBarColor(Color.TRANSPARENT);
        w.setNavigationBarColor(Color.TRANSPARENT);
        pintarBarras(noite());
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int l, t, r, b;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.ime() | WindowInsets.Type.displayCutout());
                l = i.left; t = i.top; r = i.right; b = i.bottom;
                v.setPadding(l, t, r, b);
                return WindowInsets.CONSUMED;
            } else {
                l = insets.getSystemWindowInsetLeft(); t = insets.getSystemWindowInsetTop();
                r = insets.getSystemWindowInsetRight(); b = insets.getSystemWindowInsetBottom();
                v.setPadding(l, t, r, b);
                return insets.consumeSystemWindowInsets();
            }
        });
    }

    private boolean noite() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    // fundo e ícones da barra de status sobre o azul do cabeçalho, nos dois temas
    @SuppressWarnings("deprecation")
    private void pintarBarras(boolean escuro) {
        root.setBackgroundColor(0xFF0F253A);
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            int m = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (c != null) c.setSystemBarsAppearance(0, m);
        } else {
            int f = root.getSystemUiVisibility(), m = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            root.setSystemUiVisibility(escuro ? f & ~m : f | m);
        }
    }

    @Override
    public void onConfigurationChanged(Configuration c) {
        super.onConfigurationChanged(c);
        js("window.__temaMudou&&window.__temaMudou()");
    }

    // ---------- botão voltar: primeiro o app fecha janelas e volta uma tela; se não houver nada, vai para o fundo ----------
    private void setupBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            OnBackInvokedCallback cb = this::handleBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, cb);
            backCallback = cb;
        }
    }

    private void handleBack() {
        if (telaCheia != null) { if (fimTelaCheia != null) fimTelaCheia.onCustomViewHidden(); return; }   // sai da tela cheia do vídeo
        web.evaluateJavascript("(window.__voltar&&window.__voltar())?'1':'0'", v -> {
            if ("\"1\"".equals(v)) return;
            if (janelaExtra()) finishAndRemoveTask();
            else moveTaskToBack(true);
        });
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        handleBack();   // Android 12 ou anterior
    }

    // ---------- arrastar do Leitor e soltar aqui (telas lado a lado, DeX) ----------
    private void setupSoltar() {
        web.setOnDragListener((v, ev) -> {
            ClipDescription d = ev.getClipDescription();
            if (d == null || !d.hasMimeType(ARRASTO)) return false;   // de outros apps, o próprio WebView cuida
            if (ev.getAction() == DragEvent.ACTION_DROP) soltou(ev);
            return true;
        });
    }

    private void soltou(DragEvent ev) {
        final float dens = getResources().getDisplayMetrics().density;
        final float x = ev.getX() / dens, y = ev.getY() / dens;
        ClipData c = ev.getClipData();
        if (c == null || c.getItemCount() == 0) return;
        ClipDescription d = c.getDescription();
        final String json = d != null && d.getExtras() != null ? d.getExtras().getString("leitor", "") : "";
        final Uri uri = c.getItemAt(0).getUri();
        if (uri == null) { entregar(x, y, json, "", ""); return; }
        final DragAndDropPermissions perm = requestDragAndDropPermissions(ev);
        io.execute(() -> {
            String b64 = "", mime = "";
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new IOException("sem acesso à figura");
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) {
                    bo.write(buf, 0, n);
                    if (bo.size() > 25_000_000) throw new IOException("a figura é grande demais");
                }
                b64 = Base64.encodeToString(bo.toByteArray(), Base64.NO_WRAP);
                String t = getContentResolver().getType(uri);
                mime = t != null ? t : "image/png";
            } catch (Exception e) {
                toast("Não consegui ler o que foi solto: " + e.getMessage());
                return;
            } finally {
                if (perm != null) runOnUiThread(perm::release);
            }
            entregar(x, y, json, b64, mime);
        });
    }

    private void entregar(float x, float y, String json, String b64, String mime) {
        js("window.__nativeDrop&&window.__nativeDrop(" + x + "," + y + "," + JSONObject.quote(json) + "," + JSONObject.quote(b64) + "," + JSONObject.quote(mime) + ")");
    }

    // ---------- outra janela (DeX, telas lado a lado) ----------
    private void abrirJanela(String r) {
        Intent i = new Intent(this, JanelaActivity.class);
        if (r != null && r.matches(ROTA)) i.putExtra("rota", r);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NEW_DOCUMENT
                | Intent.FLAG_ACTIVITY_MULTIPLE_TASK | Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT);
        Display outra = outraTela();   // DeX com monitor: a janela nova abre na outra tela
        if (outra != null) {
            try {
                startActivity(i, ActivityOptions.makeBasic().setLaunchDisplayId(outra.getDisplayId()).toBundle());
                return;
            } catch (Exception e) { /* o sistema não deixou: abre na tela atual */ }
        }
        try { startActivity(i); } catch (Exception e) { toast("Não foi possível abrir outra janela: " + e.getMessage()); }
    }

    @SuppressWarnings("deprecation")
    private Display outraTela() {
        DisplayManager dm = (DisplayManager) getSystemService(Context.DISPLAY_SERVICE);
        if (dm == null) return null;
        Display minha = Build.VERSION.SDK_INT >= 30 ? getDisplay() : getWindowManager().getDefaultDisplay();
        int id = minha != null ? minha.getDisplayId() : Display.DEFAULT_DISPLAY;
        for (Display d : dm.getDisplays()) {
            if (d.getDisplayId() == id || d.getState() != Display.STATE_ON || (d.getFlags() & Display.FLAG_PRIVATE) != 0) continue;
            return d;
        }
        return null;
    }

    // Resposta sem permissão para outras origens: o vídeo não consegue ler.
    private static WebResourceResponse chave() {
        WebResourceResponse r = new WebResourceResponse("application/json", "utf-8",
                new java.io.ByteArrayInputStream(("{\"chave\":\"" + CHAVE + "\"}").getBytes(StandardCharsets.UTF_8)));
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-store");
        h.put("X-Content-Type-Options", "nosniff");
        h.put("Cross-Origin-Resource-Policy", "same-origin");
        r.setResponseHeaders(h);
        return r;
    }

    // ---------- arquivos do app (assets/web) ----------
    private class AssetHandler implements WebViewAssetLoader.PathHandler {
        @Override
        public WebResourceResponse handle(String path) {
            String p = path;
            int q = p.indexOf('?');
            if (q >= 0) p = p.substring(0, q);
            if (p.isEmpty() || p.endsWith("/")) p = p + "index.html";
            try {
                InputStream in = getAssets().open(p);
                String mime = mimeOf(p);
                boolean text = mime.startsWith("text/") || mime.contains("json") || mime.contains("javascript");
                WebResourceResponse r = new WebResourceResponse(mime, text ? "utf-8" : null, in);
                Map<String, String> h = new HashMap<>();
                h.put("Cache-Control", "no-cache");
                r.setResponseHeaders(h);
                return r;
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), null);
            }
        }
    }

    private static String mimeOf(String p) {
        String n = p.toLowerCase(Locale.ROOT);
        if (n.endsWith(".html")) return "text/html";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "text/javascript";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".webmanifest")) return "application/manifest+json";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".md")) return "text/markdown";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return assetLoader.shouldInterceptRequest(request.getUrl());
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            if (HOST.equals(u.getHost())) return false;
            // o vídeo de uma nota toca dentro dela
            if (!request.isForMainFrame() && "https".equals(u.getScheme()) && "www.youtube-nocookie.com".equals(u.getHost())) return false;
            openExternal(u.toString());   // sites abrem fora do app
            return true;
        }

        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // o motor do WebView caiu (falta de memória, por exemplo): recria a tela
            root.removeView(web);
            web.destroy();
            web = null;
            recreate();
            return true;
        }
    }

    private class Chrome extends WebChromeClient {
        // vídeo (YouTube) em tela cheia
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (telaCheia != null) { callback.onCustomViewHidden(); return; }
            telaCheia = view;
            fimTelaCheia = callback;
            root.addView(view, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
            web.setVisibility(View.GONE);
            if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) getWindow().getInsetsController().hide(WindowInsets.Type.systemBars());
        }

        @Override
        public void onHideCustomView() {
            if (telaCheia == null) return;
            root.removeView(telaCheia);
            telaCheia = null;
            web.setVisibility(View.VISIBLE);
            if (Build.VERSION.SDK_INT >= 30 && getWindow().getInsetsController() != null) getWindow().getInsetsController().show(WindowInsets.Type.systemBars());
            if (fimTelaCheia != null) fimTelaCheia.onCustomViewHidden();
            fimTelaCheia = null;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            String joined = String.join(",", params.getAcceptTypes()).toLowerCase(Locale.ROOT);
            List<String> mimes = new ArrayList<>();
            if (joined.contains("image")) mimes.add("image/*");
            if (joined.contains("pdf")) mimes.add("application/pdf");
            if (joined.contains("video")) mimes.add("video/*");
            if (joined.contains("audio")) mimes.add("audio/*");
            if (joined.contains("html")) mimes.add("text/html");
            if (joined.contains("zip")) {
                mimes.add("application/zip");
                mimes.add("application/x-zip-compressed");
                mimes.add("application/octet-stream");
            }
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mimes.size() == 1 ? mimes.get(0) : "*/*");
            if (mimes.size() > 1) i.putExtra(Intent.EXTRA_MIME_TYPES, mimes.toArray(new String[0]));
            if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
                startActivityForResult(i, REQ_FILES);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                return false;
            }
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            for (String r : request.getResources()) {
                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(r)) {
                    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        pendingPermission = request;
                        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
                    }
                    return;
                }
            }
            request.deny();
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_AUDIO && pendingPermission != null) {
            if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
                pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else {
                pendingPermission.deny();
                toast("Sem permissão do microfone. Ative em Configurações do Android > Apps > Paperleaf > Permissões.");
            }
            pendingPermission = null;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILES) {
            Uri[] out = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    ClipData c = data.getClipData();
                    out = new Uri[c.getItemCount()];
                    for (int k = 0; k < c.getItemCount(); k++) out[k] = c.getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    out = new Uri[]{data.getData()};
                }
            }
            if (fileCallback != null) fileCallback.onReceiveValue(out);
            fileCallback = null;
        } else if (requestCode == Pasta.REQ) {
            pasta.resultado(resultCode, data);
        } else if (requestCode == REQ_CONTA) {
            final String id = pendingContaId;
            pendingContaId = null;
            String nome = resultCode == RESULT_OK && data != null ? data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME) : null;
            jsCallback(id, nome != null, nome == null ? "" : nome);
        } else if (requestCode == REQ_DRIVE) {
            final String id = pendingDriveId;
            pendingDriveId = null;
            if (resultCode != RESULT_OK || data == null) {
                // o Google às vezes fecha a janela sozinho (cliente Android não reconhecido, conta sem permissão…):
                // tenta ler o motivo para mostrar o código
                String why = "";
                if (data != null) {
                    try { Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data); }
                    catch (ApiException e) { why = " (código " + e.getStatusCode() + (e.getMessage() != null ? ": " + e.getMessage() : "") + ")"; }
                    catch (Exception e) { why = " (" + e.getClass().getSimpleName() + ")"; }
                }
                jsCallback(id, false, "Login cancelado" + why + " [resultado " + resultCode + (data == null ? ", sem dados" : "") + "].");
                return;
            }
            try {
                AuthorizationResult r = Identity.getAuthorizationClient(this).getAuthorizationResultFromIntent(data);
                if (r.getAccessToken() != null) jsCallback(id, true, r.getAccessToken());
                else jsCallback(id, false, "O Google não devolveu o acesso ao Drive.");
            } catch (ApiException e) {
                jsCallback(id, false, "Login recusado pelo Google (código " + e.getStatusCode() + "). Confira o cliente Android no Google Cloud (Configurações > Google Drive).");
            }
        } else if (requestCode == REQ_SAVE) {
            final String id = pendingSaveId;
            final byte[] bytes = pendingSaveBytes;
            final File file = pendingSaveFile;
            pendingSaveId = null;
            pendingSaveBytes = null;
            pendingSaveFile = null;
            if (resultCode != RESULT_OK || data == null || data.getData() == null || (bytes == null && file == null)) {
                jsCallback(id, false, "Cancelado.");
                return;
            }
            final Uri uri = data.getData();
            io.execute(() -> {
                try (OutputStream os = getContentResolver().openOutputStream(uri, "wt")) {
                    if (os == null) throw new IOException("sem acesso ao destino");
                    if (file == null) os.write(bytes);
                    else try (InputStream in = new FileInputStream(file)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) os.write(buf, 0, n);
                    }
                    jsCallback(id, true, "");
                } catch (Exception e) {
                    jsCallback(id, false, "Erro ao salvar: " + e.getMessage());
                }
            });
        }
    }

    // ---------- atualização do app ----------
    private static final String UPDATE_URL = "https://github\\.com/tiagomouraufv-rgb/ibis/releases/download/paperleaf-v[0-9.]+/Paperleaf-[0-9.]+\\.apk";

    private void installUpdate(String id, String url) {
        if (url == null || !url.matches(UPDATE_URL)) { jsCallback(id, false, "Endereço de atualização inválido."); return; }
        if (!getPackageManager().canRequestPackageInstalls()) {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                    jsCallback(id, false, "Ligue “Permitir desta fonte” na tela que abriu, volte ao Paperleaf e toque de novo em “Baixar e instalar”. Só é preciso uma vez.");
                } catch (ActivityNotFoundException e) {
                    jsCallback(id, false, "Nas configurações do Android, permita que o Paperleaf instale apps desconhecidos e tente de novo.");
                }
            });
            return;
        }
        new Thread(() -> {
            File dir = new File(getCacheDir(), "shared/update");
            File f = new File(dir, "Paperleaf.apk");
            HttpURLConnection c = null;
            try {
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("sem espaço para baixar");
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(30000);
                if (c.getResponseCode() != 200) throw new IOException("o GitHub respondeu " + c.getResponseCode());
                long total = c.getContentLengthLong(), done = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[65536];
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        int p = total > 0 ? (int) (done * 100 / total) : 0;
                        if (p != last) { last = p; js("window.__updProgress&&window.__updProgress(" + p + ")"); }
                    }
                }
                if (total > 0 && done != total) throw new IOException("o download foi interrompido");
                PackageInfo pi = getPackageManager().getPackageArchiveInfo(f.getAbsolutePath(), 0);
                if (pi == null || !getPackageName().equals(pi.packageName)) throw new IOException("o arquivo baixado não é o Paperleaf");
                Uri uri = FileProvider.getUriForFile(this, getPackageName() + ".files", f);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                runOnUiThread(() -> {
                    try { startActivity(i); jsCallback(id, true, ""); }
                    catch (Exception e) { jsCallback(id, false, "Não consegui abrir o instalador: " + e.getMessage()); }
                });
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                jsCallback(id, false, "Não consegui baixar: " + e.getMessage());
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    // ---------- pontes chamadas pelo app (JavaScript) ----------
    // Um vídeo do YouTube dentro de uma nota é uma página de fora, e o Android oferece esta ponte a ela também.
    // Por isso cada chamada traz a chave, que só os arquivos do próprio app conseguem ler (https://HOST/chave/, mesma origem).
    private class Bridge {
        private boolean minha(String k) { return CHAVE.equals(k); }

        // ---------- pasta do Syncthing (Pasta.java) ----------
        @JavascriptInterface public void drcloudPega(String id, boolean novo, String k) { if (minha(k)) drcloud.pega(id, novo); }
        @JavascriptInterface public String pastaNome(String k) { return minha(k) ? pasta.nome() : ""; }
        @JavascriptInterface public void pastaEscolher(String id, String k) { if (minha(k)) pasta.escolher(id); }
        @JavascriptInterface public void pastaAceitar(String k) { if (minha(k)) pasta.aceitar(); }
        @JavascriptInterface public void pastaCancelar(String k) { if (minha(k)) pasta.cancelar(); }
        @JavascriptInterface public void pastaEsquecer(String k) { if (minha(k)) pasta.esquecer(); }
        @JavascriptInterface public void pastaLista(String id, String sub, String k) { if (minha(k)) pasta.lista(id, sub); }
        @JavascriptInterface public boolean pastaParte(String ref, String b64, boolean inicio, String k) { return minha(k) && pasta.parte(ref, b64, inicio); }
        @JavascriptInterface public void pastaGravar(String id, String ref, String sub, String nome, String k) { if (minha(k)) pasta.gravar(id, ref, sub, nome); }
        @JavascriptInterface public void pastaApagar(String id, String sub, String nome, String k) { if (minha(k)) pasta.apagar(id, sub, nome); }

        // Login do Google para o Drive (sincronização). interactive=false: só renova sem mostrar nada.
        @JavascriptInterface
        public void driveToken(String id, boolean interactive, String conta, String k) {
            if (!minha(k)) return;
            runOnUiThread(() -> {
                AuthorizationRequest.Builder pedido = AuthorizationRequest.builder()
                        .setRequestedScopes(Collections.singletonList(new Scope(DRIVE_SCOPE)));
                // sem conta escolhida, vale a que o Google já usa para este app
                if (conta != null && !conta.isEmpty()) pedido.setAccount(new Account(conta, "com.google"));
                Identity.getAuthorizationClient(MainActivity.this).authorize(pedido.build())
                        .addOnSuccessListener(res -> {
                            if (res.hasResolution()) {
                                if (!interactive || res.getPendingIntent() == null) { jsCallback(id, false, "need-consent"); return; }
                                try {
                                    pendingDriveId = id;
                                    startIntentSenderForResult(res.getPendingIntent().getIntentSender(), REQ_DRIVE, null, 0, 0, 0, null);
                                } catch (IntentSender.SendIntentException e) {
                                    pendingDriveId = null;
                                    jsCallback(id, false, "Não consegui abrir o login: " + e.getMessage());
                                }
                            } else {
                                jsCallback(id, true, res.getAccessToken());
                            }
                        })
                        .addOnFailureListener(e -> jsCallback(id, false, "Falha no login do Google: " + e.getMessage()));
            });
        }

        // Janela do Android com as contas Google do aparelho. Devolve o e-mail escolhido; vazio se cancelou.
        @JavascriptInterface
        public void escolherConta(String id, String agora, String k) {
            if (!minha(k)) return;
            runOnUiThread(() -> {
                if (pendingContaId != null) jsCallback(pendingContaId, false, "");
                pendingContaId = id;
                Account a = agora == null || agora.isEmpty() ? null : new Account(agora, "com.google");
                try {
                    startActivityForResult(AccountManager.newChooseAccountIntent(a, null, new String[]{"com.google"}, null, null, null, null), REQ_CONTA);
                } catch (ActivityNotFoundException e) {
                    pendingContaId = null;
                    jsCallback(id, false, "Este aparelho não abriu a lista de contas Google.");
                }
            });
        }

        @JavascriptInterface
        public void saveFile(String id, String b64, String name, String mime, String k) {
            if (!minha(k)) return;
            final byte[] bytes;
            try { bytes = Base64.decode(b64, Base64.DEFAULT); } catch (Exception e) { jsCallback(id, false, "Arquivo inválido."); return; }
            runOnUiThread(() -> salvarComo(id, bytes, null, name, mime));
        }

        private void salvarComo(String id, byte[] bytes, File file, String name, String mime) {
            if (pendingSaveId != null) jsCallback(pendingSaveId, false, "Cancelado.");
            pendingSaveId = id;
            pendingSaveBytes = bytes;
            pendingSaveFile = file;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
            i.putExtra(Intent.EXTRA_TITLE, name);
            try {
                startActivityForResult(i, REQ_SAVE);
            } catch (ActivityNotFoundException e) {
                pendingSaveId = null;
                pendingSaveBytes = null;
                pendingSaveFile = null;
                jsCallback(id, false, "Não foi possível abrir o “Salvar como”.");
            }
        }

        // ---- arquivos grandes (vídeo ou PDF suplementar, cópia .zip) ----
        // Chegam em pedaços a uma pasta temporária do app. De lá o tocador ou o Leitor abre, só para leitura.
        private File anexo(String ref, String name) {
            if (!InboxProvider.nomeOk(ref) || name == null) return null;
            String n = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
            if (n.isEmpty() || n.startsWith(".") || n.length() > 120) return null;
            return new File(new File(getCacheDir(), "shared/anexos/" + ref), n);
        }

        @JavascriptInterface
        public boolean arqTem(String ref, String name, String size, String k) {
            if (!minha(k)) return false;
            File f = anexo(ref, name);
            return f != null && f.isFile() && String.valueOf(f.length()).equals(size);
        }

        @JavascriptInterface
        public boolean arqParte(String ref, String name, String b64, boolean inicio, String k) {
            if (!minha(k)) return false;
            File f = anexo(ref, name);
            if (f == null) return false;
            File dir = f.getParentFile();
            if (inicio) {
                // sai o que ficou de outros dias
                File[] velhos = dir.getParentFile().listFiles();
                if (velhos != null) for (File d : velhos) if (System.currentTimeMillis() - d.lastModified() > 86400000L) {
                    File[] fs = d.listFiles();
                    //noinspection ResultOfMethodCallIgnored
                    if (fs != null) for (File x : fs) x.delete();
                    //noinspection ResultOfMethodCallIgnored
                    d.delete();
                }
                if (!dir.isDirectory() && !dir.mkdirs()) return false;
            }
            try (FileOutputStream os = new FileOutputStream(f, !inicio)) {
                os.write(Base64.decode(b64, Base64.DEFAULT));
                return true;
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                return false;
            }
        }

        // sup vazio: abre no app do aparelho (o tocador de vídeo). Com sup: abre no Leitor, que recebe de que artigo é o PDF.
        @JavascriptInterface
        public void arqAbrir(String id, String ref, String name, String mime, String sup, String k) {
            if (!minha(k)) return;
            File f = anexo(ref, name);
            if (f == null || !f.isFile()) { jsCallback(id, false, "O arquivo não está aqui."); return; }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            if (sup != null && !sup.isEmpty()) {
                try {
                    if (getPackageManager().getPackageInfo(LEITOR, 0).versionCode < 42) { jsCallback(id, false, "antigo"); return; }
                } catch (PackageManager.NameNotFoundException e) { jsCallback(id, false, "ausente"); return; }
                i.setPackage(LEITOR);
                i.putExtra("suplementar", sup);
            }
            try { i.setDataAndType(FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".files", f), mime); }
            catch (Exception e) { jsCallback(id, false, "Não consegui abrir: " + e.getMessage()); return; }
            runOnUiThread(() -> {
                try { startActivity(i); jsCallback(id, true, ""); }
                catch (ActivityNotFoundException e) { jsCallback(id, false, "sem app"); }
                catch (Exception e) { jsCallback(id, false, "Não consegui abrir: " + e.getMessage()); }
            });
        }

        @JavascriptInterface
        public void arqSalvar(String id, String ref, String name, String mime, String k) {
            if (!minha(k)) return;
            File f = anexo(ref, name);
            if (f == null || !f.isFile()) { jsCallback(id, false, "O arquivo não ficou pronto."); return; }
            runOnUiThread(() -> salvarComo(id, null, f, name, mime));
        }

        // Atualização: baixa o APK do repositório e abre o instalador. O Android só aceita por cima
        // um APK assinado com a mesma chave deste app.
        @JavascriptInterface
        public void installUpdate(String id, String url, String k) { if (!minha(k)) return; MainActivity.this.installUpdate(id, url); }

        @JavascriptInterface
        public void openExternal(String url, String k) { if (!minha(k)) return; runOnUiThread(() -> MainActivity.this.openExternal(url)); }

        // Abre o Leitor de Pesquisa num artigo. false: não está instalado, ou é de antes da 1.16.0.
        @JavascriptInterface
        public boolean openLeitor(String uri, String k) {
            if (!minha(k)) return false;
            if (uri == null || !uri.startsWith("leitor://abrir?")) return false;
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(uri));
            i.setPackage(LEITOR);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (i.resolveActivity(getPackageManager()) == null) return false;
            runOnUiThread(() -> {
                try { startActivity(i); } catch (Exception e) { toast("Não consegui abrir o Glaux: " + e.getMessage()); }
            });
            return true;
        }

        @JavascriptInterface
        public void copyText(String text, String k) {
            if (!minha(k)) return;
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) cm.setPrimaryClip(ClipData.newPlainText("Paperleaf", text));
            });
        }

        @JavascriptInterface
        public boolean isNight() { return noite(); }

        @JavascriptInterface
        public void setDark(boolean on) { runOnUiThread(() -> pintarBarras(on)); }

        @JavascriptInterface
        public String deviceInfo(String k) {
            if (!minha(k)) return "";
            try {
                String name = Settings.Global.getString(getContentResolver(), Settings.Global.DEVICE_NAME);
                return new JSONObject().put("name", name == null ? "" : name).put("model", Build.MODEL)
                        .put("manufacturer", Build.MANUFACTURER).put("sdk", Build.VERSION.SDK_INT).toString();
            } catch (Exception e) { return "{}"; }
        }

        @JavascriptInterface
        public String rotaPendente(String k) {
            if (!minha(k)) return "";
            synchronized (MainActivity.this) { String r = rota; rota = null; return r == null ? "" : r; }
        }

        // ---- mais de uma janela ----
        @JavascriptInterface
        public void novaJanela(String r, String k) { if (!minha(k)) return; runOnUiThread(() -> abrirJanela(r)); }

        // recado de uma janela para as outras: "esta nota mudou"
        @JavascriptInterface
        public void transmitir(String json, String k) {
            if (!minha(k)) return;
            String c = "window.__janMsg&&window.__janMsg(" + JSONObject.quote(json) + ")";
            for (WeakReference<MainActivity> w : JANELAS) {
                MainActivity a = w.get();
                if (a != null && a != MainActivity.this) a.js(c);
            }
        }

        // o que há no Leitor (títulos, sumários), para montar links
        @JavascriptInterface
        public String leitorIndice(String k) { return minha(k) ? ler(InboxProvider.doLeitor(MainActivity.this)) : ""; }

        // ---- resumo para o Leitor conferir o que já está aqui ----
        @JavascriptInterface
        public void guardarIndice(String json, String k) {
            if (!minha(k)) return;
            File f = InboxProvider.indice(MainActivity.this), t = new File(f.getPath() + ".parte");
            io.execute(() -> {
                try (FileOutputStream os = new FileOutputStream(t)) { os.write(json.getBytes(StandardCharsets.UTF_8)); }
                catch (Exception e) { return; }   // fica o resumo anterior
                //noinspection ResultOfMethodCallIgnored
                t.renameTo(f);
            });
        }

        // ---- caixa de entrada: pacotes que o Leitor deixou ----
        @JavascriptInterface
        public String inboxList(String k) {
            if (!minha(k)) return "";
            String[] n = InboxProvider.pasta(MainActivity.this).list((d, f) -> f.endsWith(".json"));
            if (n == null) return "[]";
            Arrays.sort(n);
            return new JSONArray(Arrays.asList(n)).toString();
        }

        @JavascriptInterface
        public String inboxRead(String name, String k) {
            if (!minha(k)) return "";
            return ler(entrada(name));
        }

        private String ler(File f) {
            if (f == null || !f.isFile()) return "";
            try (InputStream in = new FileInputStream(f)) {
                ByteArrayOutputStream bo = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) bo.write(buf, 0, n);
                return new String(bo.toByteArray(), StandardCharsets.UTF_8);
            } catch (IOException e) { return ""; }
        }

        // o pacote já está guardado no Paperleaf: tira da caixa de entrada
        @JavascriptInterface
        public void inboxDone(String name, String k) {
            if (!minha(k)) return;
            File f = entrada(name);
            //noinspection ResultOfMethodCallIgnored
            if (f != null) f.delete();
        }

        private File entrada(String name) {
            if (name == null || !name.endsWith(".json") || !InboxProvider.nomeOk(name.substring(0, name.length() - 5))) return null;
            return new File(InboxProvider.pasta(MainActivity.this), name);
        }
    }

    // ---------- utilidades ----------
    private void openExternal(String url) {
        if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(i);
        } catch (ActivityNotFoundException e) {
            toast("Nenhum app abre este endereço.");
        }
    }

    void js(String code) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(code, null); });
    }

    private void jsCallback(String id, boolean ok, String msg) {
        if (id == null) return;
        js("window.__nativeCb&&window.__nativeCb(" + JSONObject.quote(id) + "," + ok + "," + JSONObject.quote(msg == null ? "" : msg) + ")");
    }

    private void toast(String msg) {
        runOnUiThread(() -> Toast.makeText(this, msg, Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        aberta = new WeakReference<>(this);
        chegou();
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCallback);
        }
        for (WeakReference<MainActivity> w : JANELAS) if (w.get() == null || w.get() == this) JANELAS.remove(w);
        if (aberta.get() == this) aberta = JANELAS.isEmpty() ? new WeakReference<>(null) : JANELAS.get(0);
        io.shutdown();
        pasta.fim();
        drcloud.fim();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
