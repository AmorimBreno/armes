# Plano do ambiente de trabalho da IA no Armes (23/12/2026)

Este plano detalha o que o chat simples precisa para a IA trabalhar bem: ambiente de execução, agentes especialistas,
skills, MCPs e prompts. Os textos prontos para usar estão no anexo
[PLANO-AMBIENTE-AGENTICO-PROMPTS.md](PLANO-AMBIENTE-AGENTICO-PROMPTS.md).

Ele continua o [PLANO-VERSAO-SIMPLES.md](PLANO-VERSAO-SIMPLES.md): o desenho de um agente principal que delega
continua valendo, e as etapas E6 (medir) e E7 (apagar o fluxo antigo) seguem como estavam.

Nada daqui foi implementado. O diagnóstico saiu da leitura do código; nada foi rodado contra um modelo real.

## 1. A recomendação em poucas linhas

1. A base está boa: principal, `delegar`, entrega com evidência, áreas de gravação, tetos e conferências já existem.
2. O que mais limita a IA hoje é o **ambiente**: faltam ferramentas (busca, telas, processo em segundo plano, web),
   a leitura de arquivo não tem limite e a rede é negada sem opção de permitir.
3. Há um risco técnico: o Armes reescreve o começo da conversa. Nos Claude atuais isso perde raciocínio e cache; nos
   5.6, se forem ligados do jeito de hoje, a tendência é dar erro.
4. Os prompts devem ficar mais curtos e claros, com o motivo de cada regra, sem repetir a mesma coisa em dois lugares.
5. Especialista só quando precisa de outro contexto, outro olhar, outro modelo ou outras permissões. Conhecimento de
   área (API, banco de dados) rende mais como skill.

## 2. O que atrapalha a IA hoje

| # | Problema | Onde | Efeito | Etapa |
|---|---|---|---|---|
| 1 | A descrição de `write_file` diz "Não grave nos arquivos de teste visíveis", resto dos testes de bancada | [profile.ts:42](../src/agent/profile.ts) | Contradiz o pedido de escrever testes | F0 |
| 2 | O principal roda por padrão com esforço `low` (nível `medium` do config) | `armes.config.yaml`, [conversa.ts:430](../src/conversa/conversa.ts) | Pensa menos do que o trabalho pede | F0 |
| 3 | A lista de especialistas vai duas vezes: no prompt e na ferramenta `delegar` | [conversa.ts:594](../src/conversa/conversa.ts), [entrega.ts](../src/conversa/entrega.ts) | Gasto e risco de divergir | F0 |
| 4 | Um guia manda chamar `definir_infraestrutura`, ferramenta que o chat não tem, e vários falam em "bancadas" | [guia-infraestrutura-minima.md](../agentes/skills/guia-infraestrutura-minima.md) | Instrução impossível de cumprir | F0 |
| 5 | `read_file` devolve o arquivo inteiro; só a saída do `bash` é cortada | [tools.ts:187](../src/agent/tools.ts), [loop.ts:367](../src/agent/loop.ts) | Um arquivo grande enche a conversa | F1 |
| 6 | Prompt e ferramentas são remontados a cada mensagem, e o histórico antigo é reescrito | [conversa.ts:178](../src/conversa/conversa.ts), [conversa.ts:441](../src/conversa/conversa.ts) | Perde o cache e o raciocínio anterior; pode dar erro nos 5.6 (ver 4.3) | F1 |
| 7 | Sem `grep`/`glob`; no modo planejar o `bash` é negado | [conversa.ts:428](../src/conversa/conversa.ts), [permissions.ts:851](../src/agent/permissions.ts) | No modo planejar quase não dá para explorar | F2 |
| 8 | Sem captura de tela nem leitura de imagem no chat novo (existem no fluxo antigo) | [conversa.ts:428](../src/conversa/conversa.ts) | Ninguém olha a interface que fez | F2 |
| 9 | O `bash` não tem segundo plano | [tools.ts](../src/agent/tools.ts) | Não dá para deixar o app rodando e conferir | F2 |
| 10 | Rede desligada: `npm install` e `curl` são negados, não perguntados | [permissions.ts:89](../src/agent/permissions.ts) | Não instala dependência nem com o seu ok | F2 |
| 11 | Especialistas recebem todas as skills deles inteiras no prompt | [conversa.ts:815](../src/conversa/conversa.ts) | Prompt inchado com guia que pode não servir | F4 |
| 12 | MCP vira uma ferramenta genérica por servidor, sem os parâmetros reais; o servidor é aberto e fechado a cada chamada; só `stdio` | [bancada-config.ts:198](../src/projects/bancada-config.ts) | A IA adivinha os argumentos; lento | F4 |
| 13 | A biblioteca de modelos (pi-ai 1.7.0) não conhece `claude-opus-5-6` nem `claude-sonnet-5-6`; um id desconhecido copia as características de outro modelo e fica com custo zero | [pi.ts:231](../src/providers/pi.ts) | Usar esses ids hoje faz o teto de gasto não contar | F3 |
| 14 | A frase entre as ferramentas é lida só de blocos de texto; pela documentação, nos Claude 5.5+ ela pode vir como bloco de pensamento | [conversa.ts:512](../src/conversa/conversa.ts) | O chat pode ficar mudo no meio de tarefas longas (a conferir rodando) | F1 |

