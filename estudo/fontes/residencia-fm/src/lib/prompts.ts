import type { Edital, Topic, Credential, Caso } from '../types';
import { EIXOS } from '../data/conteudo';
import { AREA_LABEL } from '../types';

const eixosList = () => EIXOS.map((e) => `"${e.id}" = ${e.title}`).join('; ');
const topicList = (topics: Topic[]) => topics.filter((t) => t.parentId).map((t) => `${t.id} = ${t.title}`).join('\n');

export function editalPrompt(): string {
  return `Leia o edital de RESIDÊNCIA EM FÍSICA MÉDICA anexado e devolva SOMENTE um bloco JSON (sem texto fora dele).
Regras: não invente. Omita uma chave inteira se o edital não trouxer a informação. Datas em AAAA-MM-DD. Considere só o programa de Física Médica.

{
  "instituicao": "", "programa": "Física Médica", "cidade": "", "ciclo_ingresso": 2027,
  "vagas": { "RT": 0, "RD": 0, "MN": 0, "observacao": "" },
  "taxa": "R$ ...",
  "objetiva": { "questoes": 40, "alternativas": 5, "calculadora": true, "partes": [ { "materia": "Conhecimentos específicos", "questoes": 25, "pontos": null } ], "observacao": "notas mínimas, cortes" },
  "discursiva": "formato da prova discursiva, ou null",
  "outras_etapas": [ "Análise curricular (0–10)", "Entrevista ..." ],
  "nota_final": { "formula": "((P1+2*P2)/3)*0.8+AC*0.2", "variaveis": [ { "id": "P1", "nome": "Prova objetiva", "max": 10 } ], "minimo": 5, "observacao": "desempate ..." },
  "datas": [ { "rotulo": "Inscrições", "inicio": "AAAA-MM-DD", "fim": "AAAA-MM-DD", "tipo": "inscricao" }, { "rotulo": "Prova objetiva", "inicio": "AAAA-MM-DD", "fim": null, "tipo": "prova" } ],
  "barema": { "maximo": 10, "observacao": "ex.: só atividades da graduação", "categorias": [ { "nome": "", "teto": 3, "itens": [
     { "descricao": "Estágio extracurricular", "pontos": 1.5, "unidade": "item", "horas_por_unidade": null, "fracionario": false, "max_itens": 2, "teto": 3 } ] } ] },
  "entrevista": "critérios e pontuação da entrevista, ou null",
  "conteudo": { "basica": "sim", "radiacoes": "sim", "dosimetria": "?", "rt": "sim", "rd": "nao", "mn": "nao", "protecao": "sim", "gerais": "sim" },
  "bibliografia": [ "Autor, Título, edição, ano" ],
  "fonte": "URL do edital"
}

Notas:
- "tipo" das datas: inscricao | prova | fase2 | resultado | outro.
- "nota_final.formula": use só as variáveis declaradas, números, + - * / e parênteses. Se o edital não der a fórmula, use null.
- Itens pontuados por horas: "unidade": "horas" e "horas_por_unidade" (ex.: 0,25 a cada 30 h → pontos 0.25, horas_por_unidade 30).
- "conteudo": para cada eixo, "sim" se o edital cobra (no conteúdo ou na bibliografia), "nao" se claramente não cobra, "?" se o edital não detalha. Eixos: ${eixosList()}.`;
}

export function questionsPrompt(opts: { topic: Topic | null; eixo?: string; n: number; alternativas: number; estilo: string; calculadora: boolean }): string {
  const alvo = opts.topic ? `o tópico "${opts.topic.title}" (id ${opts.topic.id})` : `o eixo "${opts.eixo ?? 'geral'}"`;
  return `Crie ${opts.n} questões de múltipla escolha inéditas sobre ${alvo}, no estilo de provas de residência em Física Médica (${opts.estilo}).
- ${opts.alternativas} alternativas, apenas uma correta, distratores plausíveis (erros comuns de raciocínio ou de conta).
- ${opts.calculadora ? 'Pode exigir calculadora científica.' : 'Contas devem ser feitas à mão.'}
- Use dados físicos corretos e indique as unidades. Varie dificuldade (fácil, média, difícil).
- Na explicação, mostre a conta ou o raciocínio e por que cada distrator está errado.

Devolva SOMENTE JSON:
{ "questoes": [ { "enunciado": "", "alternativas": ["", "", ""], "correta": "A", "explicacao": "", "topico": "${opts.topic?.id ?? ''}", "fonte": "ia" } ] }`;
}

