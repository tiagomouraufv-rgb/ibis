package com.tiago.paperleaf;

/** Janela extra do Paperleaf (DeX, telas lado a lado): cada uma é uma tarefa separada e mostra o mesmo app. */
public class JanelaActivity extends MainActivity {
    @Override
    protected boolean janelaExtra() { return true; }
}
