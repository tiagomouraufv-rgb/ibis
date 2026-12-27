import type { Question, Caso } from '../types';
import type { ParsedCard } from '../lib/importers';

// Material inicial escrito para o app (fonte "exemplo"), conferido manualmente.
type QSeed = Omit<Question, 'id' | 'createdAt' | 'fonte' | 'verificada'>;

export const SEED_QUESTIONS: QSeed[] = [
  { topicId: 'rt-fotons', enunciado: 'Num acelerador de 6 MV, a taxa de dose de referência no ar é 1,00 cGy/UM a 100 cm da fonte. Desprezando espalhamento e atenuação, qual a taxa, em cGy/UM, no mesmo ponto do feixe levado a 120 cm da fonte?',
    alternativas: ['0,83', '0,69', '0,58', '0,72', '1,44'], correta: 1,
    explicacao: 'Lei do inverso do quadrado: 1,00 × (100/120)² = 0,694 ≈ 0,69. 0,83 usa a razão linear; 0,58 usa o cubo; 1,44 inverte a razão.' },
  { topicId: 'rt-um', enunciado: 'Tratamento com SSD = 100 cm, campo 10 × 10 cm, prescrição de 200 cGy a uma profundidade onde PDD = 80,0%. O feixe é calibrado em 1,000 cGy/UM em dmáx para essas condições de referência. Quantas UM?',
    alternativas: ['160', '200', '250', '280', '320'], correta: 2,
    explicacao: 'UM = D / (taxa × PDD) = 200 / (1,000 × 0,800) = 250 UM. 160 multiplica pela PDD em vez de dividir.' },
  { topicId: 'mn-radiofarmacos', enunciado: 'O Tc-99m tem meia-vida de cerca de 6,0 h. Que fração da atividade inicial resta após 24 h?',
    alternativas: ['1/4', '1/8', '1/16', '1/24', '1/32'], correta: 2,
    explicacao: '24 h = 4 meias-vidas → (1/2)⁴ = 1/16 ≈ 6,25%.' },
  { topicId: 'rad-fotons', enunciado: 'Qual o limiar de energia do fóton para produção de pares no campo de um núcleo?',
    alternativas: ['0,511 MeV', '1,022 MeV', '2,044 MeV', '0,255 MeV', '10 MeV'], correta: 1,
    explicacao: 'É preciso criar duas massas de repouso do elétron: 2 × 0,511 = 1,022 MeV. No campo de um elétron (tripleto) o limiar é 2,044 MeV.' },
  { topicId: 'rad-fotons', enunciado: 'Em tecido mole, para fótons de megavoltagem usados em radioterapia (por exemplo, 6 MV), a interação predominante é:',
    alternativas: ['Efeito fotoelétrico', 'Espalhamento coerente (Rayleigh)', 'Espalhamento Compton', 'Produção de pares', 'Fotodesintegração'], correta: 2,
    explicacao: 'Em meios de baixo Z o Compton domina de dezenas de keV até alguns MeV. Produção de pares só passa a pesar bem acima de 10 MeV.' },
  { topicId: 'rd-raiosx', enunciado: 'Um material tem coeficiente de atenuação linear μ = 0,20 cm⁻¹ para um feixe estreito monoenergético. Qual a camada semirredutora?',
    alternativas: ['0,14 cm', '2,0 cm', '3,5 cm', '5,0 cm', '6,9 cm'], correta: 2,
    explicacao: 'CSR = ln2 / μ = 0,693 / 0,20 ≈ 3,5 cm. 5,0 cm seria 1/μ (o livre caminho médio).' },
  { topicId: 'pr-radiobio', enunciado: 'Qual a BED (dose biológica efetiva) de 30 Gy em 10 frações, para α/β = 10 Gy?',
    alternativas: ['30 Gy', '33 Gy', '36 Gy', '39 Gy', '45 Gy'], correta: 3,
    explicacao: 'd = 3 Gy. BED = n·d·[1 + d/(α/β)] = 30 × (1 + 3/10) = 39 Gy.' },
  { topicId: 'mn-pet', enunciado: 'A meia-vida aproximada do flúor-18, usado no FDG em PET, é:',
    alternativas: ['20 min', '68 min', '110 min', '6 h', '8 dias'], correta: 2,
    explicacao: 'F-18: cerca de 110 min. 20 min é o C-11; 68 min o Ga-68; 6 h o Tc-99m; 8 dias o I-131.' },
  { topicId: 'rad-grandezas', enunciado: 'A unidade do SI da dose absorvida, o gray (Gy), equivale a:',
    alternativas: ['1 C/kg', '1 J/kg', '100 rad/kg', '1 erg/g', '1 Sv'], correta: 1,
    explicacao: '1 Gy = 1 J/kg (= 100 rad). C/kg é unidade de exposição; o sievert tem a mesma dimensão, mas é usado para grandezas de proteção ponderadas.' },
  { topicId: 'rd-tc', enunciado: 'Na escala de Hounsfield, os valores da água e do ar são, respectivamente:',
    alternativas: ['0 e +1000', '0 e −1000', '−1000 e 0', '+1000 e 0', '1 e 0'], correta: 1,
    explicacao: 'HU = 1000 × (μ − μágua)/μágua: água = 0, ar ≈ −1000.' },
  { topicId: 'pr-principios', enunciado: 'Pela norma CNEN NN 3.01, o limite de dose efetiva para indivíduos ocupacionalmente expostos é:',
    alternativas: ['1 mSv por ano', '5 mSv por ano', '20 mSv por ano (média em 5 anos), sem passar de 50 mSv em um ano', '50 mSv por ano, sem média', '100 mSv por ano'], correta: 2,
    explicacao: 'IOE: 20 mSv/ano em média em 5 anos consecutivos, com no máximo 50 mSv em qualquer ano. Para indivíduos do público: 1 mSv/ano.' },
  { topicId: 'ger-sus', enunciado: 'A participação da comunidade na gestão do SUS, por meio das Conferências e dos Conselhos de Saúde, é disciplinada pela:',
    alternativas: ['Lei nº 8.080/1990', 'Lei nº 8.142/1990', 'Lei nº 9.656/1998', 'Emenda Constitucional nº 29/2000', 'Lei nº 13.709/2018'], correta: 1,
    explicacao: 'A Lei 8.142/1990 trata da participação da comunidade e das transferências intergovernamentais. A 8.080/1990 organiza o SUS de modo geral.' },
  { topicId: 'dos-cavidade', enunciado: 'A teoria de Bragg–Gray relaciona a dose no meio à dose na cavidade de gás por meio da razão entre:',
    alternativas: ['Coeficientes mássicos de absorção de energia', 'Poderes de freamento mássicos de colisão', 'Densidades', 'Números atômicos efetivos', 'Coeficientes de atenuação lineares'], correta: 1,
    explicacao: 'D_meio/D_gás = (S/ρ)_meio,gás, válido para cavidade pequena frente ao alcance dos elétrons, que não perturba a fluência. A razão de μ_en/ρ vale para cavidades grandes.' },
  { topicId: 'rad-decaimento', enunciado: 'Num gerador de Mo-99/Tc-99m (T½ do pai ≈ 66 h, do filho ≈ 6 h), após vários dias sem eluição se estabelece:',
    alternativas: ['Equilíbrio secular', 'Equilíbrio transiente', 'Ausência de equilíbrio', 'Decaimento do filho mais lento que o do pai', 'Atividade do filho sempre nula'], correta: 1,
    explicacao: 'Pai com meia-vida maior, mas não muito maior, que a do filho → equilíbrio transiente: a atividade do filho passa a decair com a meia-vida do pai.' },
];

