package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONException;
import com.tiago.drcloud.json.JSONObject;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Acha os servidores na rede de casa quando o roteador troca o endereço deles. A resposta só leva um apelido sem
 * sentido para estranhos; quem prova a identidade continua sendo o certificado, na conexão cifrada.
 */
public final class Farol {
    public static final int PORTA = 8775;
    private static final String PERGUNTA = "DRCLOUD?1";

    private final DatagramSocket s;

    public Farol(int porta, String digital, int portaDaNuvem) throws SocketException {
        s = new DatagramSocket(null);
        s.setReuseAddress(true);
        s.bind(new InetSocketAddress(porta));
        byte[] r = Util.utf(new JSONObject().put("a", apelido(digital)).put("p", portaDaNuvem).toString());
        Thread t = new Thread(() -> {
            byte[] b = new byte[64];
            while (!s.isClosed()) try {
                DatagramPacket p = new DatagramPacket(b, b.length);
                s.receive(p);
                if (PERGUNTA.equals(new String(b, 0, p.getLength(), StandardCharsets.UTF_8))) s.send(new DatagramPacket(r, r.length, p.getSocketAddress()));
            } catch (IOException fechou) {
                if (s.isClosed()) return;
            }
        }, "farol");
        t.setDaemon(true);
        t.start();
    }

    public void fecha() {
        s.close();
    }

    static String apelido(String digital) {
        return Util.shaHex("apelido " + digital).substring(0, 12);
    }

    /** Endereços deste aparelho: o da rede de casa e o da rede privada (Tailscale, 100.x). */
    public static List<String> meus() {
        List<String> l = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp() || n.isLoopback()) continue;
                for (InetAddress i : Collections.list(n.getInetAddresses())) {
                    if (!(i instanceof Inet4Address) || i.isLinkLocalAddress()) continue;
                    byte[] b = i.getAddress();
                    boolean privada = b[0] == 100 && (b[1] & 0xc0) == 64;
                    if (i.isSiteLocalAddress()) l.add(0, i.getHostAddress());
                    else if (privada) l.add(i.getHostAddress());
                }
            }
        } catch (SocketException semRede) { }
        return l;
    }

    /** Pergunta na rede quem é servidor. Devolve [{ip, p (porta), a (apelido)}]. */
    public static List<JSONObject> procura(int porta, int ms) {
        List<JSONObject> l = new ArrayList<>();
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            byte[] q = Util.utf(PERGUNTA);
            Set<InetAddress> para = new LinkedHashSet<>();
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!n.isUp()) continue;
                for (InterfaceAddress i : n.getInterfaceAddresses()) if (i.getBroadcast() != null) para.add(i.getBroadcast());
            }
            for (InetAddress a : para) try {
                s.send(new DatagramPacket(q, q.length, a, porta));
            } catch (IOException semCaminho) { }
            long fim = System.currentTimeMillis() + ms;
            byte[] b = new byte[256];
            for (long falta; (falta = fim - System.currentTimeMillis()) > 0; ) {
                s.setSoTimeout((int) falta);
                DatagramPacket p = new DatagramPacket(b, b.length);
                s.receive(p);
                try {
                    JSONObject o = new JSONObject(new String(b, 0, p.getLength(), StandardCharsets.UTF_8));
                    l.add(new JSONObject().put("ip", p.getAddress().getHostAddress()).put("p", o.getLong("p")).put("a", o.getString("a")));
                } catch (JSONException estranho) { }
            }
        } catch (IOException acabou) { }
        return l;
    }

    /** Alguns roteadores não repassam a pergunta acima. Neste caso, bate na porta de cada endereço da rede de casa. */
    public static List<String> varre(int porta) {
        List<String> achou = Collections.synchronizedList(new ArrayList<>());
        ExecutorService e = Executors.newFixedThreadPool(64);
        for (String meu : meus()) {
            if (meu.startsWith("100.")) continue;
            String rede = meu.substring(0, meu.lastIndexOf('.') + 1);
            for (int i = 1; i < 255; i++) {
                String ip = rede + i;
                if (!ip.equals(meu)) e.execute(() -> {
                    try (Socket s = new Socket()) {
                        s.connect(new InetSocketAddress(ip, porta), 500);
                        achou.add(ip);
                    } catch (IOException ninguem) { }
                });
            }
        }
        e.shutdown();
        try {
            e.awaitTermination(8, TimeUnit.SECONDS);
        } catch (InterruptedException x) {
            Thread.currentThread().interrupt();
        }
        e.shutdownNow();
        return new ArrayList<>(achou);
    }

}
