# Parecer adversarial do PLANO-MESTRE: objetivo do dono e experiência do usuário

- Data: 17/12/2026. Base: `C:/Users/breno/Projects/armes`, commit `1405cec` (conferido com `git rev-parse`). Plano lido inteiro (`PLANO-MESTRE.md`, 1179 linhas); apoio em `dim-descoberta-especificacao.md`, `dim-ciclo-chefe.md` e no código.
- Lente: o Breno usando o Armes para construir um app. O fluxo-alvo é coerente de ponta a ponta? O usuário sabe o que está acontecendo e o que decidir? Quantas perguntas e aprovações um projeto típico terá? As três decisões do dono foram aplicadas à risca? As Ondas 0 e 1 entregam valor visível? Há partes do plano que são elas mesmas vagas, duplicadas ou impossíveis de verificar?
- Régua de UX usada: as escolhas que o Breno acabou de fazer no código, lidas nos commits recentes: cartão de fase com só dois botões e o ajuste escrito no chat (`2f41a74`); toda mensagem passa pelo chefe, que decide se é ajuste, pergunta ou aprovação (`2dac82f`); a pergunta aberta fica sempre por último na conversa, "como no Claude Code" (`8a50d4a`, `eaf6937`); o verificador escolhe sozinho o modelo de outro fabricante e só avisa, em vez de parar perguntando (`2f41a74`); o chefe segue sozinho para a próxima bancada (`17fe0b5`); o design precisa ter caráter, nota 4 ou mais (`0f8e895`).
- Convenções: "inferência" marca o que não executei. Citações literais têm menos de 15 palavras. G1, G2 e G3 são ajustes gerais definidos na seção 3 e referidos na tabela.

---

## 1. Resumo do parecer

1. As portas fail-closed, a evidência tirada dos eventos e o handoff estão certos. O plano, porém, foi escrito do lado do motor, não de quem usa: não estima nem limita quantas perguntas e aprovações um projeto terá. Pela minha conta (seção 3, P1), um app web com servidor passa de cerca de 20 interações hoje para 35 a 70, sem meta e sem KPI de carga (inferência).
2. O plano vai contra a direção de UX que o Breno acabou de firmar. Espalha cartões de três opções, campos de texto dentro do cartão e cartões de processo: permissão por hash, instalar pacote, "Adicionar bancada?", "parecer ilegível", "terminou sem relatório" e aprovação de OpenAPI e esquema.
3. As decisões 2 e 3 só chegam ao usuário na Onda 2, entre a semana 6 e a 18 pela estimativa do próprio plano, presas a uma suíte de tamanho G (ECON-19). A forma mínima delas cabe nas Ondas 0 e 1: esquema de `perguntar`, `registrar_suposicao`, cartão de nível sobre o verificador que já existe e bancada `produto` só em YAML sobre o motor atual.
4. A decisão 3 sai com desvios. A pergunta de intenção não tem opções nem recomendação. Contratos técnicos e permissões vão para o usuário aprovar. Os temas são livres, e por isso as perguntas se repetem entre o Produto, a API e o Banco.
5. Na decisão 2, o cartão pode prometer peças que ainda não rodam, o que repete o INC-02 dentro do próprio cartão. A regra de recomendação ainda empurra o Forte para qualquer app com papéis.
6. Nenhum item planeja a interface: zero citações a `global-chat.js`, `chat-view.js`, `global-panel.js` ou `design/catalogo`. O KPI principal, por sua vez, é manipulado pelo próprio plano, porque mais cartões geram mais "entregas aprovadas" no denominador.
7. Veredictos: **74 manter, 40 ajustar, 1 remover, 8 mudar-de-onda** (123 linhas). DESC-03, DESC-04, DESC-01, VERI-07 e CHEF-15 ocupam duas linhas cada, uma para a onda e outra para o conteúdo. A maior parte dos "manter" é de itens sem efeito na experiência, nos quais não vi objeção.

---

## 2. Tabela de veredictos

### 2.1 Desenho do fluxo (seções 0, 3, 4 e 6 do plano)

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| §0/§3(a) Fluxo-alvo E0-E6 | ajustar | O fluxo é coerente como sequência, mas três pontos ficam no ar. Não há orçamento de interações. Não se sabe se GATE P é o cartão da F3 ou um segundo cartão: o texto põe `concluir_fase` da F3, o builder check e só então o GATE P (PLANO:119, 133). E a E6 diz "uma" pergunta, mas o gate de entrega exige confirmar AC manuais e aceitar suposições (PLANO:124, 143). | Escrever no §3(a): (1) GATE P **é** o único cartão do Produto e aparece depois do builder check e da triagem; (2) uma matriz de aprovações (G3) com os cartões que bloqueiam; (3) uma meta de interações bloqueantes por projeto, sugestão ≤ 30 num web típico na Equilibrada, medida na suíte de produto; (4) a E6 com um cartão só (ver CHEF-19). |
| §3(a) E0 "brownfield detectado" | remover | `create` sempre cria uma pasta nova em `projectsDir/<slug>`, escolhe um slug livre e grava um `README.md` (`manager.ts:505-527`). Não existe caminho para abrir uma pasta que já tem código, então `brownfield` nunca seria verdadeiro na criação. | Tirar `brownfield` do E0, ou criar o item que falta, "abrir projeto a partir de pasta existente" (seção 4, F6), e só então religar o E0 e o DESC-15. |
| §3(c) O chefe a cada momento | ajustar | A linha do cartão do nível diz que o chefe escreve a frase de contexto. O §4.4 diz que o custo de modelo é zero. Se o chefe escreve, é uma chamada de LLM. | A frase do cartão do nível vem pronta do código, a partir da regra que disparou. O chefe só a comenta se o usuário perguntar. |
| §3(d) Cartões que o usuário vê | ajustar | São 11 tipos de cartão, quase todos com três opções, alguns com campo de texto ("Ajustar (texto livre)") e vários sobre processo ("Permissões de projeto", "Adicionar?"). Isso contradiz `2f41a74`, `2dac82f` e a decisão 3. | Aplicar G1 (dois botões, ajuste pelo chat via chefe, `recomendada` sempre), G2 (sem cartão de processo) e G3 (matriz de aprovações) e reescrever a tabela 3(d) com essa régua. |
| §4.1 item 11 "cartões por fase continuam" | ajustar | Sumiu a linha "Cartões intermediários" que o CHEF-06 da dimensão tinha: só descoberta na Econômica, por fase na Equilibrada, por fase e por tarefa de julgamento na Forte (`dim-ciclo-chefe.md:212`). Com isso o nível não reduz a carga de aprovação de ninguém. | Devolver a linha à tabela 4.2. Os checkpoints de implementação bloqueiam na Forte e viram aviso não bloqueante na Equilibrada e na Econômica, salvo pendência. Levar ao dono como decisão nova (seção 4, F2). |
| §4.2 Tabela por nível | ajustar | São 25 linhas, e muitas peças LLM só ligam depois de calibradas (VERI-07). O cartão mostraria um "Forte" quase igual à Equilibrada por meses. | O texto do cartão é gerado de `politicaDe(nivel) ∩ técnicas ativas`: peça desligada aparece como "ainda não disponível" e nunca como promessa. São três linhas em linguagem do usuário e um "ver detalhes". |
| §4.4 Recomendação por regra | ajustar | "Contas com papéis" leva ao Forte, e quase todo app com login tem admin e usuário. A regra puxa o nível caro como padrão, contra a economia que é a origem do projeto. | Forte só com pagamento, dados pessoais de terceiros ou migração de dados existentes. Papéis sozinhos dão Equilibrada com o gatilho de segurança (VERI-08) ligado. Registrar a regra como técnica e calibrar pela taxa de troca de nível. |
| §6.2 KPIs | ajustar | O KPI principal é por "entrega aprovada", e o plano multiplica os cartões de aprovação (F1, F2, D1 e D2 por bancada). O denominador cresce e o KPI cai sem melhora real. Também não existe KPI de carga do usuário. | KPI principal por **projeto** (ou por AC entregue), sempre lido junto com "interações bloqueantes por projeto" e "tempo até o primeiro artefato visível", ambos com meta definida pelo dono depois da ECON-20. |