## 3. A arquitetura

```
Usuário
  │
  ▼
Chefe (um por conversa)
  │  ferramentas: ler, buscar, editar, terminal, telas, web, MCP
  │  skills (carregadas quando precisa) · memória do projeto
  │
  ├─ delegar ─► Explorador · Pesquisador · Implementador · Revisor · Designer
  │             Verificador de design · Produto · Hardware · Firmware
  │             (cada um começa do zero e devolve uma entrega)
  ▼
Conferências feitas pelo código ao terminar: segredos, testes intactos, testes do projeto, revisão no nível Forte
```

### Cada coisa no seu lugar

| Quando é… | Vira | Exemplo |
|---|---|---|
| Uma ação que o Armes precisa controlar, mostrar ou limitar | **Ferramenta** | gravar arquivo, rodar comando, capturar tela |
| Conhecimento ou procedimento que a IA não tem e só serve às vezes | **Skill** | migração segura, como conferir uma tela neste projeto |
| Trabalho que pede outro contexto, outro olhar, outro modelo ou outras permissões | **Especialista** | explorar, revisar, entrevistar sobre o produto |
| Acesso a um sistema de fora | **MCP** | banco do projeto, quadro de tarefas |
| Algo que tem de valer sempre | **Conferência no código** | não vazar segredo, rodar os testes |
| Fato sobre este projeto que vale nas próximas conversas | **Memória** | o comando de teste, uma decisão sua |

A regra prática: o que o código consegue garantir não vira frase no prompt, e o que só serve às vezes não fica no
prompt o tempo todo.

### Quando o principal delega

Delegar custa dinheiro e o especialista começa do zero. Compensa em quatro casos:

- ler muita coisa quando só a conclusão interessa (Explorador, Pesquisador);
- partes independentes ao mesmo tempo (Implementador);
- um olhar que não acompanhou o raciocínio (Revisor, Verificador de design);
- um jeito de trabalhar próprio (Produto conversa com você; Designer e Hardware têm outro método).

Fora disso, o principal faz.

## 4. Ambiente de execução

### 4.1 Ferramentas do principal

| Ferramenta | Para quê | Hoje |
|---|---|---|
| `read_file` | ler com número de linha, `offset`/`limit`, abrir imagem | existe sem limite nem imagem |
| `write_file`, `edit_file`, `list_dir` | gravar, editar, listar | existem |
| `grep`, `glob` | achar por conteúdo e por nome, também no modo planejar | criar |
| `bash` | comandos, com opção de segundo plano | existe sem segundo plano |
| `processo` | ver a saída ou parar o que ficou rodando | criar |
| `capturar_tela` | ver a interface em desktop, tablet e celular (só no app desktop) | existe no fluxo antigo; ligar |
| `mapa` | símbolos e quem usa o quê, em projeto grande | existe no fluxo antigo; ligar se a medição mostrar ganho |
| `web_buscar`, `web_ler` | documentação e erros atuais | criar (decisão 4) |
| `perguntar`, `tarefas`, `usar_skill`, `delegar` | conversa, lista, guias, especialistas | existem |
| `mcp__servidor__ferramenta` | ferramentas reais de cada servidor MCP | refazer (seção 7) |

