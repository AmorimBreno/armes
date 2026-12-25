export const meta = {
  name: 'nucleo-ondas-2-e-3',
  description: 'Fecha as peças da onda 1, termina a onda 2 (Baixo e Médio) e faz a revisão estruturada, o MCP e as rotas da onda 4, com conferência independente e commit por tarefa',
  phases: [
    { title: 'Conversa', detail: 'T2.1a, T2.1b e T2.1c em fila, no mesmo arquivo' },
    { title: 'Lado a lado', detail: 'delegação, servidor, MCP e peças que o limite cortou' },
    { title: 'Conferência', detail: 'agentes que não escreveram o código procuram o que quebra' },
    { title: 'Commits', detail: 'um por tarefa, na main local' },
  ],
}
const RAIZ = 'C:/Users/breno/Projects/armes'
const ROT = RAIZ + '/docs/estudos/especialistas-2026-12/roteiros'
const SC2 = ROT + '/segunda-conta'
const BASE = `Você programa no Armes (${RAIZ}, branch main). Leia primeiro ${ROT}/regras-codigo.md: são as regras que valem para você, com o índice do plano por linha.

Contexto. O trabalho passou por três contas. Os pedidos, as mensagens do coordenador e as entregas dos agentes da conta anterior estão em ${SC2}/ (um arquivo por tarefa) e as notas por onda em ${SC2}/notas/. Onde esses arquivos citarem C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/onda2/ (ou onda4, onda6), a cópia que vale é ${SC2}/notas/onda2-<arquivo>. Use para arquivo temporário C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/<sua tarefa>/.
Todas as peças da onda 1 estão em commit. Veja git log e git status antes de começar: outros agentes trabalham agora na mesma pasta, em outros arquivos.

Como trabalhar
- Grave cedo e em passos que compilam. O limite de uso pode parar você a qualquer momento: nada importante só na sua cabeça.
- Leia só o que a tarefa pede. Não releia o plano inteiro.
- O relatório diz só o que você verificou.`
const FEITO = { type: 'object', properties: { resumo: { type: 'string', description: 'até 120 palavras' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'caminhos relativos à raiz do projeto, todos os que você criou ou mudou' }, typecheck: { type: 'string' }, testes: { type: 'string', description: 'arquivos rodados e resultado' }, nao_conferido: { type: 'array', items: { type: 'string' } }, desvios: { type: 'array', items: { type: 'string' } }, para_outros: { type: 'array', items: { type: 'string' }, description: 'o que outra tarefa precisa saber ou mudar, com o arquivo' }, defeitos: { type: 'array', items: { type: 'string' } } }, required: ['resumo', 'arquivos', 'typecheck', 'testes', 'nao_conferido', 'desvios', 'para_outros', 'defeitos'] }
const CONF = { type: 'object', properties: { veredito: { type: 'string', enum: ['aprovado', 'corrigido', 'falta algo'] }, achados: { type: 'array', items: { type: 'object', properties: { onde: { type: 'string' }, problema: { type: 'string' }, prova: { type: 'string', description: 'teste, comando ou trecho que mostra' }, estado: { type: 'string', enum: ['corrigido', 'aberto'] } }, required: ['onde', 'problema', 'prova', 'estado'] } }, falta_do_plano: { type: 'array', items: { type: 'string' } }, arquivos: { type: 'array', items: { type: 'string' } }, testes: { type: 'string' }, typecheck: { type: 'string' } }, required: ['veredito', 'achados', 'falta_do_plano', 'arquivos', 'testes', 'typecheck'] }