### 2.2 Onda 0

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| INC-01 | manter | É o bug que mais fere a experiência: "pode seguir" dito no chat refaz a fase aprovada (`manager.ts:1117, 1157`). | — |
| INC-04 | ajustar | O cartão "Aceitar assim / Pedir correção / Parar" com a cauda da saída pede ao usuário uma decisão técnica sem dizer qual é a recomendada. | G1: `recomendada` = "Pedir correção". O cartão traz uma linha legível com o comando e a primeira linha do erro, e a cauda fica recolhida. |
| INC-05 | ajustar | Na segunda falha de formato abre um cartão "parecer ilegível", uma pergunta de processo que o usuário não sabe responder (decisão 3). | G2: depois de uma retentativa, o veredito fica `inconclusivo` e aparece no cartão da fase ("o verificador não deu parecer"). Nenhum cartão extra. |
| INC-06 | ajustar | Cada tarefa reprovada no teto para a cadeia num cartão próprio. Na Forte, com verificação por tarefa, isso vira vários cartões no meio da construção, contra o "decisões, não paradas" que o plano adota. | As tarefas independentes continuam. As reprovadas vão juntas para o checkpoint da fase, com "Aceitar / Pedir ajuste / Pular" por item. Só para na hora uma tarefa que outra consome (quando DESC-11 existir; até lá, para no checkpoint). |
| INC-07 | manter | É invisível ao usuário e corrige a porta principal. | — |
| INC-20 | manter | Fecha a parada sem verificação. | — |
| INC-13+27+26 | ajustar | Propõe uma terceira opção "Ajustar" com texto livre dentro do cartão (`manager.ts:2173`). O Breno acabou de tirar o campo do cartão e mandar o ajuste para o chat, interpretado pelo chefe (`2f41a74`, `2dac82f`). | Cartão "Aprovar / Pedir ajuste" (e "Rejeitar", se quiser). O ajuste se escreve no chat e o chefe repassa `{ kind: "revise", feedback }` com a fala literal. Sem `textarea`. |
| INC-14+15+55 | manter | Valor visível alto: o chefe deixa de esquecer a conversa e as decisões. Deve ser dos primeiros a sair. | — |
| INC-21 | ajustar | Está certo acabar com a parada muda, mas é M dentro de uma onda de "1 a 2 semanas". E o aviso ao chefe em toda parada gera uma resposta LLM narrando a parada, que o cartão já mostra. | Cartão com `recomendada`. Retomar sozinho uma vez também em erro transitório de provedor (429/5xx). A parada entra no contexto do chefe sem disparar turno dele. Rever a duração da Onda 0 (seção 3, P5). |
| INC-17+19 | manter | É instrumento e não muda a experiência. | — |
| INC-36 | manter | Tira as aprovações da lista de decisões; base da continuidade. | — |
| INC-31 | manter | — | — |
| INC-29+30+32+52 | ajustar | Só tira "2 a 4" da prosa e deixa o esquema dizer 1 a 6 opções com recomendação opcional (`fases.ts:23, 342-346`) até a Onda 2. Por semanas, o app fica mais longe da decisão 3. | Na Onda 0, mudar o esquema de `perguntar` para 2 a 4 opções com `recomendada` obrigatória: são três linhas em `validarPergunta`, uma porta e não um texto. A exceção para intenção fica para o dono (seção 4, F3). |
| INC-08+54+02 | manter | Honestidade visível: "não executado" na UI em vez de prometer verificação. | — |
| INC-24 | manter | É compatível com `0f8e895`: o caráter só sai do `layout`, que é mockup de caixas neutras (`front-end/bancada.yaml:66-73`). | — |
| INC-53 | manter | — | — |
| INC-48+51 | manter | Uma regra só para "arquitetura" e para responsivo. O D16 decide. | — |
| 0C fiação (INC-58/59/60/61/50/41) | manter | — | — |
| 0C docs (INC-44/45/46/62/63/64) | mudar-de-onda | (a) Reescrever o README "em torno do produto atual" logo antes de redesenhar o fluxo inteiro é retrabalho certo. (b) O "pronto quando" exige `docs/NEGATIVOS.md`, que é gerado pelo ECON-12 da Onda 1A, uma dependência invertida. (c) Nada disso chega ao usuário do app. | Na Onda 0 ficam só a regra de git (D1) e o carimbo "superado por" nos docs que recomendam o que foi medido como negativo. README, PARIDADE, índice gerado e tabela de bancadas vão para depois da Onda 2. |

