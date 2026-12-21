# Revisão Ondas 2A e 2B + seção 4 (onda2ab)
Método: leitura a partir do ProjectManager + 5 scripts (onda2ab-lib/-niveis/-cenarios/-c2/-b/-p.mts) com ProjectManager e Ajustes reais, técnicas do repo, snapshots git reais e modelo roteirizado (US$ 0). Nenhum código do repo alterado. Suíte: 854 passam, 1 pulado.

## Contagem real de passos (executado, mesmo roteiro em cada nível, juiz sempre aprova)
| Bancada | Econômica | Equilibrada | Forte | Cartão do nível promete (Eco/Equi/Forte) |
|---|---|---|---|---|
| API, 3 tarefas | 2 descoberta, 1 checagem, 3 autor, **0 juiz** | igual, **0 juiz** | igual, **0 juiz** | 0 / 1 / 3 |
| Banco, 3 tarefas | igual, 0 juiz | 0 juiz | 0 juiz | 0 / 1 / 3 |
| Front-end, 4 fases x 2 tarefas | 5, 1, 8, 0 juiz | 5, 1, 8, **2 juízes** (só Design system e Animações) | 5, 1, 8, 10 juízes | 0 / 6 / 10 |
Front-end abre 9 cartões bloqueantes nos três níveis. Projeto sem nível escolhido: Front-end com 10 juízes (como Forte), API/Banco com 0.

## Tabela 4.2 x realidade
Iguais ao plano: devoluções do G0 2/3/3 (quando o G0 roda); rodadas 0/1/2; juiz de tela no Forte por tarefa; primeiro movimento registra (Eco) ou exige (só com `tipo`); modelo do juiz medium e de outro fabricante.
Diferentes: checagem do construtor nas bancadas roda nos três (deveria estar desligada até medir, nunca na Econômica); juiz por fase da Equilibrada em implementação (0); revisor de código (0 sempre); cartão de fase bloqueia nos três; escopo (Equilibrada não devolve); avisos de texto não aparecem; portão de encadeamento não roda em bancada com fases; segurança, aceite por nível e reabertura por bancada não ligados. `cartaoFimFaseImplementacao`, `segurancaEstreita`, `guardaPlano`, `portaoEncadeamento` de PoliticaVerificacao não têm leitor; faltam primeiroMovimento, escopo, integridade, avisos, builderCheck, aceiteExigido, integracao, revisaoFinal.

## Invariantes 4.1
| # | Vale? | Prova |
|---|---|---|
| 1 G0 sempre | NÃO, em nenhum nível, quando se fecha por concluir_tarefa | executado |
| 2 conclusão por evidência | NÃO | executado |
| 3 achados duros bloqueiam | NÃO por concluir_tarefa | executado |
| 4 falha fechada | parcial: rodadas esgotadas viram reprovada; mas "não provado" vira aprovada | executado |
| 5 descoberta igual | sim (mesma contagem) | executado |
| 6 continuidade igual | handoff/portão ausentes em bancada com fases | executado |
| 7 system e ferramentas iguais | sim, bytes idênticos | executado |
| 8 juiz nunca light, veredito por código | parcial: aceita parecer em prosa | executado |
| 9 um juiz por tarefa | sim | executado |
| 10 gatilho de segurança | só bloqueio de segredo; o nível nada dispara | só lido |

## Itens
| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| DESC-18 | feito | fases.ts:813; manager.ts:3476; teste onda2-e2e | reabrir substitui a lista e refaz tarefas aprovadas (só lido) |
| DESC-09 | parcial | manager.ts:3402, 5318 | hash cobre plano + index.html; CSS/JS do artefato fora; nó approval só ganhou o tipo (graph/types.ts:140); "rascunho" nunca escrito |
| DESC-08 | parcial | manager.ts:2613; aceite.ts | `estados` da fase detalhes nunca é avaliado: tarefa fecha por concluir_tarefa, não concluir_fase |
| DESC-06 | parcial | aceite.ts | critérios nunca executados; definir_tarefas não usa lerAceites; cartão de fim não lista critérios sem prova |
| DESC-07 | parcial | produto/bancada.yaml | checklist não vai a nenhum prompt (bancada.ts:721 é o único uso); item técnico abre cartão; tema repetido só é barrado se o agente informar `tema` |
| CONT-11 | parcial | manager.ts:2684-2701 | aviso calculado e descartado; agente não tem ferramenta para criar termo (só rota manual) |
| DESC-11 | errado | fases.ts:1377; manager.ts:1680 | `tarefasEstrito` e P0 obrigatórios nunca passados |
| EXEC-05 | feito | fases.ts:523 | brief leva só o id AC-NNN, não o texto do critério |
| EXEC-07+11 | errado | manager.ts:2645-2735; fases.ts:321 | não roda verificação; não é o único caminho; plano editável por bash; docs/LACOS.md ausente |
| VERI-09b | parcial | manager.ts:2677 | Equilibrada não devolve; sem "justificar"; símbolo sem uso ausente |
| DESC-02b | parcial | _base/descoberta.yaml | API e Banco planejam sem cartão (ok); teto de perguntas só em texto |
| DESC-10 | parcial | fases.ts:310 | uma passada, sem laço (ok); ligada nas bancadas em todos os níveis (deveria ser [MEDIR] desligada); sem regra de desligar |
| DESC-22 | parcial | manager.ts:2894 | entre bancadas funciona; mesma bancada abre várias; Parar não limpa a fila |
| DESC-01b | parcial | onda2-e2e (F3 → cartão → nível) | saída pronto/precisa de..., oferta "Criar a especificação" ausentes |
| DESC-16b | feito | front-end/bancada.yaml sem `infra`; produto/bancada.yaml F3; manager.ts:2789 | guia antigo ficou em front-end/guias/infra.md |
| VERI-02 | errado | fases.ts:643, 367; manager.ts:4376 | pedido manda prosa; regex segue valendo; sem pacote a âncora não é validada |
| VERI-13b | ausente | sem tabela `pareceres` nem banco | tudo |
| VERI-07b | errado | verificacao.ts:100; manager.ts:3276 | ver tabela acima |
| VERI-05 | solto | verificacao.ts:25 | a opção não existe para ligar; forjada, só roda no Forte e usa o agente `verificador`, com escrita e bash |
| VERI-06 | parcial | fases.ts:367-420 | converge e termina (ok); menor não reabre (ok); 2ª leitura não recebe o diff da rodada |
| EXEC-15 | errado | manager.ts:2675; fases.ts:324 | contestar sem mexer no código é recusado; resposta não chega ao juiz; "corrigido" sem conferir diff |
| EXEC-08a | parcial | primeiro-movimento.ts; manager.ts:2704 | só roda se a tarefa tiver `tipo`, que é opcional; `alteracao` não exige teste cobrindo os arquivos |
| VERI-11b | ausente | parecer.ts:48 sem quem preencha | medidas não entram no pacote |
| VERI-17 | parcial | texto.ts; manager.ts:2694 | só o duro em `detalhes` e a frase de enchimento do resumo aparecem; avisos de tela descartados |
| VERI-21 | errado | manager.ts:1585; migracao-sql.ts:116 | concluir_tarefa pula o lint; reversão nunca exigida; dialeto nunca passado (índice Postgres nunca dispara) |
| ECON-14 | ausente | bench/conformidade não existe | tudo |
| ECON-07 | ausente | nenhum braço, nem entrada | tudo |
Contagem (27): feito 3, parcial 13, errado 6, solto 1, ausente 4.

