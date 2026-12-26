package com.tiago.drcloud.pc;

import com.sun.jna.platform.win32.Crypt32Util;
import com.sun.jna.platform.win32.Win32Exception;
import com.tiago.drcloud.json.JSONObject;
import com.tiago.drcloud.nucleo.Cliente;
import com.tiago.drcloud.nucleo.Identidade;
import com.tiago.drcloud.nucleo.Util;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;

/** Protege as chaves com a conta do Windows (DPAPI): copiadas para outro PC ou lidas por outro usuário, não abrem. */
final class Cofre implements Cliente.Selo {
    private static final boolean WINDOWS = System.getProperty("os.name").startsWith("Windows");
    private static final byte[] FIM = Util.utf("Dr Cloud");

    @Override public byte[] fecha(byte[] b) throws GeneralSecurityException {
        try {
            return WINDOWS ? Crypt32Util.cryptProtectData(b, FIM, 0, "Dr Cloud", null) : b;
        } catch (Win32Exception e) {
            throw new GeneralSecurityException(e);
        }
    }

    @Override public byte[] abre(byte[] b) throws GeneralSecurityException {
        try {
            return WINDOWS ? Crypt32Util.cryptUnprotectData(b, FIM, 0, null) : b;
        } catch (Win32Exception e) {
            throw new GeneralSecurityException(e);
        }
    }

    Identidade identidade(File f) throws IOException, GeneralSecurityException {
        if (f.isFile()) {
            JSONObject j = new JSONObject(new String(abre(Util.leArquivo(f)), StandardCharsets.UTF_8));
            return new Identidade(Identidade.privada(Util.deB64(j.getString("chave"))), Identidade.certificado(Util.deB64(j.getString("cert"))));
        }
        Identidade i = Identidade.nova();
        Util.gravaArquivo(f, fecha(Util.utf(new JSONObject().put("chave", Util.b64(i.chave.getEncoded())).put("cert", Util.b64(i.certificado.getEncoded())).toString())));
        return i;
    }
}
