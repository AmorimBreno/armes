// Custo estimado dos cinco níveis (docs/PLANO-NIVEIS.md).
// Nada aqui foi medido no chat do Armes: os volumes de tokens e o peso do effort são
// hipóteses. Mude as tabelas abaixo e rode de novo:  node docs/estudos/niveis-2026-12/custo.mjs

// US$ por milhão de tokens (Anthropic e OpenRouter, consulta em 2026-12-24).
const PRECO = {
  opus: { ent: 4, esc: 5, lei: 0.2, sai: 20 },
  sonnet: { ent: 2, esc: 2.5, lei: 0.1, sai: 10 },
  haiku: { ent: 0.1, esc: 0.125, lei: 0.01, sai: 0.5 }, // só vale com pedidos até 100 mil tokens
};

// Milhares de tokens por execução em effort medium: [entrada, escrita de cache, leitura de cache, saída].
// "pequena" do Chefe foi calibrada pela bateria difícil do Armes (Opus, média sem a h9: US$ 0,26).
const CHEFE = { pequena: [1, 20, 250, 7], media: [10, 120, 1500, 30], grande: [20, 300, 6000, 100] };
const CURTO = { pequena: [3, 25, 100, 3], media: [5, 40, 200, 5], grande: [10, 80, 600, 10] }; // revisor, crítico
const LONGO = { pequena: [5, 40, 300, 6], media: [10, 120, 1500, 30], grande: [15, 200, 2500, 50] }; // especialista que grava ou usa o app
const LEITOR = [5, 40, 200, 5];
// contexto do Chefe que precisa ser regravado no cache depois de esperar mais de 5 minutos
const CONTEXTO = { pequena: 20, media: 80, grande: 150 };

// Peso do effort no custo. "base" repete a razão medida pela Anthropic no Opus 5.5;
// "achatado" é um cenário em que o effort pesa menos (no Sonnet 5.6, low custou 0,81x o medium).
const EFFORT = {
  base: { low: 0.52, medium: 1, high: 1.38, xhigh: 3.52 },
  achatado: { low: 0.8, medium: 1, high: 1.2, xhigh: 2 },
};

function custo(modelo, [ent, esc, lei, sai], fator = 1) {
  const p = PRECO[modelo];
  return ((ent * p.ent + esc * p.esc + lei * p.lei + sai * p.sai) / 1000) * fator;
}

/** Equipe típica de um nível: lista de [quem, US$]. tela e hardware mudam a equipe. */
export function equipe(nivel, porte, { tela = false, hardware = false, effort = 'base', sensivel = false } = {}) {
  const F = EFFORT[effort];
  const l = [];
  const add = (quem, valor) => l.push([quem, valor]);
  const chefe = (fator) => add('Chefe (Opus)', custo('opus', CHEFE[porte], fator));
  const leitores = (n) => n && add(`${n}x leitor (Haiku)`, n * custo('haiku', LEITOR));
  const revisor = (quem, vezes = 1) => add(quem, vezes * custo('opus', CURTO[porte], F.high));
  const longo = (quem, modelo, ef, vezes = 1) => add(quem, vezes * custo(modelo, LONGO[porte], F[ef]));
  const espera = (vezes) => vezes && porte !== 'pequena' && add('regravar cache do Chefe', (vezes * CONTEXTO[porte] * PRECO.opus.esc) / 1000);
  const grandeOuMedia = porte !== 'pequena';

  if (nivel === 1) chefe(F.low);
  if (nivel === 2) {
    chefe(F.medium);
    leitores({ pequena: 0, media: 1, grande: 2 }[porte]);
  }
  if (nivel === 3) {
    chefe(F.high * 1.05);
    leitores({ pequena: 0, media: 1, grande: 2 }[porte]);
    revisor('Revisor (Opus)');
    if (tela) add('Verificador olha a tela (preço de Opus)', custo('opus', CURTO[porte], F.medium));
  }
  if (nivel === 4) {
    chefe(F.high * 1.15); // +15%: contrato e achados
    leitores(grandeOuMedia ? 2 : 1);
    revisor('Revisor, dois focos (Opus)', 1.2);
    if (sensivel) revisor('2º revisor, área sensível (Opus)');
    if (tela) {
      if (grandeOuMedia) longo('Designer (Opus)', 'opus', 'high');
      longo('Verificador usando o app (preço de Opus)', 'opus', 'high');
    }
    if (hardware) {
      longo('Hardware (Opus)', 'opus', 'high');
      longo('Firmware (Opus)', 'opus', 'high');
    }
    espera(grandeOuMedia && (tela || hardware) ? 1 : 0);
  }
  if (nivel === 5) {
    chefe((0.9 * F.high + 0.1 * F.xhigh) * 1.25); // xhigh só no plano; +25%: plano e junção
    leitores(3);
    revisor('Crítico do plano (Opus)');
    revisor('Revisor A (Opus)');
    revisor('Revisor B (Opus)');
    revisor('Releitura da correção (Opus)', 0.5);
    if (porte === 'grande') longo('2x Implementador (Sonnet)', 'sonnet', 'high', 2);
    if (tela) {
      if (grandeOuMedia) longo('Designer (Opus)', 'opus', 'high');
      longo('Verificador usando o app (preço de Opus)', 'opus', 'high', 1.5);
    }
    if (hardware) {
      longo('Hardware (Opus)', 'opus', 'high');
      longo('Firmware (Opus)', 'opus', 'high');
    }
    espera(3);
  }
  return l;
}