export function pastExamsPrompt(e: Pick<Edital, 'instituicao' | 'programa'>, topics: Topic[]): string {
  return `Procure provas anteriores da residência em Física Médica de ${e.instituicao} (e de programas semelhantes) publicadas oficialmente (site da instituição ou da banca).
Para cada questão que encontrar, transcreva-a com a fonte (link e ano). Não invente questões e não altere o gabarito oficial; se o gabarito não estiver disponível, diga "gabarito não confirmado" na explicação.

Classifique cada questão por um destes tópicos (use o id):
${topicList(topics)}

Devolva SOMENTE JSON:
{ "questoes": [ { "enunciado": "", "alternativas": [""], "correta": "A", "explicacao": "", "topico": "id", "fonte": "prova", "fonte_ref": "Instituição, ano, questão N, link" } ] }`;
}

export function explainPrompt(topic: Topic, ref: string): string {
  return `Explique "${topic.title}" para alguém que vai prestar residência em Física Médica.
Estrutura: (1) ideia central em 3 frases; (2) equações principais com significado de cada termo e unidades; (3) um exemplo numérico resolvido passo a passo; (4) armadilhas comuns em prova; (5) onde estudar em: ${ref}.
Responda em Markdown, com equações entre $...$.`;
}

export function casoPrompt(topic: Topic | null, formato: string): string {
  const fmt: Record<string, string> = {
    INCA: 'um caso clínico desmembrado em 4 itens dissertativos de no máximo 10 linhas cada',
    USP: 'uma situação-problema ou estudo de caso da prática do físico médico, com 2 a 4 itens',
    UNICAMP: '4 questões dissertativas independentes, cada uma valendo 2,5 pontos',
    livre: '3 ou 4 itens dissertativos',
  };
  return `Crie um caso para prova discursiva de residência em Física Médica${topic ? ` sobre "${topic.title}"` : ''}, no formato: ${fmt[formato] ?? fmt.livre}.
Inclua dados numéricos realistas e coerentes quando houver cálculo. Não dê as respostas.

Devolva SOMENTE JSON:
{ "casos": [ { "titulo": "", "formato": "${formato}", "enunciado": "", "topico": "${topic?.id ?? ''}", "itens": [ { "texto": "", "limite_linhas": ${formato === 'INCA' ? 10 : 'null'} } ] } ] }`;
}

export function correcaoPrompt(caso: Caso): string {
  const inca = caso.formato === 'INCA';
  return `Atue como banca de prova discursiva de residência em Física Médica${inca ? ' (formato INCA: conteúdo técnico e, à parte, desconto de 0,1 por erro de língua portuguesa)' : ''}.
Corrija as respostas abaixo com rigor técnico. Para cada item: o que está certo, o que está errado ou faltando, a resposta modelo resumida e uma nota de 0 a 10.

Devolva Markdown começando com front matter YAML:
---
tipo: correcao
fonte: ia
notas:
  "Item 1": 0
---
Esta correção é uma ESTIMATIVA; não invente critérios que não sejam técnicos.

CASO: ${caso.titulo}
${caso.enunciado}

${caso.itens.map((it, i) => `ITEM ${i + 1}${it.limiteLinhas ? ` (até ${it.limiteLinhas} linhas)` : ''}: ${it.texto}\nRESPOSTA DO CANDIDATO:\n${it.resposta || '(em branco)'}`).join('\n\n')}`;
}

export function cardsPrompt(topic: Topic | null, n: number): string {
  return `Sugira ${n} cartões de memorização (estilo Anki) sobre ${topic ? `"${topic.title}"` : 'Física Médica'} para residência.
Prefira cartões curtos, uma ideia por cartão: definições, valores que caem em prova (com unidade), relações entre grandezas e fórmulas (use $...$).
Use "cloze" quando fizer sentido, marcando a lacuna como {{c1::texto}}.

Devolva SOMENTE JSON:
{ "cartoes": [ { "frente": "", "verso": "", "tipo": "basic" } ] }
(tipo: basic | reversed | cloze; no cloze o verso pode ficar vazio)`;
}

export function credMatchPrompt(e: Edital, creds: Credential[]): string {
  const itens = e.barema.flatMap((c) => c.itens.map((i) => ({ item_id: i.id, categoria: c.nome, descricao: i.descricao })));
  return `Associe meus certificados aos itens do barema de currículo de ${e.instituicao} (residência em Física Médica).
Regras: só associe quando houver aderência clara ao item; respeite exigências como carga horária mínima e período (ex.: só graduação)${e.baremaObs ? ` — observação do edital: ${e.baremaObs}` : ''}. NÃO calcule pontos.

Devolva SOMENTE JSON: { "associacoes": [ { "item_id": "", "certificado_id": "" } ] }

ITENS:
${JSON.stringify(itens, null, 2)}

CERTIFICADOS:
${JSON.stringify(creds.map((c) => ({ certificado_id: c.id, tipo: c.tipo, titulo: c.titulo, quantidade: c.quantidade, unidade: c.unidade, ano: c.ano, durante_graduacao: c.durante_graduacao, detalhes: c.detalhes })), null, 2)}`;
}