## Achados
### Críticos
1. **concluir_tarefa aprova sem verificar** (executado). manager.ts:2645-2735; fases.ts:1326 (run de concluir_tarefa chama `encerrar` sem `verificarAntesDeEncerrar`); agent/loop.ts:345. Suíte vermelha, chave AKIA, `.only`, `catch {}`, `as any` → `aprovada`, bancada `done`, "sem prova executável". Econômica: sempre. Equilibrada/Forte: sempre que a tarefa vem sem `tipo`. Migração com DROP TABLE + NOT NULL + UPDATE aprovada no Forte. Correção: rodar `verificacao` e os gates dentro de concluirTarefa.
2. **Parar sem concluir_tarefa aprova** (executado). fases.ts:321: agente escreve "Pronto" sem gravar nada → `aprovada` no Forte. Correção: sem `p.concluiu`, cutucar e depois `inconclusiva`.
3. **"Aceitar assim" encerra tarefas que nunca rodaram** (executado). manager.ts:4127: 3 tarefas abertas, conferência falha na 1ª, aceitar → bancada `done`, etapas todas marcadas. Correção: aceitar só a tarefa e seguir.
### Altos
4. Revisor de API/Banco nunca roda (executado). verificacao.ts:25,147; manager.ts:3286-3292; id sem pasta em tecnicas/. Cartão promete 1 e 3.
5. Equilibrada não julga nenhuma fase de implementação com tarefas (executado). manager.ts:3291 + fases.ts proxTarefaOuCartao.
6. Pacote de revisão sempre vazio (executado). manager.ts:4376: onBenchEnd apaga `live.antes` (3569), a referência vira o snapshot "depois" → diff com 0 arquivos. Juiz recebe só lista de arquivos; achado em `src/nao-existe.ts:9999` aceito. O teste não pega porque usa diff falso fixo.
7. Contestar parecer é impossível na prática (executado): "diff vazio"; e o juiz não recebe a resposta.
8. Cartão do nível promete o que não há (executado). manager.ts:4640 não passa `tecnicasAtivas`; contarPassadasPagas usa o juiz visual para API/Banco.
9. definir_tarefas aceita tarefa sem arquivos/verificação, P0 sem cobertura e Banco sem reversão (executado).
10. Três perguntas no mesmo turno abrem três cartões; aceita pergunta técnica e "Posso seguir?"; respondi 8 na D1 sem teto (executado). `perguntarEstrito` nunca é passado (manager.ts:1680).
11. Implementador altera o critério no plano com bash, em autonomous e acceptEdits (executado). write_file é barrado.
12. Handoff e portão de encadeamento não rodam em bancada com fases, hoje todas (executado): pendência bloqueante declarada → bancada `done`, 0 handoffs, nenhum cartão. manager.ts:3664-3725 retorna antes de 3737.
### Médios
13. Checagem do construtor paga nos três níveis (executado). 14. Cartões de fase bloqueiam na Econômica e Equilibrada (executado). 15. recomendarNivel manda login para Forte e nunca recomenda Econômica (só lido, verificacao.ts:196). 16. Escopo na Equilibrada sem devolução nem aviso (executado). 17. Artefato: mudar o CSS entre abrir e aprovar passa (executado). 18. Fase sem tarefas reprovada pelo juiz recomenda "Aprovar e seguir" (executado). 19. Trocar nível pelo chat e reabrir por bancada ausentes; `verificacaoRecomendada` sem leitor (só lido).

## Hash da aprovação
Plano mudado ou index.html mudado entre abrir e aprovar: reapresenta (executado). Depois de aprovado nada confere de novo (o plano não exigia).

## Não conferido
Interface gráfica real; modelo de verdade; medições pagas; reinício com fila (só lido, coluna fila_perguntas); migração de projeto antigo em `resumo`; Firmware, Esquemático, Placa e Publicação.