const faz = (id, texto, o = {}) => agent(`${BASE}\n\n${texto}`, { label: o.label ?? `faz:${id}`, phase: o.phase ?? 'Lado a lado', model: o.model ?? 'opus', effort: o.effort ?? 'high', schema: FEITO })
const confere = (id, donos, relato, foco, o = {}) => agent(`${BASE}

Você não escreveu este código: o seu papel é conferir a tarefa ${id} sem acreditar no relatório de quem fez. Arquivos dela: ${donos}.
Relatório de quem fez (pode estar errado): ${JSON.stringify(relato)}

1. Ache a tarefa no plano (grep -n "#### ${id.split(' ')[0]}") e as seções que ela cita. Confira a lista "Entrega" e a lista "Testes" item por item contra o código. Item sem código ou sem teste é falta.
2. Procure o que quebra de verdade: ${foco}
3. Para cada suspeita, escreva um teste que falha ou mostre o trecho e o caminho até o erro. Suspeita sem prova não entra. Estilo e gosto não entram.
4. Estrague de propósito de 4 a 8 regras centrais, uma por vez, e veja se algum teste pega; desfaça cada uma na hora. Regra que ninguém pega ganha teste.
5. Conserte o que achou, só nos arquivos da tarefa, e rode typecheck e os testes que cobrem o que mudou. O que depende de outro dono fica como aberto.`, { label: `confere:${id.split(' ')[0]}`, phase: 'Conferência', model: o.model ?? 'opus', effort: 'high', schema: CONF })

