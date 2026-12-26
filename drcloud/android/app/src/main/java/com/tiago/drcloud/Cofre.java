package com.tiago.drcloud;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;

import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Identidade;

import java.io.IOException;
import java.math.BigInteger;
import java.security.GeneralSecurityException;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.Date;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.security.auth.x500.X500Principal;

/** As chaves deste aparelho nascem no cofre do Android e não saem dele, nem em cópia de segurança. */
final class Cofre implements Cliente.Selo {
    private static final String EU = "drcloud", SELO = "drcloud-selo";

    private final KeyStore k;

    Cofre() throws GeneralSecurityException, IOException {
        k = KeyStore.getInstance("AndroidKeyStore");
        k.load(null);
    }

    synchronized Identidade identidade() throws GeneralSecurityException {
        if (!k.containsAlias(EU)) {
            KeyPairGenerator g = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            g.initialize(new KeyGenParameterSpec.Builder(EU, KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)
                    .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                    .setDigests(KeyProperties.DIGEST_NONE, KeyProperties.DIGEST_SHA256)
                    .setCertificateSubject(new X500Principal("CN=Dr Cloud"))
                    .setCertificateSerialNumber(new BigInteger(64, new java.security.SecureRandom()))
                    .setCertificateNotBefore(new Date(1700000000000L))
                    .setCertificateNotAfter(new Date(3786912000000L)) // 2090
                    .build());
            g.generateKeyPair();
        }
        return new Identidade((PrivateKey) k.getKey(EU, null), (X509Certificate) k.getCertificate(EU));
    }

    private synchronized SecretKey selo() throws GeneralSecurityException {
        if (!k.containsAlias(SELO)) {
            KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            g.init(new KeyGenParameterSpec.Builder(SELO, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                    .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
            g.generateKey();
        }
        return (SecretKey) k.getKey(SELO, null);
    }

    @Override public byte[] fecha(byte[] b) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, selo());
        byte[] iv = c.getIV(), d = c.doFinal(b), r = Arrays.copyOf(iv, iv.length + d.length);
        System.arraycopy(d, 0, r, iv.length, d.length);
        return r;
    }

    @Override public byte[] abre(byte[] b) throws GeneralSecurityException {
        if (b.length < 28) throw new GeneralSecurityException("curto demais");
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, selo(), new GCMParameterSpec(128, b, 0, 12));
        return c.doFinal(b, 12, b.length - 12);
    }
}
