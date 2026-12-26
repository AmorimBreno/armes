# Plano da versão simples do Armes

- **Estado:** E0 a E5 implementadas e testadas em modo demo (21/12/2026). E6 tem a régua pronta e só rodou no demo; falta a rodada com modelos reais. E7 feita em 26/12/2026, com o ok do dono, antes da medição. Detalhes na seção 10.
- **Data:** 20/12/2026. Base: branch `main`, commit `381e5d9`, mais os consertos dos defeitos críticos e altos que ainda não foram commitados (ver [REVISAO-IMPLEMENTACAO-FLUXO.md](REVISAO-IMPLEMENTACAO-FLUXO.md)).
- **Relação com o plano anterior:** este plano troca o centro do [PLANO-FLUXO-DESENVOLVIMENTO.md](PLANO-FLUXO-DESENVOLVIMENTO.md). Aquele organiza o trabalho em bancadas com fases, cartões e passagens. Este organiza tudo em volta de um agente principal que trabalha e delega. As regras de qualidade daquele plano continuam valendo. A máquina de fases fica congelada.
- **Insumos:**
  - a gravação de todos os prompts de um projeto demo, em [estudos/prompts-capturados-2026-12-21.md](estudos/prompts-capturados-2026-12-21.md);
  - o artigo "Multi-agent systems: architectures, frameworks, and real-world applications" (Mastra, 05/08/2026, <https://mastra.ai/articles/multi-agent-systems>), lido em 20/12/2026. O artigo é de quem vende um framework de agentes e não traz medição comparando um agente com vários. Por isso entrou como experiência de quem já fez, não como prova. O que veio dele está marcado com **(artigo)**.
- **Esforço:** **P** até 1 dia, **M** de 2 a 4 dias, **G** de 1 a 3 semanas, contados em dias úteis de uma pessoa.
- **Inferência** marca o que veio de leitura e não foi conferido rodando.
- **[MEDIR]** marca o que só vira padrão se a medição da E6 mostrar ganho.

---

## 1. Por que mudar

1. **O chefe não trabalha, só encaminha.** Para trocar um texto, o pedido passou pelo chefe, por um bloco `bancada` ou por um "TAREFA:", depois por um planejador, por um cartão de aprovação e por um implementador. O chefe não pode ler um arquivo nem rodar um teste. Responder "onde está o botão de cancelar?" já exige uma bancada.
2. **A orquestração pesa mais que o agente.** `src/projects/` tem cerca de 21,7 mil linhas; só `manager.ts` tem 6,3 mil. O agente em si (`src/agent/`: loop, ferramentas e permissões) tem cerca de 2,4 mil.
3. **Mais encanamento, mais vazamento.** A gravação achou a Front-end desenhando sem receber o plano do Produto. A passagem compara o id do contrato (`produto-spec`) com o id da bancada (`produto`) e nunca acerta. Nenhum teste viu isso, porque cada peça funcionava sozinha.
4. **Fases fixas não combinam com pedidos reais.** Um ajuste pequeno e um produto novo passam pelo mesmo trilho. O usuário aprova fases que não pediu.
5. **O Claude Code já mostrou o que funciona.** Ele usa um agente com todas as ferramentas, uma lista de tarefas visível, skills carregadas quando servem e subagentes com contexto limpo, chamados pelo próprio agente. Copiar esse desenho é mais seguro do que inventar outro.

## 2. Princípios

1. **O agente principal faz o trabalho.** No caso comum ele lê, edita, roda e responde sozinho, sem delegar.
2. **Delegar é uma ferramenta, não uma etapa.** O principal decide quando chamar um especialista, pelo método escrito no prompt dele (seção 3.5). Nenhum código obriga uma ordem.
3. **Código só para o que não pode falhar:** permissões, áreas de gravação, segredos, desfazer, custo, verificação antes de parar e as conferências dos níveis de verificação. Todo o resto vira instrução ou skill.
4. **Um especialista é um arquivo.** Ele tem nome, quando usar, modelo, ferramentas, skills, MCPs, áreas de gravação e instrução. Criar um novo não exige código.
5. **Poucos agentes, e toda passagem conferida e registrada (artigo).** Cada passagem entre agentes é um ponto de falha. O número de especialistas fica no mínimo que as tarefas pedem. Toda delegação tem pedido e resposta em formato fixo, conferidos pelo código, e fica registrada desde o primeiro dia.
6. **O Armes se diferencia onde o Claude Code não alcança:**
   - vários fornecedores, com um modelo escolhido por especialista;
   - custo visível por agente e por conversa;
   - um verificador de outro fabricante;
   - um app visual para quem não usa terminal;
   - o modo demo, que testa tudo sem gastar.

## 3. Desenho-alvo

### 3.1 O chat

- **Uma conversa** fica presa a uma pasta. O "projeto" passa a ser a pasta com as conversas dela, o `AGENTS.md` e os ajustes.
- **A tela** mostra:
  - as mensagens;
  - a lista de tarefas do agente enquanto ele trabalha;
  - as ferramentas usadas, em linhas recolhíveis;
  - os cartões de pergunta e de permissão;
  - uma linha por especialista ativo, com estado e custo;
  - a árvore de cada mensagem: o principal e os especialistas que ele chamou (seção 3.10).
- **O histórico longo** é podado e resumido quando o contexto encher. Hoje o loop só poda resultados velhos de ferramentas (`pruneKeep`). Um resumo automático da conversa ainda não existe no app (inferência, por busca no código).

### 3.2 O agente principal

**Ferramentas:**

| Ferramenta | Origem |
|---|---|
| `read_file`, `write_file`, `edit_file`, `list_dir`, `bash` | já existem (`src/agent/profile.ts`, `tools.ts`) |
| `perguntar` (2 a 4 opções e uma recomendação, vira cartão) | existe em `fases.ts` (`validarPergunta`); sai da bancada e vai para o principal |
| `tarefas` (lista visível na tela) | nova; P |
| `usar_skill` (carrega o corpo de uma skill pelo índice) | o carregador existe (`src/workbench/loader.ts`); a ferramenta é nova; P |
| ferramentas dos MCPs aprovados | o cliente existe (`src/tecnicas/mcp.ts`) |
| `delegar` | nova (seção 3.4) |

**O texto de sistema** fica curto e estável, para aproveitar o cache. Ele tem:
- o papel do agente;
- as regras de trabalho, como ler antes de editar e verificar antes de dizer que terminou;
- o método de delegar (3.5);
- a lista de especialistas, só com nome e "quando usar";
- o índice das skills, só com nome e uma linha cada;
- o `<ambiente>` e o `<memoria_projeto>`, que já são montados hoje.

**Os modos de permissão** são os que já existem em `permissions.ts`: padrão, aceitar edições, plano (só leitura) e autônomo.

**O modelo** é o nível médio por padrão. O usuário pode trocar.

### 3.3 Especialistas

Cada especialista é um arquivo `agentes/<id>.md`, embutido no Armes ou na pasta do usuário, com cabeçalho e instrução:

```markdown
---
nome: Revisor de código
quando_usar: depois de uma mudança grande, para olhos novos acharem defeitos; não para mudanças de uma linha
modelo: medio            # leve | medio | pesado | <fornecedor/modelo>
modelo_reserva: openai/o3  # usado quando o modelo principal falha (regra 9 da seção 3.4)
conversa_direta: false   # true = pode assumir a conversa com o usuário (seção 3.9)
ferramentas: [read_file, list_dir, bash]
escrita: []              # caminhos permitidos; vazio = só lê
skills: [08-code-review-anti-slop]
mcp: []
teto_usd: 0.30
max_turnos: 20
---
Você revisa uma mudança que outro agente fez... Responda no formato:
DEFEITOS: ...
```

**Uma equipe fixa e pequena (artigo).** O artigo aconselha começar com equipes de papéis fixos e só depois aceitar agentes montados na hora, se a variedade de tarefas pedir. Por isso, na primeira versão o principal não cria especialistas: só usa os que existem em arquivo. Os especialistas entram em duas levas, tiradas do que as bancadas já têm:

| Especialista | Leva | Nível | Escreve? | Vem de |
|---|---|---|---|---|
| Explorador | E2 | leve | não | novo: lê muito e devolve um resumo curto |
| Implementador | E2 | médio ou leve | áreas da tarefa | implementadores das bancadas |
| Revisor de código | E2 | médio | não | `tecnicas/revisor-codigo` |
| Produto | E5 | médio | `plano/**` | bancada Produto (perguntas com opções, critérios AC-001); conversa direta (seção 3.9) |
| Designer | E5 | pesado | `plano/**`, `artefatos/**` | bancada Front-end (guia contra "AI slop") |
| Verificador de design | E5 | outro fabricante | não | verificador da Front-end (formato VEREDITO/NOTAS/CORRIGIR/SLOP) |

As demais bancadas foram migradas na E5: API, Banco de dados, Hardware (Esquemático e Placa) e Firmware são especialistas; Publicação é uma skill. Um especialista novo só entra quando houver uma fronteira clara de trabalho que o justifique.

### 3.4 A ferramenta `delegar`

**Entrada:**

```json
{
  "agente": "revisor-codigo",
  "tarefa": "Revise a mudança do botão de cancelar consulta.",
  "contexto": "O pedido do usuário foi ... Decidimos que ...",
  "arquivos": ["src/consultas/cancelar.ts", "test/cancelar.test.ts"],
  "pronto_quando": "lista de defeitos com arquivo e linha, ou 'nenhum defeito'"
}
```

`tarefa` e `pronto_quando` são obrigatórios. Sem eles, o código recusa a chamada e devolve ao principal o que faltou.

**Saída (artigo).** O artigo chama de um dos problemas mais difíceis fazer o agente avisar direito que terminou ou falhou. Por isso o especialista encerra com a ferramenta `entregar`, de campos fixos, e não com um texto livre:

```json
{
  "estado": "ok | parcial | falhou",
  "resumo": "o que foi feito ou achado, em poucas linhas",
  "evidencias": [{ "comando": "npm test -- cancelar", "resultado": "passou: 4 de 4" }],
  "pendente": ["o que ficou por fazer e por quê"],
  "perguntas": ["o que só o usuário pode decidir"]
}
```

O código junta a isso os arquivos que o especialista mudou, o custo, os turnos e se ele parou no teto. Nunca volta o histórico inteiro.

**Conferência na passagem:**
- `ok` sem nenhuma evidência, num especialista que grava, volta ao especialista uma vez com o pedido de mostrar a prova.
- Uma evidência que não bate com os comandos que ele de fato rodou é descartada. As evidências são comparadas com o registro de ferramentas, não aceitas pela palavra do agente.
- Encerrar sem chamar `entregar` vale como `falhou`.

**Regras, todas em código:**
1. O especialista começa com contexto limpo: instrução, `<ambiente>`, memória do projeto e o pedido. Não vê a conversa.
2. **Só um nível de profundidade:** o especialista não recebe `delegar`.
3. Grava só nas áreas declaradas no arquivo dele. O resto é recusado, como já acontece hoje com as bancadas.
4. Tem teto próprio de custo e de turnos. Quando chega no teto, devolve o que tem, marcado.
5. **Paralelo:** várias chamadas `delegar` no mesmo turno rodam ao mesmo tempo, desde que no máximo uma delas escreva, ou que as áreas de gravação não se cruzem. Se houver conflito, rodam uma depois da outra. Hoje o loop executa as ferramentas de um turno em fila (inferência, por leitura de `loop.ts`), então isso é mudança no loop.
6. Cada execução ganha um snapshot git, para desfazer só o que aquele especialista fez (`git-snapshot.ts`).
7. A tela mostra cada especialista ativo numa linha. O usuário pode abrir a linha para ver as ferramentas usadas e parar só aquele especialista.
8. **Perguntas ao usuário:** um especialista comum devolve as perguntas no campo `perguntas` de `entregar`, e o principal decide se pergunta. Só o especialista com `conversa_direta: true` fala com o usuário (seção 3.9).
9. **Reserva e disjuntor (artigo).** Todos os agentes dependem dos mesmos provedores: quando um degrada, todos sofrem.
   - Se o modelo do especialista falha depois das repetições normais do loop, o turno passa para o `modelo_reserva`.
   - Se o mesmo especialista falha duas vezes na mesma conversa, o código deixa de oferecê-lo ao principal até o fim da conversa e avisa o usuário.
   - Hoje as chamadas de texto já têm cadeia de provedores de reserva (`src/providers/chain.ts`), mas o turno de agente não troca de provedor (inferência, por leitura de `src/providers/pi.ts`).
10. **Tetos de voltas (artigo).** O artigo cita laços sem fim quando os agentes divergem. O código limita, por mensagem do usuário:
    - o número de delegações;
    - quantas vezes a mesma tarefa vai ao mesmo especialista (duas);
    - o custo somado dos especialistas.

    Ao bater um teto, o principal recebe o aviso e tem de responder ao usuário com o que tem.
11. **Registro:** toda delegação entra no registro da seção 3.10.

### 3.5 O método de delegar (vai no prompt do principal)

Texto-base, a ser ajustado com medição:

> **Faça você mesmo** quando a tarefa cabe em poucos arquivos que você já conhece, ou quando explicar a outro agente daria mais trabalho que fazer.
>
> **Delegue** quando:
> - precisa ler muito para chegar a uma conclusão curta (Explorador);
> - a tarefa tem partes que não dependem uma da outra (um especialista por parte, em paralelo);
> - o trabalho pede um especialista com guias próprios (Produto, Designer);
> - você quer olhos novos sobre o que fez (Revisor, Verificador de design).
>
> **Ao delegar**, escreva um pedido que se sustente sozinho: objetivo, o que já foi decidido, arquivos e o que conta como pronto. O especialista não vê esta conversa.
>
> **Depois**, leia o que voltou: estado, evidências, pendências e perguntas. Confira o resultado (rode os testes, abra os arquivos) e só então diga ao usuário que terminou. Um especialista que diz "feito" não é prova.
>
> **Se voltou `falhou` ou `parcial`**, não mande o mesmo pedido de novo. Mude o pedido, faça você mesmo ou explique ao usuário o que travou.
>
> **Nunca** delegue uma pergunta que só o usuário responde, nem uma mudança de uma linha.

### 3.6 Qualidade, em ganchos de código

O que hoje está espalhado por fases e portões vira ganchos que valem para o principal e para todos os especialistas:

| Quando | O que roda | Origem |
|---|---|---|
| antes de cada ferramenta | permissões, áreas de gravação, caminhos protegidos | `permissions.ts` |
| depois de cada gravação | segredos, `.only`, `catch {}` vazio, apagar teste | `src/core/loop/seguranca.ts`, `slop.ts`, `integridade.ts` |
| quando o agente quer parar | verificar antes de parar: o último teste depois da última edição precisa ter passado | `verifyBeforeStop` e `verifyResult` em `loop.ts` |
| no fim de uma mudança, conforme o nível | Econômica: só os itens acima. Equilibrada: mais os testes do projeto. Forte: mais o Revisor de código, e o Verificador de design se houver tela. | níveis decididos em 16/12/2026 |

**Revisão em conselho no nível Forte [MEDIR] (artigo).** O artigo chama de "council" vários agentes resolvendo o mesmo problema sem ver um ao outro, com as respostas comparadas no fim. Ele é bom para revisão, porque o erro de um não domina, mas custa várias vezes mais. No Armes seria:
- dois Revisores de fabricantes diferentes revisando a mesma mudança, em paralelo;
- o principal juntando o que os dois acharam e marcando o que só um viu.

A peça é pequena, porque o verificador de outro fabricante já existe. Só vira padrão do nível Forte se a E6 mostrar que o conselho acha mais defeitos reais do que custa a mais.

### 3.7 Desfazer e custo

- **Desfazer:** um snapshot git por turno do principal e por especialista. O botão "desfazer" volta o último. Já existe em `src/workbench/git-snapshot.ts` e `git-projeto.ts`.
- **Custo:** cada mensagem mostra o custo dela e o de cada especialista. A conversa tem um teto, que o usuário pode mudar. O registro de custo existe em `src/tecnicas/custos.ts`.

### 3.8 Um exemplo de ponta a ponta

O usuário escreve: *"Adicione um botão para o paciente cancelar a consulta e avisar a clínica."*

1. O principal lê os arquivos da tela de consultas e o plano do produto. Vê que a mudança toca a tela e a API.
2. Ele lista as tarefas: endpoint de cancelar, botão na tela, aviso à clínica e testes.
3. Ele mesmo faz o endpoint e o teste, porque são dois arquivos.
4. Delega a tela ao Implementador, com o pedido: "botão Cancelar na tela de consulta, chama `POST /consultas/:id/cancelar`, pede confirmação, pronto quando o teste de tela passar".
5. Com os dois prontos, chama o Revisor de código, porque o nível é Forte.
6. Corrige o que o Revisor achou, roda os testes e responde, com o custo de cada agente.

Nenhuma fase, nenhum cartão de aprovação de fase, nenhum roteamento. O usuário só vê um cartão se o agente precisar perguntar algo, ou se uma ferramenta pedir permissão.

### 3.9 Quando o especialista conversa direto com você

O artigo separa dois jeitos de passar trabalho **(artigo)**:
- **supervisor:** o principal fica no controle e recebe o resultado. É o padrão do Armes.
- **handoff:** outro agente assume a conversa por um tempo, como uma triagem que passa o cliente para o financeiro.

A descoberta do Produto é do segundo tipo: são várias perguntas seguidas. Se cada pergunta passasse pelo principal, cada resposta custaria uma chamada a mais e o principal encheria o contexto com a descoberta inteira. Regras:
1. Só especialistas com `conversa_direta: true` podem assumir a conversa. Na primeira versão, só o Produto.
2. O principal passa a conversa com `delegar`, como sempre. Enquanto o especialista conversa, a tela mostra "Produto está conversando com você", e as respostas do usuário vão direto para ele.
3. Cada pergunta segue a regra de hoje: uma por vez, com 2 a 4 opções e uma recomendação (`validarPergunta`).
4. O especialista devolve a conversa ao principal com `entregar`. O resumo, as decisões e o caminho do arquivo gravado (por exemplo `plano/produto.md`) voltam ao principal, que retoma.
5. O usuário pode devolver a conversa ao principal a qualquer momento, com um botão. O especialista então entrega o que tem, como `parcial`.
6. Valem os tetos da regra 10 da seção 3.4, contando cada resposta do usuário como uma volta.

### 3.10 Registro das delegações

O artigo é enfático: não dá para depurar vários agentes olhando cada um separado. É preciso um rastro de ponta a ponta, ligado desde o primeiro dia **(artigo)**. Para cada delegação, o código grava:
- quem pediu e para quem, com a ligação à mensagem do usuário que originou tudo;
- o pedido inteiro e a resposta de `entregar` inteira;
- as ferramentas chamadas, com duração e resultado resumido;
- tokens de entrada e saída, custo e modelo usado (inclusive se foi o de reserva);
- os tetos e conferências que dispararam (evidência recusada, área de gravação recusada, disjuntor).

Na tela, cada mensagem do usuário pode ser aberta como uma árvore: o principal e, embaixo dele, cada especialista, com as ferramentas de cada um. O registro fica no banco SQLite do Armes e alimenta a medição da E6.

Hoje existem registros soltos: os eventos de ferramenta (`src/core/tool-events.ts`) e o registro de permissões (`AuditLog` em `permissions.ts`). Nada liga um agente ao outro.

## 4. O que fica, o que muda, o que congela

| Parte | Destino | Observação |
|---|---|---|
| `src/agent/` (loop, ferramentas, permissões, perfil) | **fica** | é o coração; ganha execução paralela de `delegar` |
| `src/core/llm.ts`, `src/providers/` | **fica** | vários fornecedores e níveis; o turno de agente ganha modelo de reserva (regra 9 da seção 3.4) |
| `src/core/tool-events.ts`, `AuditLog` | **fica, amplia** | vira o registro ligado das delegações (seção 3.10) |
| `src/core/demo.ts`, `agent-driver.ts` | **fica** | o modo demo passa a roteirizar o principal e os especialistas |
| `src/core/loop/` (segurança, slop, integridade, comando) | **fica** | vira os ganchos da seção 3.6 |
| `src/workbench/git-snapshot.ts`, `git-projeto.ts` | **fica** | desfazer e painel Git |
| `src/workbench/loader.ts`, `src/tecnicas/mcp.ts` | **fica** | skills e MCP |
| `src/tecnicas/custos.ts` | **fica** | custo por agente |
| `src/ajustes/` | **fica, enxuga** | sai a configuração por bancada e papel; entra a por especialista |
| `src/core/session.ts` (Commander e workflow) | **congela** | o chat novo nasce num arquivo próprio, reaproveitando peças daqui |
| `src/commander/`, `src/core/graph/`, `workflows/*.yaml` | **congela** | o roteamento e o grafo dão lugar ao principal com `delegar` |
| `src/projects/` (fases, cartões, passagens, portões, chefe roteador, chat global) | **congela** | sai da tela quando o chat novo estiver pronto; apagado só na E7 |
| `bancadas/*/bancada.yaml` | **migra** | vira `agentes/*.md` e skills (E5) |
| `tecnicas/*` | **revisar uma a uma** | cada técnica fica como gancho, vira skill ou sai |
| tela (`design/catalogo/components/app/`) | **reaproveita** | `chat-view`, `chat-elements`, `git-view`, `settings-view`; esconder o painel de projeto e fases |

## 5. Etapas

Cada etapa termina com testes pela porta pública (a API HTTP do núcleo em modo demo) e o `npm test` limpo.

| Etapa | O que entrega | Pronto quando | Esforço |
|---|---|---|---|
| **E0. Base** | commitar os consertos críticos e altos; marcar o commit como "antes da versão simples" | a suíte passa e o commit existe | P |
| **E1. Chat de um agente** | rota nova de conversa; o principal com as ferramentas de arquivo, `bash`, `perguntar`, `tarefas`, `usar_skill` e MCP; permissões; snapshot por turno; custo | no demo, "troque o título da página" edita o arquivo, roda o teste e responde, sem bancada nem roteador | M |
| **E2. Especialistas e `delegar`, em fila** | formato `agentes/*.md`; carregador; a primeira leva (Explorador, Implementador, Revisor); `delegar` com campos obrigatórios; `entregar` com a conferência na passagem; regras 1 a 4, 6, 8, 10 e 11 da seção 3.4; o registro da seção 3.10; o método de delegar no prompt | no demo: o principal delega ao Revisor, recebe a entrega e o custo aparece separado; um `ok` sem evidência volta ao especialista; um especialista que grava fora da área é recusado; a terceira ida da mesma tarefa ao mesmo especialista é barrada; a árvore da mensagem mostra os dois agentes | G |
| **E3. Ganchos, níveis de verificação e reserva** | seção 3.6 ligada ao principal e aos especialistas; regra 9 (modelo de reserva e disjuntor) | um `.only` gravado por um especialista é barrado; no nível Forte o Revisor roda sozinho no fim; com o provedor do especialista derrubado no demo, o turno passa para a reserva; duas falhas seguidas tiram o especialista da conversa | M |
| **E4. Paralelo e painel de agentes** | regra 5 (paralelo com conflito de escrita resolvido em código); regra 7 (uma linha por especialista, com parar) | dois Exploradores rodam juntos; dois especialistas que escrevem na mesma área rodam em fila; parar um não para o outro | M |
| **E5. Migrar as bancadas** | Produto (com conversa direta, seção 3.9), Designer e Verificador de design viram especialistas; a descoberta em perguntas e o guia de design viram skills; as outras bancadas são migradas ou descartadas, uma a uma | a tela nova cobre o que a gravação dos prompts cobriu, sem fases; o Produto conduz a descoberta direto com o usuário e devolve a conversa ao principal | G |
| **E6. Medir** | os dois níveis da seção 6, no fluxo antigo, no novo e no `claude -p` (o bench em `bench/` já faz a comparação com o Claude Code); o conselho de revisão [MEDIR] | as tabelas da seção 6 preenchidas | M |
| **E7. Remover o antigo** | apagar o que ficou congelado, depois da aprovação do dono | a suíte passa sem `src/projects/`, `src/commander/` e `src/core/graph/` | M |

**Ordem:** de E0 a E7, nesta sequência. Os ganchos (E3) vêm antes do paralelo (E4) porque os ganchos são o que dá segurança para deixar especialistas gravarem.

**Da E1 à E4 o chat novo fica ao lado do antigo,** atrás de uma opção nos ajustes. Nada do fluxo atual é removido antes da E7.

## 6. Como medir

Em dois níveis **(artigo)**: o resultado final e cada agente. Assim, quando uma mudança melhora um agente e piora o todo, dá para ver onde. Tudo sai do registro da seção 3.10.

**Nível 1: o resultado final.** Os mesmos critérios para o fluxo antigo, o novo e o Claude Code:
- **Tarefas certas:** o teste escondido da tarefa passa.
- **Custo** por tarefa, separado por agente.
- **Interrupções:** quantos cartões e perguntas o usuário recebeu.
- **Tamanho do contexto do principal** no fim da tarefa, para saber se delegar está aliviando.
- **Delegações:** quantas, para quem e quantas o principal desfez ou corrigiu.

O fluxo novo só substitui o antigo se acertar pelo menos o mesmo número de tarefas com custo igual ou menor.

**Nível 2: cada agente**, com um conjunto pequeno de casos para cada um, rodado também na suíte, com respostas gravadas:

| Agente | O que medir |
|---|---|
| Principal | se delegou quando devia e fez sozinho quando devia, num conjunto de pedidos com a resposta certa marcada |
| Explorador | se o resumo responde a pergunta feita, sem inventar arquivo ou função |
| Implementador | tarefas certas e entregas com evidência que confere |
| Revisor | quantos defeitos plantados ele acha, e quantos alarmes falsos dá |
| Revisão em conselho [MEDIR] | defeitos achados a mais que um Revisor só, contra o custo a mais |
| Produto | se cada pergunta muda o produto e se o plano gravado tem critérios observáveis |

Cada agente novo só entra no padrão com o seu conjunto de casos.

## 7. Riscos

| Risco | Como tratar |
|---|---|
| Perder o que funcionava na descoberta (uma pergunta por vez, critérios de aceite) | vira skill e especialista Produto na E5; a gravação dos prompts é a referência do que precisa continuar aparecendo |
| O principal delega demais ou de menos | o texto da seção 3.5 é ajustado com os números da E6; contar as delegações |
| Especialistas em paralelo pisam um no outro | regra 5 da seção 3.4, em código, não em prompt |
| Um especialista diz "feito" sem ter feito | `entregar` com evidências conferidas contra o registro de ferramentas (seção 3.4) |
| Principal e especialista entram num laço de pedir e refazer | tetos da regra 10 da seção 3.4 |
| Um provedor cai ou piora e derruba todos os agentes | modelo de reserva e disjuntor (regra 9 da seção 3.4) |
| Um defeito entre agentes passa sem ninguém ver, como a passagem do Produto para a Front-end | registro ligado da seção 3.10 e medição por agente (seção 6) |
| O modelo barato do principal não dá conta de decidir sozinho | o principal fica no nível médio; medir o leve só depois da E6 |
| Dois sistemas convivendo por semanas | a opção nos ajustes; nenhum conserto novo no fluxo antigo, salvo segurança |
| Sem modelo real, o demo não prova a qualidade das decisões | a E6 roda com modelo real, com teto de custo aprovado pelo dono |

## 8. Decisões do dono

1. **Nome do agente principal:** "chefe", "agente" ou outro?
2. **Projeto:** continua existindo na tela, agora como "pasta com conversas", ou o app abre direto numa pasta, como o Claude Code?
3. **Chat global** (o que consulta todos os projetos): fica, ou congela junto com o resto?
4. **Especialistas:** as duas levas da tabela da seção 3.3 estão boas (Explorador, Implementador e Revisor na E2; Produto, Designer e Verificador de design na E5)?
5. **Escrita em paralelo:** dois especialistas que gravam em áreas separadas podem rodar juntos, ou só quem lê roda em paralelo na primeira versão?
6. **Nível de verificação padrão:** Econômica, Equilibrada ou Forte?
7. **E0:** posso commitar os consertos críticos e altos agora, como base?
8. **E6:** qual teto de custo para medir com modelos reais?
9. **Conversa direta:** só o Produto assume a conversa na primeira versão, ou o Designer também (para perguntas de estilo)?

## 9. O que o artigo propõe e ficou de fora de propósito

| Proposta do artigo | Por que ficou de fora |
|---|---|
| Supervisor de supervisores (hierarquia em vários níveis) | o artigo só recomenda para decomposições muito grandes; aqui vale um nível só (regra 2 da seção 3.4) |
| Workflows definidos em código, com passos e ramos fixos | são confiáveis quando a sequência é conhecida, mas foi o que virou a máquina de fases; as partes fixas do Armes ficam nos ganchos da seção 3.6 |
| Agentes que negociam entre si quem pega cada tarefa | o próprio artigo diz que a maioria dos sistemas em produção usa roteamento explícito, por previsibilidade; aqui quem decide é o principal |
| A2A, o protocolo para delegar a agentes de outros sistemas | não há agente externo para chamar agora; o MCP já cobre ferramentas de fora |
| Memória compartilhada entre agentes | o especialista recebe o pedido e a memória do projeto (`AGENTS.md`); uma memória comum a todos repetiria o vazamento entre bancadas que a gravação mostrou |

## 10. Andamento (21/12/2026)

Tudo abaixo foi feito em modo demo, sem chamada paga. Os testes entram pela API HTTP do núcleo.

| Etapa | Estado | Onde está |
|---|---|---|
| E0 | feita: commit `4ccad7e` (local, sem push) | — |
| E1 | feita | `src/conversa/conversa.ts` (principal, `perguntar`, `tarefas`, `usar_skill`, MCP aprovado no projeto, snapshot por mensagem, histórico podado), `src/conversa/projeto.ts` (ligação com o projeto), modo `conversa` no projeto (`POST /api/projects` e `PATCH` com `modo`) |
| E2 | feita | `agentes/*.md` e `src/conversa/especialistas.ts`; `delegar`/`entregar` e a conferência na passagem em `src/conversa/entrega.ts`; registro em árvore em `src/conversa/registro.ts` e `GET /api/projects/:id/delegacoes` |
| E3 | feita | portões do diff (segredo, integridade dos testes, slop duro) no principal e em cada especialista, só na área dele; Equilibrada roda os testes do projeto no fim; Forte chama o Revisor sozinho; conselho com dois revisores de modelos diferentes quando `chefe.conselho` está ligado [MEDIR]; modelo de reserva e disjuntor depois de 2 falhas |
| E4 | feita | `delegar` roda em paralelo (`parallelTools` no laço); quem grava em áreas que se cruzam espera a vez; linha da equipe ao lado do chefe no chat, e um clique num especialista para só ele (`POST /api/projects/:id/agentes/:id/parar`) |
| E5 | feita | Produto (com conversa direta), Designer e Verificador de design são especialistas; os guias das bancadas Produto e Front-end viraram skills em `agentes/skills/`. As outras bancadas foram decididas uma a uma: **API** e **Banco de dados** viraram especialistas; **Esquemático** e **Placa** viraram um só, o **Hardware**; **Firmware** virou especialista; **Publicação** virou a skill `guia-publicacao-lojas`, que o principal carrega quando precisa. Hardware e Firmware só são oferecidos em projeto de hardware (`tipos` no cabeçalho do especialista). Os revisores próprios das bancadas antigas saíram: o Revisor de código e as listas de conferência dos guias cobrem o papel deles. A qualidade com modelo real ainda não foi medida (E6) |
| E6 | régua pronta, só demo | `bench/conversa/` (casos e `medir.ts`), `src/conversa/medicao.ts`; relatório do demo em `bench/conversa/resultados/`. No demo os roteiros não escrevem conteúdo real, então só os casos do principal passam: o número mede a régua, não os modelos. **Falta:** a rodada real (`npx tsx bench/conversa/medir.ts --live --teto <US$>`) e a comparação com o fluxo antigo e o `claude -p` |
| E7 | feita em 26/12/2026 | saíram do app o fluxo de bancadas, o grafo de workflows, as técnicas, o roteador e a interface antiga. O roteador ficou em `bench/commander/`, porque as medições usam. `src/projects/` continua, só com o que o chat usa (projetos, quadro, artefatos, chat global): o critério "a suíte passa sem `src/projects/`" não vale mais |

**Decisões da seção 8 tomadas com o padrão recomendado** (o dono pode trocar qualquer uma):
1. o principal se chama "Chefe" (na tela, "Chefe do projeto <nome>");
2. o projeto continua na tela como "pasta com conversas";
3. o chat global ficou como estava (congelado, não fala com o chat simples);
4. as duas levas de especialistas são as da tabela da seção 3.3;
5. escrita em paralelo só em áreas que não se cruzam (as que se cruzam vão em fila);
6. o nível padrão é Equilibrada;
7. E0 commitada;
8. E6 só no demo, até o dono dar o teto;
9. só o Produto tem conversa direta.

**Como o chat novo convive com o antigo:** a escolha é por projeto, na criação ("Como o chat trabalha": Chat simples, marcado, ou Bancadas). Pela API, sem `modo`, o projeto nasce com bancadas, para não mudar quem já usa a API. `ARMES_MODO_PADRAO=conversa` troca esse padrão. Dá para trocar o modo de um projeto parado com `PATCH { modo }`.

**Para conferir a tela sem o app de desktop:** `npx tsx scripts/demo-navegador.ts 5190` e abrir `http://127.0.0.1:5190/`.

**Resolvido depois da primeira rodada:**
- quem pergunta aparece como autor: a pergunta e o pedido de permissão de um especialista saem com o nome e o rosto dele;
- a resposta do principal aparece enquanto é escrita. Se um portão recusa a resposta, ela sai da tela; se o usuário para no meio, o que ele já leu fica, marcado como interrompido;
- a árvore das delegações tem tela: aba "Agentes" do painel da direita (botão "+"), com uma linha por mensagem e, dentro dela, o que o chefe e cada especialista fizeram, entregaram e custaram.