### 2.3 Onda 1

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| ECON-01 | ajustar | Sem medir a carga do usuário, não dá para provar que a Onda 2 não piorou a experiência. | Acrescentar à `Medicao`: cartões abertos e respondidos por tipo, tempo esperando o usuário, mensagens do usuário e tempo até o primeiro artefato apresentado. |
| ECON-03 | ajustar | Denominador inflável (ver §6.2). A heurística de "correção" também não separa a correção do usuário da mudança de ideia dele. | KPI por projeto (ou por AC), sempre junto com as interações bloqueantes. Rotular, nas 50 mensagens, "correção de erro" × "mudança de ideia", porque a segunda não é falha do Armes. |
| ECON-17 | manter | Testes pela porta pública: protegem justamente os repasses do chefe que o Breno vem corrigindo. | — |
| ECON-12 | manter | — | — |
| ECON-15 | manter | — | — |
| ECON-13 | manter | É o instrumento barato que permite adiantar o texto do DESC-03 sem esperar o ECON-19. | — |
| CHEF-03 | manter | As famílias cobrem os bugs reais (aprovação implícita, dúvida tomada por ajuste, resposta à bancada). | — |
| ECON-02 | manter | O chefe responder "por que custou isso?" com o relatório é boa experiência. | — |
| ECON-20 | ajustar | Hoje a linha de base mede custo e qualidade, não a carga. | Gravar nas 3 repetições as interações por tipo e o tempo até o primeiro artefato, que é a régua para a meta da seção 3 (P1). |
| ECON-19 | ajustar | É G e tranca o DESC-03 ("linha de base antes de DESC-03", PLANO:497), o que adia a decisão 3 do dono. Mede o fato decisivo, mas não diferencia usuário técnico de não técnico. | Dividir: 19a, intenção (pequena, Onda 1, só para o A/B do **texto** do `perguntar`); 19b, continuidade, e 19c, produto (Onda 2). Personas com e sem conhecimento técnico. A métrica de interações por projeto vira critério de decisão, não só leitura. |
| EXEC-03 | ajustar | (a) Ignora o `permissionMode` do projeto, que já existe: o padrão é `acceptEdits` (`manager.ts:491`) e o `autonomous` não pergunta nada (`permissions.ts:839-848`); o plano não o cita uma vez. (b) Num projeto novo o agente reescreve `scripts.*` várias vezes: cada hash novo é um cartão no meio da construção. (c) Um cartão por instalação durante a E3 contradiz "nenhuma pergunta salvo as 4 paradas". | Respeitar o `permissionMode` (no `autonomous` nada de cartão). As dependências previstas no plano (campo novo em `definir_tarefas` ou no D2) e a permissão dos comandos de verificação são aprovadas **uma vez, junto do GATE A**. Só pergunta de novo pacote fora da lista, e só no modo `default`; no resto, vira suposição visível. O script só volta a pedir permissão se trocar o executor (vitest, jest, tsc, eslint, `node --test`) por um comando novo. |
| VERI-03 | manter | "Usei `npm test`" como suposição visível é o comportamento certo. | — |
| EXEC-02 | manter | — | — |
| EXEC-06 | manter | A linha "comando · resultado · última linha" no cartão é prova honesta. | (G1) Linguagem simples na linha visível e o detalhe recolhido. |
| VERI-04 | manter | — | — |
| EXEC-10 | manter | — | — |
| EXEC-13 | manter | Nem todo cartão é ruim: este pega o agente travado. | (G1) "Subir o nível do modelo" com custo estimado e a opção recomendada marcada. |
| VERI-10 | manter | É o anti-slop de código que o dono pediu, a custo zero. | — |
| VERI-09 | manter | — | — |
| VERI-08 | manter | — | — |
| EXEC-18 | manter | — | — |
| ECON-10 | manter | — | — |
| CONT-03 | ajustar | O `tema` é um slug livre escolhido pelo agente. "autenticacao", "login" e "contas" viram três temas, e o "já respondida" não pega: o usuário responde de novo (é o "erro de continuidade" que o dono quer eliminar). O cartão "isto substitui D-0007?" mostra id interno. | Catálogo canônico de temas (`bancadas/_base/temas.yaml`), usado pelo checklist da F3, pelos checklists D1, por `perguntar` e por `registrar_suposicao`. Validar por proximidade (normalização e sinônimos do glossário): "parece o tema X: use X ou diga a diferença". O cartão mostra o texto da decisão, não o id. `precisa_confirmar` não bloqueia a execução. |
| CONT-01 | manter | — | — |
| CONT-02 | manter | É invisível, mas é o que mais reduz erro de continuidade. | — |
| INC-49 | manter | — | — |
| CONT-04 | ajustar | "Terminou sem relatório" vira cartão para o usuário, uma falha de processo do sistema. | G2: sem `concluir_bancada`, o código roda um passo curto pedindo o relatório (uma vez). Só depois, se faltar, aparece a linha "sem relatório" no painel. |
| CONT-05 | manter | O portão de encadeamento para no problema real, e isso é desejável. | (G1) `recomendada` = "Pedir à bancada que resolva". |
| CHEF-17 | ajustar | A guarda do plano "restaura a seção" na Equilibrada sem dizer ao usuário. Mudança silenciosa no plano é o tipo de inconsistência que o dono quer eliminar. | Em todo nível, uma linha no chat diz o que foi restaurado e de qual versão, com "Desfazer". |
| ECON-05 | mudar-de-onda | Tirar o `summarize` e a frase "Entendi como uma tarefa" das sessões de bancada é deleção: os cartões já são montados pelo manager (`session.ts:810, 865`). É visível (menos ruído no chat), economiza e não depende de nada. | A parte de deleção vai para a Onda 0. O cartão "desde a sua última mensagem" fica na 1C, sobre o handoff. |
| CHEF-14 | manter | — | — |
| ECON-04 | manter | — | — |
| CHEF-13 | manter | A linha "Sigo para X porque Y; Pausar" é das melhores peças de experiência do plano e segue o `17fe0b5`. | — |
| ECON-06 | manter | — | — |

