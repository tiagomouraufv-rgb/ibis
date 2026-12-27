// Conteúdo programático consolidado a partir dos editais pesquisados (out/2026).
// Ids estáveis: são usados nos editais (cobertura) e nos prompts.

export interface EixoSeed { id: string; title: string; ref: string; topics: [string, string][] }

export const EIXOS: EixoSeed[] = [
  {
    id: 'basica', title: 'Física básica e matemática', ref: 'Nussenzveig (vols. 1–4); Eisberg & Resnick, Física Quântica; Leithold, Cálculo',
    topics: [
      ['bas-calculo', 'Cálculo, equações diferenciais e álgebra linear'],
      ['bas-estat', 'Estatística de medidas e incertezas'],
      ['bas-classica', 'Mecânica, termodinâmica, fluidos e ondas'],
      ['bas-em', 'Eletromagnetismo e óptica'],
      ['bas-moderna', 'Física moderna e quântica (modelos atômicos, partículas)'],
    ],
  },
  {
    id: 'radiacoes', title: 'Física nuclear e das radiações', ref: 'Attix, Introduction to Radiological Physics and Radiation Dosimetry',
    topics: [
      ['rad-decaimento', 'Radioatividade, decaimento e equilíbrio'],
      ['rad-fotons', 'Interação de fótons com a matéria'],
      ['rad-particulas', 'Interação de partículas carregadas e nêutrons'],
      ['rad-grandezas', 'Grandezas e unidades radiológicas (kerma, dose, fluência)'],
    ],
  },
  {
    id: 'dosimetria', title: 'Dosimetria e detectores', ref: 'Attix; Khan & Gibbons',
    topics: [
      ['dos-cavidade', 'Equilíbrio de partículas carregadas e teoria da cavidade'],
      ['dos-camaras', 'Câmaras de ionização e calibração de feixes'],
      ['dos-detectores', 'Outros detectores (TLD, filme, diodos, cintiladores)'],
    ],
  },
  {
    id: 'rt', title: 'Radioterapia', ref: 'Khan & Gibbons, The Physics of Radiation Therapy',
    topics: [
      ['rt-fotons', 'Feixes de fótons: PDD, TMR, fatores de campo'],
      ['rt-um', 'Cálculo de unidades monitoras'],
      ['rt-eletrons', 'Feixes de elétrons'],
      ['rt-braqui', 'Braquiterapia'],
      ['rt-planej', 'Planejamento e técnicas (3D, IMRT, VMAT)'],
      ['rt-cq', 'Controle de qualidade em radioterapia'],
    ],
  },
  {
    id: 'rd', title: 'Radiodiagnóstico', ref: 'Bushberg et al., The Essential Physics of Medical Imaging',
    topics: [
      ['rd-raiosx', 'Produção de raios X e qualidade do feixe'],
      ['rd-imagem', 'Qualidade de imagem (contraste, ruído, resolução)'],
      ['rd-mamo', 'Mamografia e fluoroscopia'],
      ['rd-tc', 'Tomografia computadorizada'],
      ['rd-rm-us', 'Ressonância magnética e ultrassom'],
      ['rd-cq', 'Controle de qualidade em radiodiagnóstico'],
    ],
  },
  {
    id: 'mn', title: 'Medicina nuclear', ref: 'Cherry, Sorenson & Phelps, Physics in Nuclear Medicine',
    topics: [
      ['mn-radiofarmacos', 'Radionuclídeos, geradores e radiofármacos'],
      ['mn-gama', 'Gama câmara e SPECT'],
      ['mn-pet', 'PET'],
      ['mn-dosint', 'Dosimetria interna e terapia'],
      ['mn-cq', 'Controle de qualidade em medicina nuclear'],
    ],
  },
  {
    id: 'protecao', title: 'Proteção radiológica, normas e radiobiologia', ref: 'Normas CNEN e ANVISA vigentes; Khan & Gibbons (radiobiologia)',
    topics: [
      ['pr-principios', 'Princípios e limites de dose'],
      ['pr-blindagem', 'Blindagem e levantamento radiométrico'],
      ['pr-normas', 'Normas CNEN e ANVISA'],
      ['pr-radiobio', 'Radiobiologia (modelo linear-quadrático, BED)'],
    ],
  },
  {
    id: 'gerais', title: 'SUS, Português e inglês técnico', ref: 'Leis 8.080/1990 e 8.142/1990; CF 1988; bibliografia geral de cada edital',
    topics: [
      ['ger-sus', 'SUS e políticas de saúde'],
      ['ger-port', 'Português e interpretação de textos da saúde'],
      ['ger-ingles', 'Inglês técnico'],
    ],
  },
];

export const EIXO_IDS = EIXOS.map((e) => e.id);
