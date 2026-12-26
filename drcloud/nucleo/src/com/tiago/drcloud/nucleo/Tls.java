package com.tiago.drcloud.nucleo;

import java.net.Socket;
import java.security.GeneralSecurityException;
import java.security.Principal;
import java.security.PrivateKey;
import java.security.cert.Certificate;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;

import javax.net.ssl.KeyManager;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLEngine;
import javax.net.ssl.SSLException;
import javax.net.ssl.SSLSession;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509ExtendedKeyManager;
import javax.net.ssl.X509ExtendedTrustManager;

/**
 * Conexão cifrada entre os aparelhos: só TLS 1.3, com certificado dos DOIS lados.
 * Não se confia em autoridade certificadora nenhuma: vale apenas a impressão digital do certificado.
 */
public final class Tls {
    private Tls() {}

    public static final String[] VERSOES = {"TLSv1.3"};

    public static String digital(Certificate c) throws CertificateException {
        return Util.shaHex(c.getEncoded());
    }

    public static X509Certificate doOutro(SSLSession s) throws SSLException {
        return (X509Certificate) s.getPeerCertificates()[0];
    }

    /**
     * Para falar com um servidor. Com "esperado" null aceita qualquer certificado: isso só é usado nos primeiros
     * segundos da apresentação, em que os dois lados provam que conhecem o código antes de trocar qualquer segredo.
     */
    public static SSLContext cliente(Identidade eu, String esperado) throws GeneralSecurityException {
        return contexto(eu, new Confianca(esperado));
    }

    /** Exige um certificado de quem chega; quem decide se ele é conhecido é o {@link Servico}. */
    public static SSLContext servidor(Identidade eu) throws GeneralSecurityException {
        return contexto(eu, new Confianca(null));
    }

    private static SSLContext contexto(Identidade eu, TrustManager t) throws GeneralSecurityException {
        SSLContext c = SSLContext.getInstance("TLSv1.3");
        c.init(new KeyManager[]{new Chaveiro(eu)}, new TrustManager[]{t}, Util.SORTE);
        return c;
    }

    /** Apresenta sempre a única identidade deste aparelho. */
    private static final class Chaveiro extends X509ExtendedKeyManager {
        private final Identidade eu;

        Chaveiro(Identidade eu) {
            this.eu = eu;
        }

        @Override public String[] getClientAliases(String t, Principal[] p) { return new String[]{"eu"}; }
        @Override public String chooseClientAlias(String[] t, Principal[] p, Socket s) { return "eu"; }
        @Override public String chooseEngineClientAlias(String[] t, Principal[] p, SSLEngine e) { return "eu"; }
        @Override public String[] getServerAliases(String t, Principal[] p) { return t.startsWith("EC") ? new String[]{"eu"} : null; }
        @Override public String chooseServerAlias(String t, Principal[] p, Socket s) { return t.startsWith("EC") ? "eu" : null; }
        @Override public String chooseEngineServerAlias(String t, Principal[] p, SSLEngine e) { return t.startsWith("EC") ? "eu" : null; }
        @Override public X509Certificate[] getCertificateChain(String a) { return new X509Certificate[]{eu.certificado}; }
        @Override public PrivateKey getPrivateKey(String a) { return eu.chave; }
    }

    private static final class Confianca extends X509ExtendedTrustManager {
        private final String esperado;

        Confianca(String esperado) {
            this.esperado = esperado;
        }

        private void confere(X509Certificate[] c) throws CertificateException {
            if (c == null || c.length == 0) throw new CertificateException("Sem certificado.");
            if (esperado != null && !Util.igual(esperado, digital(c[0]))) throw new CertificateException("Este não é o servidor esperado.");
        }

        @Override public void checkClientTrusted(X509Certificate[] c, String a) throws CertificateException { confere(c); }
        @Override public void checkClientTrusted(X509Certificate[] c, String a, Socket s) throws CertificateException { confere(c); }
        @Override public void checkClientTrusted(X509Certificate[] c, String a, SSLEngine e) throws CertificateException { confere(c); }
        @Override public void checkServerTrusted(X509Certificate[] c, String a) throws CertificateException { confere(c); }
        @Override public void checkServerTrusted(X509Certificate[] c, String a, Socket s) throws CertificateException { confere(c); }
        @Override public void checkServerTrusted(X509Certificate[] c, String a, SSLEngine e) throws CertificateException { confere(c); }
        @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
    }
}