### 2.4 Onda 2

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| DESC-03 | mudar-de-onda | É o coração da decisão 3, a Front-end já pergunta hoje, e o esquema e a validação são P. Mesmo assim fica na 2A, preso à linha de base do ECON-19 (PLANO:655, 497). A dimensão de origem não tinha essa dependência (`dim-descoberta-especificacao.md:244`). | Esquema, validação e cartão na Onda 1 (na 1C, junto do CONT-03). Só o **texto** da descrição espera o A/B, e no micro-teste (ECON-13), não no ECON-19. |
| DESC-03 (conteúdo) | ajustar | (a) `tipo: intencao` permite 0 opções e recomendação nenhuma, enquanto a decisão 3 diz "com opções e recomendação". É um desvio que não aparece no 9.2. (b) A recusa por padrão de texto inclui "quer que eu", que aparece em pergunta de produto legítima ("Quer que eu mostre o saldo na tela inicial?"). (c) O `tema` é livre (ver CONT-03). (d) Não há trabalho de UI previsto: o cartão precisa mostrar "o que muda" e "por que recomendo" e aceitar 0 opções (`dim-descoberta-especificacao.md:233-235` avisa que isso não foi conferido). | (a) Intenção também com 2 ou 3 hipóteses, a recomendada ("acho que é para X") e o campo livre; se o dono preferir pergunta aberta, decisão nova no 9.2. (b) Tirar "quer que eu" da lista; padrão de processo vira aviso e métrica, não recusa, até a taxa de falso positivo ser medida. (c) Tema do catálogo. (d) Item de UI em `global-chat.js` com estudo no `design/catalogo` antes. |
| DESC-04 | mudar-de-onda | Só depende do CONT-03 (1C). É a metade "suposição visível" da decisão 3, que hoje não existe em lugar nenhum. | Vai para a 1C, junto do registro. |
| DESC-04 (conteúdo) | ajustar | Com teto de 15 por execução e dezenas de execuções por projeto, vira centenas de suposições: uma "lista exaustiva" assim não é revisável, só é visível no papel. "Manter / Mudar" por item multiplica cliques. Não há regra que impeça a suposição trivial ("usei 2 espaços"), que é slop. | No cartão aparecem só as de `custo_se_errado: alto` ou `muda_produto: true`, até 5, com "ver todas (N)" na aba "Decisões e suposições". "Mudar" se faz pelo chat ("troca a suposição do fuso para…"), repassado pelo chefe (G1). A descrição da ferramenta diz: registre só o que um usuário poderia querer diferente e que aparece no produto ou custa caro desfazer. Medir o % de suposições de custo baixo. |
| DESC-18 | manter | Construção sem perguntas, salvo as 4 paradas: é o que o usuário quer. | — |
| DESC-09 | manter | É invisível no caminho feliz e evita aprovar a versão velha. | — |
| DESC-06 | ajustar | O formato AC-NNN completo (Cenário / Ação / Esperado / Não pode / Verificação) é pesado para ler num cartão, e o GATE P pode trazer dezenas deles. O plano não diz como o usuário vê os AC. | O GATE P mostra os AC P0 em frase simples (até 7), com os demais recolhidos. O formato completo fica no `plano/produto.md`. Na revisão, o cartão destaca só o que mudou (o plano já prevê para o `[revised N]`). |
| DESC-08 | manter | — | — |
| DESC-07 | ajustar | São 12 itens genéricos para todo projeto. O gate exige estado em cada um, e o agente tende a perguntar collation, idempotência ou dialeto de CSV a quem não sabe responder: pergunta técnica, contra a decisão 3. Em projeto de hardware a lista não faz sentido. | Dividir o checklist: itens **do usuário** (moeda, fuso visível, retenção e exclusão, papéis, dados pessoais, integrações com terceiros, critério de pronto), que podem virar pergunta, e itens **técnicos** (collation, idempotência, formatos de troca, ordenação), que nascem como suposição. Um checklist por tipo de projeto (web/mobile × hardware). |
| CONT-11 | manter | — | — |
| DESC-11 | manter | (G3) O GATE A mostra o resumo das tarefas, não a lista inteira com campos. | — |
| EXEC-05 | manter | — | — |
| EXEC-07 | manter | — | — |
| EXEC-11 | manter | — | — |
| DESC-02 | ajustar | O D1 vira mais uma fase com cartão de aprovação própria. Para a API e o Banco, o checklist é quase todo técnico (formato de erro, paginação, versionamento), e o que o usuário aprova é de processo. São +2 cartões por bancada, fora as perguntas. A estimativa de "+2 execuções curtas" ignora que cada pergunta encerra uma execução (`fases.ts:379`). | O D1 não tem cartão de aprovação: as perguntas são a interação, e o resultado aparece no GATE A. Os itens do checklist levam `quem: usuario | tecnico`; os técnicos viram suposição. Refazer a estimativa de execuções por bancada com base em perguntas + entregas. |
| DESC-10 | ajustar | Se o cartão da F3 aparece antes do builder check, o usuário aprova e depois recebe outra rodada de perguntas, o que parece incoerente. O texto não fixa a ordem do cartão. | Fixar a ordem `concluir_fase` F3 → builder check → triagem → perguntas do usuário, uma por vez → **um** cartão GATE P. Nunca pergunta depois do "Aprovar". |
| DESC-01 | mudar-de-onda | É o maior ganho visível para o objetivo do dono e fica no fim da 2A, dependendo de 7 itens. O motor atual já roda fases com `perguntar` e `concluir_fase`. Uma bancada `produto` só em YAML (3 fases de descoberta, sem verificador e sem implementação) cairia quase toda no texto genérico de `pedidoDoPasso` (inferência pela leitura de `fases.ts:262-312`). | MVP na Onda 1: `bancadas/produto/bancada.yaml` + `modelo-plano.md` + `produto` primeiro em `BANCADAS_DO_TIPO` + início pelo chefe. Uma correção pequena: `plataformaDoProjeto` (`fases.ts:253, 272`) vai no pedido de **toda** bancada e fala de design system e capturas, então deve sair das bancadas sem captura. Os gates (`exige`, AC, contratos externos, builder check) entram na 2A sobre a mesma definição. |
| DESC-01 (conteúdo) | ajustar | (a) São F1, F2 e F3 com cartão cada, mais o GATE P e o nível: 5 cartões antes da primeira tela. (b) A estimativa de "3 a 5 execuções curtas" está errada: cada pergunta encerra a execução, então são de 10 a 16 (inferência). (c) Vale para hardware também, com o checklist do web. | (a) F1 e F2 sem cartão de aprovação: o resumo da fase aparece como mensagem e só o GATE P bloqueia. (b) Corrigir a estimativa e medir na ECON-20. (c) Checklist por tipo de projeto. (d) Deixar a Front-end começar `referencias` depois da F1 aprovada (consumo por seção, `produz.fase`), para o primeiro artefato visual não esperar F2 e F3. A fila de perguntas do projeto (seção 4, F4) garante uma pergunta por vez. |
| DESC-16 | ajustar | O cartão "Adicionar a bancada X?" pergunta de novo o que o usuário já decidiu ao escolher a infraestrutura na F3: é pergunta de processo. | G2: a bancada que falta entra sozinha, com uma linha no chat ("Adicionei Banco de dados porque você escolheu Multiusuário") e "Desfazer". As que não se aplicam continuam riscadas com "Reativar". |
| VERI-13 | manter | Depende de o dono rotular (D4). | — |
| VERI-07 | mudar-de-onda | É a decisão 2 e chega na 2B, pela tabela de durações por volta da semana 9 ou depois (inferência). O maior centro de custo hoje é o verificador heavy por tarefa (INC-25), que o usuário não escolhe. Uma versão mínima não depende do Produto: perguntar no fallback já previsto (primeiro `startBench` que grava, §4.4) e controlar só o verificador de design que existe (Econômica: nenhum; Equilibrada: 1 por fase; Forte: por tarefa, como hoje) e as devoluções do G0. | Partir em VERI-07a (Onda 1D: `Ask.kind = "verificacao"`, `ProjectRow.verificacao`, fallback como ponto principal, verificador de design e G0) e VERI-07b (2B: tabela inteira, ponto principal depois do GATE P). |
| VERI-07 (conteúdo) | ajustar | O cartão pode prometer o que não roda (repete o INC-02), e a frase do chefe custa LLM (ver §3(c) e §4.2). | O texto vem de `politicaDe ∩ técnicas ativas`, em três linhas em linguagem do usuário. A frase é fixa e montada pelo código. O cartão diz quando o custo é "ainda não medido". |
| VERI-02 | manter | — | — |
| VERI-05 | manter | — | — |
| VERI-06 | manter | Menos rodadas inúteis é menos espera para o usuário. | — |
| EXEC-15 | manter | — | — |
| EXEC-08 | manter | — | — |
| VERI-11 | manter | Anti-slop visual medido, que o dono pediu, sem custo de modelo. | — |
| VERI-17 | manter | — | — |
| ECON-14 | manter | — | — |
| ECON-07 | manter | — | — |
| CONT-06 + CHEF-09 | ajustar | (a) "API e Banco ganham fase curta de contrato com cartão de aprovação" pede ao usuário que aprove OpenAPI e esquema, coisa que ele não sabe avaliar: o cartão vira carimbo, e a decisão 3 manda o agente decidir o técnico. (b) Segurar o `layout` da Front-end esperando o contrato não tem motivo: o `layout` é mockup com caixas neutras (`front-end/bancada.yaml:70`), e quem liga dados é o `elementos`. (c) "desatualizada: contrato-api v2 → v3" é jargão. | (a) "Aprovado" de contrato técnico = validado pelo código (lint, builder check, VERI-14 pronto) e congelado por hash. O usuário só vê um cartão quando o contrato expõe uma decisão de produto, e em linguagem de produto ("quem pode ver os pedidos de outro usuário?"). (b) Segurar a primeira fase que liga dados (`elementos`), não o `layout`. (c) Texto do usuário: "a API mudou depois que as telas foram feitas; vou ajustar as telas". |
| VERI-14 | manter | — | — |
| CHEF-11 | manter | "Começa quando a API terminar" é visível e honesto. | — |
| CONT-10 | manter | — | — |
| CHEF-04 | manter | É a espinha do "fluxo estruturado". O "Seguir mesmo assim" registrado é o certo. | — |
| CHEF-15 | ajustar | (a) O executor do `direto` não é definido: o chefe não tem ferramentas, e não se diz qual agente, modelo, ferramentas e `gravarEm`. (b) "Mostra o diff num cartão 'Aplicar / Ajustar' com snapshot antes" é ambíguo (aplica antes ou depois de mostrar?). (c) Diff cru como peça de aprovação para quem "não opera git" (seção 8 do plano) não serve. (d) O `curto` usa "Ajustar (texto livre)", contra o G1. (e) "Na dúvida, o mais pesado" empurra para cerimônia. | (a) Definir o `executor-direto`: papel implementador, tier medium, ferramentas de gravar, `gravarEm` herdado da bancada dona e teto baixo de turnos. (b) Aplica com snapshot e mostra "o que mudou" (frase, arquivos e captura quando é tela) com "Manter / Desfazer"; o diff fica recolhido. (c) e (d) G1. (e) Na dúvida, o mais leve que a catraca ainda pode subir, medido pelas trocas de caminho no CHEF-03. |
| CHEF-15 (`direto`) | mudar-de-onda | Depois da entrega, quase todo uso é pedido avulso pequeno. O `direto` é o caminho mais visível de economia e rapidez e não depende do ciclo (CHEF-04). | O `direto` vai para a 1D, depois do CHEF-03 (que mede a triagem). O `curto` e o `bancada` ficam na 2C. |
| CHEF-18 | manter | — | — |
| CHEF-19 | ajustar | A E6 promete "uma" pergunta e o gate pede várias: confirmação de cada AC manual, a lista exaustiva de suposições e o menu. Na Econômica, com "revisão humana aceita" para os AC, isso pode virar dezenas de confirmações. | Um único cartão de entrega: estado do gate, checklist dos AC manuais (marca em lote), até 10 suposições de custo alto com "ver todas", e o menu "Gerar versão / Publicar / Manter". |
| CHEF-16 | mudar-de-onda | O plano não mostra ao usuário "o que está acontecendo" até o fim da 2C, e o item nem tem "Pronto quando". Um painel mínimo já é possível com o que existe: `ResumoEstado` (`chefe.ts:30-53`), o `stopKind` do INC-21 e os cartões abertos. | Painel mínimo na 1C/1D (estado por bancada com definição única, cartões abertos, paradas com motivo, "Sigo para X"). Completar na 2C com etapa, faltas e custo por nível. "Pronto quando": a pergunta "o que está acontecendo?" ao chefe cai em relação à linha de base. |
| CHEF-20 | manter | — | — |

