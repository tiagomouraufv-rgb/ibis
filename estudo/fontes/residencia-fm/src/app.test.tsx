import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { useTestDb, db } from './db';
import { seedIfNeeded, DECK_ERROS } from './seed';

let n = 0;
beforeEach(async () => { cleanup(); useTestDb('ui' + ++n + Math.random()); await seedIfNeeded(); });
const at = (path: string) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);

describe('telas', () => {
  it('todas as rotas renderizam com os dados iniciais', async () => {
    for (const [p, txt] of [['/', /Temporada de seleção/], ['/editais', /O que se repete/], ['/editais/usp-fm-2027', /Simulador da nota final/], ['/conteudo', /Conteúdo programático consolidado/],
      ['/questoes', /Montar simulado/], ['/discursiva', /Metástase óssea/], ['/revisao', /Mostrar resposta/], ['/cartoes', /Baralhos/], ['/curriculo', /Treino de entrevista/], ['/config', /Seus dados/]] as const) {
      const { unmount } = at(p);
      expect((await screen.findAllByText(txt)).length, p).toBeGreaterThan(0);
      unmount();
    }
  });

  it('painel mostra o calendário com os 6 editais e a nota de ciclo', async () => {
    at('/');
    expect(await screen.findByText('Calendário da temporada')).toBeInTheDocument();
    expect(screen.getAllByText(/Erasto Gaertner/).length).toBeGreaterThan(0);
  });

  it('simulador de nota do edital USP usa a fórmula oficial', async () => {
    at('/editais/usp-fm-2027');
    // padrão 60% de cada variável → 6,00
    expect(await screen.findByText('6,00')).toBeInTheDocument();
    expect(screen.getByText(/mínimo 5,0/)).toBeInTheDocument();
  });

  it('simulado em modo treino: errar cria cartão de revisão', async () => {
    at('/questoes?topic=rt-um');
    await userEvent.click(await screen.findByRole('button', { name: 'Começar' }));
    expect(await screen.findByText(/Questão 1 de 1/)).toBeInTheDocument();
    const q = (await db.questions.where('topicId').equals('rt-um').first())!;
    const wrong = (q.correta + 1) % q.alternativas.length;
    await userEvent.click(screen.getAllByRole('button', { pressed: false }).find((b) => b.textContent?.includes(q.alternativas[wrong]))!);
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar resposta' }));
    expect(await screen.findByText(/Resposta correta/)).toBeInTheDocument();
    await waitFor(async () => expect(await db.cards.where('deckId').equals(DECK_ERROS).count()).toBe(1));
    expect(await db.attempts.count()).toBe(1);
  });

  it('revisão: mostrar resposta e avaliar agenda o cartão', async () => {
    at('/revisao');
    await userEvent.click(await screen.findByRole('button', { name: 'Mostrar resposta' }));
    await userEvent.click(screen.getByRole('button', { name: /^Bom/ }));
    await waitFor(async () => expect(await db.reviewLogs.count()).toBe(1));
    const reviewed = (await db.cardStates.toArray()).filter((s) => s.status === 'review');
    expect(reviewed).toHaveLength(1);
    expect(reviewed[0].interval).toBe(1);
  });

  it('criar cartão com lacunas gera dois itens de revisão', async () => {
    at('/cartoes');
    await userEvent.click(await screen.findByRole('button', { name: '+ Novo cartão' }));
    await userEvent.click(screen.getByRole('button', { name: 'Lacuna' }));
    const ta = screen.getAllByRole('textbox').find((t) => t.tagName === 'TEXTAREA')!;
    await userEvent.click(ta);
    await userEvent.paste('O {{c1::Compton}} domina; pares acima de {{c2::1,022 MeV}}.');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(async () => {
      const c = (await db.cards.toArray()).find((x) => x.front.includes('Compton'))!;
      expect(c).toBeTruthy();
      expect(await db.cardStates.where('cardId').equals(c.id).count()).toBe(2);
    });
  });

  it('discursiva conta linhas da resposta', async () => {
    at('/discursiva');
    const box = await screen.findByLabelText('Resposta do item 1');
    await userEvent.click(box);
    await userEvent.paste('UM = 800/(1,000 × 0,860)\n≈ 930 UM');
    expect(await screen.findByText(/2 \/ 10 linhas/)).toBeInTheDocument();
  });

  it('conteúdo abre um tópico com prompts', async () => {
    at('/conteudo?eixo=rt&topic=rt-um');
    expect(await screen.findByRole('heading', { name: 'Cálculo de unidades monitoras' })).toBeInTheDocument();
    expect(screen.getByText(/Khan & Gibbons/)).toBeInTheDocument();
  });

  it('currículo: certificado associado pontua no edital', async () => {
    await db.credentials.put({ id: 'c1', tipo: 'Iniciação científica', titulo: 'IC em dosimetria', quantidade: 1, unidade: 'item', ano: 2022, detalhes: '', durante_graduacao: true, fileIds: [] });
    await db.credMatches.put({ id: 'm1', editalId: 'inca-2024', itemId: 'inca-i3', credentialId: 'c1' });
    at('/curriculo');
    const card = (await screen.findByText('Pontuação em cada edital')).closest('.card') as HTMLElement;
    expect(await within(card).findByText('5,00 / 25')).toBeInTheDocument();
  });
});

describe('pedir à IA', () => {
  it('colar um simulado da IA cria o simulado e permite começar', async () => {
    at('/questoes?tab=ia');
    expect(await screen.findByText('1. Simulado completo')).toBeInTheDocument();
    const json = JSON.stringify({ simulado: { nome: 'Simulado teste IA', tempo_min: 10, modo: 'treino' }, questoes: [{ enunciado: 'Quanto é 1 Gy?', alternativas: ['1 J/kg', '1 C/kg', '1 Sv', '1 erg', '1 rad'], correta: 'A', explicacao: 'def', topico: 'rad-grandezas' }] });
    const ta = screen.getByLabelText(/Cole aqui o JSON/);
    await userEvent.click(ta); await userEvent.paste(json);
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Começar o simulado agora' }));
    expect(await screen.findByText('Simulado teste IA')).toBeInTheDocument();
    expect(screen.getByText('Quanto é 1 Gy?')).toBeInTheDocument();
    await waitFor(async () => expect((await db.simulados.toArray()).find((s) => s.nome === 'Simulado teste IA')!.startedAt).not.toBe(''));
  });
});
