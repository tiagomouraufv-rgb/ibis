package com.tiago.drcloud.nucleo;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * O código de 16 letras que aparece em uma tela e é lido (QR code) ou digitado em outra. Vale 10 minutos.
 * Ele nunca passa pela rede: os dois lados só provam que o conhecem, e a prova inclui os certificados dos dois.
 * Um intruso no meio do caminho teria outro certificado, e a prova não bateria.
 */
public final class Convite {
    public final byte[] segredo;
    public final List<String> enderecos;

    public Convite(byte[] segredo, List<String> enderecos) {
        this.segredo = segredo;
        this.enderecos = enderecos;
    }

    public static Convite novo(List<String> enderecos) {
        return new Convite(Util.sorteia(10), enderecos);
    }

    public String codigo() {
        return Util.emGrupos(Util.letras(segredo));
    }

    public String qr() {
        return "drcloud:c?" + Util.letras(segredo) + "&" + String.join(",", enderecos);
    }

    /** Lê o QR code ou as letras digitadas; null se não for um código do Dr Cloud. */
    public static Convite le(String s) {
        List<String> e = new ArrayList<>();
        if (s.startsWith("drcloud:c?")) {
            String[] p = s.substring(10).split("&");
            s = p[0];
            if (p.length > 1) for (String ip : Arrays.asList(p[1].split(","))) if (ip.matches("\\d{1,3}(\\.\\d{1,3}){3}(:\\d{1,5})?")) e.add(ip);
        }
        byte[] b = Util.deLetras(s, 10);
        return b == null ? null : new Convite(b, e);
    }

    /** Diz de qual código se trata sem revelar o código. */
    public String id() {
        return Util.shaHex(Cifra.junta(Util.utf("convite "), segredo)).substring(0, 32);
    }

    public static String prova(byte[] chave, String papel, String digitalDeQuemPede, String digitalDoServidor) {
        return Util.hex(Cifra.hmac(chave, Util.utf(papel + "|" + digitalDeQuemPede + "|" + digitalDoServidor)));
    }
}
