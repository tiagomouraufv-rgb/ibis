import type { Contest, Credential, Point, Section } from '../types';

export const EDITAL_JSON_EXAMPLE = `{
  "concurso": { "nome": "", "instituicao": "", "area": "", "edital": "" },
  "datas": [ { "rotulo": "Prova escrita", "data": "AAAA-MM-DD" } ],
  "pontos": [ { "numero": 1, "titulo": "", "dias_estudo_sugeridos": 3 } ],
  "barema_redacao": [ { "criterio": "", "peso": 0 } ],
  "barema_titulos": { "categorias": [ { "nome": "", "teto": 0, "itens": [
    { "descricao": "", "pontos_por_unidade": 0, "max_itens": null, "teto": null } ] } ] },
  "projeto": { "exigido": true, "itens": [], "limite_paginas": null, "criterios": [ { "criterio": "", "peso": 0 } ], "observacoes": "" },
  "memorial": { "exigido": true, "itens": [], "limite_paginas": null, "criterios": [ { "criterio": "", "peso": 0 } ], "observacoes": "" }
}`;

export function editalPrompt(): string {
  return `Você vai ler o edital de concurso para Professor do Magistério Superior (anexado/colado abaixo) e devolver SOMENTE um bloco JSON, sem comentários fora dele.

Regras:
- Use exatamente a estrutura abaixo. Omita uma seção inteira se o edital não trouxer a informação (não invente).
- Datas no formato AAAA-MM-DD. Se a data não estiver clara, omita a data (não chute).
- "pontos": a lista de pontos do programa da prova escrita/didática, numerados como no edital. Em "dias_estudo_sugeridos", estime quantos dias um doutor da área precisa para preparar aula/redação sobre o ponto (número inteiro de 1 a 7).
- "barema_titulos": reproduza categorias, itens, pontos por unidade, número máximo de itens (max_itens) e tetos (teto), com null quando não houver limite.
- "projeto" e "memorial": liste os itens exigidos, limite de páginas e critérios de avaliação com pesos, quando existirem.
- Não resuma nem altere o texto dos pontos.

Estrutura:
${EDITAL_JSON_EXAMPLE}

EDITAL:
[cole aqui o texto do edital ou anexe o PDF]`;
}

export function researchPrompt(contest: Pick<Contest, 'nome' | 'instituicao' | 'rubricEssay'>, point: Pick<Point, 'number' | 'title'>): string {
  const rubric = contest.rubricEssay.map((r) => `- ${r.criterio} (peso ${r.peso})`).join('\n') || '- (sem barema informado)';
  return `Pesquise concursos anteriores para Professor do Magistério Superior (Física) em que o ponto abaixo, ou um muito próximo, foi sorteado na prova escrita ou didática.

Ponto ${point.number}: ${point.title}
Concurso atual: ${contest.nome} (${contest.instituicao})

Barema da redação deste concurso:
${rubric}

Entregue em Markdown, com front matter YAML no início:
---
ponto: ${point.number}
tipo: pesquisa
verificado: false
---
Depois, para cada ocorrência: instituição, ano, enunciado/pergunta pedida (literal quando possível), o que a banca valorizou, e o LINK da fonte. Se não tiver link confiável, diga "não confirmado". Termine com uma lista de tópicos que a redação deve obrigatoriamente conter, ligados aos critérios do barema.
Não invente concursos nem enunciados: prefira poucas ocorrências verdadeiras.`;
}

export function correctionPrompt(point: Pick<Point, 'number' | 'title'>, rubric: { criterio: string; peso: number }[], essay: string): string {
  const r = rubric.map((x) => `- ${x.criterio} (peso ${x.peso})`).join('\n') || '- critérios gerais de clareza, correção científica, organização e profundidade';
  return `Atue como membro de banca de concurso docente (Física). Corrija a redação abaixo sobre o Ponto ${point.number}: ${point.title}.

Critérios do barema:
${r}

Devolva Markdown com front matter YAML:
---
tipo: avaliacao
ponto: ${point.number}
fonte: ia
notas:
  "<critério>": <nota de 0 a 10>
---
Depois: pontos fortes, erros conceituais (cite o trecho), lacunas em relação ao ponto, sugestões objetivas de reescrita. Seja rigoroso e não elogie sem justificar. Esta é uma ESTIMATIVA, não uma nota oficial.

REDAÇÃO:
${essay}`;
}

