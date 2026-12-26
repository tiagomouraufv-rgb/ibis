package com.tiago.drcloud.nucleo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PrivateKey;
import java.security.PublicKey;
import java.security.Signature;
import java.security.cert.CertificateFactory;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.PKCS8EncodedKeySpec;

/** Quem este aparelho é: uma chave só dele e o certificado que o apresenta aos outros. */
public class Identidade {
    public final PrivateKey chave;
    public final X509Certificate certificado;
    /** Impressão digital (SHA-256) do certificado: é o "nome" do aparelho para os outros. */
    public final String digital;

    public Identidade(PrivateKey chave, X509Certificate certificado) throws GeneralSecurityException {
        this.chave = chave;
        this.certificado = certificado;
        digital = Tls.digital(certificado);
    }

    public byte[] assina(byte[] dado) throws GeneralSecurityException {
        return assina(chave, dado);
    }

    public static byte[] assina(PrivateKey chave, byte[] dado) throws GeneralSecurityException {
        Signature s = Signature.getInstance("SHA256withECDSA");
        s.initSign(chave);
        s.update(dado);
        return s.sign();
    }

    public static boolean confere(PublicKey chave, byte[] dado, byte[] assinatura) {
        try {
            Signature s = Signature.getInstance("SHA256withECDSA");
            s.initVerify(chave);
            s.update(dado);
            return s.verify(assinatura);
        } catch (GeneralSecurityException e) {
            return false;
        }
    }

    public static KeyPair par() throws GeneralSecurityException {
        KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
        g.initialize(new ECGenParameterSpec("secp256r1"), Util.SORTE);
        return g.generateKeyPair();
    }

    public static PrivateKey privada(byte[] pkcs8) throws GeneralSecurityException {
        return KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(pkcs8));
    }

    public static X509Certificate certificado(byte[] der) throws GeneralSecurityException {
        return (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(der));
    }

    /** Identidade guardada em arquivo (PC e testes). No Android, a chave nasce no cofre do aparelho e não sai dele. */
    public static Identidade nova() throws GeneralSecurityException {
        KeyPair p = par();
        // certificado X.509 mínimo, assinado pela própria chave
        byte[] alg = seq(oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02));
        byte[] nome = seq(der(0x31, seq(oid(0x55, 0x04, 0x03), der(0x0c, Util.utf("Dr Cloud")))));
        byte[] tempo = seq(der(0x18, Util.utf("20240101000000Z")), der(0x18, Util.utf("20900101000000Z")));
        byte[] corpo = seq(der(0xa0, inteiro(BigInteger.valueOf(2))), inteiro(new BigInteger(120, Util.SORTE).setBit(119)), alg, nome, tempo, nome, p.getPublic().getEncoded());
        byte[] tudo = seq(corpo, alg, der(0x03, new byte[]{0}, assina(p.getPrivate(), corpo)));
        return new Identidade(p.getPrivate(), certificado(tudo));
    }

    private static byte[] der(int tipo, byte[]... partes) {
        byte[] b = Cifra.junta(partes);
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        o.write(tipo);
        if (b.length < 128) o.write(b.length);
        else if (b.length < 256) {
            o.write(0x81);
            o.write(b.length);
        } else {
            o.write(0x82);
            o.write(b.length >> 8);
            o.write(b.length);
        }
        o.write(b, 0, b.length);
        return o.toByteArray();
    }

    private static byte[] seq(byte[]... p) {
        return der(0x30, p);
    }

    private static byte[] inteiro(BigInteger n) {
        return der(0x02, n.toByteArray());
    }

    private static byte[] oid(int... v) {
        byte[] b = new byte[v.length];
        for (int i = 0; i < v.length; i++) b[i] = (byte) v[i];
        return der(0x06, b);
    }
}