### 2.5 Onda 3

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| CONT-14 | manter | — | — |
| CONT-15 | manter | FTS5 conferido no `node:sqlite` do Node 24.14.1 local (busca sem acento funcionou). No Electron 45 empacotado, não conferi. | Informar ao dono que a parte "estilo claude-mem" da decisão 1 só liga se ganhar (ver seção 3, P9). |
| CONT-17 | manter | — | — |
| CONT-18 | manter | — | — |
| CONT-19 | manter | — | — |
| DESC-15 | ajustar | Depende de um caminho que não existe: não se cria projeto sobre pasta existente (`manager.ts:505-527`). | Condicionar à feature "abrir pasta existente" (seção 4, F6), ou tirar do plano e do E0. |
| CONT-16 | manter | — | — |
| VERI-12 | manter | — | — |
| VERI-15 | manter | — | — |
| VERI-16 | manter | — | — |
| VERI-18 | manter | — | — |
| CHEF-02 | manter | — | — |
| ECON-16 | ajustar | "Nada entra em vigor sem aprovação", mas não diz quem aprova nem onde. Se for o usuário no chat do projeto, é mais um cartão de processo. | A aprovação fica na tela de Técnicas (dono), como promoção de técnica, fora do chat do projeto. |
| ECON-15 (stocktake) | ajustar | Usa o mesmo id do ECON-15 da Onda 1A, embora seja outro item. | Renomear para ECON-21 e corrigir as referências. |

