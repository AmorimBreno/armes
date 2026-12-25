# Textos: Chefe e leitores

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-TEXTO.md e siga. Você cuida da T2.5: (1) revise textos/agentes/_chefe/prompt.md, que já existe e ainda não foi criticado por ninguém, com as lentes da etapa 3 (é o texto mais importante do app, escrito para o Gemini 4 Carbon; confira contra prompts-gemini.md, prompts-sistema.md e orquestracao.md; não o deixe crescer); (2) escreva em textos/agentes/_chefe/: resumo.md (conversa longa, seção 10 de docs/PLANO-AMBIENTE-AGENTICO-PROMPTS.md), nivel-baixo.md, nivel-medio.md, nivel-alto.md, nivel-extra.md e nivel-maximo.md (curtos: o que este nível espera do Chefe, quem ele pode chamar e quando vale chamar, o que o app faz sozinho no fim; confira na seção 5 do plano de implementação, linhas 1093-1337, o que acontece de verdade em cada nível); (3) escreva agentes/explorador.md (sem bash, com grep e glob), agentes/pesquisador.md (exige: [web_buscar]) e agentes/analista-visual.md com o guia que ele precisar (guia-analise-visual.md, a partir de analise-visual.md); (4) atualize os guias gerais de hoje em agentes/skills/ que citam definir_infraestrutura ou bancadas, gravando a versão nova em textos/agentes/skills/ com o mesmo nome, sem mudar os marcadores `armes:status` dos modelos de plano, que o fluxo antigo lê. Os marcadores que o prompt do Chefe usa ({NOME}, {MEMORIA}...) são os que o app preenche: liste-os no relatório.

## Mensagens do coordenador, em ordem

12-24T23:38
O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos do Chefe, explorador, pesquisador, analista-visual e guias gerais, T2.5) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho; comece pela pasta _chefe, que a onda 2 usa primeiro. src/conversa/ferramentas/descricoes.ts já existe: os nomes de ferramentas são os de lá. Os guias do Armes podem ter até 250 linhas e citar endereço. As regras do roteiro continuam valendo, inclusive o relatório final curto.

---


O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos do Chefe, explorador, pesquisador, analista-visual e guias gerais, T2.5) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho; comece pela pasta _chefe, que a onda 2 usa primeiro. src/conversa/ferramentas/descricoes.ts já existe: os nomes de ferramentas são os de lá. Os guias do Armes podem ter até 250 linhas e citar endereço. As regras do roteiro continuam valendo, inclusive o relatório final curto.

---

12-25T04:33
O limite de uso renovou: feche a sua tarefa (T2.5). A pasta _chefe já tem prompt, resumo e os cinco níveis; faltam explorador, pesquisador, analista-visual, os guias gerais e o que o roteiro pedir de conferência. Não releia tudo: grave cada arquivo assim que ficar pronto e entregue o relatório final curto. O cabeçalho válido é o de src/conversa/especialistas.ts e as ferramentas são as de src/conversa/ferramentas/descricoes.ts, os dois em commit.

---


O limite de uso renovou: feche a sua tarefa (T2.5). A pasta _chefe já tem prompt, resumo e os cinco níveis; faltam explorador, pesquisador, analista-visual, os guias gerais e o que o roteiro pedir de conferência. Não releia tudo: grave cada arquivo assim que ficar pronto e entregue o relatório final curto. O cabeçalho válido é o de src/conversa/especialistas.ts e as ferramentas são as de src/conversa/ferramentas/descricoes.ts, os dois em commit.

## Entrega do agente

T2.5 pronta. Tudo está em `C:/Users/breno/Projects/armes/docs/estudos/especialistas-2026-12/textos/agentes/`, sem commit e sem tocar em `src/`, `agentes/` ou `test/`. Nenhum texto foi testado com modelo.

**Arquivos**
- `_chefe/`: `prompt.md` (de 128 para 106 linhas), `resumo.md` e `nivel-{baixo,medio,alto,extra,maximo}.md` (8 a 11 linhas).
- `explorador.md`, `pesquisador.md`, `analista-visual.md` (corpo de 60 a 64 linhas) e `skills/guia-analise-visual.md`.
- `skills/`: `guia-animacao`, `guia-design-verificacao`, `guia-implementacao-interface`, `guia-infraestrutura-minima`, `modelo-plano-interface`, `modelo-plano-produto`.

**Marcadores do prompt do Chefe (contrato da T2.1c):** `{NOME}` (o valor de `nomeDoChefe`), `{MEMORIA}`, `{PASTA}`, `{SISTEMA}`, `{COMANDO_DE_TESTE}`, `{COMANDO_DE_RODAR}`.
- Os dois comandos precisam de um texto para "não achei". O de rodar ainda não tem fonte no código.
- `{TOPO}`, `{DATA}`, `{RAMO}` e `{ARQUIVOS_ALTERADOS}` ficaram fora porque envelhecem; `{ARQUIVO_DE_NOTAS}`, porque o app não tem esse arquivo.

**Mudou no prompt do Chefe:** ganhou o bloco de ambiente, critério de quando perguntar, quando um teste pode mudar e "confira versão no pacote instalado". Os exemplos com especialista agora dizem "se o nível deixa".

**Decidir ou avisar**
- A moldura limita `resumo` a 15 linhas, mas a especificação do `analista-visual` vai inteira ali. O código não corta; falta a exceção na moldura.
- Os `nivel-*.md` repetem de `TABELA_NIVEIS` as cotas de delegação e simultâneos (o Baixo só diz "ninguém"). Vale um teste comparando; turnos e minutos ficaram fora.
- `guia-design-verificacao` perdeu as notas de 1 a 5, que o `verificador-design` atual ainda pede. Mova-o junto com a T3.7.
- Os guias citam `guia-ui`, `guia-front`, `guia-infra`, `guia-revisao-ui`, `guia-direcao-visual`, `guia-animacao-codigo`, de outros redatores.

**Corrigido:** o modelo de produto usava um formato de critério que `lerAceites` ignorava; antes lia 0, agora lê 2, sem erro. Não alterei os relatórios de pesquisa.

**Conferido:** os três cabeçalhos passam em `lerEspecialista`; os nomes de ferramenta existem em `descricoes.ts`; os marcadores `armes:` são idênticos aos originais; contrastes foram calculados; npm, PyPI e osv.dev respondem.

**Não conferido:** a suíte não rodou. A tabela de escalas de celular e Mac e as durações de animação vêm de conhecimento geral. Nenhum pacote passou por `npm view`, e nenhum MCP é citado.

**A pesquisa pedia e o app não faz:** ampliar região da imagem, comparar duas telas e medir raio ou tamanho de letra em print. Os textos dizem isso e mandam pedir outro print ou marcar como `inferido`.

