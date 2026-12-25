export const meta = {
  name: 'ondas-4-a-7',
  description: 'Liga Alto, Extra, Máximo e ultracode na conversa, no servidor e na tela, com conferência independente e commit por tarefa, e fecha com cenários de ponta a ponta',
  phases: [
    { title: 'Conversa', detail: 'T4.1a, T4.1b, T6.1a e T6.1b em fila, nos mesmos arquivos' },
    { title: 'Lado a lado', detail: 'servidor e tela' },
    { title: 'Conferência', detail: 'agentes que não escreveram o código procuram o que quebra' },
    { title: 'Cenários', detail: 'cada nível de ponta a ponta, pela API e na tela' },
    { title: 'Commits', detail: 'um por tarefa, na main local' },
  ],
}
const RAIZ = 'C:/Users/breno/Projects/armes'
const ROT = RAIZ + '/docs/estudos/especialistas-2026-12/roteiros'
const SC2 = ROT + '/segunda-conta'
const NOTAS = ROT + '/notas-ondas-4-a-7.md'
const BASE = `Você programa no Armes (${RAIZ}, branch main). Leia primeiro ${ROT}/regras-codigo.md: são as regras que valem para você, com o índice do plano por linha. Depois ${NOTAS}: a parte da sua tarefa completa e corrige o plano.

Contexto. As ondas 0 a 3 estão em commit: Baixo e Médio funcionam, e as peças de Alto, Extra e Máximo existem e têm teste, mas a conversa ainda não as usa. Os pedidos e as entregas dos agentes anteriores estão em ${SC2}/ (um arquivo por tarefa), e as notas por onda em ${SC2}/notas/. Use para arquivo temporário C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/<sua tarefa>/. Outros agentes trabalham agora na mesma pasta, em outros arquivos: veja git log e git status antes de começar.

Como trabalhar
- Use as peças que existem; não reescreva. Se uma peça não faz o que o plano manda, conserte nela, com teste, e diga no relatório.
- Grave cedo e em passos que compilam. O limite de uso pode parar você a qualquer momento: nada importante só na sua cabeça.
- Leia só o que a tarefa pede. Não releia o plano inteiro.
- O relatório diz só o que você verificou.`
const FEITO = { type: 'object', properties: { resumo: { type: 'string', description: 'até 120 palavras' }, arquivos: { type: 'array', items: { type: 'string' }, description: 'caminhos relativos à raiz do projeto, todos os que você criou ou mudou' }, typecheck: { type: 'string' }, testes: { type: 'string', description: 'arquivos rodados e resultado' }, nao_conferido: { type: 'array', items: { type: 'string' } }, desvios: { type: 'array', items: { type: 'string' } }, para_outros: { type: 'array', items: { type: 'string' }, description: 'o que outra tarefa precisa saber ou mudar, com o arquivo' }, defeitos: { type: 'array', items: { type: 'string' } } }, required: ['resumo', 'arquivos', 'typecheck', 'testes', 'nao_conferido', 'desvios', 'para_outros', 'defeitos'] }
const CONF = { type: 'object', properties: { veredito: { type: 'string', enum: ['aprovado', 'corrigido', 'falta algo'] }, achados: { type: 'array', items: { type: 'object', properties: { onde: { type: 'string' }, problema: { type: 'string' }, prova: { type: 'string', description: 'teste, comando ou trecho que mostra' }, estado: { type: 'string', enum: ['corrigido', 'aberto'] } }, required: ['onde', 'problema', 'prova', 'estado'] } }, falta_do_plano: { type: 'array', items: { type: 'string' } }, arquivos: { type: 'array', items: { type: 'string' } }, testes: { type: 'string' }, typecheck: { type: 'string' } }, required: ['veredito', 'achados', 'falta_do_plano', 'arquivos', 'testes', 'typecheck'] }