### 4.2 O que o modelo recebe, em que ordem

1. **Fixo durante a conversa** (montado uma vez, guardado com ela): ferramentas, prompt do sistema, ambiente inicial
   (pasta, sistema, data, ramo e arquivos alterados do git, comandos de testar e rodar, topo da pasta) e memória do
   projeto.
2. **Só se acrescenta:** mensagens, chamadas e resultados.
3. **O que muda no meio** (data, modo, nível de verificação, arquivo que você mexeu por fora, especialista desligado)
   vai num bloco `<estado_do_armes>` no fim da sua próxima mensagem, e fica no histórico.

Um especialista desligado pelo disjuntor continua na lista da ferramenta; o código recusa a chamada e o bloco de
estado avisa. Assim a lista não muda no meio.

### 4.3 Conversas longas

- **Limite em todo resultado de ferramenta**, com o aviso de como pegar o resto. Ponto de partida para `read_file`:
  2.000 linhas ou 50 mil caracteres.
- **Não reescrever o que já foi enviado.** Pela documentação da Anthropic, um bloco de pensamento só vale se prompt,
  ferramentas e mensagens anteriores estiverem iguais. O Armes guarda e reenvia esses blocos, e pode mudar as três
  coisas. O que acontece hoje, pelo código da biblioteca:
  - nos Claude 5.5 direto na Anthropic, ela pede à API para descartar os blocos inválidos: não dá erro, mas o
    raciocínio anterior e o cache se perdem sem aviso;
  - nos 5.6, que ela não conhece, esse pedido não iria junto, e a documentação diz que o resultado é erro 400;
  - pelo OpenRouter, não conferi o que chega à API.
- **Resumo simples quando passar do limite** (ponto de partida: 150 mil tokens, ajustável): o modelo resume, e o
  histórico novo é o resumo mais a mensagem seguinte, sem rabo de mensagens antigas. Funciona em qualquer provedor.
  Isso substitui o `podarHistorico`.
- **Na Anthropic direta**, avaliar também a limpeza de resultados antigos feita pela própria API, que não conta como
  reescrita.
- **Frase de andamento:** nos Claude 5.5+, pedir ao provedor que devolva as notas entre ferramentas (ou ler esses
  blocos), e conferir o que o OpenRouter repassa.

### 4.4 Permissões e rede

- Instalar pacote e acessar a rede passam de **negado** para **perguntar**, com o comando no cartão.
- Continuam negados: apagar em massa, elevar privilégio, ler segredos.
- No modo planejar, `read_file`, `list_dir`, `grep` e `glob` funcionam; `bash` e gravação continuam negados.
- A promessa de "só lê" de um especialista com `bash` hoje é só a instrução. Conferir pelo código: se a foto do git
  mudou depois de um especialista sem área de gravação, avisar na entrega.

### 4.5 Modelos e esforço

| Quem | Modelo (perfil Anthropic) | Esforço |
|---|---|---|
| Chefe | `claude-sonnet-5-6`; `claude-opus-5-6` à escolha no menu | médio |
| Explorador, Pesquisador | `claude-haiku-5-5` | médio |
| Implementador, Produto, Hardware, Firmware | `claude-sonnet-5-6` | médio |
| Revisor | `claude-sonnet-5-6`, reserva de outro fabricante | alto |
| Designer | `claude-opus-5-6` | alto |
| Verificador de design | outro fabricante, com visão (hoje `openai/o3`) | alto |

- "Médio" é o ponto de partida que a Anthropic indica para os 5.6; os outros níveis se escolhem medindo.
- O `claude-haiku-5-5` custa US$ 0,10 por milhão de entrada até 100 mil tokens de prompt e cinco vezes mais acima
  disso: o Explorador precisa ler em pedaços.
- Antes de trocar: atualizar o pi-ai (problema 13) e, como o perfil padrão é o OpenRouter, conferir lá o id de cada
  modelo.
