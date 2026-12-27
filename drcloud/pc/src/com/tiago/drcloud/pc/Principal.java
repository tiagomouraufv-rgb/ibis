package com.tiago.drcloud.pc;

import com.sun.jna.platform.win32.Advapi32Util;
import com.sun.jna.platform.win32.Kernel32;
import com.sun.jna.platform.win32.WinBase;
import com.sun.jna.platform.win32.WinReg;
import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;
import com.tiago.drcloud.nucleo.Atualizacao;
import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Farol;
import com.tiago.drcloud.nucleo.Identidade;
import com.tiago.drcloud.nucleo.Local;
import com.tiago.drcloud.nucleo.Ponte;
import com.tiago.drcloud.nucleo.Servico;
import com.tiago.drcloud.nucleo.Util;

import java.awt.Desktop;
import java.awt.GraphicsEnvironment;
import java.awt.Image;
import java.awt.MenuItem;
import java.awt.PopupMenu;
import java.awt.SystemTray;
import java.awt.TrayIcon;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.PrintStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.Proxy;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

import javax.imageio.ImageIO;

/** Dr Cloud no PC: um aparelho comum da nuvem. A janela é uma página do próprio programa, aberta no Edge ou no Chrome. */
public final class Principal implements Local.Casca, Cliente.Dono {
    private static final boolean WINDOWS = System.getProperty("os.name").startsWith("Windows");

    /** Aberto pelo Windows ao ligar o PC: fica perto do relógio, sem janela. */
    private static final String FUNDO = "--fundo", INICIO = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

    private final File pasta, abertos;
    private final Properties versao = new Properties();
    private final Cliente cliente;
    private final Local local;
    private final Atualizacao atualizacao;
    private TrayIcon icone;

    private static File pastaDoPrograma() {
        String p = System.getProperty("drcloud.pasta"), l = System.getenv("LOCALAPPDATA");
        return p != null ? new File(p) : l != null ? new File(l, "DrCloud") : new File(System.getProperty("user.home"), ".local/share/drcloud");
    }

    public static void main(String[] a) throws Exception {
        File pasta = pastaDoPrograma();
        pasta.mkdirs();
        if (WINDOWS) {
            // programa sem janela preta: o que der errado fica anotado aqui
            PrintStream s = new PrintStream(Files.newOutputStream(new File(pasta, "ultimo-uso.txt").toPath()), true, "UTF-8");
            System.setErr(s);
            System.setOut(s);
        }
        String link = a.length > 0 && a[0].matches("drcloud:a\\?[0-9a-f]{32}(&t=\\d{1,6})?") ? a[0] : "";
        boolean fundo = a.length > 0 && a[0].equals(FUNDO);
        String outro = jaAberto(new File(pasta, "aberto.txt"));
        if (outro != null) {
            if (!fundo) janela(pasta, outro, link);
            return;
        }
        new Principal(pasta).roda(link, fundo);
    }

    /** Se o programa já estiver aberto, devolve o endereço dele em vez de abrir outro. */
    private static String jaAberto(File f) {
        try {
            String u = new String(Util.leArquivo(f), StandardCharsets.UTF_8);
            HttpURLConnection c = (HttpURLConnection) new URL(u + "api/estado").openConnection(Proxy.NO_PROXY);
            c.setConnectTimeout(1000);
            c.setReadTimeout(5000);
            c.setDoOutput(true);
            c.getOutputStream().write('{');
            c.getOutputStream().write('}');
            return c.getResponseCode() == 200 ? u : null;
        } catch (IOException | RuntimeException naoEsta) {
            return null;
        }
    }

