package com.tiago.drcloud.nucleo;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Locale;

/** Funções pequenas usadas em todo lugar. Sem nada do Android: o mesmo código roda no PC e nos testes. */
public final class Util {
    private Util() {}

    public static final SecureRandom SORTE = new SecureRandom();
    /** Sem I, O, 0 e 1, que se confundem na hora de digitar. */
    private static final String LETRAS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    public static byte[] utf(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    public static String b64(byte[] b) {
        return Base64.getEncoder().encodeToString(b);
    }

    public static byte[] deB64(String s) {
        return Base64.getDecoder().decode(s);
    }

    public static String hex(byte[] b) {
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
        return s.toString();
    }

    public static MessageDigest sha() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String shaHex(byte[] b) {
        return hex(sha().digest(b));
    }

    public static String shaHex(String s) {
        return shaHex(utf(s));
    }

    public static byte[] sorteia(int n) {
        byte[] b = new byte[n];
        SORTE.nextBytes(b);
        return b;
    }

    public static boolean ehId(String s) {
        return s != null && s.matches("[0-9a-f]{32}");
    }

    public static boolean ehSha(String s) {
        return s != null && s.matches("[0-9a-f]{64}");
    }

    /** Compara sem revelar, pelo tempo, em que ponto os dois diferem. */
    public static boolean igual(String a, String b) {
        return a != null && b != null && MessageDigest.isEqual(utf(a), utf(b));
    }

    /** Bytes em letras para ler e digitar: 10 bytes dão 16 letras; 35 dão 56. */
    public static String letras(byte[] b) {
        StringBuilder s = new StringBuilder();
        int acumulado = 0, bits = 0;
        for (byte x : b) {
            acumulado = (acumulado << 8 | x & 255) & 0xffff;
            bits += 8;
            while (bits >= 5) s.append(LETRAS.charAt(acumulado >> (bits -= 5) & 31));
        }
        if (bits > 0) s.append(LETRAS.charAt(acumulado << (5 - bits) & 31));
        return s.toString();
    }

    /** Volta das letras aos bytes. Aceita espaços, traços e minúsculas; devolve null se algo não for do alfabeto. */
    public static byte[] deLetras(String s, int bytes) {
        String t = s.toUpperCase(Locale.ROOT).replaceAll("[\\s-]", "");
        if (t.length() != (bytes * 8 + 4) / 5) return null;
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        int acumulado = 0, bits = 0;
        for (char c : t.toCharArray()) {
            int v = LETRAS.indexOf(c);
            if (v < 0) return null;
            acumulado = (acumulado << 5 | v) & 0xffff;
            bits += 5;
            if (bits >= 8) o.write(acumulado >> (bits -= 8) & 255);
        }
        return o.toByteArray();
    }

    public static String emGrupos(String s) {
        return s.replaceAll("(.{4})(?!$)", "$1-");
    }

    public static byte[] tudo(InputStream in, int max) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        for (int n; (n = in.read(b)) > 0; ) {
            if (o.size() + n > max) throw new IOException("grande demais");
            o.write(b, 0, n);
        }
        return o.toByteArray();
    }

    /** Enche o pedaço até onde der; devolve quanto leu (menos que o pedido só no fim). */
    public static int enche(InputStream in, byte[] b, int i, int n) throws IOException {
        int t = 0;
        for (int l; t < n && (l = in.read(b, i + t, n - t)) >= 0; ) t += l;
        return t;
    }

    public static byte[] leArquivo(File f) throws IOException {
        try (InputStream in = new FileInputStream(f)) {
            return tudo(in, 256 << 20);
        }
    }

    /** Grava ao lado e só então troca: se a energia cair no meio, o arquivo antigo continua inteiro. */
    public static void gravaArquivo(File f, byte[] b) throws IOException {
        File novo = new File(f.getPath() + ".novo");
        try (FileOutputStream o = new FileOutputStream(novo)) {
            o.write(b);
            o.getFD().sync();
        }
        java.nio.file.Files.move(novo.toPath(), f.toPath(), java.nio.file.StandardCopyOption.REPLACE_EXISTING);
    }

    /** Nome que serve em qualquer sistema e nunca sai da pasta. */
    public static String nomeSeguro(String nome) {
        String s = nome == null ? "" : nome.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_").trim();
        while (s.startsWith(".")) s = s.substring(1);
        while (s.endsWith(".") || s.endsWith(" ")) s = s.substring(0, s.length() - 1);
        int p = s.lastIndexOf('.');
        String fim = p < 0 || s.length() - p > 11 ? "" : s.substring(p), base = s.substring(0, s.length() - fim.length());
        while (utf(base + fim).length > 200) base = base.substring(0, base.offsetByCodePoints(base.length(), -1));
        s = base + fim;
        return s.isEmpty() ? "arquivo" : s;
    }

    public static String mime(String nome) {
        switch (nome.substring(nome.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
            case "mp4": case "m4v": return "video/mp4";
            case "webm": return "video/webm";
            case "mov": return "video/quicktime";
            case "mkv": return "video/x-matroska";
            case "mp3": return "audio/mpeg";
            case "m4a": case "aac": return "audio/mp4";
            case "ogg": case "opus": return "audio/ogg";
            case "wav": return "audio/wav";
            case "flac": return "audio/flac";
            case "jpg": case "jpeg": return "image/jpeg";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "gif": return "image/gif";
            case "pdf": return "application/pdf";
            case "txt": case "md": case "tex": case "bib": case "py": case "m": case "json": case "log": case "ini": return "text/plain";
            case "csv": return "text/csv";
            case "html": case "htm": return "text/html";
            case "docx": return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            case "xlsx": return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            case "pptx": return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            case "zip": return "application/zip";
            default: return "application/octet-stream";
        }
    }
}
