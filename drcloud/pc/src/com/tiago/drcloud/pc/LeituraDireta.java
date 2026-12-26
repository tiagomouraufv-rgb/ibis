package com.tiago.drcloud.pc;

import com.sun.nio.file.ExtendedOpenOption;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.StandardOpenOption;

/**
 * Lê o arquivo do próprio disco, sem passar pela memória em que o sistema guarda o que acabou de ser gravado.
 * Sem isso, conferir uma cópia logo depois de gravar mostraria a memória do PC, e não o que chegou ao HD.
 */
final class LeituraDireta extends InputStream {
    private final FileChannel c;
    private final ByteBuffer b;

    /** Se o disco não aceitar leitura direta (pasta de rede, alguns formatos), lê do jeito comum. */
    static InputStream abre(File f) throws IOException {
        LeituraDireta l = null;
        try {
            l = new LeituraDireta(f);
            l.enche();
            return l;
        } catch (IOException | UnsupportedOperationException | IllegalArgumentException naoAceita) {
            if (l != null) l.close();
            return new BufferedInputStream(new FileInputStream(f), 1 << 17);
        }
    }

    private LeituraDireta(File f) throws IOException {
        int bloco = (int) Math.max(4096, Files.getFileStore(f.toPath()).getBlockSize());
        c = FileChannel.open(f.toPath(), StandardOpenOption.READ, ExtendedOpenOption.DIRECT);
        b = ByteBuffer.allocateDirect(Math.max(1 << 20, bloco) / bloco * bloco + bloco).alignedSlice(bloco);
        b.limit(0);
    }

    private boolean enche() throws IOException {
        if (c.position() >= c.size()) return false; // o último pedaço não enche o bloco, e pedir mais daria erro
        b.clear();
        int n = c.read(b);
        b.flip();
        return n > 0;
    }

    @Override public int read() throws IOException {
        return b.hasRemaining() || enche() ? b.get() & 255 : -1;
    }

    @Override public int read(byte[] x, int i, int n) throws IOException {
        if (n == 0) return 0;
        if (!b.hasRemaining() && !enche()) return -1;
        int l = Math.min(n, b.remaining());
        b.get(x, i, l);
        return l;
    }

    @Override public void close() throws IOException {
        c.close();
    }
}
