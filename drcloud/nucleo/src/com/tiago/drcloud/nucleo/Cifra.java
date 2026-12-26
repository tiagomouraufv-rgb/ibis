package com.tiago.drcloud.nucleo;

import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.text.Normalizer;

import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * A cifra dos arquivos. Tudo é cifrado no aparelho que envia (AES-256-GCM) e só aberto no que lê:
 * os celulares servidores guardam bytes que não conseguem ler.
 *
 * Um arquivo é uma fila de blocos de 64 KiB, cada um com o próprio número aleatório e a própria conferência.
 * Assim dá para pular para o meio de um vídeo sem baixar o começo. Cada bloco sabe a que arquivo pertence,
 * em que posição fica e se é o último: trocar, cortar ou reordenar blocos é percebido na leitura.
 */
public final class Cifra {
    private Cifra() {}

    public static final int BLOCO = 1 << 16, EXTRA = 28, CHEIO = BLOCO + EXTRA;
    private static final int VOLTAS = 600_000;

    private static IllegalStateException falta(GeneralSecurityException e) {
        return new IllegalStateException("cifra indisponível neste aparelho", e);
    }

    public static byte[] hmac(byte[] chave, byte[] dado) {
        try {
            Mac m = Mac.getInstance("HmacSHA256");
            m.init(new SecretKeySpec(chave, "HmacSHA256"));
            return m.doFinal(dado);
        } catch (GeneralSecurityException e) {
            throw falta(e);
        }
    }

    /** HKDF-SHA256 (RFC 5869), um bloco de saída: de uma chave tira outra, separada por finalidade. */
    public static byte[] deriva(byte[] chave, String finalidade) {
        return hmac(hmac(new byte[32], chave), Util.utf(finalidade + "\u0001"));
    }

    public static byte[] junta(byte[]... p) {
        int n = 0;
        for (byte[] b : p) n += b.length;
        ByteBuffer r = ByteBuffer.allocate(n);
        for (byte[] b : p) r.put(b);
        return r.array();
    }

    /** Senha digitada vira chave devagar de propósito (PBKDF2, 600 mil voltas), para não compensar tentar todas. */
    public static byte[] daSenha(String senha, byte[] sal) {
        // passa antes por SHA-256: assim acentos dão o mesmo resultado no Android e no PC
        String s = Util.shaHex(Normalizer.normalize(senha, Normalizer.Form.NFC));
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(s.toCharArray(), sal, VOLTAS, 256)).getEncoded();
        } catch (GeneralSecurityException e) {
            throw falta(e);
        }
    }

    private static Cipher gcm(int modo, byte[] chave, byte[] numero, int i, String contexto) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(modo, new SecretKeySpec(chave, "AES"), new GCMParameterSpec(128, numero, i, 12));
        c.updateAAD(Util.utf(contexto));
        return c;
    }

    /** Fecha um pedaço pequeno. O "contexto" não é secreto, mas precisa ser o mesmo na hora de abrir. */
    public static byte[] fecha(byte[] chave, byte[] claro, String contexto) {
        byte[] b = new byte[claro.length + EXTRA];
        fecha(chave, claro, 0, claro.length, b, 0, contexto);
        return b;
    }

    private static void fecha(byte[] chave, byte[] claro, int i, int n, byte[] saida, int o, String contexto) {
        byte[] numero = Util.sorteia(12);
        System.arraycopy(numero, 0, saida, o, 12);
        try {
            gcm(Cipher.ENCRYPT_MODE, chave, numero, 0, contexto).doFinal(claro, i, n, saida, o + 12);
        } catch (GeneralSecurityException e) {
            throw falta(e);
        }
    }

    /** Lança exceção se a chave for outra ou se um único bit tiver mudado. */
    public static byte[] abre(byte[] chave, byte[] fechado, String contexto) throws GeneralSecurityException {
        if (fechado.length < EXTRA) throw new GeneralSecurityException("curto demais");
        return gcm(Cipher.DECRYPT_MODE, chave, fechado, 0, contexto).doFinal(fechado, 12, fechado.length - 12);
    }

    // ---------- arquivos em blocos ----------

    public static byte[] chaveDoArquivo(byte[] nuvem, String id) {
        return deriva(nuvem, "arquivo " + id);
    }

    public static long blocos(long tam) {
        return Math.max(1, (tam + BLOCO - 1) / BLOCO);
    }

    public static long tamCifrado(long tam) {
        return tam + blocos(tam) * EXTRA;
    }

    private static String contexto(String id, long n, boolean ultimo) {
        return id + " " + n + (ultimo ? " fim" : "");
    }

    /** Fecha o bloco número n (até 64 KiB) e devolve quantos bytes escreveu na saída. */
    public static int fechaBloco(byte[] chave, String id, long n, boolean ultimo, byte[] claro, int i, int tam, byte[] saida, int o) {
        fecha(chave, claro, i, tam, saida, o, contexto(id, n, ultimo));
        return tam + EXTRA;
    }

    /**
     * Lê o trecho [de, ate) do arquivo aberto, a partir de um fluxo cifrado que começa no bloco de "de".
     */
    public static InputStream leitor(byte[] chave, String id, long tam, long de, long ate, InputStream cifrado) {
        return new Leitor(chave, id, tam, de, ate, cifrado);
    }

    private static final class Leitor extends InputStream {
        private final byte[] chave, fechado = new byte[CHEIO];
        private final String id;
        private final long tam;
        private final InputStream in;
        private byte[] claro = new byte[0];
        private int i;
        private long bloco, resta;
        private boolean primeiro = true;
        private final int pula;

        Leitor(byte[] chave, String id, long tam, long de, long ate, InputStream in) {
            this.chave = chave;
            this.id = id;
            this.tam = tam;
            this.in = in;
            bloco = de / BLOCO;
            pula = (int) (de % BLOCO);
            resta = ate - de;
        }

        private void proximo() throws IOException {
            boolean ultimo = bloco == blocos(tam) - 1;
            int n = (int) Math.min(BLOCO, tam - bloco * BLOCO) + EXTRA;
            if (Util.enche(in, fechado, 0, n) < n) throw new IOException("a conexão caiu no meio do arquivo");
            try {
                claro = gcm(Cipher.DECRYPT_MODE, chave, fechado, 0, contexto(id, bloco, ultimo)).doFinal(fechado, 12, n - 12);
            } catch (GeneralSecurityException e) {
                throw new IOException("O arquivo guardado foi alterado ou está com defeito.", e);
            }
            i = primeiro ? pula : 0;
            primeiro = false;
            bloco++;
        }

        @Override public int read() throws IOException {
            byte[] b = new byte[1];
            return read(b, 0, 1) < 0 ? -1 : b[0] & 255;
        }

        @Override public int read(byte[] b, int o, int n) throws IOException {
            if (resta <= 0) {
                if (primeiro && tam == 0) proximo(); // arquivo vazio: confere mesmo assim
                return -1;
            }
            if (i >= claro.length) proximo();
            int l = (int) Math.min(Math.min(n, claro.length - i), resta);
            System.arraycopy(claro, i, b, o, l);
            i += l;
            resta -= l;
            return l;
        }

        @Override public void close() throws IOException {
            in.close();
        }
    }
}