export function interviewPrompt(e: Edital, creds: Credential[]): string {
  const areas = (Object.keys(e.vagas) as (keyof typeof AREA_LABEL)[]).filter((a) => a in AREA_LABEL && e.vagas[a]).map((a) => AREA_LABEL[a]).join(', ');
  return `Simule a entrevista da residência em Física Médica de ${e.instituicao} (áreas: ${areas || 'não informado'}).
Critérios da banca segundo o edital: ${e.entrevista ?? 'não detalhados; use conhecimento técnico, comunicação, motivação e ética'}.
Faça UMA pergunta por vez e espere minha resposta. Misture perguntas técnicas (física das radiações, dosimetria, proteção radiológica, a área escolhida), sobre meu currículo e situacionais.
Depois de 8 perguntas, dê uma avaliação por critério com nota estimada e o que melhorar.

Meu currículo resumido:
${creds.map((c) => `- ${c.titulo} (${c.tipo}${c.quantidade ? `, ${c.quantidade} ${c.unidade}` : ''}${c.ano ? `, ${c.ano}` : ''})`).join('\n') || '- (cadastre seus certificados no app)'}`;
}

export function scenarioPrompt(e: Edital): string {
  return `Simule um "cenário simulado" de seleção de residência multiprofissional (${e.instituicao}), para candidato a Física Médica.
Apresente UMA situação realista do dia a dia hospitalar (ex.: erro de dose detectado, conflito com outro profissional, paciente ansioso, falha de equipamento), com até 15 minutos de duração.
Faça perguntas uma de cada vez sobre o que eu faria. Ao final, avalie: trabalho em equipe, tomada de decisão, ética, resiliência e gestão de conflitos (nota estimada 5 a 10 em cada) e diga o que melhorar.`;
}

/** Simulado completo, no formato de um edital (ou livre). */
export function simuladoPrompt(opts: { edital: Edital | null; topics: Topic[]; n: number; tempoMin: number; eixos: string[]; foco?: string }): string {
  const e = opts.edital;
  const alts = e?.objetiva?.alternativas ?? 5;
  const formato = e?.objetiva
    ? `Formato da prova de ${e.instituicao}: ${e.objetiva.partes.map((p) => `${p.questoes} de ${p.materia}`).join(', ')}; ${alts} alternativas; ${e.objetiva.calculadora ? 'calculadora permitida' : 'sem garantia de calculadora (prefira contas simples)'}.`
    : `Formato livre de residência em Física Médica; ${alts} alternativas.`;
  const eixos = EIXOS.filter((x) => opts.eixos.includes(x.id));
  const temas = opts.topics.filter((t) => t.parentId && opts.eixos.includes(t.parentId)).map((t) => `${t.id} = ${t.title}`).join('\n');
  return `Monte um SIMULADO inédito de ${opts.n} questões de múltipla escolha para residência em Física Médica.
${formato}
Distribua as questões entre estes eixos, proporcional ao peso que costumam ter em prova: ${eixos.map((x) => x.title).join('; ')}.${opts.foco ? `\nFoco extra pedido por mim: ${opts.foco}.` : ''}
${e?.bibliografia?.length ? `Bibliografia do edital: ${e.bibliografia.join('; ')}.` : 'Bibliografia de referência: Attix; Khan & Gibbons; Bushberg; Cherry, Sorenson & Phelps; normas CNEN/ANVISA; leis do SUS.'}

Regras:
- Exatamente ${alts} alternativas por questão, uma correta, distratores plausíveis; varie a letra correta.
- Dados físicos corretos e com unidades; dificuldade de prova real (30% fácil, 50% média, 20% difícil).
- Explicação curta com a conta ou o raciocínio.
- Classifique cada questão por um destes tópicos (use o id):
${temas}

Devolva SOMENTE JSON:
{ "simulado": { "nome": "Simulado ${e ? e.instituicao.split(' — ')[0].split(' (')[0] : 'livre'} #1", "edital_id": "${e?.id ?? ''}", "tempo_min": ${opts.tempoMin}, "modo": "prova" },
  "questoes": [ { "enunciado": "", "alternativas": [${Array.from({ length: alts }, () => '""').join(', ')}], "correta": "A", "explicacao": "", "topico": "id", "fonte": "ia" } ] }`;
}
