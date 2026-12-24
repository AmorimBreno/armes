export const meta = {
  name: 'onda-0-dividir-modulos',
  description: 'Onda 0 do plano: divide conversa.ts e tira o chat simples de manager.ts e server.ts, sem mudar comportamento; outro agente confere cada mudança',
  phases: [
    { title: 'Construir', detail: 'dois agentes em arquivos que não se cruzam' },
    { title: 'Conferir', detail: 'outro agente compara com o código de antes e roda os testes' },
  ],
}
const RAIZ = 'C:/Users/breno/Projects/armes'
const REGRAS = `Você é programador sênior de TypeScript no projeto Armes (pasta ${RAIZ}, branch main). Trabalhe direto nessa pasta.

Regras
- Leia primeiro ${RAIZ}/docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 0, 1 e a sua tarefa na seção 6. Leia o código que vai mexer por inteiro antes de mover qualquer coisa.
- Mude só os arquivos da sua tarefa. Outro agente está mexendo em outros arquivos ao mesmo tempo, na mesma pasta: não desfaça nada que você não escreveu, não use git checkout, git stash, git reset nem git clean.
- É uma mudança de estrutura: o comportamento tem de continuar idêntico. Mova o código como está, com os comentários que explicam o porquê. Não aproveite para melhorar, renomear ou consertar; se achar defeito, relate.
- TypeScript estrito, sem any novo, nomes em português, sem dependência nova. Nenhum teste existente muda.
- Nada de chamada paga nem de rede em teste. Não faça commit nem push.
- Confira com: npm run typecheck, e com os testes ligados ao que mudou (npx tsx --test --test-concurrency=1 test/<arquivo>.test.ts). A máquina está cheia de agentes: rode arquivos de teste separados, não a suíte inteira, e trate estouro de tempo perto de 30 s como suspeito de carga, repetindo o arquivo antes de concluir.
- Use nomes de arquivo temporário próprios, na pasta C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/onda0-<sua tarefa>/.
- O relatório final diz só o que você verificou. Se algo não rodou, diga.`

const FEITO = { type: 'object', properties: { resumo: { type: 'string' }, arquivos: { type: 'array', items: { type: 'string' } }, typecheck: { type: 'string', description: 'passou, ou os erros' }, testes: { type: 'array', items: { type: 'object', properties: { comando: { type: 'string' }, resultado: { type: 'string' } }, required: ['comando', 'resultado'] } }, desvios_do_plano: { type: 'array', items: { type: 'string' } }, defeitos_vistos: { type: 'array', items: { type: 'string' } } }, required: ['resumo', 'arquivos', 'typecheck', 'testes', 'desvios_do_plano', 'defeitos_vistos'] }
const CONF = { type: 'object', properties: { veredito: { type: 'string', enum: ['igual ao de antes', 'corrigido por mim', 'ainda tem problema'] }, diferencas: { type: 'array', items: { type: 'object', properties: { onde: { type: 'string' }, o_que: { type: 'string' }, corrigido: { type: 'boolean' } }, required: ['onde', 'o_que', 'corrigido'] } }, typecheck: { type: 'string' }, testes: { type: 'string' }, para_as_proximas_ondas: { type: 'array', items: { type: 'string' } } }, required: ['veredito', 'diferencas', 'typecheck', 'testes', 'para_as_proximas_ondas'] }

const T = [
  { id: 'T0.1', dono: 'src/conversa/ (menos demo.ts, entrega.ts, especialistas.ts, medicao.ts e registro.ts), src/core/conta-mes.ts e test/niveis.test.ts',
    pedido: `Sua tarefa: T0.1, em duas partes, nesta ordem.
Parte 1: divida src/conversa/conversa.ts pelos módulos da seção 1.1, sem mudar comportamento. conversa.ts reexporta tudo o que hoje exporta, para nenhum outro arquivo do projeto precisar mudar de import. Confira com os testes de conversa.
Parte 2: niveis.ts com TABELA_NIVEIS, lerNivel e podeChamar, src/core/conta-mes.ts e test/niveis.test.ts, como a tarefa descreve.
Atenção: o plano ainda passa por dois críticos, e as interfaces da seção 2 podem mudar. Por isso, em tipos.ts ponha só os tipos que saem de conversa.ts e os que a parte 2 usa. Os outros contratos da seção 2, os campos novos de DepsConversa e os métodos novos de Conversa ficam para um passo seguinte: não os escreva agora.
Testes que precisam continuar passando: test/conversa.test.ts, test/conversa-falhas.test.ts e todo arquivo de teste que importa de src/conversa/ (ache com grep).` },
  { id: 'T0.2', dono: 'src/projects/conversa-projeto.ts, src/projects/manager.ts, src/server/conversa-api.ts, src/server/server.ts, src/agent/permissions.ts, src/workbench/git-snapshot.ts e test/costuras.test.ts',
    pedido: `Sua tarefa: T0.2, inteira, como está no plano. Importe de src/conversa/conversa.js (outro agente está dividindo esse arquivo agora, mas ele mantém todos os nomes que exporta).
Testes que precisam continuar passando: os que usam ProjectManager e startServer (ache com grep; entre eles test/projetos.test.ts, test/projetos-recursos.test.ts, test/conversa.test.ts e test/permissions.test.ts).` },
]

const r = await pipeline(
  T,
  (t) => agent(`${REGRAS}\n\nOs arquivos da sua tarefa: ${t.dono}.\n\n${t.pedido}`, { label: `constroi:${t.id}`, phase: 'Construir', model: 'opus', effort: 'high', schema: FEITO }),
  (feito, t) => agent(`${REGRAS}

Outro agente fez a tarefa ${t.id} (arquivos: ${t.dono}). O relatório dele, que pode estar errado:
${JSON.stringify(feito)}

Você confere, sem confiar no relatório. O commit HEAD tem o código de antes (git show HEAD:caminho).
1. Compare função por função o que foi movido com o original: corpo, ordem dos efeitos, valores padrão, captura de erro, quem segura cada estado (Map, Set, contadores), quando cada timer e AbortSignal é criado e solto, e o que era lido a cada chamada e passou a ser lido uma vez (ou o contrário). Um script que normaliza espaços e compara os corpos ajuda a achar o que mudou; leia cada diferença.
2. Confira que todo nome exportado antes continua exportado, que não há import circular que quebre em tempo de execução e que nada fora da lista de arquivos mudou por esta tarefa.
3. Rode npm run typecheck e os testes citados na tarefa, um arquivo por vez.
4. Conserte o que achar, nos arquivos desta tarefa. O que não der, relate.
5. Diga o que as próximas ondas precisam saber sobre a estrutura que ficou (nomes, armadilhas), em frases curtas.
A tarefa era esta:
${t.pedido}`, { label: `confere:${t.id}`, phase: 'Conferir', model: 'opus', effort: 'high', schema: CONF }).then((c) => ({ id: t.id, feito, conferencia: c })),
)
return r