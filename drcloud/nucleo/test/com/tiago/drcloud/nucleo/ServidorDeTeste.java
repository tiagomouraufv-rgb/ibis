package com.tiago.drcloud.nucleo;

import com.tiago.drcloud.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;

/** Um "celular servidor" que roda no computador, com a mesma tela, para testar o resto do programa contra ele. */
public final class ServidorDeTeste implements Local.Casca {
    private final Servico s;
    private final File web;

    private ServidorDeTeste(Servico s, File web) {
        this.s = s;
        this.web = web;
    }

    /** pasta, nome, porta, porta do farol, pasta web. Escreve o endereço da tela. */
    public static void main(String[] a) throws Exception {
        File p = new File(a[0]);
        p.mkdirs();
        Servico s = new Servico(p, Identidade.nova(), a[1], Integer.parseInt(a[2]), Integer.parseInt(a[3]), new NuvemTest.Avisos());
        System.out.println(new Local(new ServidorDeTeste(s, new File(a[4])), 0).endereco());
        Thread.sleep(Long.MAX_VALUE);
    }

    @Override public String sistema() { return "Android"; }
    @Override public String versao() { return "teste"; }
    @Override public String modo() { return "guarda"; }
    @Override public InputStream pagina(String nome) throws IOException { return new FileInputStream(new File(web, nome)); }
    @Override public String salva(String nome, InputStream in) { throw new IllegalStateException(); }
    @Override public void abreFora(String nome, InputStream in) { throw new IllegalStateException(); }
    @Override public void editaFora(File f) { throw new IllegalStateException(); }
    @Override public File pasta() { return web; }
    @Override public Servico servico() { return s; }
    @Override public Cliente cliente() { return null; }
    @Override public void ocupado(boolean sim) { }

    @Override public JSONObject proprio(String acao, JSONObject j) {
        return acao.equals("atualizacao") || acao.equals("permissoes") ? new JSONObject() : null;
    }
}