### 2.6 Decisões do dono (9.2)

| id | veredicto | motivo | ajuste exato |
|---|---|---|---|
| D2 | ajustar | Ver §6.2 e ECON-03: o KPI por "entrega aprovada" é inflável pelo próprio plano. | Perguntar: "KPI principal = correções por projeto, lido junto com interações bloqueantes por projeto?". |
| D7 + D8 | ajustar | As aprovações caem no meio da construção e ignoram o `permissionMode`. | Perguntar: "dependências e comandos de verificação aprovados uma vez junto do GATE A, respeitando o modo de permissão do projeto?". |
| D14 | manter | — | — |
| D15 | manter | Deixa a diferença entre os níveis nítida para o usuário. | — |
| D17 | ajustar | Ver CONT-06: o `layout` não precisa do contrato. | Opção nova: "esperar o contrato só a partir de `elementos`". |
| 9.2 (lacunas) | ajustar | Faltam decisões que só o dono pode tomar e que mudam a experiência (seção 4: F1 a F3, F6 e F11). | Acrescentar D26 a D31 (seção 4, F11). |

---

## 3. Problemas gerais

### Ajustes gerais referidos na tabela

- **G1. Padrão de cartão do Breno.** Aprovação com dois botões ("Aprovar e seguir" / "Pedir ajuste"). O ajuste é escrito no chat e o chefe o repassa, como em `2f41a74` e `2dac82f`. Nenhum campo de texto dentro do cartão. Terceira opção só quando é uma ação diferente (Parar, Pular), e sempre com `recomendada` marcada e uma frase em linguagem de produto. O detalhe técnico (cauda de saída, diff, hash) fica recolhido.
- **G2. Sem cartão de processo.** Falha interna do sistema (parecer ilegível, relatório ausente) e decisão técnica (comando de verificação, pacote já previsto, bancada derivada da infraestrutura) são resolvidas pelo código: retentativa, suposição visível ou uma linha no chat com "Desfazer". O usuário só é interrompido por quatro coisas: pergunta de produto, aprovação de artefato que ele consegue avaliar, uma das 4 paradas da construção e portão ou parada com problema real.
- **G3. Matriz de aprovações** (proposta; o dono decide, ver F2):

| Cartão | Bloqueia? |
|---|---|
| GATE P do Produto (depois do builder check) | sim, uma vez |
| Nível de verificação | sim, uma vez por projeto |
| Direção visual, design system, animações, fluxo (Front-end) | sim: são artefatos que o usuário vê e avalia |
| F1 e F2 do Produto, Referências, D1 de qualquer bancada | não: resumo na conversa, ajuste pelo chat |
| GATE A da Front-end | sim |
| GATE A de API e Banco (contrato técnico) | não, salvo decisão de produto exposta pelo contrato (então vira pergunta de produto) |
| Checkpoint de fase de implementação | só na Forte; na Equilibrada e na Econômica é aviso, salvo pendência |
| Permissão de comandos e dependências previstas | não: aprovadas junto do GATE A |
| Tarefa reprovada no teto | não por tarefa: vai para o checkpoint, salvo dependência |
| Portão de encadeamento, parada sem retomada automática | sim |
| Entrega | sim, um cartão só |

### P1. Carga de interação sem orçamento nem medida
O plano não estima em nenhum lugar quantas perguntas e aprovações um projeto terá. A única menção é o R3: a suíte de produto "mede interações totais", sem meta (PLANO:1077). Fiz a conta para um app web com servidor (Produto, Front-end, API e Banco), na Equilibrada. Hipóteses: cada fase de descoberta fecha com cartão, como hoje (`fases.ts:147-179`, `manager.ts:1666-1682`); cada checkpoint de implementação bloqueia (`manager.ts:1703-1706`); o número de perguntas segue o objetivo de cada fase no YAML e no plano. É inferência, não medição.

| Etapa | Hoje (1405cec) | Plano como escrito | Plano com G1 a G3 |
|---|---|---|---|
| Início | 1 menu | 0 a 1 | 0 |
| Produto (F1 a F3, builder check, GATE P, nível, "Adicionar?") | não existe | 4 a 6 cartões + 4 a 14 perguntas | 2 cartões + 4 a 12 perguntas |
| Descoberta da Front-end (D1, 4 fases visuais, D2) | 6 cartões + 6 a 10 perguntas | 6 cartões + 5 a 12 perguntas | 5 cartões + 5 a 10 perguntas |
| API e Banco (D1, D2 ou contrato) | 0 | 4 cartões + 0 a 4 perguntas | 0 a 1 cartão + 0 a 2 perguntas |
| Construção (checkpoints, permissões, instalações, reprovadas, portões) | 4 checkpoints + permissões de `npm` a cada chamada (no modo padrão `acceptEdits`, sem "lembrar", `manager.ts:2176`) | 6 checkpoints + 1 a 3 permissões + 2 a 6 instalações + 0 a 6 exceções | 0 a 4 checkpoints + 0 a 3 exceções |
| Entrega | 0 | 2 a 3 | 1 |
| **Total aproximado** | **cerca de 18 a 22, mais as permissões** | **cerca de 35 a 70** | **cerca de 20 a 38** |

O ponto não é o número exato. O fluxo-alvo dobra ou triplica a carga, e nada no plano mede isso nem limita. Para o dono, "tirar todas as dúvidas" e "menos correções" não podem custar 60 cliques. A métrica certa é a pergunta que muda o produto por clique gasto.

### P2. O plano contradiz a direção de UX que o Breno acabou de firmar
Os commits de 10 a 14/12 apontam todos para o mesmo lado: menos botões, o chat como canal único, o chefe interpretando e seguindo sozinho, a pergunta por último. Os conflitos são concretos:
- campo de texto e terceiro botão no cartão: TAREFA "Ajustar (texto livre)" (INC-13, CHEF-15) e cartão de fase com "Revisar suposições" (§3(d));
- cartões que param em vez de avisar, quando o `2f41a74` trocou exatamente "parar perguntando" por "escolher e avisar": "parecer ilegível" (INC-05), "terminou sem relatório" (CONT-04), "Adicionar a bancada X?" (DESC-16), permissão e instalação no meio da construção (EXEC-03), uma tarefa reprovada por cartão (INC-06);
- "Manter / Mudar" por suposição, quando o padrão já existente é ajuste pelo chat.

