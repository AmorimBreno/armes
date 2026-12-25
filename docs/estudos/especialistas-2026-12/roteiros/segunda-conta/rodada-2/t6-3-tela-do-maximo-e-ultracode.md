# T6.3: tela do Máximo e ultracode

## Pedido

Você programa no Armes (C:/Users/breno/Projects/armes, branch main). Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/base.md (regras comuns) e os arquivos que ele manda ler.

Tarefa T6.3, tela do Máximo e do ultracode (grep -n "#### T6.3" docs/PLANO-IMPLEMENTACAO-NIVEIS.md; parte "T6.3: tela" das notas; notas mais longas em docs/estudos/especialistas-2026-12/roteiros/segunda-conta/notas/onda6-T6.3.md e a entrega dos cartões em docs/estudos/especialistas-2026-12/roteiros/segunda-conta/t3-6-e-t5-4-cartoes-da-tela.md). A T4.3 (tela do Alto e do Extra) já está em commit: git log --grep "T4.3" e o conserto 51d63c7.

Seus arquivos: design/catalogo/components/app/ (e o app.html) e test/tela-maximo.test.ts, mais os testes de tela que já existem quando a mudança pedir. Outros agentes mexem agora em src/conversa/, src/projects/ e src/server/: não toque lá.

O núcleo do Máximo ainda não existe: teste com eventos de exemplo, na forma de src/conversa/tipos.ts (e condutor.ts, ultracode.ts, que já têm as peças). Faça também os defeitos antigos listados em "T6.3: tela" (380 px, `act` do settings-view.js, "simulado" cortado em 1280 px, abrir pelo chat o HTML que o designer grava em artefatos/).

Para ver na tela: `npx tsx scripts/demo-navegador.ts <porta livre acima de 5280>` em segundo plano e o navegador embutido (ferramentas mcp__Claude_Browser__*, numa aba sua). Se src/conversa não compilar neste momento por causa de outro agente, espere ou use uma cópia do último commit (git worktree fora da pasta do projeto, no seu diretório temporário, com junção de node_modules, removida no fim). Confira em claro, escuro e 380 px, e feche o que abrir: processo, aba e tamanho de janela.

Depois do seu relatório, eu devo mandar você de volta para conferir o Alto e o Extra de verdade na tela, quando o núcleo deles estiver pronto. No relatório, liste todos os arquivos que mudou.

## Entrega do agente

T6.3: a tela está pronta e testada com eventos de exemplo; o núcleo do Máximo não existe ainda. Falta núcleo para a etapa ao vivo e para abrir o HTML do `designer` (ver "Para outras tarefas"). Sem commit.

**Pronto**
- **Cartão do plano no chat:** Aprovar manda `marcados` e o recado. Pedir mudança manda só o texto e, sem texto, avisa e não envia. Parar não leva nada extra. Respondido não tem botões. Versão velha aparece como trocada por uma mais nova. Marcas e recado sobrevivem a redesenho.
- **Cartão do ultracode:** botões, resposta e andamento dos itens ao vivo.
- **Linha do trabalho:** "Máximo · Construindo, etapa 1 de 2: Reservar uma mesa (1 de 2 partes prontas) · ...".
- **Caixa "Muitos itens iguais":** só do Alto em diante, vale por um envio.
- **Defeitos antigos:**
  - em 380 px, nome longo de arquivo não passa mais da largura do chat;
  - as Configurações gravam em fila e não perdem a segunda mudança;
  - "simulado" aparece inteiro em 1280 px com o painel aberto.
- **HTML de `artefatos/`:** feito só do lado da tela. Hoje o clique continua abrindo o código.

**Testes:** `tela-maximo` (novo), `tela-alto-extra`, `tela-niveis`, `tela-extra`, `tela-plano`, `ferramentas-tela`, `fiacao` e `artefatos`: 8 arquivos ok, 116 testes. `npm run typecheck` e `node --check` ok.

**Na tela (demo):** cartões do plano e do ultracode em claro, escuro e 380 px. Rodapé em 1280, 1040 e 380 px. Três mudanças seguidas nas Configurações, gravadas em ordem. Depois dos últimos ajustes de CSS, revi só 380 px claro e 1280 px escuro.

**Não conferido**
- Máximo e ultracode com o núcleo de verdade.
- Abrir página de `artefatos/` no app de mesa: só teste com imitação.
- O cartão que o núcleo fecha com "—" (T6.2): o teste só garante que não há botões; não vi na tela.

**Para outras tarefas**
- **T6.1, `src/conversa/eventos.ts`, `resumoDoTrabalho`:** precisa mandar `andamento: { marco, prontas }` e `ultracode` (`EstadoUltracode`). Hoje não manda, e a tela mostra só a etapa e os números do cartão. Precisa também gravar `ask.plano.aprovacao` depois do ok.
- **`src/server/artefatos-api.ts`:** falta `POST /api/projects/:id/artefatos` com `{ caminho }`, chamando `registrarArquivo` e devolvendo o Artefato, sem criar versão nova quando o conteúdo é igual. Depois, incluir `"artefato-arquivo"` em `recursos` de `/api/versao` (`src/server/server.ts`). A tela passa a usar sozinha.
- **Mesmo com a rota:** pela leitura do código, `artefatos/direcoes/index.html` com três iframes abriria com quadros vazios (a CSP tem `frame-src 'none'` e o empacotador não embute iframe). `a.html`, `b.html` e `c.html` da mesma pasta viram versões do mesmo artefato.

**Desvios**
- Mensagem nova com plano rola até o começo do cartão, não até o fim.
- Em 380 px com o Parar visível, o botão do nível encurta para "Alto só nesta, …"; antes o nome do nível sumia. O texto inteiro fica no `aria-label` e no menu.

**Defeito visto, não corrigido:** em 380 px, a troca Chat/Whiteboard do cabeçalho cobre o botão do nome do projeto e fica cortada à direita.

**Fechado:** demo, servidor auxiliar, minhas abas (tamanho restaurado) e pastas temporárias do demo. A aba 127.0.0.1:51454 não é minha e ficou. Meus rascunhos estão em `C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/T6.3/`.

**Arquivos mudados**
- Em `C:/Users/breno/Projects/armes/design/catalogo/components/app/`: `agentes-view.js`, `app.html`, `chat-elements.css`, `chat-elements.js`, `core-link.js`, `global-chat.css`, `global-chat.js`, `nivel-menu.css`, `nivel-menu.js`, `plano-card.css`, `plano-card.js`, `settings-view.js`, `uso-mes.css`.
- Novo: `C:/Users/breno/Projects/armes/test/tela-maximo.test.ts`.
- As mudanças pendentes em `src/` e a pasta `bench/prompts/` não são minhas.