    private Principal(File pasta) throws IOException, GeneralSecurityException {
        this.pasta = pasta;
        try (InputStream in = Principal.class.getResourceAsStream("/versao.properties")) {
            versao.load(in);
        }
        abertos = new File(pasta, "abertos");
        limpaAbertos();
        Cofre cofre = new Cofre();
        Identidade eu = cofre.identidade(new File(pasta, "identidade.bin"));
        String nome;
        try {
            nome = "PC " + InetAddress.getLocalHost().getHostName();
        } catch (IOException semNome) {
            nome = "PC";
        }
        cliente = new Cliente(pasta, eu, cofre, nome, WINDOWS ? "Windows" : System.getProperty("os.name"), Integer.getInteger("drcloud.farol", Farol.PORTA), this);
        atualizacao = new Atualizacao(Long.parseLong(versao.getProperty("codigo")), "pc", new File(pasta, "DrCloud-novo.msi"), this::instala);
        local = new Local(this, Integer.getInteger("drcloud.porta", 0));
        local.edicao(); // o que foi mudado e ainda não subiu, sobe agora
        try {
            local.ponte(this, Integer.getInteger("drcloud.ponte", Ponte.PORTA_PC));
        } catch (IOException ocupada) {
            System.err.println("Outro programa usa a porta " + Ponte.PORTA_PC + ": o Glaux e o Paperleaf não acham o Dr Cloud neste PC.");
        }
        Util.gravaArquivo(new File(pasta, "aberto.txt"), Util.utf(local.endereco()));
    }

    private void limpaAbertos() {
        File[] l = abertos.listFiles();
        if (l != null) for (File d : l) {
            File[] m = d.listFiles();
            if (m != null) for (File f : m) {
                f.setWritable(true);
                f.delete();
            }
            d.delete();
        }
    }

    private void roda(String link, boolean fundo) throws Exception {
        registraLinks();
        ScheduledExecutorService r = Executors.newSingleThreadScheduledExecutor();
        // com a janela fechada, continua perto do relógio e avisa de aparelho novo
        r.scheduleWithFixedDelay(() -> {
            if (cliente.naNuvem() && local.paradaHa() > 60000) local.sincroniza(false);
        }, 5, 60, TimeUnit.SECONDS);
        r.scheduleWithFixedDelay(() -> {
            if (WINDOWS) atualizacao.procura(false);
        }, 0, 12, TimeUnit.HOURS);
        if (System.getProperty("drcloud.semJanela") != null) {
            System.out.println(local.endereco());
            return;
        }
        boolean noRelogio = poeIcone();
        if (noRelogio && fundo) return;
        Process p = janela(pasta, local.endereco(), link);
        if (noRelogio) return;
        if (p != null) p.waitFor();
        do Thread.sleep(3000); while (local.paradaHa() < 20000 || local.trabalhando());
        sai();
    }

    private void sai() {
        new File(pasta, "aberto.txt").delete();
        limpaAbertos();
        System.exit(0);
    }

    private boolean poeIcone() {
        if (GraphicsEnvironment.isHeadless() || !SystemTray.isSupported()) return false;
        try (InputStream in = pagina("img/icone.jpg")) {
            Image i = ImageIO.read(in);
            java.awt.Dimension d = SystemTray.getSystemTray().getTrayIconSize();
            PopupMenu m = new PopupMenu();
            MenuItem abrir = new MenuItem("Abrir o Dr Cloud"), sair = new MenuItem("Sair");
            abrir.addActionListener(e -> janela(pasta, local.endereco(), ""));
            sair.addActionListener(e -> sai());
            m.add(abrir);
            m.add(sair);
            icone = new TrayIcon(i.getScaledInstance(d.width, d.height, Image.SCALE_SMOOTH), "Dr Cloud", m);
            icone.addActionListener(e -> janela(pasta, local.endereco(), ""));
            SystemTray.getSystemTray().add(icone);
            return true;
        } catch (IOException | java.awt.AWTException e) {
            icone = null;
            return false;
        }
    }