const soma = (l) => l.reduce((s, [, v]) => s + v, 0);
export const total = (n, porte, o) => soma(equipe(n, porte, o));

/** Pior caso: correções que falham, segunda passada de revisão e reforços, até o limite do nível. */
export function piorCaso(n, porte, o = {}) {
  const F = EFFORT[o.effort ?? 'base'];
  const correcoes = [0, 1, 2, 2, 2, 2][n];
  const efCorrecao = [null, F.high, F.high, F.xhigh, F.xhigh, F.xhigh][n];
  let v = total(n, porte, { ...o, sensivel: true }) + correcoes * 0.3 * custo('opus', CHEFE[porte], efCorrecao);
  if (n >= 3) v += custo('opus', CURTO[porte], F.high); // segunda passada do Revisor
  if (n === 5) v += 2 * custo('opus', LONGO[porte], F.high) + custo('opus', CURTO[porte], F.high); // reforços e conferente
  return v;
}

/** Ultracode: lote de 15 itens. `item` é o porte de cada item. */
export function ultracode(item, effort = 'base') {
  const F = EFFORT[effort];
  const trabalhador = item === 'pequena' ? CHEFE.pequena : CHEFE.media;
  const lote = custo('opus', CHEFE.media) + custo('haiku', LEITOR) + 15 * custo('sonnet', trabalhador) + 3 * custo('opus', CURTO.media, F.high);
  const sozinho = 15 * custo('opus', trabalhador);
  return { lote, sozinho };
}

const NOMES = ['', 'Baixo', 'Médio', 'Alto', 'Extra', 'Máximo'];
const PORTES = ['pequena', 'media', 'grande'];
const usd = (v) => `US$ ${v < 1 ? v.toFixed(2) : v.toFixed(1)}`.replace('.', ',');
const tabela = (titulo, o) => {
  console.log(`\n### ${titulo}\n`);
  console.log('| Nível | Pequena | Média | Grande |');
  console.log('|---|---|---|---|');
  for (let n = 1; n <= 5; n++) console.log(`| ${NOMES[n]} | ${PORTES.map((p) => usd(total(n, p, o))).join(' | ')} |`);
};

tabela('Projeto sem tela (API, biblioteca)', {});
tabela('Projeto com tela nova', { tela: true });
tabela('Projeto de hardware', { hardware: true });
tabela('Com tela, se o effort pesar menos', { tela: true, effort: 'achatado' });

console.log('\n### Pior caso com tela (correções que falham, até o limite do nível)\n');
console.log('| Nível | Pequena | Média | Grande |');
console.log('|---|---|---|---|');
for (let n = 1; n <= 5; n++) console.log(`| ${NOMES[n]} | ${PORTES.map((p) => usd(piorCaso(n, p, { tela: true }))).join(' | ')} |`);

console.log('\n### Quem gasta, numa tarefa média com tela\n');
for (let n = 1; n <= 5; n++) console.log(`- ${NOMES[n]}: ${equipe(n, 'media', { tela: true }).map(([q, v]) => `${q} ${usd(v)}`).join('; ')}`);

console.log('\n### Ultracode, lote de 15 itens\n');
for (const item of ['pequena', 'media']) {
  const { lote, sozinho } = ultracode(item);
  console.log(`- itens de porte ${item}: ultracode ${usd(lote)}; um Opus medium item por item ${usd(sozinho)}`);
}

// Gasto de cada etapa de medição: 20 tarefas (12 pequenas, 8 médias), 3 repetições por opção.
const opcao = (f) => 3 * (12 * f('pequena') + 8 * f('media'));
const etapas = [
  ['1. Baixo, Médio, Sonnet 5.6 em low, medium (como hoje) e high, e Haiku 5.5 medium', opcao((p) => total(1, p)) + opcao((p) => total(2, p)) + [EFFORT.base.low, 1, EFFORT.base.high].reduce((s, f) => s + opcao((p) => custo('sonnet', CHEFE[p], f)), 0) + opcao((p) => custo('haiku', CHEFE[p]))],
  // reaproveita as execuções da etapa 1: só continua as que falharam (hipótese: 25% de uma opção)
  ['2. Médio com e sem effort maior na falha', 0.25 * opcao((p) => total(2, p))],
  ['3. Alto com e sem Revisor, Médio com Revisor, Opus xhigh sozinho', opcao((p) => total(3, p)) + opcao((p) => custo('opus', CHEFE[p], 1.38)) + opcao((p) => total(2, p) + custo('opus', CURTO[p], 1.38)) + opcao((p) => custo('opus', CHEFE[p], 3.52))],
];
console.log('\n### Verba estimada para medir os níveis 1 a 3\n');
for (const [nome, v] of etapas) console.log(`- ${nome}: ${usd(v)}`);
const soma3 = etapas.reduce((s, [, v]) => s + v, 0);
console.log(`- soma: ${usd(soma3)}; uma primeira rodada com 1 repetição: ${usd(soma3 / 3)}`);

console.log('\n### O Baixo com outros modelos (o chat de hoje usa Sonnet em medium), tarefa média\n');
for (const [nome, v] of [['Opus low (proposto)', custo('opus', CHEFE.media, EFFORT.base.low)], ['Sonnet medium (como hoje, na tela)', custo('sonnet', CHEFE.media)], ['Sonnet high', custo('sonnet', CHEFE.media, EFFORT.base.high)], ['Sonnet low', custo('sonnet', CHEFE.media, EFFORT.base.low)], ['Haiku medium, pedidos até 100 mil', custo('haiku', CHEFE.media)]]) console.log(`- ${nome}: ${usd(v)}`);