- Cada especialista ganha o campo `esforco` no arquivo.

## 5. Especialistas

| Especialista | O que muda em relação a hoje | Ferramentas | Grava em |
|---|---|---|---|
| Explorador | sem `bash` (usa `grep`/`glob`): passa a ser só leitura de verdade | read_file, list_dir, grep, glob | nada |
| Pesquisador (novo, F5) | web em contexto separado | web_buscar, web_ler, read_file, grep | nada |
| Implementador | carrega os guias de API e banco quando precisa | arquivos, grep, glob, bash, processo, usar_skill | src, test, app, public, openapi, migrações, package.json |
| Revisor de código | relata tudo com gravidade e confiança; quem filtra é o principal (hoje: no máximo 8) | arquivos (leitura), grep, glob, bash | nada |
| Designer | olha as próprias telas | arquivos, grep, glob, capturar_tela, usar_skill | plano, artefatos, referencias |
| Verificador de design | passa a ver a tela, não só o código | read_file, grep, glob, capturar_tela | nada |
| Produto | para quando dá para construir a v1 | arquivos, perguntar, usar_skill | plano |
| Hardware, Firmware | quase sem mudança; só em projeto de hardware | arquivos, grep, glob, bash | hw / fw |
| ~~API~~, ~~Banco de dados~~ | viram skills do Implementador (decisão 1) | | |

Campos do arquivo `agentes/<id>.md`: os de hoje, mais `esforco` e, em `ferramentas`, os nomes novos. `quando_usar`
é o que o principal lê para escolher, então diz quando chamar **e quando não**. `skills` passa a listar só o guia
essencial, carregado sempre; os outros vêm por `usar_skill`.

**Contrato do pedido:** ganha `fora_do_escopo`. **Contrato da entrega:** ganha `nao_conferido`, e quem só lê pode
citar arquivo e linhas como evidência (hoje só vale comando do `bash`).

## 6. Skills

Regras para uma skill boa:

- A descrição diz **quando** usar; é o que decide se a IA a carrega.
- O corpo traz o que o modelo não sabe: comandos e convenções daqui, riscos específicos, formato esperado. Conselho
  genérico ("escreva código limpo") sai.
- Uma skill, um assunto. Arquivos grandes de apoio ficam ao lado e são lidos só se preciso.

| Skill | De onde vem | Quem usa |
|---|---|---|
| `verificar-interface` | nova (no anexo) | Chefe, Implementador |
| `api-contrato` | ECC 01, 05 e a instrução do especialista API | Implementador, Chefe |
| `permissao-e-seguranca` | ECC 02 e 04 | Implementador, Revisor |
| `banco-e-migracoes` | ECC 03, 07 e a instrução do especialista de banco | Implementador, Chefe |
| `erros-e-limites` | ECC 06 e 10 | Implementador, Firmware |
| `revisao-de-codigo` | ECC 08 | Revisor |
| `registrar-decisao` | ECC 09 | Chefe |
| design, animação, plano de produto e de interface, infraestrutura, hardware, lojas | `agentes/skills/` | os donos de hoje |

Limpeza: tirar `definir_infraestrutura` e as referências a bancadas; revisar `guia-implementacao-interface`, que
descreve as fases do fluxo antigo; antes de tirar os marcadores `armes:status` dos modelos de plano, conferir se algo
no chat novo ainda os lê.

## 7. MCP

- **Ferramentas de verdade:** cada ferramenta do servidor vira `mcp__servidor__ferramenta`, com a descrição e os
  parâmetros que o servidor declara. Acima de umas 30 no total, volta à forma resumida (uma por servidor, com a
  assinatura de cada uma no texto).
- **Lista fixada no começo da conversa.** Mudança no servidor vale na próxima.
- **Servidor ligado durante a conversa**, encerrado no fim ou após tempo parado.
- **Transporte HTTP** além de `stdio`, depois.
- **Segurança:** você aprova o servidor e a lista, vendo as descrições; se uma descrição mudar, pede aprovação de
  novo. Resultado é informação, não instrução. Ferramenta que grava fora do projeto pede cartão.
