export const meta = {
  name: 'retomada-4b-a-7',
  description: 'Retoma o que a outra conta deixou no meio: Extra, Máximo e ultracode no chat, páginas do designer, notas da prova prática e cenários, com conferência independente e commit por tarefa',
  phases: [
    { title: 'Conversa', detail: 'T4.1b, T6.1a e T6.1b em fila, nos mesmos arquivos' },
    { title: 'Lado a lado', detail: 'páginas do designer e tela com o núcleo de verdade' },
    { title: 'Prova dos prompts', detail: 'dois juízes terminam, e os casos fracos se repetem' },
    { title: 'Conferência', detail: 'agentes que não escreveram o código' },
    { title: 'Cenários' },
    { title: 'Commits' },
  ],
}
const RAIZ = 'C:/Users/breno/Projects/armes'
const R2 = RAIZ + '/docs/estudos/especialistas-2026-12/roteiros/segunda-conta/rodada-2'
const N = R2 + '/notas'
const PROVA = 'C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/prova'
const TMP = 'C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad'
const BASE = `Leia primeiro ${N}/base.md (regras comuns; ele manda ler outros dois arquivos). Onde qualquer nota citar C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/, a cópia que vale é ${N}/. Arquivo temporário seu, só em ${TMP}/<sua tarefa>/. Em commit hoje: ondas 0 a 3, onda 5, T4.1a (Alto), T4.2, T4.3, T6.2 e T6.3; as entregas delas estão em ${R2}/. O relatório vai pela saída estruturada, com os caminhos relativos à raiz do projeto.`
const FEITO = { type: 'object', properties: { resumo: { type: 'string', description: 'até 120 palavras' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'relativos à raiz do projeto, todos os que você criou ou mudou' }, typecheck: { type: 'string' }, testes: { type: 'string' }, nao_conferido: { type: 'array', items: { type: 'string' } }, desvios: { type: 'array', items: { type: 'string' } }, para_outros: { type: 'array', items: { type: 'string' } }, defeitos: { type: 'array', items: { type: 'string' } } }, required: ['resumo', 'arquivos', 'typecheck', 'testes', 'nao_conferido', 'desvios', 'para_outros', 'defeitos'] }
const CONF = { type: 'object', properties: { veredito: { type: 'string', enum: ['aprovado', 'corrigido', 'falta algo'] }, achados: { type: 'array', items: { type: 'object', properties: { onde: { type: 'string' }, problema: { type: 'string' }, prova: { type: 'string' }, estado: { type: 'string', enum: ['corrigido', 'aberto'] } }, required: ['onde', 'problema', 'prova', 'estado'] } }, falta_do_plano: { type: 'array', items: { type: 'string' } }, arquivos: { type: 'array', items: { type: 'string' } }, testes: { type: 'string' }, typecheck: { type: 'string' } }, required: ['veredito', 'achados', 'falta_do_plano', 'arquivos', 'testes', 'typecheck'] }
const JUIZO = { type: 'object', properties: { casos: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, nota: { type: 'number' }, errou: { type: 'array', items: { type: 'string' } }, culpa_do_texto: { type: 'array', items: { type: 'string' } }, mudei: { type: 'array', items: { type: 'string' } }, repetir: { type: 'boolean' } }, required: ['id', 'nota', 'errou', 'culpa_do_texto', 'mudei', 'repetir'] } }, geral: { type: 'array', items: { type: 'string' }, description: 'o que muda em src/: arquivo, linha, texto de hoje e texto novo' }, nao_conferido: { type: 'array', items: { type: 'string' } } }, required: ['casos', 'geral', 'nao_conferido'] }
const faz = (id, texto, o = {}) => agent(`${BASE}\n\n${texto}`, { label: `${o.verbo ?? 'faz'}:${id}`, phase: o.phase ?? 'Conversa', model: o.model ?? 'opus', effort: 'high', schema: o.schema ?? FEITO })
const grava = (id, msg, ...rel) => {
  const arqs = [...new Set(rel.filter(Boolean).flatMap((r) => r.arquivos ?? r).map((a) => a.replaceAll('\\', '/').replace(RAIZ + '/', '')))].filter((a) => /^(src|test|agentes|desktop|design|scripts|docs|bench)\//.test(a))
  if (!arqs.length) return Promise.resolve(null)
  const q = arqs.map((a) => `"${a}"`).join(' ')
  return agent(`Rode no Bash, exatamente assim, e devolva a última linha da saída:

cd /c/Users/breno/Projects/armes && git add -A -- $(for a in ${q}; do { [ -e "$a" ] || git ls-files --error-unmatch "$a" >/dev/null 2>&1; } && printf '%s ' "$a"; done) && (git diff --cached --quiet && echo "nada para gravar" || git commit -q -m "${msg}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"); git log --oneline -1

Se aparecer "index.lock", espere 3 segundos e rode de novo, até 4 vezes. Qualquer outro erro: não tente outro comando, devolva o erro.`, { label: `commit:${id}`, phase: 'Commits', model: 'haiku', effort: 'low' })
}
const deixou = (...x) => JSON.stringify(x.filter(Boolean).flatMap((r) => [...(r.para_outros ?? []), ...(r.falta_do_plano ?? []), ...(r.achados ?? []).filter((a) => a.estado === 'aberto').map((a) => `${a.onde}: ${a.problema}`)]))

// ---- prova prática: os dois juízes que o limite cortou terminam o que começaram
const prova = (async () => {
  const comum = `Siga ${N}/julgar.md. O pedido que o juiz anterior recebeu está em ${R2}/`
  const meio = 'Ele foi cortado pelo limite no meio, e as mudanças dele em agentes/ e bench/prompts/ estão na pasta sem commit: comece por git diff, aproveite o que presta e termine. As pastas dos casos continuam em ' + PROVA + '/<id>/ e as dúvidas dos candidatos em ' + N + '/adivinhou.md.'
  const [a, b] = await parallel([
    () => faz('codigo', `${comum}juiz-da-prova-area-de-codigo.md. ${meio}`, { verbo: 'julga', phase: 'Prova dos prompts', schema: JUIZO }),
    () => faz('tela-e-chefe', `${comum}juiz-da-prova-tela-e-chefe.md, com a mensagem do coordenador sobre o caso do designer. ${meio} Todos os candidatos já entregaram.`, { verbo: 'julga', phase: 'Prova dos prompts', schema: JUIZO }),
  ])
  await grava('prova', 'docs(textos): consertos que a prova prática mostrou', ['agentes/', 'bench/prompts/'])
  const NIVEL = { explorador: 'haiku', 'analista-visual': 'opus', seguranca: 'opus', designer: 'opus', chefe: 'opus' }
  const refazer = [a, b].filter(Boolean).flatMap((j) => j.casos).filter((c) => c.repetir).map((c) => c.id).slice(0, 5)
  if (!refazer.length) return { a, b }
  const dir = TMP + '/prova-2'
  await agent(`Leia ${RAIZ}/bench/prompts/README.md e monte de novo, com os textos como estão agora, estes casos: ${refazer.join(', ')}, cada um em ${dir}/<id>/. Confira que sistema.md, pedido.md e projeto/ existem em cada pasta. Não leia nem copie o gabarito. Devolva os caminhos.`, { label: 'remonta', phase: 'Prova dos prompts', model: 'haiku', effort: 'low' })
  await parallel(refazer.map((id) => () => agent(`${`Leia ${N}/prova.md: é o que se pede a quem faz o papel do especialista.`} O seu caso é ${id}, e a sua pasta é ${dir}/${id}/ (onde o texto citar outra pasta de provas, vale esta). Não leia bench/prompts/gabarito nem outras pastas de prova.`, { label: `repete:${id}`, phase: 'Prova dos prompts', model: NIVEL[id] ?? 'sonnet', effort: 'medium' })))
  const c = await faz('segunda-volta', `Siga ${N}/julgar.md, só para estes casos, que rodaram de novo com os textos consertados: ${refazer.join(', ')}. As pastas são ${dir}/<id>/. A primeira nota e os consertos: ${JSON.stringify([a, b].filter(Boolean).flatMap((j) => j.casos).filter((x) => refazer.includes(x.id)))}. Diga em cada um se o conserto resolveu o que devia. Marque repetir: false em todos.`, { verbo: 'julga', phase: 'Prova dos prompts', schema: JUIZO })
  await grava('prova-2', 'docs(textos): segunda volta da prova prática', ['agentes/', 'bench/prompts/'])
  return { a, b, c }
})()

// ---- páginas do designer
const paginas = (async () => {
  const f = await faz('paginas-do-designer', `O seu pedido é o de ${R2}/abrir-as-paginas-do-designer-pelo-chat.md. O agente anterior foi cortado pelo limite no meio: as mudanças dele estão sem commit em src/projects/artefatos.ts, src/server/{artefatos-api,server}.ts, test/artefatos.test.ts, desktop/tools/smoke.mjs, docs/API.md, docs/ARTEFATOS.md e no guia-direcao-visual-telas.md. Comece por git diff desses arquivos, aproveite e termine. Isto mexe no isolamento de páginas de fora: antes de entregar, tente furar você mesmo (rede, armazenamento, iframe dentro de iframe, caminho com .. ou link, HTML enorme) e deixe cada tentativa como teste.`, { phase: 'Lado a lado' })
  await grava('paginas-do-designer', 'feat(artefatos): as páginas do designer abrem pelo chat, com iframe local embutido', f)
  return f
})()

// ---- fila da conversa
// Sem a peça de baixo não se empilha a de cima: espera o que roda ao lado e devolve onde parou.
const ramos = [prova, paginas]
const parou = async (id) => { await Promise.allSettled(ramos); return { parou_em: id, motivo: 'o agente não terminou; veja git status antes de relançar' } }
const a2 = await faz('T4.1b', `A sua tarefa é ${N}/T4.1b.md. O pedido completo, com o que a T4.1a deixou, está em ${R2}/t4-1b-nivel-extra-de-pe.md. O agente anterior só leu, não gravou nada: comece do HEAD.`)
await grava('T4.1b', 'feat(chat): nível Extra com contrato, provas, uso real e MCP no meio do trabalho (T4.1b)', a2)
if (!a2) return parou('T4.1b')
const tela = (async () => {
  const f = await faz('T6.3b', `A sua tarefa é ${N}/T6.3b.md. O que o núcleo deixou para a tela: ${deixou(a2)}. E de antes: design/catalogo/components/app/global-chat.js, por volta da linha 648, diz "Descartada ao parar" também quando foi o app que fechou.`, { phase: 'Lado a lado', model: 'sonnet' })
  await grava('T6.3b', 'fix(tela): Alto e Extra conferidos com o núcleo de verdade (T6.3b)', f)
  return f
})()
ramos.push(tela)
const r4 = await faz('T4.1c', `A sua tarefa é ${N}/T4.1c.md. Relatório de quem fez a T4.1b (pode estar errado): ${JSON.stringify(a2)}`, { verbo: 'confere', phase: 'Conferência', schema: CONF })
await grava('T4.1c', 'fix(chat): correções da conferência do Alto e do Extra', r4)
if (!r4) log('A conferência do Alto e do Extra não terminou')
const juizos = await prova
const geral = [juizos?.a, juizos?.b, juizos?.c].filter(Boolean).flatMap((j) => j.geral)
const b1 = await faz('T6.1a', `A sua tarefa é ${N}/T6.1a.md. O que a conferência do Alto e do Extra deixou: ${deixou(r4, a2)}
Antes dela, um conserto curto nos textos que o código gera (src/conversa/prompt.ts e as descrições em src/conversa/ferramentas/), que a prova prática dos prompts mostrou: ${JSON.stringify(geral)}. Aplique o que se sustenta, atualize ${RAIZ}/docs/estudos/especialistas-2026-12/GUIA-DE-REDACAO.md na seção 1 para continuar igual ao código, e diga no relatório o que não aplicou e por quê.`)
await grava('T6.1a', 'feat(chat): Máximo com plano, crítica, aprovação e construção por marcos (T6.1a)', b1)
if (!b1) return parou('T6.1a')
const b2 = await faz('T6.1b', `A sua tarefa é ${N}/T6.1b.md. O que a primeira metade deixou: ${deixou(b1)}`)
await grava('T6.1b', 'feat(chat): Máximo com dois revisores, conferente e marcos, e ultracode de leitura (T6.1b)', b2)
if (!b2) return parou('T6.1b')
const [tl, pg] = await Promise.all([tela, paginas])
const r6 = await faz('T6.1c', `A sua tarefa é ${N}/T6.1c.md. Relatórios de quem fez (podem estar errados): ${JSON.stringify({ b1, b2 })}`, { verbo: 'confere', phase: 'Conferência', schema: CONF })
await grava('T6.1c', 'fix(chat): correções da conferência do Máximo e do ultracode', r6)
const c7 = await faz('T7.1', `A sua tarefa é ${N}/T7.1.md. O que ficou aberto antes de você, para cobrir com cenário ou consertar: ${deixou(tl, pg, b2, r6)}`, { phase: 'Cenários' })
await grava('T7.1', 'test(niveis): cenários de ponta a ponta dos cinco níveis (T7.1)', c7)

const curto = (x) => x && ({ resumo: x.resumo, testes: x.testes, nao_conferido: x.nao_conferido, desvios: x.desvios, para_outros: x.para_outros, defeitos: x.defeitos })
const conf = (x) => x && ({ veredito: x.veredito, abertos: x.achados.filter((a) => a.estado === 'aberto'), corrigidos: x.achados.filter((a) => a.estado === 'corrigido').map((a) => a.problema.slice(0, 160)), falta: x.falta_do_plano, testes: x.testes })
const notas = (j) => j?.casos.map((c) => `${c.id} ${c.nota}${c.repetir ? ' (repetir)' : ''}`)
return { extra: curto(a2), r4: conf(r4), maximo1: curto(b1), maximo2: curto(b2), r6: conf(r6), tela: curto(tl), paginas: curto(pg), cenarios: curto(c7), prova: { codigo: notas(juizos?.a), tela: notas(juizos?.b), segunda: notas(juizos?.c) } }