    /** Janela própria, com um perfil separado do navegador do dia a dia. */
    private static Process janela(File pasta, String endereco, String link) {
        String u = endereco + (link.isEmpty() ? "" : "#" + link);
        List<File> onde = new ArrayList<>();
        for (String v : new String[]{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"}) {
            String d = System.getenv(v);
            if (d == null) continue;
            onde.add(new File(d, "Microsoft/Edge/Application/msedge.exe"));
            onde.add(new File(d, "Google/Chrome/Application/chrome.exe"));
        }
        for (File f : onde) if (f.isFile()) try {
            return new ProcessBuilder(f.getPath(), "--app=" + u, "--user-data-dir=" + new File(pasta, "janela"), "--no-first-run", "--no-default-browser-check", "--window-size=1200,820").start();
        } catch (IOException proximo) { }
        try {
            Desktop.getDesktop().browse(URI.create(u));
        } catch (IOException | RuntimeException e) {
            System.err.println("Abra no navegador: " + u);
        }
        return null;
    }

    /** O "Dr Cloud.exe" instalado, ou null quando o programa roda de outro jeito (testes). */
    private static File executavel() {
        File f = new File(new File(System.getProperty("java.home")).getParentFile(), "Dr Cloud.exe");
        return f.isFile() ? f : null;
    }

    /** Faz o Windows abrir aqui os links drcloud: clicados em outros programas. Só para este usuário. */
    private static void registraLinks() {
        File exe = executavel();
        if (!WINDOWS || exe == null) return;
        try {
            String k = "Software\\Classes\\drcloud";
            Advapi32Util.registryCreateKey(WinReg.HKEY_CURRENT_USER, k);
            Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, k, "", "URL:Dr Cloud");
            Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, k, "URL Protocol", "");
            Advapi32Util.registryCreateKey(WinReg.HKEY_CURRENT_USER, k + "\\shell\\open\\command");
            Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, k + "\\shell\\open\\command", "", "\"" + exe.getPath() + "\" \"%1\"");
        } catch (RuntimeException semRegistro) {
            System.err.println(semRegistro);
        }
    }

    private static boolean abreComWindows() {
        return Advapi32Util.registryValueExists(WinReg.HKEY_CURRENT_USER, INICIO, "Dr Cloud");
    }

    private static void abreComWindows(boolean sim) {
        if (sim) Advapi32Util.registrySetStringValue(WinReg.HKEY_CURRENT_USER, INICIO, "Dr Cloud", "\"" + executavel().getPath() + "\" " + FUNDO);
        else if (abreComWindows()) Advapi32Util.registryDeleteValue(WinReg.HKEY_CURRENT_USER, INICIO, "Dr Cloud");
    }

    private void instala(File msi) throws IOException {
        // instala por cima (as chaves e os arquivos ficam em outra pasta) e abre de novo
        File exe = executavel();
        if (exe == null) throw new IOException("não é o programa instalado");
        File bat = new File(pasta, "atualiza.cmd");
        Files.write(bat.toPath(), ("@echo off\r\nchcp 65001 >nul\r\ntimeout /t 2 /nobreak >nul\r\nmsiexec /i \"" + msi.getPath() + "\" /passive /norestart\r\nstart \"\" \"" + exe.getPath() + "\"\r\n").getBytes(StandardCharsets.UTF_8));
        new ProcessBuilder("cmd", "/c", "start", "/min", "", bat.getPath()).start();
        sai();
    }

    // ---------- o que as telas pedem ----------

    @Override public void avisa(String titulo, String texto) {
        if (icone != null) icone.displayMessage(titulo, texto, TrayIcon.MessageType.WARNING);
    }

    @Override public String sistema() {
        return "PC";
    }

    @Override public String versao() {
        return versao.getProperty("nome");
    }

    @Override public String modo() {
        return "usa";
    }

    @Override public InputStream pagina(String nome) throws IOException {
        InputStream in = Principal.class.getResourceAsStream("/web/" + nome);
        if (in == null) throw new FileNotFoundException(nome);
        return in;
    }

    private static File livre(File dir, String nome) {
        String n = Util.nomeSeguro(nome);
        int p = n.lastIndexOf('.');
        String base = p < 0 ? n : n.substring(0, p), fim = p < 0 ? "" : n.substring(p);
        File f = new File(dir, n);
        for (int i = 2; f.exists(); i++) f = new File(dir, base + " (" + i + ")" + fim);
        return f;
    }

    private static File grava(File f, InputStream in) throws IOException {
        File parte = new File(f.getPath() + ".parte");
        try {
            Files.copy(in, parte.toPath(), StandardCopyOption.REPLACE_EXISTING);
            Files.move(parte.toPath(), f.toPath());
        } finally {
            parte.delete();
        }
        return f;
    }

    @Override public String salva(String nome, InputStream in) throws IOException {
        File d = new File(System.getProperty("drcloud.baixados", System.getProperty("user.home") + File.separator + "Downloads"));
        d.mkdirs();
        return grava(livre(d, nome), in).getPath();
    }

    @Override public void abreFora(String nome, InputStream in) throws IOException {
        File d = new File(abertos, Util.hex(Util.sorteia(6)));
        d.mkdirs();
        File f = grava(new File(d, Util.nomeSeguro(nome)), in);
        // só leitura: o que fosse mudado aqui não voltaria para a nuvem
        f.setReadOnly();
        abreNoPrograma(f);
    }

    @Override public void editaFora(File f) throws IOException {
        abreNoPrograma(f);
    }

    @Override public File pasta() {
        return pasta;
    }

    @Override public InputStream leDoDisco(File f) throws IOException {
        return LeituraDireta.abre(f);
    }

    /** Tudo o que tem letra no Windows, menos o disco do sistema, a rede e o CD. */
    @Override public Map<String, String> discos() {
        Map<String, String> l = new LinkedHashMap<>();
        String teste = System.getProperty("drcloud.discos");
        if (teste != null) {
            for (String d : teste.split(File.pathSeparator)) if (new File(d).isDirectory()) l.put(d, new File(d).getName());
            return l;
        }
        if (!WINDOWS) return l;
        String sistema = System.getenv("SystemDrive");
        for (File d : File.listRoots()) {
            String letra = d.getPath().substring(0, 2);
            int tipo = Kernel32.INSTANCE.GetDriveType(d.getPath());
            if (letra.equalsIgnoreCase(sistema) || tipo != WinBase.DRIVE_FIXED && tipo != WinBase.DRIVE_REMOVABLE || d.getTotalSpace() == 0) continue;
            String nome = "";
            try {
                nome = Files.getFileStore(d.toPath()).name();
            } catch (IOException semNome) { }
            l.put(d.getPath(), (nome.isEmpty() ? "Disco" : nome) + " (" + letra + ")");
        }
        return l;
    }

    private static void abreNoPrograma(File f) throws IOException {
        String teste = System.getProperty("drcloud.abre");
        if (teste == null && (GraphicsEnvironment.isHeadless() || !Desktop.isDesktopSupported())) throw new Cliente.Aviso("Este sistema não abre outros programas.");
        // nunca abre programa: um .exe ou script guardado na nuvem só pode ser baixado
        if (f.getName().matches("(?i).*\\.(exe|msi|bat|cmd|com|scr|ps1|vbs|vbe|js|jse|wsf|wsh|hta|lnk|url|reg|jar|cpl|msc|pif|application|gadget|scf|inf|py|pyw)")) throw new Cliente.Aviso("Este tipo de arquivo só pode ser baixado, não aberto daqui.");
        if (teste != null) Files.write(new File(teste).toPath(), f.getPath().getBytes(StandardCharsets.UTF_8));
        else Desktop.getDesktop().open(f);
    }

    @Override public Servico servico() {
        return null;
    }

    @Override public Cliente cliente() {
        return cliente;
    }

    @Override public JSONObject proprio(String acao, JSONObject j) throws JSONException {
        switch (acao) {
            case "inicio": {
                if (!WINDOWS || executavel() == null) return new JSONObject();
                if (j.has("sim")) abreComWindows(j.optBoolean("sim"));
                return new JSONObject().put("sim", abreComWindows());
            }
            case "atualizacao": return atualizacao.tela();
            case "procuraAtualizacao":
                new Thread(() -> atualizacao.procura(false)).start();
                return new JSONObject();
            case "atualiza":
                new Thread(() -> atualizacao.procura(true)).start();
                return new JSONObject();
            default: return null;
        }
    }

    @Override public void ocupado(boolean sim) { }

    @Override public void mostra() {
        if (System.getProperty("drcloud.semJanela") == null && local.paradaHa() > 15000) janela(pasta, local.endereco(), "");
    }
}