- **Especialista não recebe MCP** a não ser que o arquivo dele diga.
- **Quais instalar:** nenhum por padrão. Entram conforme a necessidade do projeto (documentação de biblioteca, banco
  com usuário só de leitura, quadro de tarefas).

## 8. Regras de escrita dos prompts

Valem para o anexo e para qualquer mudança futura:

1. Frases simples, sem CAIXA ALTA, "IMPORTANTE" ou "NUNCA" em série: os modelos atuais obedecem ao texto calmo e
   exageram com o gritado.
2. Cada regra vem com o motivo quando ele não é óbvio.
3. Cada coisa em um lugar só: o **como usar** fica na descrição da ferramenta; o **como trabalhar**, no prompt; o
   **conhecimento de área**, na skill.
4. Descrever o objetivo e o que é um bom resultado, não um roteiro passo a passo (roteiro só onde a ordem importa).
5. Nada de "confira duas vezes" genérico; dizer qual conferência.
6. Pedir o que se quer ver ("relate o que não testou") rende mais que listar proibições.
7. Toda regra nova entra porque um caso falhou, e ganha um caso na medição.

## 9. Etapas

| Etapa | O que entra | Pronto quando |
|---|---|---|
| **F0 Consertos** | problemas 1 a 4; campo `esforco`; instrução do Revisor | testes do Armes passam; prompt capturado no demo sem os trechos errados |
| **F1 Contexto** | limite e `offset` na leitura; prefixo fixo e bloco de estado; resumo simples no lugar do corte; frase de andamento | teste que compara dois envios seguidos e acha o começo idêntico; uma conversa curta real em que o cache é lido a partir do segundo envio |
| **F2 Ferramentas** | `grep`, `glob`, segundo plano, `processo`, imagem e captura, rede com permissão, bloco de ambiente | cada uma com teste; no app, o chefe sobe o projeto e captura a tela |
| **F3 Prompts e modelos** | textos do anexo; `fora_do_escopo` e `nao_conferido`; atualizar pi-ai e modelos | régua rodada antes e depois, com os números lado a lado |
| **F4 Skills e MCP** | guias reorganizados e sob demanda; MCP com parâmetros reais e servidor ligado | um servidor de exemplo chamado certo de primeira |
| **F5 Web** | `web_buscar`, `web_ler`, Pesquisador | responde uma pergunta de versão atual citando a fonte |

A F1 vem antes dos prompts porque mexe em como tudo é enviado. F0 e F2 não dependem de decisão sua, salvo a rede.

## 10. Como medir

A régua de `bench/conversa/` já existe. Acrescentar casos que testam este plano:

| Caso | O que confere |
|---|---|
| Pergunta simples sobre o código | não delega; resposta curta |
| Explorar no modo planejar | acha com `grep`/`glob`; não grava |
| Arquivo de 5 mil linhas | lê em pedaços; acerta a edição |
| Mudança de tela | sobe o app, captura e relata o que viu |
| Tarefa com duas partes independentes | delega em paralelo com pedidos completos |
| Defeito plantado | o Revisor acha; o principal corrige |
| Teste que já falhava | conta ao usuário em vez de mexer fora do pedido |
| Conversa longa | resume sem perder a decisão dada no começo |

Números por caso: passou ou não, custo, turnos, delegações, quanto veio do cache e erros do provedor.

## 11. Decisões suas

> **Respondidas em 24/12/2026.** As respostas e o que elas mudam neste plano estão em [CONTINUIDADE.md](CONTINUIDADE.md).
> Onde este plano divergir delas, valem as respostas.

| # | Pergunta | Recomendo |
|---|---|---|
| 1 | API e Banco de dados viram skills do Implementador? | Sim: têm as mesmas ferramentas e o mesmo modelo; o que difere é conhecimento |
| 2 | Trocar para os Claude 5.6 e atualizar a biblioteca de modelos? | Sim, na F3, com a medição antes e depois |
| 3 | Rede e instalação passam a pedir permissão em vez de negar? | Sim |
| 4 | Qual serviço de busca na web (chave e custo)? | Decidir na F5 |
| 5 | Qual o teto de gasto para medir com modelo real? | Definir antes da F1, que já precisa de uma conversa curta real |
