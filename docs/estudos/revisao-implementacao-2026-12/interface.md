# Revisão da fatia `interface` (commit 381e5d9)

Scripts de prova: `revisao/iface-1.mts` a `iface-5.mts` (modo demo, sem rede externa). `app-data.js`, `core-link.js` e o desenho dos cartões (`askHtml`) foram executados de verdade contra o núcleo do clone; a tela montada (DOM) não foi aberta.

## 1. Tabela

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| UI-01 Interface da Onda 0 | parcial | cartões parada, conferência, fase, inconclusivo e genérico em `design/catalogo/components/app/global-chat.js:378-446`; tipo desconhecido e opções vazias renderizam (executado) | estudo no catálogo e teste de render no repo (nenhum existe) |
| UI-02 Interface da Onda 1 | parcial | formulário, painel, cartão do nível e Decisões existem (`chat-view.js:416-455`, `:600-697`) | estudo e teste de render; `test/fiacao.test.ts:118` só busca jargão no código-fonte; cartão "direto" mente (achado 2) |
| UI-03 Interface da Onda 2 | parcial | fila de perguntas, contrato, fila de bancadas, entrega, "o que espera por você" existem | estudo e teste de render; pendência não leva ao cartão; falhas de integração só em mensagem de texto; "1 de N" nunca avança |
| CHEF-16a Painel mínimo | parcial | `chat-view.js:28-36`, `:416-455` | motivo da parada, última entrega e pendências; painel não usa `rotuloEstado` do núcleo |
| CHEF-16b Painel completo | parcial | etapa, pausar/continuar, suposições e número na fila existem | custo por etapa/bancada/nível, lista da fila; painel fica parado no tempo (achado 3) |
| CHEF-23 Contrato de versão | parcial | `GET /api/versao` existe; `kind` novo cai no cartão genérico (executado) | evento desconhecido some sem aviso nem console; versão nunca comparada; `ui/` perde o estado; sem teste que compare núcleo e telas |
| 3(d) Cartões, painel, glossário | parcial | todos os cartões têm os botões previstos e o núcleo aceita as respostas | Entrega e Manter/Desfazer (achados 1 e 2); custo por etapa; `portoes-diff-g0` aparece ao usuário |
| Auditoria/captura de tela (`auditoria-tela.ts`) | solto | `src/projects/auditoria-tela.ts` só é importado por testes; `desktop/src` não mudou no commit | chamada no fluxo e medição em `desktop/src/captura.cjs` |
| Painel Git | feito (só lido; `status` executado) | `git-view.js` | menores: foco perdido ao redesenhar; termos Pull/Push |
| Rotas chamadas pela tela | feito | 18 chamadas de `AD.core` executadas, todas 200 com o formato usado | - |
| XSS | feito | 9 cartões com HTML malicioso, nenhum passou cru (executado); `markdown.js` escapa antes de marcar; demais telas só lidas | - |
| Cópia catálogo x renderer | feito | `diff -rq`: iguais, fora 4 arquivos de estudo | - |

## 2. Achados

1. **Entrega libera "Gerar versão" e "Publicar" sem rodar nada** - crítico. `src/projects/manager.ts:4771-4812`, `:4709-4736`; `src/projects/entrega.ts:72-84`; `chat-view.js:488-496`. Projeto com as 5 bancadas não iniciadas e `build`/`test` que saem com erro: Integrar, Revisão final e Conferir entrega aprovam, o cartão diz "Tudo conferido" e o projeto fica "Entregue". A tela não envia `rodarComandos`; mesmo com `rodarComandos: true` aprova, porque `rodarG0` só executa comandos quando recebe `executar`, e o gerente nunca o passa. Contraria o "Pronto quando" de CHEF-19. **Executado** (iface-1). Correção: passar um executor real, tratar "sem prova" como não aprovado e exigir bancadas concluídas.
2. **Ajuste direto: o cartão abre antes do ajuste e "Desfazer" pode não fazer nada** - alto. `manager.ts:2080-2112`, `:4203-4208`. O cartão "Ajuste direto aplicado... Nenhum arquivo alterado" abre com a bancada rodando e nunca é atualizado (na API, 2 arquivos foram gravados). Desfazer durante a execução, ou com a Front-end esperando resposta, responde ok, mostra "Você escolheu: Desfazer" e não restaura; o erro é engolido. Na Front-end, o pedido pequeno abre a descoberta inteira ("Aprovar a fase Referências?"). Com a bancada concluída (API), Desfazer restaurou. **Executado** (iface-2, iface-3). Só lido: o snapshot do cartão fica só em memória, some ao reiniciar. Correção: abrir o cartão no fim da execução, usar `mudou.snapshotAntes` e só fechar o cartão se restaurar.
3. **Painel do projeto aberto fica desatualizado** - alto. `core-link.js:174-187` e `case "project"`; `manager.ts:1043-1063`. O evento não traz etapa, autonomia, suposições, decisões, fila nem entrega. Depois de "Gerar versão", o núcleo diz "Entregue" e a tela segue "Descoberta do produto"; pausa feita fora da tela também não aparece. Só corrige ao reabrir o projeto ou por uma ação que releia. **Executado** (iface-1). Correção: incluir os campos em `summary()`/`adoptSummary` ou reler o projeto.
4. **"Resolver pendências" da entrega não resolve** - médio. `manager.ts:4187-4196`. É o botão recomendado e só grava "Pendências mantidas abertas". Só lido.
5. **CHEF-23 pela metade** - médio. `core-link.js:408`; `ui/src/state.ts:45`. Evento novo: nenhum aviso na tela nem no console; em `ui/` o redutor devolve `undefined` (já era assim antes). **Executado** (iface-4, iface-5).
6. **Estado da bancada diverge do plano** - médio. `chat-view.js:28-36`; `src/projects/chefe.ts:83-92`. O núcleo diz "parada: limite de custo"; a tela, só "Parada". Bancada na fila aparece "Esperando você" nos dois, com "Começa quando API terminar" ao lado. Rótulo do núcleo executado; tela só lida.
7. **"O que espera por você" não leva ao cartão e corta em 8 sem avisar** - médio. `global-panel.js:86-87`, `:187`. Só lido.
8. **Nome interno no cartão** - baixo. `manager.ts:1559`, `src/projects/cartoes.ts:179-187`: "a conferência automática não passou (`portoes-diff-g0`)". Texto executado (iface-5).
9. **"Ver todas (5)" com mais suposições** - baixo. O núcleo grava `totalSuposicoes` (`manager.ts:3110`) e a tela lê `suposicoesTotal` (`global-chat.js:329`). **Executado** (9 viram 5).
10. **Fila sempre "Pergunta 1 de N"** - baixo. `manager.ts:2906`, `:2936`, `:2990`. Só lido.
11. **Sete chamadas sem tela** - baixo. `custos`, `retrabalho`, `handoffs`, `contratos`, `observacoes`, `mapa`, `reconhecimento` em `core-link.js` não têm uso direto por `AD.core` (busca por nome).
12. **Git** - baixo. Marcar um arquivo redesenha o painel e perde o foco do teclado e o nome de branch digitado. Só lido.

## 3. Não conferido

- Tela montada: foco, teclado, visual, animações (a sessão principal abre a interface).
- Commit, pull e push do painel Git contra um repositório real.
- Roteiro completo do formulário à entrega com modelo real.