O plano não cita esses commits nem a `design/catalogo/components/app/CONTRATO.md`, que registra as decisões de interface do dono.

### P3. As decisões do dono chegam tarde, e a Onda 1 quase não tem valor visível
As decisões 2 (VERI-07) e 3 (DESC-03, DESC-04) e a etapa de produto (DESC-01) estão todas na Onda 2. A Onda 1 é quase toda instrumento (1A), portas invisíveis (1B) e estado interno (1C/1D). Pela tabela de durações do próprio plano, o usuário começa a ver a forma nova de perguntar entre a semana 6 e a 9, e o nível entre a 9 e a 14 (inferência sobre PLANO:293-298). Com as estimativas por item, é mais tarde ainda (P5). As formas mínimas cabem antes:

| Onda | O que o usuário passaria a ver | Itens |
|---|---|---|
| 0 | Cartão de pergunta sempre com 2 a 4 opções e a recomendada; chat sem "Entendi como uma tarefa"; o chefe lembra a conversa; nenhuma parada muda | INC-29..52 ajustado, ECON-05 (parte), INC-14, INC-21 |
| 1C | Aba "Decisões e suposições"; suposições de custo alto no cartão da fase; nada é reperguntado (temas do catálogo) | CONT-03, DESC-04, DESC-03 (esquema) |
| 1D | Cartão do nível controlando o verificador de design; projeto novo começa pelo Produto (MVP em YAML); painel mínimo; pedido pequeno resolvido direto | VERI-07a, DESC-01 MVP, CHEF-16 mínimo, CHEF-15 `direto` |

Isso não fere o "medir antes de promover". As decisões 2 e 3 são do dono, não técnicas candidatas. O que precisa de medição é o texto das descrições, e o micro-teste (ECON-13) basta para ele.

### P4. A decisão 3 foi aplicada ao `perguntar`, mas não ao resto do plano
A regra "só o que muda o produto; decisão técnica menor vira suposição visível" aparece no `perguntar` v2. Nos outros itens o plano gera perguntas e aprovações técnicas: permissão presa a hash de script, instalação por pacote, aprovação de OpenAPI e esquema (CONT-06), "Adicionar bancada?", "Subir o nível do modelo", checklist de contratos externos com collation e idempotência (DESC-07) e checklists D1 técnicos (DESC-02). Há ainda um desvio literal que o 9.2 não leva ao dono: a pergunta de intenção sem opções e sem recomendação (DESC-03). Dois sinais baratos mediriam o desvio: (a) % de cartões respondidos com a opção recomendada (perto de 100% indica que a pergunta devia ser suposição); (b) % de suposições de custo baixo.

### P5. Estimativas e cronograma não fecham
- O plano redefine a escala (P até 3 dias, M 1 a 2 semanas, G mais de 2 semanas; PLANO:6). As letras, porém, vêm das dimensões, que usam outra escala: P até 1 dia, M de 2 a 4 dias, G 1 semana ou mais (`dim-descoberta-especificacao.md:147`, `dim-ciclo-chefe.md:77`). O CHEF-05 era M na dimensão (`dim-ciclo-chefe.md:192`) e virou DESC-01 G no plano.
- A Onda 0 promete "1 a 2 semanas" e contém o INC-21, que é M (sozinho, de 1 a 2 semanas na escala do plano), mais 18 entradas P, uma delas a reescrita de toda a documentação (contagem minha pelas linhas de esforço de 0A a 0C).
- A Onda 1 promete "4 a 6 semanas" e soma 18 itens M, 15 P e 1 G (contagem minha sobre as seções 1A a 1D). Nem na escala das dimensões cabe em 6 semanas para um desenvolvedor só (inferência).
- O custo do Produto e do D1 está subestimado. Cada pergunta encerra a execução (`fases.ts:379`), então o número de execuções é perguntas + entregas + ajustes, não "3 a 5" (DESC-01) nem "+2" (DESC-02). Isso também pesa na experiência: cada resposta dispara uma execução nova, e o tempo entre uma pergunta e a próxima não é medido.

### P6. A interface não está no plano
Nenhum item cita `design/catalogo/components/app/global-chat.js`, `chat-view.js`, `global-panel.js` ou a cópia em `desktop/renderer/components/app/`. O fluxo novo vive de cartões e telas que ainda não existem: cartão do nível, `perguntar` v2 com "o que muda" e "por que recomendo" e a variante sem opções, lista priorizada de suposições, linha de evidência, painel "Andamento", "Sigo para X / Pausar", bancada riscada com "Reativar", cartão de entrega, cartão de parada e cartão do portão. O processo do Breno passa por um estudo no catálogo antes do app (commits `d59bd0d`, `5117597`, `79cf628`), e nenhum desses trabalhos tem item, esforço ou critério de pronto. A renderização atual decide pelo `kind` do cartão (`global-chat.js:281-301`); um `kind` novo sem UI aparece errado ou nem aparece (inferência).

### P7. A régua de sucesso pode premiar o oposto do objetivo
O KPI principal é "correções por entrega aprovada" (ECON-03, §6.2). O plano multiplica as entregas aprovadas (F1, F2, D1 e D2 por bancada, checkpoints), e com isso o KPI cai mesmo sem melhora. Faltam também as medidas do lado do usuário: interações por projeto, tempo até o primeiro artefato, espera entre perguntas, mudança de ideia × correção de erro. O R8 reconhece o risco de Goodhart, mas a mitigação proposta ("ler junto com perguntas por fase") não fixa denominador nem meta.

### P8. Continuidade: os mesmos temas em três lugares, com nomes livres
O checklist de contratos externos da F3 (DESC-07) e os checklists D1 (DESC-02) se sobrepõem: retenção e exclusão (F3 e Banco); autorização e papéis (F3) × autenticação (API); limites e cotas (F3) × limites (API); dados pessoais (F3) × privacidade (Publicação). Como o `tema` é um slug livre (DESC-03, CONT-03), o "já respondida" falha quando o nome muda, e o usuário responde a mesma coisa duas ou três vezes. É o erro de continuidade que o dono pediu para eliminar, criado pelo próprio desenho.