const grava = (id, msg, ...rel) => {
  const arqs = [...new Set(rel.filter(Boolean).flatMap((r) => r.arquivos ?? []).map((a) => a.replaceAll('\\', '/').replace(RAIZ + '/', '')))].filter((a) => /^(src|test|agentes|desktop|design|scripts|docs)\//.test(a))
  if (!arqs.length) return Promise.resolve(null)
  return agent(`Rode no Bash, exatamente assim, e devolva a última linha da saída:

cd /c/Users/breno/Projects/armes && for a in ${arqs.map((a) => `"${a}"`).join(' ')}; do [ -e "$a" ] && git add -- "$a"; done; git diff --cached --quiet -- ${arqs.map((a) => `"${a}"`).join(' ')} && echo "nada para gravar" || git commit -q -m "${msg}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- $(for a in ${arqs.map((a) => `"${a}"`).join(' ')}; do [ -e "$a" ] && printf '%s ' "$a"; done); git log --oneline -1

Se aparecer "index.lock", espere 3 segundos e rode de novo, até 4 vezes. Qualquer outro erro: não tente outro comando, devolva o erro.`, { label: `commit:${id}`, phase: 'Commits', model: 'haiku', effort: 'low' })
}

// ---- peças lado a lado
const t22 = (async () => {
  const f = await faz('T2.2', `Tarefa T2.2, delegação e ferramentas. O pedido completo e os acréscimos do coordenador estão em ${SC2}/t2-2-delegacao-e-ferramentas.md; as notas em ${SC2}/notas/onda2-comum.md e onda2-T2.2.md. O agente anterior só leu, não gravou nada: comece do zero, com os quatro arquivos como estão no HEAD.`)
  const c = await confere('T2.2 Delegação e ferramentas', 'src/conversa/{delegacao,ferramentas,modelos,projeto}.ts, test/niveis-delegacao.test.ts', f, 'vaga, área ou reserva que não é solta quando alguém para, falha ou estoura o tempo; dois especialistas gravando no mesmo lugar; ferramenta nova que escapa das regras de caminho, segredo e permissão; contagem errada de delegações; reserva de modelo que dispara em erro de limite do mês; resultado gigante que passa sem corte.')
  await grava('T2.2', 'feat(chat): delegação por nível, vagas, áreas por pedido e ferramentas novas ligadas (T2.2)', f, c)
  return { f, c }
})()
const t23 = (async () => {
  const f = await faz('T2.3', `Tarefa T2.3, projetos, servidor e rotas. O pedido completo e os acréscimos do coordenador estão em ${SC2}/t2-3-projetos-servidor-e-rotas.md; as notas em ${SC2}/notas/onda2-comum.md e onda2-T2.3.md. O agente anterior parou no meio: há mudanças dele sem commit em src/projects/conversa-projeto.ts, manager.ts e store.ts, e o typecheck falha ali. Leia git diff desses arquivos, aproveite o que presta e continue.`)
  const c = await confere('T2.3 Projetos, servidor e rotas', 'src/projects/{conversa-projeto,manager,store,global}.ts, src/server/{conversa-api,server}.ts, test/niveis-api.test.ts', f, 'projeto antigo que não abre ou muda de comportamento; gasto contado duas vezes ou não contado; limite do mês que bloqueia onde não devia ou deixa passar; chave que aparece em resposta, evento ou banco; encerramento que deixa processo ou conversa viva; rota nova sem o token do app.', { model: 'sonnet' })
  await grava('T2.3', 'feat(servidor): nível por projeto, uso do mês, trabalhos e encerramento das conversas (T2.3)', f, c)
  return { f, c }
})()
const t35 = (async () => {
  const f = await faz('T3.5', `Duas coisas pequenas, nesta ordem.
1. Tarefa T3.5, MCP do chat: src/conversa/mcp.ts e agentes/mcp/catalogo.yaml estão na pasta, sem commit e sem o teste. O pedido e os acréscimos do coordenador estão em ${SC2}/t1-9-e-t3-5-mcp-do-chat.md. Confira os dois contra o plano, termine o que faltar e escreva test/mcp-chat.test.ts. No catálogo, confirme na fonte (npm view, gh api) o nome exato, a versão fixa e a licença de cada servidor: nome errado de pacote é porta para código de estranho. Servidor que não der para confirmar sai do catálogo.
2. Peças que o limite cortou quando já passavam nos testes: T1.4 (src/agent/permissions.ts), T1.12 (src/conversa/historico.ts e src/agent/loop.ts), T1.9 (src/tecnicas/mcp.ts) e T1.10 (desktop/src/captura.cjs e src/conversa/ferramentas/desktop.ts). Os pedidos estão em ${SC2}/t1-4-e-t1-12-rede-e-historico.md e t1-10-captura-no-desktop.md. Confira a lista "Entrega" e "Testes" de cada uma no plano, item por item, e complete o que faltar, com teste.`, { model: 'sonnet' })
  const c = await confere('T3.5 MCP do chat, com T1.4, T1.10 e T1.12', 'src/conversa/mcp.ts, agentes/mcp/catalogo.yaml, test/mcp-chat.test.ts, src/tecnicas/mcp.ts, src/agent/permissions.ts, src/conversa/historico.ts, src/agent/loop.ts, desktop/src/captura.cjs, src/conversa/ferramentas/desktop.ts e os testes deles', f, 'servidor que liga sem o ok do usuário, ou com ferramenta que ele não marcou; ferramenta que mudou depois da aprovação e continua liberada; comando de rede que passa sem perguntar, ou segredo que sai por curl; captura que alcança endereço interno, arquivo local ou sessão logada do usuário; resumo que perde a conversa quando falha.')
  await grava('T3.5', 'feat(chat): catálogo de MCP com aprovação e fecho das peças de rede, histórico e captura (T3.5)', f, c)
  return { f, c }
})()

// ---- fila da conversa
const t21a = await faz('T2.1a', `Tarefa T2.1a, trabalho, limites e cartões. É a tarefa central. O pedido completo e os acréscimos do coordenador estão em ${SC2}/t2-1a-trabalho-limites-e-cartoes.md; as notas em ${SC2}/notas/onda2-comum.md e onda2-T2.1a.md. O agente anterior só leu, não gravou nada: comece do zero.`, { phase: 'Conversa' })
await grava('T2.1a', 'feat(chat): Baixo e Médio com trabalho salvo, limites e cartões (T2.1a)', t21a)
const t21b = await faz('T2.1b', `Tarefa T2.1b, conferências, testes de antes e recibo. Notas em ${SC2}/notas/onda2-comum.md e onda2-T2.1b.md.
A T2.1a acabou de entrar em commit; o relatório dela: ${JSON.stringify(t21a)}
Antes de começar, confira a lista "Entrega" e "Testes" da T2.1a no plano contra o código e complete o que faltar: você é o segundo par de olhos dela.`, { phase: 'Conversa' })
await grava('T2.1b', 'feat(chat): testes de antes, teto de correções e recibo no fim do trabalho (T2.1b)', t21b)

const t31 = (async () => {
  const f = await faz('T3.1', `Tarefa T3.1, revisão estruturada, em src/conversa/revisao.ts e test/revisao.test.ts. A T2.1b acabou de mexer na condição de entrada desse arquivo e está em commit: ${JSON.stringify(t21b?.para_outros ?? [])}. Veja também a nota sobre gravesAbertos em ${SC2}/notas/onda4-T4.1.md. A ferramenta relatar_revisao já está em src/conversa/ferramentas/descricoes.ts.`)
  await grava('T3.1', 'feat(chat): revisão com achados, prova e resposta, ainda sem ligar (T3.1)', f)
  return f
})()
const t42 = (async () => {
  const [a, b] = await Promise.all([t23, t35])
  const f = await faz('T4.2', `Tarefa T4.2, projetos, servidor e rotas do Alto e do Extra. Notas em ${SC2}/notas/onda4-T4.2.md. O que quem fez a T2.3 e a T3.5 deixou para você: ${JSON.stringify([...(a?.f?.para_outros ?? []), ...(a?.c?.falta_do_plano ?? []), ...(b?.f?.para_outros ?? [])])}`, { model: 'sonnet' })
  await grava('T4.2', 'feat(servidor): web, segundo revisor e rotas de MCP (T4.2)', f)
  return f
})()

const d22 = await t22
const t21c = await faz('T2.1c', `Tarefa T2.1c, prefixo, estado e conversa longa. Notas em ${SC2}/notas/onda2-comum.md e onda2-T2.1c.md. Os textos do Chefe já estão em agentes/_chefe/. T2.1b e T2.2 estão em commit. O que elas deixaram para você: ${JSON.stringify([...(t21b?.para_outros ?? []), ...(d22?.f?.para_outros ?? [])])}`, { phase: 'Conversa' })
await grava('T2.1c', 'feat(chat): prefixo estável do Chefe, bloco de estado e resumo de conversa longa (T2.1c)', t21c)

const [r1, r2] = await parallel([
  () => confere('T2.1a T2.1b T2.1c, a conversa', 'src/conversa/{conversa,niveis,cartoes,equipe,eventos,demo,conferencia,revisao,prompt}.ts e os testes test/niveis-*.test.ts', { t21a, t21b, t21c }, 'trabalho que se perde ao fechar o app, parar, trocar de nível ou responder cartão velho; duas mensagens ao mesmo tempo; limite que encerra sem conferir, ou que não encerra; recibo que afirma o que não foi verificado; teste que já falhava antes culpando o Chefe; prefixo que muda entre mensagens; raciocínio do modelo que vaza para a tela ou some do histórico.'),
  async () => { const f = await t31; return confere('T3.1 Revisão estruturada', 'src/conversa/revisao.ts, test/revisao.test.ts', f, 'achado sem prova que bloqueia a entrega; achado grave que some ao juntar revisões; revisor que nunca termina; resposta do Chefe que fecha achado sem nada ter mudado; revisão que usa modelo mais fraco que o autor.', { model: 'sonnet' }) },
])
await grava('conferencia', 'fix(chat): correções da conferência das ondas 2 e 3', r1, r2)
const [d23, d35, d42, d31] = await Promise.all([t23, t35, t42, t31])
const curto = (x) => x && ({ resumo: x.resumo, testes: x.testes, nao_conferido: x.nao_conferido, para_outros: x.para_outros, defeitos: x.defeitos })
const conf = (x) => x && ({ veredito: x.veredito, abertos: x.achados.filter((a) => a.estado === 'aberto'), corrigidos: x.achados.filter((a) => a.estado === 'corrigido').length, falta: x.falta_do_plano })
return { t21a: curto(t21a), t21b: curto(t21b), t21c: curto(t21c), t22: { ...curto(d22?.f), conf: conf(d22?.c) }, t23: { ...curto(d23?.f), conf: conf(d23?.c) }, t35: { ...curto(d35?.f), conf: conf(d35?.c) }, t31: curto(d31), t42: curto(d42), conferencias: [conf(r1), conf(r2)] }