export const BANCA_PROFILES = {
  esp: 'especialista na subárea do trecho, atento a precisão técnica',
  outra: 'professor de outra subárea da Física, atento a clareza e didática para não especialistas',
  coord: 'coordenador de colegiado, atento a viabilidade, objetividade e adequação ao edital',
} as const;
export type BancaProfile = keyof typeof BANCA_PROFILES;

export function bancaPrompt(section: Pick<Section, 'title' | 'body' | 'kind'>, profile: BancaProfile, criteria: { criterio: string; peso: number }[] = []): string {
  const crit = criteria.length ? criteria.map((c) => `- ${c.criterio} (peso ${c.peso})`).join('\n') : '- clareza, coesão, rigor científico, relevância, viabilidade';
  const what = section.kind === 'proposta' ? 'a PROPOSTA de trabalho' : section.kind === 'memorial' ? 'este trecho do MEMORIAL' : 'este trecho do PROJETO';
  return `Você é membro de banca de concurso para Professor do Magistério Superior, no perfil: ${BANCA_PROFILES[profile]}.
Avalie apenas ${what} abaixo, de forma crítica.

Critérios:
${crit}

Responda em Markdown com front matter YAML:
---
tipo: avaliacao
fonte: ia
perfil: ${profile}
notas:
  "<critério>": <0 a 10>
---
Depois: o que convence, o que confunde, o que está faltando, trechos a cortar e uma reescrita sugerida do pior parágrafo. Esta é uma ESTIMATIVA de IA.

TÍTULO: ${section.title}

TEXTO:
${section.body}`;
}

export function titlesPrompt(contest: Pick<Contest, 'rubricTitles'>, creds: Pick<Credential, 'id' | 'tipo' | 'titulo' | 'ano' | 'detalhes'>[]): string {
  const items = contest.rubricTitles.flatMap((c) => c.itens.map((i) => ({ item_id: i.id, categoria: c.nome, descricao: i.descricao })));
  return `Associe meus títulos aos itens do barema de títulos. Devolva SOMENTE JSON:
{ "associacoes": [ { "item_id": "", "titulo_id": "" } ] }

Regras: um título pode ir em mais de um item só se o edital permitir; não associe se não houver aderência clara; NÃO calcule pontos (o programa calcula).

ITENS DO BAREMA:
${JSON.stringify(items, null, 2)}

MEUS TÍTULOS:
${JSON.stringify(creds.map((c) => ({ titulo_id: c.id, tipo: c.tipo, titulo: c.titulo, ano: c.ano, detalhes: c.detalhes })), null, 2)}`;
}

export function mergeOrderPrompt(names: string[], contest: Pick<Contest, 'nome'>): string {
  return `Vou entregar um único PDF com os títulos do concurso "${contest.nome}". Sugira a melhor ORDEM de apresentação dos arquivos abaixo, seguindo a ordem do barema e agrupando por categoria. Devolva SOMENTE uma lista numerada com os nomes exatamente como estão.

ARQUIVOS:
${names.map((n) => `- ${n}`).join('\n')}`;
}

export function lattesPrompt(kind: 'titulos' | 'memorial'): string {
  if (kind === 'titulos') {
    return `Leia meu currículo Lattes (PDF/XML anexado) e devolva SOMENTE JSON:
{ "titulos": [ { "tipo": "artigo|congresso|orientacao|projeto|curso|docencia|formacao|experiencia|premio|livro|patente|outro", "titulo": "", "ano": 2020, "detalhes": "" } ] }
Não invente itens. Um item por registro.`;
  }
  return `Leia meu currículo Lattes (anexado) e escreva um RASCUNHO de memorial acadêmico em Markdown, em primeira pessoa, organizado em: formação, atuação em ensino, pesquisa, extensão, gestão e perspectivas. Use só fatos do currículo e marque com [CONFIRMAR] qualquer lacuna. Não invente.`;
}

export const lattesSchemaHint = 'tipo, titulo, ano, detalhes';