### P9. A decisão 1 é entregue em duas partes, e o dono não foi avisado
O essencial para a continuidade (registro, `<estado_projeto>`, handoff) entra direto na Onda 1, e isso está certo. A memória de busca no estilo claude-mem (CONT-14/15) e o mapa no estilo graphify (CONT-17/18/19) ficam na Onda 3 como [MEDIR] e podem nunca ligar. O desenho é defensável, porque a decisão 1 fixou como fazer, não que estivesse ligado por padrão. Mas o plano não diz isso ao dono com essas palavras, e ele pode esperar a memória entre sessões como entrega.

### P10. Partes do plano que são elas mesmas slop
- Id duplicado: ECON-15 nomeia dois itens diferentes (PLANO:463 e 924).
- Itens diretos da Onda 2 sem "Pronto quando": CONT-11, EXEC-11, CONT-10, CHEF-16 e CHEF-20 (PLANO:693, 714, 824, 850, 855). Na Onda 3, 13 dos 14 itens também não têm (só o CONT-17 tem). Ali o "Medir" só serve de critério se o plano disser que serve, e ele não diz.
- Referência ambígua: `session.ts` aparece sem pasta, mas há dois arquivos com esse nome (`src/agent/session.ts`, 229 linhas, e `src/core/session.ts`, 1499 linhas). As linhas citadas só existem no segundo.
- Contradições internas: "custo de modelo zero" × "o chefe escreve a frase" (§4.4); "uma" pergunta na E6 × as confirmações do gate; `brownfield` na E0, que é impossível hoje; GATE P sem dizer se é o cartão da F3.
- Metas vagas no §6.2 ("Cair", "Baixa", "Tender a zero") sem prazo nem dono. Aceitável antes da linha de base, desde que o plano diga quando e por quem as metas viram número.
- Muita fusão de ids ("funde X, Y e a parte Z de W"). Fica difícil conferir se uma proposta da dimensão sumiu. Exemplo concreto: a linha "Cartões intermediários" por nível do CHEF-06 desapareceu sem registro.

---

## 4. O que falta no plano

| # | Falta | Por que importa para o objetivo do dono | Proposta |
|---|---|---|---|
| F1 | **Persona e linguagem dos cartões** | O plano oscila entre um usuário que lê diff, OpenAPI, hash de script e tier de modelo e outro que "não opera git" (seção 8). Os termos internos (GATE P, GATE A, D1, AC-NNN, handoff, G0, `stopKind`) não têm nome para o usuário. | Decisão D26: para quem é o Armes (desenvolvedor, não desenvolvedor ou os dois, com um modo). Glossário de interface: "Aprovar o produto", "Aprovar o plano da Front-end", "verificação automática". Termo técnico só no detalhe recolhido. |
| F2 | **Orçamento de interações e matriz de aprovações** | Sem isso, cada item acrescenta "só mais um cartão" (P1). | Decisão D27: adotar a G3 (ou outra) e uma meta de interações bloqueantes por projeto, medida na suíte de produto e na ECON-20. Incluir a linha "Cartões intermediários" por nível. |
| F3 | **Decisão explícita sobre a pergunta de intenção** | A decisão 3 diz "com opções e recomendação", e o DESC-03 cria pergunta aberta. | Decisão D28: intenção com hipóteses e a recomendada, ou exceção aberta com campo livre. |
| F4 | **Fila única de perguntas por projeto** | A regra "uma por vez" vale por execução, não por projeto. O chefe pode iniciar até 3 bancadas numa resposta (`orquestracao.ts:11`), e com D1 de API e Banco prontos ao mesmo tempo, duas perguntas ficam abertas juntas. | Fila no manager: uma pergunta aberta por projeto, ordenada pelo que bloqueia mais; as outras bancadas avançam no que não depende da resposta (o `eaf6937` já orienta isso dentro de uma bancada). |
| F5 | **Trilha de interface** | Ver P6. Sem ela, as ondas entregam motor sem tela. | Um item de UI por cartão novo: estudo no `design/catalogo`, depois o app, teste de render (opções vazias, `kind` novo) e esforço. A cada onda, "o que o usuário vê" como critério de pronto. |
| F6 | **Projeto sobre pasta existente** | O `create` só cria pasta nova (`manager.ts:505-527`). Sem isso, o E0 com `brownfield` e o DESC-15 não têm porta de entrada. | Decisão D29: suportar ou não. Se sim, item "abrir pasta existente" (detecção de manifesto, snapshot inicial, `.gitignore` sem sobrescrever) antes do DESC-15. Se não, tirar o `brownfield` do plano. |
| F7 | **KPIs de experiência** | O objetivo "menos correções" sem medir o esforço do usuário pode ser comprado com mais perguntas (R8). | Medir por projeto: interações bloqueantes; tempo até o primeiro artefato; espera entre a resposta e a próxima pergunta; % de respostas iguais à recomendada; % de suposições de custo baixo; mudança de ideia × correção. |
| F8 | **"O que o usuário vê" ao fim de cada onda** | A coluna "Saída" das ondas é técnica ("G0 ligado", "registro de decisões"). O dono precisa saber o que vai notar no app, e quando. | Uma linha por onda no formato da tabela do P3, com uma demo roteirizada como critério de pronto. A base natural é o modo demonstração, que já simula respostas sem rede (`src/core/demo.ts`), mas ele precisaria cobrir os cartões novos. |
| F9 | **Custo previsto nos cartões que disparam trabalho pago** | Economia é a origem do projeto, e "Pedir correção", "Continuar", "Subir o nível do modelo" e "verificar agora as aprovadas" gastam sem mostrar quanto. | Mostrar a faixa medida por tipo de execução (ECON-02) ou "ainda não medido". Nunca um número inventado. |
| F10 | **Migração vista pelo usuário** | O R13 trata a migração técnica, mas não o que aparece ao abrir um projeto antigo: Front-end com a fase `infra`, sem Produto, sem nível. | Mensagem fixa do chefe ao abrir um projeto antigo ("Este projeto começou antes do Produto: sigo sem ele, e as lacunas viram suposições; revisar?"), e o cartão do nível pelo fallback. |
| F11 | **Decisões novas no 9.2** | Ver F1, F2, F3 e F6. Falta também a D30, "aprovação de contrato técnico pelo código (CONT-06)?", e a D31, "dependências e comandos de verificação aprovados junto do GATE A, respeitando o `permissionMode`?". | Acrescentar D26 a D31 com recomendação, como o 9.2 já faz. |