const faz = (id, texto, o = {}) => agent(`${BASE}\n\n${texto}`, { label: `faz:${id}`, phase: o.phase ?? 'Lado a lado', model: o.model ?? 'opus', effort: 'high', schema: FEITO })
const confere = (id, plano, donos, relato, foco, o = {}) => agent(`${BASE}

Você não escreveu este código: o seu papel é conferir ${id} sem acreditar no relatório de quem fez. Arquivos: ${donos}.
Relatório de quem fez (pode estar errado): ${JSON.stringify(relato)}

1. Ache a tarefa no plano (grep -n "#### ${plano}"), as seções que ela cita e a parte dela em ${NOTAS}. Confira cada item de entrega e de teste contra o código. Item sem código ou sem teste é falta.
2. Procure o que quebra de verdade: ${foco}
3. Para cada suspeita, escreva um teste que falha ou mostre o trecho e o caminho até o erro. Suspeita sem prova não entra. Estilo e gosto não entram.
4. Estrague de propósito de 4 a 8 regras centrais, uma por vez, e veja se algum teste pega; desfaça cada uma na hora. Regra que ninguém pega ganha teste.
5. Conserte o que achou, só nos arquivos da tarefa, e rode typecheck e os testes que cobrem o que mudou, inclusive os antigos da conversa. O que depende de outro dono fica como aberto.`, { label: `confere:${id.split(',')[0]}`, phase: 'Conferência', model: o.model ?? 'opus', effort: 'high', schema: CONF })
const grava = (id, msg, ...rel) => {
  const arqs = [...new Set(rel.filter(Boolean).flatMap((r) => r.arquivos ?? []).map((a) => a.replaceAll('\\', '/').replace(RAIZ + '/', '')))].filter((a) => /^(src|test|agentes|desktop|design|scripts|docs)\//.test(a))
  if (!arqs.length) return Promise.resolve(null)
  return agent(`Rode no Bash, exatamente assim, e devolva a última linha da saída:

cd /c/Users/breno/Projects/armes && for a in ${arqs.map((a) => `"${a}"`).join(' ')}; do [ -e "$a" ] && git add -- "$a"; done; git diff --cached --quiet -- ${arqs.map((a) => `"${a}"`).join(' ')} && echo "nada para gravar" || git commit -q -m "${msg}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>" -- $(for a in ${arqs.map((a) => `"${a}"`).join(' ')}; do [ -e "$a" ] && printf '%s ' "$a"; done); git log --oneline -1

Se aparecer "index.lock", espere 3 segundos e rode de novo, até 4 vezes. Qualquer outro erro: não tente outro comando, devolva o erro.`, { label: `commit:${id}`, phase: 'Commits', model: 'haiku', effort: 'low' })
}
const deixou = (...x) => JSON.stringify(x.filter(Boolean).flatMap((r) => [...(r.para_outros ?? []), ...(r.falta_do_plano ?? []), ...(r.achados ?? []).filter((a) => a.estado === 'aberto').map((a) => `${a.onde}: ${a.problema}`)]))

// ---- servidor: confere a T4.2 (sem segundo leitor até aqui) e faz a T6.2 em seguida
const servidor = (async () => {
  const c = await confere('T4.2, rotas de MCP, web e segundo revisor', 'T4.2', 'src/projects/{conversa-projeto,manager,store}.ts, src/server/{conversa-api,server}.ts, test/mcp-api.test.ts', 'veja o commit com git log --grep "T4.2"', 'rota que executa um servidor antes do ok; aprovação de cartão velho depois de o catálogo mudar; servidor MCP que continua vivo depois de excluir ou fechar o projeto; chave que sai em resposta, evento ou banco; web ligada sem chave; marcados que chegam sem validação.', { model: 'sonnet' })
  await grava('T4.2b', 'fix(servidor): correções da conferência das rotas de MCP e web', c)
  const f = await faz('T6.2', `Tarefa T6.2, projetos e rotas do Máximo (grep -n "#### T6.2" no plano). A conversa do Máximo (T6.1) ainda está sendo feita: apoie-se em src/conversa/condutor.ts, ultracode.ts e tipos.ts. O que a conferência da T4.2 deixou: ${deixou(c)}`, { model: 'sonnet' })
  await grava('T6.2', 'feat(servidor): plano e ultracode nas rotas, com marcados e versão do plano (T6.2)', f)
  return { c, f }
})()

// ---- fila da conversa
const a1 = await faz('T4.1a', `Primeira metade da T4.1: o nível Alto de pé (seção 5.6 e a parte de web e tela da 5.10). A lista do que entra está em ${NOTAS}, parte T4.1a. No plano, grep -n "#### T4.1". O contrato, as provas, o uso real, o MCP e o nível Extra são da segunda metade, de outro agente, depois de você.
Os testes desta metade ficam em test/niveis-alto-extra.test.ts, junto com as marcas do demo que a seção 7.3 lista para o Alto.`, { phase: 'Conversa' })
await grava('T4.1a', 'feat(chat): nível Alto com revisão, web e tela ligadas, e fechar o app sem perder o trabalho (T4.1a)', a1)
const a2 = await faz('T4.1b', `Segunda metade da T4.1: o nível Extra de pé (seções 5.7 e 5.10, contrato, provas, uso real, MCP no meio do trabalho). A lista do que entra está em ${NOTAS}, parte T4.1b. No plano, grep -n "#### T4.1".
A primeira metade acabou de entrar em commit; o que ela deixou para você: ${deixou(a1)}
Você é também o segundo par de olhos dela: antes de começar, confira a lista da T4.1a contra o código e complete o que faltar.`, { phase: 'Conversa' })
await grava('T4.1b', 'feat(chat): nível Extra com contrato, provas, uso real e MCP no meio do trabalho (T4.1b)', a2)

// ---- tela do Máximo: começa quando o Alto e o Extra existem de verdade
const tela = (async () => {
  const f = await faz('T6.3', `Tarefa T6.3, tela do Máximo e do ultracode (grep -n "#### T6.3" no plano; notas em ${SC2}/notas/onda6-T6.3.md e a entrega em ${SC2}/t3-6-e-t5-4-cartoes-da-tela.md). Só arquivos de design/catalogo/components/app/ e test/tela-maximo.test.ts.
Antes dela, uma conferência que ninguém pôde fazer até agora: o Alto e o Extra acabaram de ficar de pé no núcleo. Suba o demo (npx tsx scripts/demo-navegador.ts numa porta livre acima de 5280), use os dois níveis no navegador embutido com as marcas da seção 7 do plano (revisão, contrato, Mudar, Revisar este diff, cartão de MCP, segundo revisor) e conserte na tela o que não encaixar com o que o núcleo manda. O que o núcleo deixou para a tela: ${deixou(a1, a2)}
A conversa do Máximo está sendo feita agora por outro agente: para ela, teste com eventos de exemplo, na forma de src/conversa/tipos.ts. Confira em claro, escuro e 380 px, e feche o que abrir.`)
  await grava('T6.3', 'feat(tela): plano, marcos e ultracode no chat, e ajustes com o Alto e o Extra de verdade (T6.3)', f)
  return f
})()

const r4 = await confere('T4.1a e T4.1b, Alto e Extra na conversa', 'T4.1', 'src/conversa/{conversa,niveis,prompt,conferencia,cartoes,delegacao,ferramentas,modelos,projeto,recibo,demo,revisao,contrato}.ts, test/niveis-alto-extra.test.ts', { a1, a2 }, 'trabalho que sai como concluído sem revisão ou com achado grave aberto; revisor que roda com teste vermelho ou consome delegação; reserva do mês que não é solta; gravação antes do contrato por qualquer caminho (bash, especialista, processo); Mudar que se perde; prova que nunca falha; "conferido na tela" sem captura depois da última gravação; ferramenta de MCP que não aparece, ou que aparece sem ok; app fechado no meio de cada etapa; Baixo e Médio que mudaram de comportamento.')
await grava('T4.1c', 'fix(chat): correções da conferência do Alto e do Extra', r4)

const b1 = await faz('T6.1a', `Primeira metade da T6.1: o Máximo de entender a construir (seção 5.8, etapas entender, planejar, criticar, aprovar, desenhar e construir, com marcos). A lista do que entra está em ${NOTAS}, parte T6.1a. No plano, grep -n "#### T6.1". Os textos do crítico e do conferente estão em agentes/ ou em docs/estudos/especialistas-2026-12/textos/agentes/.
O que a conferência do Alto e do Extra deixou: ${deixou(r4, a2)}
Conferir, corrigir, entregar e ultracode são da segunda metade, de outro agente, depois de você.`, { phase: 'Conversa' })
await grava('T6.1a', 'feat(chat): Máximo com plano, crítica, aprovação e construção por marcos (T6.1a)', b1)
const b2 = await faz('T6.1b', `Segunda metade da T6.1: o Máximo de conferir a entregar, com dois revisores de fabricantes diferentes e o conferente (fim da seção 5.8), e o ultracode de leitura (5.9). A lista do que entra está em ${NOTAS}, parte T6.1b. No plano, grep -n "#### T6.1".
A primeira metade acabou de entrar em commit; o que ela deixou para você: ${deixou(b1)}
Você é também o segundo par de olhos dela: antes de começar, confira a lista da T6.1a contra o código e complete o que faltar.`, { phase: 'Conversa' })
await grava('T6.1b', 'feat(chat): Máximo com dois revisores, conferente e marcos, e ultracode de leitura (T6.1b)', b2)
const srv = await servidor
const tl = await tela
const r6 = await confere('T6.1a e T6.1b, Máximo e ultracode na conversa', 'T6.1', 'src/conversa/*.ts, test/niveis-maximo.test.ts', { b1, b2 }, 'qualquer arquivo gravado fora das pastas de plano antes do ok; plano aprovado depois de o app fechar; especialista desmarcado que roda; etapa que trava sem saída para o usuário; revisores do mesmo fabricante; conferente que decide sem ler o código; marco que fecha com prova falhando; ultracode que passa dos 25 agentes ou grava; limite do mês no meio de cada etapa; níveis de baixo que mudaram de comportamento.')
await grava('T6.1c', 'fix(chat): correções da conferência do Máximo e do ultracode', r6)

const c7 = await faz('T7.1', `Tarefa T7.1, cenários de ponta a ponta (grep -n "#### T7.1" no plano). Tudo já está ligado: conversa, servidor e tela. O que ficou aberto nas conferências, para você cobrir com cenário ou consertar: ${deixou(srv?.c, srv?.f, tl, r6, b2)}
Além dos cenários da lista, use o app no navegador, com o demo, nos cinco níveis, como o dono usaria: pedido simples, pedido que muda tela, limite batido, plano recusado e aprovado, ultracode, fechar e reabrir. Conserte o que não funcionar, no arquivo onde estiver o defeito, com teste. Feche o que abrir.`, { phase: 'Cenários' })
await grava('T7.1', 'test(niveis): cenários de ponta a ponta dos cinco níveis (T7.1)', c7)

const curto = (x) => x && ({ resumo: x.resumo, testes: x.testes, nao_conferido: x.nao_conferido, desvios: x.desvios, para_outros: x.para_outros, defeitos: x.defeitos })
const conf = (x) => x && ({ veredito: x.veredito, abertos: x.achados.filter((a) => a.estado === 'aberto'), corrigidos: x.achados.filter((a) => a.estado === 'corrigido').map((a) => a.problema.slice(0, 200)), falta: x.falta_do_plano, testes: x.testes })
return { a1: curto(a1), a2: curto(a2), r4: conf(r4), b1: curto(b1), b2: curto(b2), r6: conf(r6), servidor: { c: conf(srv?.c), f: curto(srv?.f) }, tela: curto(tl), cenarios: curto(c7) }