export const SEED_FORMULA_CARDS: ParsedCard[] = [
  { kind: 'basic', front: 'Lei do decaimento radioativo', back: '$A(t) = A_0\\,e^{-\\lambda t}$, com $\\lambda = \\ln 2 / T_{1/2}$', tags: ['formula'] },
  { kind: 'basic', front: 'Atenuação de feixe estreito e camada semirredutora', back: '$I = I_0\\,e^{-\\mu x}$, $\\;\\text{CSR} = \\ln 2/\\mu$', tags: ['formula'] },
  { kind: 'basic', front: 'Lei do inverso do quadrado', back: '$D_2 = D_1\\,(d_1/d_2)^2$', tags: ['formula'] },
  { kind: 'basic', front: 'Dose sob equilíbrio de partículas carregadas (EPC)', back: '$D = K_{col} = \\Psi\\,(\\mu_{en}/\\rho)$', tags: ['formula'] },
  { kind: 'basic', front: 'Relação de Bragg–Gray', back: '$D_{meio}/D_{gás} = (\\bar S/\\rho)^{meio}_{gás}$ (cavidade pequena)', tags: ['formula'] },
  { kind: 'basic', front: 'Fator de Mayneord (mudar SSD de $f_1$ para $f_2$, profundidade $d$)', back: '$F = \\left(\\dfrac{f_2+d_{máx}}{f_1+d_{máx}}\\right)^2\\left(\\dfrac{f_1+d}{f_2+d}\\right)^2$', tags: ['formula'] },
  { kind: 'basic', front: 'Dose biológica efetiva (modelo linear-quadrático)', back: '$\\text{BED} = n\\,d\\,[1 + d/(\\alpha/\\beta)]$', tags: ['formula'] },
  { kind: 'basic', front: 'Número de Hounsfield (TC)', back: '$HU = 1000\\,(\\mu - \\mu_{água})/\\mu_{água}$', tags: ['formula'] },
  { kind: 'cloze', front: 'Limites de dose efetiva (CNEN NN 3.01): IOE {{c1::20 mSv/ano (média em 5 anos), máx. 50 mSv em um ano}}; público {{c2::1 mSv/ano}}.', back: '', tags: ['norma'] },
  { kind: 'cloze', front: 'Meias-vidas: Tc-99m ≈ {{c1::6 h}}; F-18 ≈ {{c2::110 min}}; I-131 ≈ {{c3::8 dias}}; Co-60 ≈ {{c4::5,27 anos}}.', back: '', tags: ['valores'] },
];

export const SEED_CASO: Omit<Caso, 'id' | 'createdAt'> = {
  topicId: 'rt-um', titulo: 'Metástase óssea — campo único', formato: 'INCA', fonte: 'exemplo', avaliacoes: [],
  enunciado: 'Paciente com metástase óssea em coluna torácica será tratado com campo único posterior 10 × 10 cm, fótons de 6 MV, técnica SSD = 100 cm, ponto de prescrição a 5 cm de profundidade, 8 Gy em fração única. O acelerador está calibrado para 1,000 cGy/UM em dmáx (campo 10 × 10 cm, SSD 100 cm). PDD(5 cm; 10 × 10) = 86,0%.',
  itens: [
    { texto: 'Calcule as unidades monitoras.', limiteLinhas: 10, resposta: '' },
    { texto: 'Se a SSD precisar ser 110 cm, que correções entram no cálculo? Justifique.', limiteLinhas: 10, resposta: '' },
    { texto: 'Que verificações o físico deve fazer antes da primeira aplicação?', limiteLinhas: 10, resposta: '' },
    { texto: 'Quem pode permanecer na sala durante a irradiação? Justifique com princípios de proteção radiológica.', limiteLinhas: 10, resposta: '' },
  ],
};
