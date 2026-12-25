# T4.1b: nível Extra de pé

## Pedido

Você programa no Armes (C:/Users/breno/Projects/armes, branch main). Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/base.md (regras comuns) e os arquivos que ele manda ler; depois T4.1b.md, na mesma pasta: é a sua tarefa.

A T4.1a acabou de entrar em commit (git log --grep "T4.1a"). O que quem a fez deixou:
- Item 10 (dinheiro com vírgula) parcial: ainda sai com ponto em src/conversa/medicao.ts:284, src/conversa/ultracode.ts:137, src/projects/{manager,chefe,global,artefatos-demo}.ts e src/core/{session,falhas}.ts. Complete em tudo o que a pessoa lê, com o cuidado de não mudar o que vai para log, JSON ou modelo. Uma função só.
- Item 18 parcial: a mensagem precisa levar `m.contrato` junto de `m.trabalho`.
- A revisão do app roda mesmo que o Chefe já tenha chamado o revisor por `delegar`: decida pelo plano (5.6) e deixe com teste.
- `web_buscar` entra no trabalho e no teto do projeto, mas não na tela de Medições.
- `close()`: o chat global e a sessão raiz (src/server/server.ts) não são suspensos; a sessão da bancada parada no fechamento ainda registra "Você interrompeu a execução".
- Tela: design/catalogo/components/app/global-chat.js:648 diz "Descartada ao parar" também quando foi o app que fechou (esse arquivo é da tela, só anote se o núcleo precisar mandar algo para ela distinguir).

Pode tocar também em src/projects/conversa-projeto.ts e manager.ts para o item 8 da lista (trocar o projeto de "conversa" para "bancadas" fecha a conversa, os servidores MCP e os processos). Outros agentes mexem agora em agentes/, bench/prompts/, src/projects/artefatos.ts, src/server/{artefatos-api,server}.ts e desktop/tools/smoke.mjs: não toque lá.

`NIVEIS_PRONTOS` ganhar `extra` muda testes antigos (niveis, niveis-limites, tela-niveis…): atualize-os você, dizendo no relatório cada expectativa que mudou e por quê.

Ao terminar: npm run typecheck limpo e, com VAGAS=5, todos os testes que cobrem o que mudou, incluindo niveis-*, conversa*, contrato*, mcp-*, revisao*, sinais-recibo, tela-* e projetos (ls test). O script agora sai com código 1 quando há falha. No relatório, item por item da lista T4.1b, o que completou da T4.1a, e todos os arquivos que mudou.

## Entrega do agente

Não entregou: a conversa parou antes.
