import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { useTestDb, db } from './db';
import { seedTopicsIfEmpty } from './seed';
import { importEdital, validateEdital } from './lib/edital';
import { todayIso, addDays } from './lib/dates';

let n = 0;
beforeEach(async () => { cleanup(); useTestDb('ui' + ++n + Math.random()); await seedTopicsIfEmpty(); });

const edital = (examDate: string, nome: string) => ({
  concurso: { nome, instituicao: 'UFX', area: 'Física', edital: '1/2026' },
  datas: [{ rotulo: 'Prova escrita', data: examDate }],
  pontos: [{ numero: 1, titulo: 'Cinemática', dias_estudo_sugeridos: 2 }],
  barema_titulos: { categorias: [{ nome: 'Produção', teto: 10, itens: [{ descricao: 'Artigo', pontos_por_unidade: 2 }] }] },
  projeto: { exigido: true, itens: ['Introdução'], limite_paginas: 5, criterios: [] },
});

function renderAt(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

describe('telas (smoke)', () => {
  it('Painel vazio convida a adicionar edital', async () => {
    renderAt('/');
    expect(await screen.findByText(/Nenhum concurso ainda/)).toBeInTheDocument();
  });

  it('concurso futuro mostra dias restantes e checklist; passado mostra "Concurso expirado"', async () => {
    const fut = await importEdital(validateEdital(edital(addDays(todayIso(), 30), 'Futuro')));
    const pas = await importEdital(validateEdital(edital('2020-05-10', 'Passado')));
    const { unmount } = renderAt(`/concursos/${fut}`);
    expect(await screen.findByText(/30/, { selector: 'strong' })).toBeInTheDocument();
    expect(screen.queryByText('Concurso expirado')).toBeNull();
    expect(screen.getByText(/Cinemática/)).toBeInTheDocument();
    unmount();
    renderAt(`/concursos/${pas}`);
    expect((await screen.findAllByText('Concurso expirado')).length).toBeGreaterThan(0);
    // o programa segue funcionando: marcar ponto como estudado
    const box = await screen.findByLabelText(/Ponto 1 estudado/);
    await userEvent.click(box);
    await waitFor(async () => expect((await db.points.where('contestId').equals(pas).first())!.done).toBe(true));
  });

  it('importador valida JSON colado e importa', async () => {
    renderAt('/concursos');
    await userEvent.click(await screen.findByText(/Adicionar edital/));
    const ta = await screen.findByPlaceholderText(/"concurso"/);
    await userEvent.click(ta);
    await userEvent.paste(JSON.stringify(edital('2030-01-10', 'Colado')));
    await userEvent.click(screen.getByText('Validar'));
    expect(await screen.findByText(/Confirmar importação/)).toBeInTheDocument();
    await userEvent.click(screen.getByText('Confirmar importação'));
    await waitFor(async () => expect(await db.contests.count()).toBe(1));
  });

  it('demais telas renderizam', async () => {
    const id = await importEdital(validateEdital(edital(addDays(todayIso(), 10), 'X')));
    for (const p of ['/biblioteca', '/tarefas', '/projetos', '/memorial', '/certificados', '/config', `/concursos/${id}/matriz`, `/concursos/${id}/titulos`, `/concursos/${id}/projeto`, `/concursos/${id}/edital`]) {
      const { container, unmount } = renderAt(p);
      await waitFor(() => expect(container.querySelector('h1, h2, .card')).not.toBeNull());
      unmount();
    }
  });
});

describe('abas do concurso', () => {
  it('marca só a aba atual como ativa', async () => {
    const id = await importEdital(validateEdital(edital(addDays(todayIso(), 10), 'Abas')));
    renderAt(`/concursos/${id}/matriz`);
    const ativa = await screen.findByRole('link', { name: 'Matriz de cobertura' });
    expect(ativa).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Visão geral' })).not.toHaveClass('active');
  });
});
