export const meta = {
  name: 'fecho-da-revisao',
  description: 'Termina os consertos da revisão final que o limite cortou (núcleo, recibo, tela, desktop) e confere tudo com agentes que não escreveram o código, com commit por parte',
  phases: [
    { title: 'Consertos', detail: 'núcleo e depois recibo, em fila; tela e desktop ao lado' },
    { title: 'Conferência', detail: 'núcleo, tela em uso e segurança' },
    { title: 'Commits' },
  ],
}
const RAIZ = 'C:/Users/breno/Projects/armes'
const ROT = RAIZ + '/docs/estudos/especialistas-2026-12/roteiros'
const R3 = ROT + '/segunda-conta/rodada-3'
const N = ROT + '/segunda-conta/rodada-2/notas'
const S2 = 'C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad'
const TMP = 'C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad'
const BASE = `Projeto Armes, em ${RAIZ}, branch main. Leia primeiro ${N}/base.md (regras comuns; o contexto dela é antigo) e ${ROT}/regras-codigo.md.

Onde estamos: as ondas 0 a 7 estão em commit, e os cinco níveis e o ultracode funcionam no demo. A revisão final achou defeitos. Quatro agentes que os consertavam foram cortados pelo limite de uso, e o que tinham gravado está na pasta, sem commit.
- Pedidos: ${R3}/final-nucleo.md, final-divisao.md e final-tela.md. Relatos com prova: revisao-nucleo.md, revisao-seguranca.md e revisao-tela.md, na mesma pasta.
- O que os quatro combinaram, com o nome de cada campo: ${R3}/interrompidos/mensagens.md. Vale como contrato entre núcleo e tela: não invente outro nome.
- Onde um pedido mandar falar com outro agente por SendMessage, não mande: ponha no relatório.

Quem usa o app não programa e quer um chat simples: cada conserto deixa a tela dizendo menos e melhor. Edite por troca de texto exata, relendo o trecho antes; nunca regrave um arquivo inteiro que outro agente também usa. Temporário seu só em ${TMP}/<sua tarefa>/. Sem commit, sem chamada paga, sem subagente. Feche todo processo que abrir. Caminhos do relatório relativos à raiz.`
const FEITO = { type: 'object', properties: { resumo: { type: 'string', description: 'até 120 palavras' }, itens: { type: 'array', items: { type: 'object', properties: { item: { type: 'string' }, estado: { type: 'string', enum: ['feito', 'já estava', 'parcial', 'não fiz'] }, nota: { type: 'string', description: 'uma linha: o que mudou, ou por que não' } }, required: ['item', 'estado', 'nota'] } }, arquivos: { type: 'array', items: { type: 'string' }, description: 'todos os que você criou ou mudou' }, typecheck: { type: 'string' }, testes: { type: 'string' }, nao_conferido: { type: 'array', items: { type: 'string' } }, para_outros: { type: 'array', items: { type: 'string' } } }, required: ['resumo', 'itens', 'arquivos', 'typecheck', 'testes', 'nao_conferido', 'para_outros'] }
const CONF = { type: 'object', properties: { veredito: { type: 'string', enum: ['aprovado', 'corrigido', 'falta algo'] }, itens_conferidos: { type: 'array', items: { type: 'object', properties: { item: { type: 'string' }, resolvido: { type: 'string', enum: ['sim', 'em parte', 'não'] }, prova: { type: 'string', description: 'uma linha' } }, required: ['item', 'resolvido', 'prova'] } }, achados: { type: 'array', items: { type: 'object', properties: { onde: { type: 'string' }, problema: { type: 'string' }, prova: { type: 'string' }, gravidade: { type: 'string', enum: ['grave', 'importante', 'menor'] }, estado: { type: 'string', enum: ['corrigido', 'aberto'] } }, required: ['onde', 'problema', 'prova', 'gravidade', 'estado'] } }, arquivos: { type: 'array', items: { type: 'string' } }, testes: { type: 'string' }, typecheck: { type: 'string' }, nao_conferido: { type: 'array', items: { type: 'string' } } }, required: ['veredito', 'itens_conferidos', 'achados', 'arquivos', 'testes', 'typecheck', 'nao_conferido'] }
const faz = (id, texto, o = {}) => agent(`${BASE}\n\n${texto}`, { label: `${o.verbo ?? 'faz'}:${id}`, phase: o.phase ?? 'Consertos', model: o.model ?? 'opus', effort: 'high', schema: o.schema ?? FEITO })
// Pastas entram só com o que o git já segue (add -u); arquivo novo só entra se o agente o listou.
const grava = (id, msg, pastas, ...rel) => {
  const arqs = [...new Set(rel.filter(Boolean).flatMap((r) => r.arquivos ?? []).map((a) => a.replaceAll('\\', '/').replace(RAIZ + '/', '')))].filter((a) => /^(src|test|agentes|desktop|design|scripts|docs|bench)\/[^\s"'`$]+$/.test(a))
  const q = (l) => l.map((a) => `"${a}"`).join(' ')
  return agent(`Rode no Bash, exatamente assim, e devolva a última linha da saída:

cd /c/Users/breno/Projects/armes && git add -u -- ${q(pastas)}${arqs.length ? `; for a in ${q(arqs)}; do if [ -e "$a" ] || git ls-files --error-unmatch "$a" >/dev/null 2>&1; then git add -A -- "$a"; fi; done` : ''}; (git diff --cached --quiet && echo "nada para gravar" || git commit -q -m "${msg}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"); git log --oneline -1

Se aparecer "index.lock", espere 3 segundos e rode de novo, até 4 vezes. Qualquer outro erro: não tente outro comando, devolva o erro.`, { label: `commit:${id}`, phase: 'Commits', model: 'haiku', effort: 'low' })
}
const NUCLEO = ['src/conversa', 'src/core', 'src/tecnicas', 'src/server', 'src/projects/conversa-projeto.ts', 'src/projects/manager.ts', 'test/limite-mensal.test.ts', 'test/niveis-cenarios.test.ts', 'test/niveis-delegacao.test.ts', 'test/niveis-maximo.test.ts', 'test/niveis.test.ts', 'test/trabalho.test.ts', 'test/ultracode.test.ts']
const TELA = ['design/catalogo/components/app', 'src/projects/artefatos.ts', 'test/artefatos.test.ts']
const DESKTOP = ['desktop', 'agentes', 'docs/ARTEFATOS.md', 'src/conversa/ferramentas', 'src/conversa/ferramentas.ts', 'src/conversa/tipos.ts', 'test/captura-chat.test.ts', 'test/ferramentas-tela.test.ts']
const abertos = (...x) => JSON.stringify(x.filter(Boolean).flatMap((r) => [...(r.para_outros ?? []), ...(r.itens ?? []).filter((i) => i.estado === 'parcial' || i.estado === 'não fiz').map((i) => `${i.item}: ${i.nota}`)]))

const tela = (async () => {
  const f = await faz('tela', `Você é a **tela**. O seu pedido é ${R3}/final-tela.md, e a sua tarefa se chama FT. O agente anterior já gravou a maior parte em design/catalogo/components/app/ e em src/projects/artefatos.ts: comece por git diff desses arquivos e confira item por item o que falta.
Pelo registro dele, faltava: dois testes de test/tela-maximo.test.ts sobre Configurações ("recusada" e "a mudança feita enquanto a anterior é gravada") e um de test/tela-alto-extra.test.ts ("permissão: todas as respostas viram botão") falhando com as mudanças; o painel Agentes (item 6), onde o estado "devolvida" fica sem etiqueta; a volta final na tela, em claro, escuro, 1280 e 380 px; e testes novos para o que é regra.
O núcleo termina os campos novos ao mesmo tempo que você (entendida, explica, prazoMin, respondidaEm, sempre, titulo, trabalho, continuou, emParte, semItens). A tela os lê como opcionais e funciona sem eles. Outro agente confere depois com o núcleo pronto.`)
  await grava('tela', 'fix(tela): consertos da revisão final, com menos texto e palavras comuns', TELA, f)
  return f
})()
const desktop = (async () => {
  const f = await faz('desktop', `Você é o **desktop**. O seu pedido é ${R3}/interrompidos/pedido-desktop.md, com o item a mais que está em mensagens.md (capturar_tela com passos não age antes do contrato, do ok do plano, nem no modo planejar). O agente anterior gravou quase tudo e viu o smoke inteiro passar; o rascunho dele está em ${S2}/webrtc-tema/. Comece por git diff de desktop/, agentes/, docs/ARTEFATOS.md, src/conversa/ferramentas/ e src/conversa/ferramentas.ts.
Falta fechar: conferir se a ordem de bloquear (CSP por cabeçalho ou por meta) vale também em "Abrir no navegador" e Exportar, e dizer no documento o que não vale; terminar os guias que contornavam a falta de tema, voltar e recarregar; as três mudanças de guia-direcao-visual-telas.md (${R3}/resultados.md, linhas 110 a 112); os testes captura*, artefatos, ferramentas-tela, textos-*, instalador-conteudo e web; e, no fim, desktop/tools/smoke.mjs inteiro e com --artefatos mais uma vez, com ARMES_OFFSCREEN=1. Tente furar o isolamento mais uma vez depois de tudo pronto.`)
  await grava('desktop', 'fix(desktop): artefato não fala com a rede por WebRTC, e a captura ganha tema, voltar e recarregar', DESKTOP, f)
  return f
})()

const n1 = await faz('nucleo', `Você é o **N1** de ${R3}/final-divisao.md: dono de conversa.ts, condutor.ts, cartoes.ts, revisao.ts, conferencia.ts, contrato.ts, historico.ts, src/projects/conversa-projeto.ts e da primeira parte de recibo.ts.
O agente anterior leu tudo e gravou só os tipos (src/conversa/tipos.ts) e os testes que falham (test/niveis-revisao-final.test.ts, com o apoio test/niveis-comum.ts). conversa.ts, condutor.ts, cartoes.ts, conferencia.ts e recibo.ts estão iguais ao commit. A edição de recibo.ts que ele ia aplicar está inteira em ${R3}/interrompidos/N1-edicao-de-recibo-nao-aplicada.txt (usa ${S2}/N1/ed.mjs): leia, confira e aproveite o que servir.
O N2 já terminou a parte dele fora do recibo.ts. Faça também tudo o que ele e a tela pediram a você em mensagens.md: explica, prazoMin, entendida e respondidaEm passando por conversa-projeto.ts; sempre no plano; titulo, trabalho e continuou em GET /delegacoes; "Continuar" sem saldo recusado antes de mudar o estado; naoComecar citando o pedido; o mês no recibo; "Entregue como está" sem repetir o recibo; parar dito uma vez; niveisParaTela com o segundo revisor.
Roteiros de prova da revisão: ${S2}/R1/ (a, b, c e d falham com os defeitos; e, f só imprimem). No fim, a, b, c e d têm de passar, e a saída de e e f tem de dizer a verdade.
Ordem: os dois graves da revisão do núcleo; o 1 da tela; os importantes 3, 4 e 5; o 3, o 5 e o 7 da tela; 5 e 6 da segurança; o resto. Grave a cada item pronto, em passos que compilam.
Outro agente fecha agora src/conversa/ferramentas/{tela,descricoes}.ts e src/conversa/ferramentas.ts, e outro a tela em design/: não toque lá.`)
if (!n1) { const [t, d] = await Promise.all([tela, desktop]); return { parou_em: 'nucleo', tela: t, desktop: d } }
await grava('nucleo', 'fix(chat): defeitos graves da revisão final no núcleo, resposta escrita na caixa e saída para defeito em aberto', NUCLEO, n1)
const n2 = await faz('recibo', `Você é o **N2** de ${R3}/final-divisao.md. A sua parte fora de recibo.ts está em commit. O N1 acabou de terminar: agora o recibo.ts é seu. Falta: os itens 4, 10, 20 e 21 da revisão da tela (achado consertado em uma linha; emParte e semItens; parar dito uma vez; singular, plural e "não sei se já falhava antes"), a frase do limite do mês quando o resto está reservado para outro trabalho, e o que mais da sua parte não estiver no código.
Você é também o segundo par de olhos do N1: antes de começar, confira cada item dele contra o código e complete o que faltar. Relatório dele (pode estar errado): ${JSON.stringify(n1)}`)
await grava('recibo', 'fix(chat): recibo diz o que foi feito em parte, o que foi consertado e por que nada foi conferido', NUCLEO, n2)
const [ft, dk] = await Promise.all([tela, desktop])

const CONFERE = `Leia ${N}/conferir.md: é o jeito de conferir. Você não escreveu este código, e o relatório de quem fez pode estar errado. Conserte o que achar, com teste, dentro da sua parte; o que não for seu, devolva como aberto.`
const [cn, ct, cs] = await parallel([
  () => faz('nucleo', `${CONFERE}
A sua parte: src/conversa/, src/projects/conversa-projeto.ts, src/tecnicas/ e os testes deles. Confira um por um os itens de ${R3}/final-nucleo.md e os nove achados de revisao-nucleo.md. Rode ${S2}/R1/ de novo: a, b, c e d têm de passar; leia a saída de e e f.
Onde olhar: "Continuar no Máximo" pelo botão de verdade; trabalho que termina "concluído" sem teste, sem revisão ou com defeito grave conhecido, com a pasta mexida no meio; resposta escrita na caixa com dois cartões abertos, com imagem, com fila e depois de reabrir o app; "Consertar" sem saldo; "Entregar como está" e depois Continuar; trabalho gravado por versão anterior, sem os campos novos; Baixo e Médio, que não podem ter mudado além do pedido.
Relatórios: ${JSON.stringify({ n1, n2 })}`, { verbo: 'confere', phase: 'Conferência', schema: CONF }),
  () => faz('tela', `${CONFERE}
A sua parte: design/catalogo/components/app/ e os testes de tela. Suba o demo (npx tsx scripts/demo-navegador.ts <porta livre acima de 5280>) e use o app no navegador embutido, em aba sua, como o dono usaria, nos cinco níveis e no ultracode, com cliques de verdade: pedido simples, pedido que muda tela, resposta escrita na caixa com cartão aberto, plano recusado e aprovado, limite batido, defeito em aberto com Consertar e Entregar como está, parar, fechar e reabrir. Percorra um por um os itens de ${R3}/revisao-tela.md e diga se cada um está resolvido, olhando a captura. Claro, escuro, 1280 e 380 px. Defeito do núcleo volta como aberto, com o caminho até o erro: outro agente está nesses arquivos agora.
Relatórios: ${JSON.stringify({ ft, abertos: abertos(ft, n1, n2) })}`, { verbo: 'confere', phase: 'Conferência', schema: CONF }),
  () => faz('seguranca', `${CONFERE}
A sua parte: os oito achados de ${R3}/revisao-seguranca.md. Os consertos estão nos commits 05e2bd2 e 5f5848d e nesta leva (git log -8). As provas da revisão estão em ${S2}/R2/: rode de novo contra o código de hoje. Depois tente furar os consertos por outro caminho: senha do app chegando a comando, teste, processo de segundo plano ou servidor MCP; conteúdo de .env e de arquivo de chave no diff, no registro, no cartão ou no que vai ao modelo; comando comprido que esconde a parte perigosa; MCP cadastrado em Configurações sem ok, antes do contrato ou do plano, e no modo só leitura; capturar_tela com passos antes do combinado; artefato e quadro de dentro dele falando com a rede ou vendo a ponte do app. Arquivos seus: src/agent/, src/conversa/ferramentas/, src/mcp ou onde o MCP mora, desktop/ e os testes deles. Em src/conversa/{conversa,recibo,condutor}.ts outro agente mexe agora: devolva como aberto.
Relatório do desktop: ${JSON.stringify(dk)}`, { verbo: 'confere', phase: 'Conferência', schema: CONF }),
])
await grava('conferencia', 'fix: correções da conferência dos consertos da revisão final', [...NUCLEO, ...TELA, ...DESKTOP, 'src/agent', 'src/projects'], cn, ct, cs)

const curto = (x) => x && ({ resumo: x.resumo, faltou: x.itens.filter((i) => i.estado === 'parcial' || i.estado === 'não fiz'), testes: x.testes, nao_conferido: x.nao_conferido, para_outros: x.para_outros })
const conf = (x) => x && ({ veredito: x.veredito, nao_resolvidos: x.itens_conferidos.filter((i) => i.resolvido !== 'sim'), resolvidos: x.itens_conferidos.filter((i) => i.resolvido === 'sim').length, abertos: x.achados.filter((a) => a.estado === 'aberto'), corrigidos: x.achados.filter((a) => a.estado === 'corrigido').map((a) => `${a.gravidade}: ${a.problema.slice(0, 180)}`), testes: x.testes, nao_conferido: x.nao_conferido })
return { nucleo: curto(n1), recibo: curto(n2), tela: curto(ft), desktop: curto(dk), conferencia: { nucleo: conf(cn), tela: conf(ct), seguranca: conf(cs) } }
