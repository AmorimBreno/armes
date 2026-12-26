# Plano de implementação dos cinco níveis

> **Implementado em 25/12/2026**, nos commits `d9c2c39..8ca5c64` da `main`: ondas 0 a 6, T7.1 e T7.3. Só em modo demo:
> nada rodou com modelo de verdade ([NAO-CONFERIDO.md](NAO-CONFERIDO.md)). Commits que ligaram cada nível: `9c3a6fc`
> (Baixo e Médio), `36ec31b` (Alto), `c9984dc` (Extra), `ae1387e` e `92647b2` (Máximo e ultracode). O texto abaixo é o
> plano como foi escrito. As rotas de hoje estão em [API.md](API.md).
>
> **Onde o código ficou diferente e muda o comportamento:**
> - T4.1 e T6.1 foram feitas em duas partes cada.
> - `contrato`, `propor_plano` e `lista_de_itens` estão na lista do Chefe em todos os níveis; fora do nível respondem que
>   não é preciso.
> - Prova do contrato que falha duas vezes igual abre o cartão de limite, e o trabalho espera.
> - Quem sobe para o Extra com a pasta já mudada é cobrado do contrato uma vez, no fim.
> - `contrato` e `delegar` a quem grava, na mesma resposta: o `delegar` é recusado e o Chefe repete.
> - O ok para rodar as provas do contrato vale só naquele trabalho, sem "Sempre".
> - Antes do contrato, `seguranca` e os revisores chamados pelo Chefe só rodam comando de leitura. Um revisor chamado por
>   `delegar` não substitui a revisão do app.
> - No Máximo, o Chefe pode gravar arquivo que o plano esqueceu, e o recibo diz "fora do plano".
> - No Máximo, encerrar com o plano pela metade deixa o trabalho parado, com Continuar.
> - Só no Máximo há releitura a cada correção, e um grave em aberto para o trabalho.
> - Ao reabrir o app, a mensagem que estava na fila não roda sozinha: a pessoa é avisada e manda de novo.

Escrito em 24/12/2026. É a especificação que os programadores seguem, vários ao mesmo tempo e sem falar entre si.
O **porquê** está em [CONTINUIDADE.md](CONTINUIDADE.md) (decisões do dono, vencem tudo), [PLANO-NIVEIS.md](PLANO-NIVEIS.md),
[PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md) e [PLANO-ESPECIALISTAS.md](PLANO-ESPECIALISTAS.md). Os textos
de prompt e de ferramenta estão em [PLANO-AMBIENTE-AGENTICO-PROMPTS.md](PLANO-AMBIENTE-AGENTICO-PROMPTS.md) (aqui: "o
anexo"). Este documento diz **o quê, onde e em que ordem**. Se ele divergir de um plano, vale este.

O código de partida é o de `d9c2c39`; as skills de terceiros já entraram (`3536cda`) e só falta o app saber abri-las.
Cobre as etapas A a G, os especialistas e guias, skills externas, MCP, web e análise de imagem. **A etapa H (cópia
isolada e junção) fica fora.** A E7 (apagar o fluxo antigo) também: `src/projects` continua inteiro.

## 0. Antes de começar

### 0.1 O que já está decidido

| Assunto | Decisão |
|---|---|
| Chefe | `google/gemini-4-carbon`, esforço `high`, nos cinco níveis |
| Especialistas | pesado = Opus 5.5, médio = Sonnet 5.5, leve = DeepSeek V4.1 Flash; esforço no arquivo de cada um |
| Modelos | nada de Claude 5.6 e nada de atualizar o pi-ai (1.7.0 já conhece o Gemini 4 Carbon) |
| Dinheiro | sem teto em dólar por tarefa, mensagem ou especialista; limite mensal de US$ 30, ajustável, somando tudo |
| Teto por projeto | continua, só para quem o definiu em Configurações |
| Paralelo | escrita ao mesmo tempo é permitida em áreas que não se cruzam |
| Descrições de ferramenta do chat | arquivo próprio da conversa; `src/agent/profile.ts` (v17) **não muda** |
| Fluxo antigo | continua funcionando e os testes dele continuam passando |
| Chamada paga | nenhuma, em nenhuma tarefa deste plano |

| | Baixo | Médio | Alto | Extra | Máximo |
|---|---|---|---|---|---|
| Delegações por trabalho | 0 | 2 | 5 | 10 | 24 |
| Ao mesmo tempo | 1 | 2 | 3 | 4 | 5 |
| Turnos do Chefe | 30 | 60 | 60 | 80 | 120 |
| Tempo ativo (min) | 10 | 20 | 40 | 60 | 120 |
| Correções automáticas | 1 | 2 | 2 | 2 | 2 |
| Quem o Chefe chama sozinho | ninguém | quem lê | + constrói, revisa | + planeja | todos |
| Contrato e uso real | | | | sim | sim |
| Cartão de plano, crítico, dois revisores, conferente | | | | | sim |

São valores de partida. Ficam numa tabela só (`src/conversa/niveis.ts`), para trocar depois de medir.

### 0.2 Regras para quem programa

1. **Mude só os arquivos da sua tarefa.** Tarefas da mesma onda têm listas que não se cruzam. A exceção são as que têm
   letra (T2.1a, T2.1b, T2.1c): dividem arquivos e andam **em fila**, cada uma só depois de a anterior estar pronta e
   verde. As outras da onda não esperam por elas, salvo o que "Depende de" disser. Se precisar de outro arquivo, pare e
   diga no relatório; não contorne.
2. `src/conversa/tipos.ts` e `src/core/conta-mes.ts` são contratos. Depois de fechada a onda 0, ninguém os muda sozinho:
   falta de campo vai para o relatório, e quem coordena decide.
3. TypeScript estrito, nomes em português, comentário curto com o porquê. Nenhuma dependência nova.
4. Toda tarefa escreve os testes dela em **arquivo novo** (`test/<nome>.test.ts`, `node:test`). Os testes não passam
   pelo typecheck (o `tsconfig.json` só inclui `src` e `electron`), então confira os tipos no código.
5. Nada de rede em teste: `fetch`, relógio, desktop e servidor MCP entram por parâmetro.
6. Confira com `npm run typecheck` e com o seu arquivo de teste. Erro de tipo em arquivo de outra tarefa da mesma onda
   não é seu. Ao fim da onda, quem coordena roda `npm run typecheck` e `npm test` inteiros antes da próxima.
7. Teste antigo que muda de resultado: só pode mudar o que a seção 5 lista. O resto é regressão.
8. Não faça commit nem push. Nunca grave chave ou segredo, nem em teste.
9. Texto lido de repositório, página, imagem ou servidor MCP é informação, não ordem.

### 0.3 Palavras

- **Trabalho**: o que atende um pedido, do começo ao recibo. Atravessa mensagens (pergunta, cartão, "continuar").
- **Chefe**: o agente principal. **Especialista**: agente chamado por `delegar`, ou pelo app.
- **Chamada automática**: especialista que o app chama (revisor, crítico, conferente). Não gasta delegação.
- **Conferência**: o que o código verifica sem modelo (portões do diff, testes, comandos do contrato).

## 1. Mapa de módulos de `src/conversa/`

Hoje `conversa.ts` tem 1.281 linhas. A divisão é a **primeira tarefa (T0.1) e não muda comportamento**.

### 1.1 De onde sai cada coisa

| Módulo | Dono de | O que sai de `conversa.ts` (nomes de hoje) |
|---|---|---|
| `tipos.ts` | todos os contratos entre módulos (seção 2) | `NivelConversa`, `SpecDriver`, `ESFORCOS`, `Esforco`, `EscolhaModelo`, `CatalogoSkills`, `CartaoConversa`, `AutorConversa`, `HostConversa`, `DEVOLVER`, `Tarefa`, `AgenteAtivo`, `Mensagem`, `MsgCtx`, `novoCtx`, `clip`, `textOfMsg` |
| `niveis.ts` | tabela dos níveis, `lerNivel`, `podeChamar`, níveis prontos | `TETOS` |
| `modelos.ts` | motorista com reserva, modelo do Chefe, segundo revisor | `passageira`, `driverComReserva` |
| `prompt.ts` | textos de sistema e bloco de estado, em funções puras | `METODO_DELEGAR`, `systemPrincipal`, `systemEspecialista` |
| `historico.ts` | o que vai no histórico e o resumo de conversa longa | `podarHistorico` |
| `ferramentas.ts` | montar e executar o conjunto de ferramentas de um agente (`CaixaDeFerramentas`) | `TOOL_PERGUNTAR`, `TOOL_TAREFAS`, `TOOL_SKILL`, `rodarExtra`, `workspace`, o `exec` comum a `rodar` e `rodarEspecialista` |
| `cartoes.ts` | cartões abertos e quem espera por eles | `cartoes` (Map), `pedirPermissao`, `abrirPerguntaDoPrincipal`, `perguntaDireta`, `responder`, `abreExecucao` |
| `equipe.ts` | agentes ativos, tarefas, falhas e desligados | `ativos`, `tarefas`, `falhas`, `desligados`, `emitirEquipe`, `atualizarTarefas`, `contarFalha` |
| `eventos.ts` | texto ao vivo e linhas de ferramenta | `textoAoVivo`, `eventoFerramenta`, `resumoFerramenta`, `traduzirParada` |
| `conferencia.ts` | conferências sem modelo e notas do que ficou aberto | `conferir`, `rodarTestes`, `fecharConferencias`, `portoesDoDiff`, `diffNasAreas`, `bashSoLe`, `SEM_FOTO`, `emAberto` |
| `revisao.ts` | revisão por modelo | a parte de `revisarFim` que chama o Revisor |
| `delegacao.ts` | delegar: tetos, vez de escrever, simultâneos, execução | `delegar`, `executarDelegacao`, `rodarEspecialista`, `areasSeCruzam`, `esperarVezDeEscrever`, `liberarEscrita`, `escritores`, `falhaDeEspecialista` |
| `conversa.ts` | fachada: `enviar`, `responder`, `parar`, `rodar`, fila, `serializarSnapshot` | fica com o resto e **reexporta** tudo o que hoje se importa dele |

Ficam como estão na onda 0: `demo.ts`, `entrega.ts`, `especialistas.ts`, `medicao.ts`, `registro.ts`.

### 1.2 Módulos novos

| Módulo | Dono de | Onda |
|---|---|---|
| `trabalho.ts` | trabalho salvo, relógio do tempo ativo, limites do nível | 1 |
| `sinais.ts` | o que o diff diz: arquivos, tela, área sensível, só texto | 1 |
| `recibo.ts` | montar o recibo e o texto dele | 1 |
| `skills.ts` | guias e skills externas, arquivos de apoio | 1 |
| `ferramentas/descricoes.ts` | nome, descrição e parâmetros de todas as ferramentas do chat | 1 |
| `ferramentas/arquivos.ts` | `read_file` com pedaço e imagem, `grep`, `glob` | 1 |
| `ferramentas/processos.ts` | comandos em segundo plano | 1 |
| `ferramentas/desktop.ts` | cliente do app desktop: captura, extração, pixels | 1 |
| `ferramentas/imagem.ts` | medidas de uma imagem a partir dos pixels | 1 |
| `ferramentas/web.ts` | `web_buscar` e `web_ler` | 3 |
| `ferramentas/tela.ts` | `capturar_tela`, `analisar_imagem` e `analisar_site` | 3 |
| `contrato.ts` | contrato e situação de cada item | 3 |
| `mcp.ts` | catálogo, aprovação e ferramentas de MCP do chat | 3 |
| `condutor.ts` | etapas do Máximo e plano | 5 |
| `ultracode.ts` | lista, piloto e ondas de leitura | 5 |

Fora da pasta: `src/core/conta-mes.ts` (contrato do limite mensal), `src/tecnicas/limite-mensal.ts` (a conta),
`src/providers/busca-openrouter.ts` (busca web), `src/projects/conversa-projeto.ts` (o que o `ProjectManager` faz pelo
chat simples) e `src/server/conversa-api.ts` (as rotas dele).

### 1.3 Como os módulos se ligam

`cartoes.ts`, `equipe.ts`, `conferencia.ts`, `revisao.ts` e `delegacao.ts` exportam uma classe pequena cada (`Cartoes`,
`Equipe`, `Conferencia`, `Revisao`, `Delegacao`), com o estado dela. Quem precisa das outras recebe um `Nucleo` no
construtor:

```ts
export interface Nucleo {
  h: HostConversa;
  cartoes: Cartoes;
  equipe: Equipe;
  /** uma foto por vez (era serializarSnapshot) */
  foto<T>(fn: () => Promise<T>): Promise<T>;
  workspace(signal: AbortSignal, quem: { nome: string; papel?: PapelBancada }, o?: OpcoesWorkspace): Workspace;
  caixa: CaixaDeFerramentas;
}
export interface OpcoesWorkspace {
  /** áreas de gravação; ausente = a pasta inteira */
  writePaths?: readonly string[];
  /** comando de rede ou de instalação no bash; ausente = "negar", que é o que a conferência usa */
  rede?: "negar" | "perguntar";
  /** comandos exatos que o usuário já liberou para a conferência: rodam sem cartão */
  liberados?: readonly string[];
}
```

Na T0.1 `writePaths` e `liberados` já valem (`liberados`: o `onAsk` responde sim quando `tool` é `bash` e `args.command` é
igual a um deles). `rede` só passa a valer na T2.2, quando a política tem o campo (T1.4).

`Nucleo` fica em `cartoes.ts`, não em `tipos.ts`, para `tipos.ts` não importar classes. Sentido único das importações:
`tipos` ← `niveis`, `modelos`, `prompt`, `historico`, `eventos` ← `cartoes`, `equipe` ← `ferramentas`, `conferencia` ←
`delegacao` ← `revisao` ← `conversa`. Dentro da pasta ninguém importa de `conversa.ts`: `projeto.ts`, que hoje
importa, passa a usar `tipos.ts`.

Duas classes são a fronteira entre a T2.1 e a T2.2, que andam juntas. A T0.1 as cria com estas assinaturas, e a onda 2 só
muda o que há dentro:

```ts
// ferramentas.ts: uma por conversa
export class CaixaDeFerramentas {
  constructor(h: HostConversa);
  /** `proprias`: as que quem chama executa (perguntar, tarefas, delegar, entregar, contrato…). A caixa acrescenta as demais */
  montar(o: { quem: string; esp?: Especialista; ctx: MsgCtx; ws: Workspace; signal: AbortSignal; modelo: string; proprias: FerramentaDaConversa[] }): Promise<ConjuntoDeFerramentas>;
  processos(): { id: string; comando: string }[];    // [] até a T2.2
  fechar(): Promise<void>;                           // resolve na hora até a T2.2
}
// delegacao.ts: uma por conversa
export class Delegacao {
  constructor(n: Nucleo);
  /** a chamada `delegar` do Chefe, ou uma automática do app */
  executar(args: Record<string, unknown>, ctx: MsgCtx, sig?: AbortSignal, o?: OpcoesDelegacao): Promise<ResultadoDelegacao>;
  /** o Chefe vai gravar em `caminho` (ausente = em qualquer lugar, caso do bash). Livre: ocupa a área até `soltar()` */
  vezDoChefe(caminho?: string): { ok: true; soltar(): void } | { ok: false; quem: string; areas: readonly string[] };
}
```

Na T0.1, `montar` recebe e devolve estas formas com as ferramentas de hoje; `executar` devolve o `ResultadoDelegacao` inteiro
com o que já é medido e `lidos` e `capturas` vazios; `vezDoChefe` responde sempre livre. Quem chama `vezDoChefe` é
`conversa.ts`, em volta da ferramenta do Chefe; quem responde de verdade, a partir da T2.2, é a `Delegacao` (seção 5.2).

## 2. Interfaces que atravessam módulos

Salvo indicação, tudo desta seção vai para `src/conversa/tipos.ts` **já na T0.1**, mesmo o que só será usado depois. Os
campos novos em tipos existentes são **opcionais**: `test/conversa-falhas.test.ts` monta `HostConversa` à mão e tem de
continuar compilando e passando. `tipos.ts` importa de `entrega.ts`, `especialistas.ts` e `core/conta-mes.ts` só com
`import type`. O que está marcado com (T1.6) nasce em outro arquivo e na onda 1.

### 2.1 Níveis

```ts
export const NIVEIS = ["baixo", "medio", "alto", "extra", "maximo"] as const;
export type Nivel = (typeof NIVEIS)[number];
/** nomes antigos, ainda gravados em `projects.verificacao` e usados pelas bancadas */
export type NivelAntigo = "economica" | "equilibrada" | "forte";
export type NivelConversa = Nivel | NivelAntigo;

export const GRUPOS = ["ler", "construir", "revisar", "planejar"] as const;
export type GrupoEspecialista = (typeof GRUPOS)[number];

export interface RegrasDoNivel {
  id: Nivel;
  nome: string;                 // "Médio"
  paraQue: string;              // uma linha, vai para a tela
  quemFaz: string;
  quemConfere: string;
  delegacoes: number;
  simultaneos: number;
  turnos: number;
  minutos: number;              // tempo ativo
  correcoes: number;
  grupos: readonly GrupoEspecialista[];
  /** nenhuma; um revisor; um revisor com dois focos; dois revisores sem ver um ao outro */
  revisao: "nenhuma" | "um" | "dois-focos" | "dois-revisores";
  contrato: boolean;
  usoReal: boolean;
  plano: boolean;
  ultracode: boolean;
}

/** o que a tela recebe em `project.niveis` */
export interface NivelNaTela extends RegrasDoNivel {
  disponivel: boolean;
  /** por que está bloqueado */
  motivo?: string;
}
```

`src/conversa/niveis.ts` exporta:

```ts
export const TABELA_NIVEIS: Record<Nivel, RegrasDoNivel>;        // valores da seção 0.1
export const NIVEIS_PRONTOS: readonly Nivel[];                    // só estes podem ser escolhidos
export const FALTA_NO_NIVEL: Partial<Record<Nivel, string>>;      // motivo do bloqueio
export function lerNivel(v: unknown): Nivel;                      // economica→baixo, equilibrada→medio, forte→alto; ausente ou desconhecido→medio
export function ordemDoNivel(n: Nivel): number;
/** por conta própria do Chefe; quem foi chamado com @ não passa por aqui */
export function podeChamar(n: Nivel, e: Pick<Especialista, "grupo" | "aPartirDe">): boolean;
export function niveisParaTela(): NivelNaTela[];
/** o que não depende do nível */
export const TETOS: {
  mesmaTarefaMesmoEspecialista: 2; falhasParaDesligar: 2; chamadasPorArroba: 2; especialistasPorArroba: 4;
  /** portão do diff (segredo, integridade dos testes): devoluções próprias, fora de `correcoes` */
  devolucoesDePortao: 2;
};
/** o nível seguinte que já pode ser usado; undefined = não há */
export function nivelAcima(n: Nivel): Nivel | undefined;
```

`podeChamar` = o grupo está em `grupos` **e** `ordemDoNivel(n) >= ordemDoNivel(e.aPartirDe)`. Na T0.1 `TETOS` mantém também
os campos de hoje; a T2.1c, que é a última da onda 2 a mexer em `niveis.ts`, remove os que ninguém mais usa.

### 2.2 Modelo, esforço e motorista

`SpecDriver` ganha:

```ts
  /** reserva do limite mensal a que este agente pertence (ContaDoMes) */
  reservaMes?: string;
```

`esforco` já existe em `SpecDriver`, e passa a valer para os especialistas também (hoje `hostDoProjeto` só o repassa para
o Chefe). `Esforco` continua `minimal | low | medium | high`: nenhum nível usa `xhigh` ou `max`.

```ts
export interface ModeloEEsforco { modelo: string; esforco: Esforco }
/** quem o app não soube resolver; a tela pede ao usuário, nunca troca em silêncio */
export interface ModeloFaltando { papel: "chefe" | "segundo-revisor"; motivo: string }
```

### 2.3 Cabeçalho do especialista

Em `src/conversa/especialistas.ts` (T1.6). `Especialista` perde `tetoUsd` e ganha:

```ts
  esforco?: Esforco;                 // `esforco`; ausente = o do nível de modelo na config
  grupo: GrupoEspecialista;          // `grupo`
  aPartirDe: Nivel;                  // `a_partir_de`
  /** guias carregados quando precisa (`usar_skill`); `skills` continua sendo o que vai sempre no prompt */
  guias: string[];                   // `guias`
  /** ferramentas sem as quais ele não é oferecido (ex.: revisor-ui sem captura) */
  exige: FerramentaEspecialista[];   // `exige`
```

```ts
export const FERRAMENTAS_ESPECIALISTA = [
  "read_file", "write_file", "edit_file", "list_dir", "grep", "glob", "bash", "processo",
  "capturar_tela", "analisar_imagem", "analisar_site", "web_buscar", "web_ler", "usar_skill",
] as const;
```

Exemplo completo:

```yaml
---
id: revisor-codigo
nome: Revisor de código
quando_usar: Depois de uma mudança, para achar defeito que os testes não pegam. Não serve para opinar sobre estilo.
grupo: revisar
a_partir_de: alto
modelo: medio
modelo_reserva: pesado
esforco: high
papel: revisor
ferramentas: [read_file, list_dir, grep, glob, bash]
escrita: []
skills: [guia-revisao]
guias: [guia-seguranca]
mcp: []
max_turnos: 25
---
```

Arquivo do usuário sem os campos novos continua valendo. Padrões: grava → `construir`; senão `papel: planejador` →
`planejar`; `revisor` ou `verificador` → `revisar`; senão `ler`. Quem é `planejador` e grava só em `plano/**`,
`artefatos/**` ou `referencias/**` é `planejar`. `a_partir_de` por grupo: ler → `medio`; construir e revisar → `alto`;
planejar → `extra`. `teto_usd` num arquivo antigo é lido e ignorado, sem erro. Valor desconhecido em `grupo`,
`a_partir_de` ou `esforco` recusa o arquivo com o motivo, como já acontece com `ferramentas`.

`mcp` lista os ids dos servidores que ele pode usar: os do catálogo (seção 2.15) e, como hoje, os das técnicas MCP que o
usuário aprovou em Configurações (`h.mcp(ids)`). Id nos dois lugares: vale o do catálogo. O Chefe recebe todas as técnicas de
Configurações, como hoje, e do catálogo só os servidores com `chefe` em `para`.

Os testes antigos montam `Especialista` à mão, sem os campos novos. Quem lê usa `e.guias ?? []`, `e.exige ?? []` e
`grupoPadrao(e)`, exportada por `especialistas.ts`; nunca conta que o campo existe.

### 2.4 Pedido e entrega

Em `src/conversa/entrega.ts` (T1.6). `PedidoDelegacao` ganha `fora_do_escopo?: string` e:

```ts
  /** caminhos em que ele vai gravar neste pedido, dentro das áreas dele; ausente = as áreas inteiras */
  grava_em?: string[];
```

`grava_em` fora de `escrita` é recusada com a lista do que vale. É ela que permite dois Implementadores ao mesmo tempo em
partes diferentes de `src/`. As áreas de uma delegação são **`grava_em ?? escrita`** em todo lugar: política de gravação, vez
de escrever, os dois filtros do diff (`diffNasAreas` no `review` e no fechamento da entrega) e a lista de arquivos entregues.
Assim um especialista nunca é cobrado pelo que outro gravou ao lado.

`Entrega` ganha `nao_conferido: string[]`. `Evidencia` passa a aceitar trecho lido, além de comando:

```ts
export type Evidencia =
  | { comando: string; resultado: string }
  | { arquivo: string; linhas: string; mostra: string };   // "12-30"

/** em tipos.ts, já na T0.1: o que o app viu o agente fazer; é contra isto que a evidência é conferida */
export interface FeitoPeloAgente {
  rodados: ComandoRodado[];
  lidos: { path: string; de: number; ate: number }[];
  capturas: { id: string; url: string; tamanho: string }[];
  /** quantos `rodados` vieram antes da última gravação: esses não provam a mudança */
  rodadosAntesDaUltimaGravacao: number;
}
```

`conferirEvidencias(entrega, feito)` aceita `ComandoRodado[]` (chamada de hoje, usada pelos testes) ou `FeitoPeloAgente`.
Quem **gravou** continua precisando de um comando, rodado **depois** da última gravação; quem só leu pode usar trecho lido. O
`resultado` que vai ao Chefe é o fim da saída real do comando, guardada pelo app, e não o que o especialista digitou.

Delegação por dentro (`tipos.ts`), usada por `revisao.ts`, `condutor.ts` e `ultracode.ts`:

```ts
export interface OpcoesDelegacao {
  /** chamada do app: não gasta delegação nem passa por podeChamar */
  automatico?: boolean;
  /** começa no modelo de reserva (o conselho de hoje) */
  reserva?: boolean;
  /** troca o modelo do arquivo (segundo revisor, reforço) */
  modelo?: ModeloEEsforco;
  /** ferramenta que encerra no lugar de `entregar` (relatar_revisao, decisão do conferente) */
  encerrarCom?: Tool;
  /** reserva do mês já feita para ele (a do revisor, seção 5.6): usa esta em vez de abrir outra */
  reservaMes?: string;
}
export interface ResultadoDelegacao {
  id: string;                    // nó do registro
  agente: string;
  texto: string;                 // o que volta ao Chefe
  estado: EstadoEntrega;
  modelo: string;
  custoUsd: number;
  turnos: number;
  arquivos: string[];
  feito: FeitoPeloAgente;
  /** argumentos crus de `encerrarCom`; quem chamou valida */
  relato?: Record<string, unknown>;
  parou?: "usuario" | "turnos" | "tempo" | "mes";
}
```

`encerrarCom` só existe em chamada do app. Um revisor chamado por `delegar` ou por `@` termina com `entregar`, como os outros, e
os achados vão em `resumo` e `pendente`. O texto de sistema cita sempre a ferramenta que ele recebeu de fato:
`systemEspecialista` recebe o nome dela, e nenhum arquivo de `agentes/` escreve o nome fixo.

### 2.5 Ferramentas de um agente

```ts
/** conjunto montado para um agente. `tools` é a mesma lista que o laço usa: acrescentar nela liga uma ferramenta no meio */
export interface ConjuntoDeFerramentas {
  tools: Tool[];
  /** undefined = o nome não é deste conjunto */
  exec(c: ToolCall, sig?: AbortSignal): Promise<string | ToolOutput | undefined>;
  feito: FeitoPeloAgente;
}
export interface FerramentaDaConversa {
  tool: Tool;
  /** grava, ou pode gravar: marca o trabalho como mudado e a revisão como vencida */
  grava?: boolean;
  run(args: Record<string, unknown>, ctx: CtxFerramenta): Promise<string | ToolOutput>;
}
export interface CtxFerramenta {
  dir: string;
  ws: Workspace;
  signal?: AbortSignal;
  quem: string;
  modo: PermissionMode;
  /** domínios que o usuário escreveu ou que vieram de web_buscar neste trabalho */
  dominios: Set<string>;
  /** o modelo deste agente lê imagem? sem isso, a ferramenta devolve só texto */
  veImagem: boolean;
}
```

`FerramentaDaConversa` é a forma de toda ferramenta nova. `ExtraTool` (`src/core/session.ts`) continua para MCP.

### 2.6 Limite mensal

Em `src/core/conta-mes.ts` (T0.1), porque `src/core/llm.ts` depende dele:

```ts
export interface PrecoPorMilhao { input: number; output: number; cacheRead: number; cacheWrite: number }

export interface UsoDoMes {
  mes: string;            // "2026-12", calendário local
  limiteUsd: number;
  gastoUsd: number;
  reservadoUsd: number;
  restanteUsd: number;    // nunca negativo
  reiniciaEm: string;     // ISO, primeiro instante local do mês seguinte
  aviso80: boolean;       // já passou de 80%
  atingido: boolean;
  simulado: boolean;      // modo demo: conta à parte, nunca se mistura com dinheiro real
}

/** quem chama o provedor registra, e mais ninguém: `Llm`, `Llm.contarNoMes` e a busca web */
export interface GastoDoMes {
  usd: number;
  agente: string;
  modelo: string;
  projeto?: string;
  reserva?: string;
  estimado?: boolean;
  /** modo do `Llm` que fez a chamada; ausente = o modo de agora */
  simulado?: boolean;
}

export type ResultadoReserva = { ok: true; id: string } | { ok: false; motivo: string };

export interface ContaDoMes {
  uso(): UsoDoMes;
  /** motivo para não começar trabalho novo, ou undefined */
  motivoParaNaoComecar(): string | undefined;
  /** síncrona de propósito: dois agentes em paralelo não passam os dois pela mesma folga */
  reservar(o: { usd: number; agente: string; projeto?: string }): ResultadoReserva;
  /** o próximo turno, que deve custar `usd`, ainda cabe? aumenta a retenção se for preciso */
  garantir(id: string, usd: number): boolean;
  registrar(g: GastoDoMes): void;
  soltar(id: string): void;
  /** devolver `true` com `cruzou80` quer dizer "o aviso apareceu para alguém"; só então ele não se repete */
  onMudanca(f: (u: UsoDoMes, o: { cruzou80: boolean; projeto?: string }) => boolean | void): () => void;
  /** o limite mudou em Configurações: recalcula e chama `onMudanca` */
  limiteMudou(): void;
}

export class LimiteMensalError extends Error { readonly codigo = "limite-mensal" }

/** estimativa de um agente: min(maxTurnos, 12) turnos de 20 mil tokens de entrada (80% em cache) e 1.500 de saída */
export function estimarAgente(p: PrecoPorMilhao | undefined, maxTurnos: number): number;
/** estimativa do próximo turno: 1,5 vez o último, no mínimo um turno da fórmula acima */
export function estimarTurno(p: PrecoPorMilhao | undefined, ultimoUsd: number): number;
/** modelo sem preço conhecido: usa o preço do Chefe, para errar para mais */
export const PRECO_PADRAO: PrecoPorMilhao;   // { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }
```

Retido de uma reserva = `max(0, estimativa − já gasto nela)`. `restante = max(0, limite − gasto − retido por todas)`.
Uma reserva é recusada quando `gasto + retido + usd > limite`. O passo de um agente além da estimativa fica limitado a
**um turno**, porque `garantir` roda antes do próximo.

O gasto é registrado **uma vez**, por quem falou com o provedor. O laço e os módulos da conversa só reservam, garantem e
soltam; `h.custo` continua sendo a medição por projeto, não a conta do mês. O modo muda com o app aberto (a chave chega depois
que o núcleo sobe), então ninguém guarda `simulado` num campo fixo: a conta pergunta o modo a cada vez.

### 2.7 Trabalho salvo

```ts
export type EstadoTrabalho =
  | "rodando" | "esperando_resposta" | "esperando_limite" | "esperando_plano" | "parado" | "concluido" | "nao_concluido";
export type EtapaTrabalho =
  | "fazer" | "entender" | "planejar" | "criticar" | "aprovar" | "desenhar" | "construir" | "conferir" | "corrigir" | "entregar";
export type LimiteBatido = "turnos" | "tempo" | "correcoes" | "delegacoes" | "mes";

export interface ContadoresDoTrabalho {
  turnos: number;
  delegacoes: number;
  correcoes: number;
  tempoAtivoMs: number;
  custoUsd: number;
  /** começa em 1; cada "Continuar" num limite soma 1 e multiplica turnos, minutos, delegações e correções do nível */
  cotas: number;
}

/** MsgCtx sem Map nem Set */
export interface ContextoSalvo {
  pedido: string;
  porTarefa: [string, number][];
  devolucoes: [string, number][];
  recusados: string[];
  chamadosComArroba: [string, number][];
  escreveu: boolean;
  revisado: boolean;
  houveRevisao: boolean;
  revisaoParcial?: boolean;
  semRevisao?: string;
  ficouSemRevisao?: boolean;
  /** resultado dos testes antes da primeira gravação; ausente = não deu para saber o que já falhava */
  testesDeAntes?: ResultadoDeTeste[];
  /** domínios que web_ler pode abrir sem perguntar (seção 5.10) */
  dominios: string[];
  /** uma delegação foi recusada por falta de cota */
  faltouDelegacao?: boolean;
  /** avisos que o Chefe ainda não leu */
  avisos: string[];
}

export interface ResultadoDeTeste {
  comando: string;
  situacao: "passou" | "falhou" | "nao-rodou";
  /** nomes ou linhas de falha normalizados e ordenados: compara antes e depois */
  assinatura: string[];
}

export interface TrabalhoSalvo {
  id: string;
  projeto: string;
  versao: 1;
  mensagens: string[];          // ids das mensagens do usuário
  raiz: string;                 // nó do registro da última execução
  nivel: Nivel;
  soNesta: boolean;
  estado: EstadoTrabalho;
  motivo?: string;
  limite?: LimiteBatido;
  /** cartão que espera resposta */
  cartao?: CartaoConversa;
  etapa: EtapaTrabalho;
  foto?: string;                // id do snapshot
  /** sha256 do diff desde a foto, gravado ao parar e ao fim de cada turno que gravou */
  diffHash?: string;
  /** o app fechou com ele rodando: posto por `recuperar`, tirado ao continuar */
  interrompido?: boolean;
  contadores: ContadoresDoTrabalho;
  ctx: ContextoSalvo;
  simplificar?: boolean;
  contrato?: Contrato;
  plano?: PlanoMaximo;
  revisoes: ResultadoRevisao[];
  ultracode?: EstadoUltracode;
  recibo?: Recibo;
  criado: number;
  atualizado: number;
}

export interface RepositorioTrabalhos {
  salvar(t: TrabalhoSalvo): void;
  ler(projeto: string, id: string): TrabalhoSalvo | undefined;
  listar(projeto: string, limite?: number): TrabalhoSalvo[];
  /** ao abrir o app: o que estava `rodando` vira `parado`; devolve os que ainda esperam algo */
  recuperar(projeto: string): TrabalhoSalvo[];
  removerProjeto(projeto: string): void;
}

export const ACOES_TRABALHO = ["continuar", "entregar", "parar", "simplificar", "subir-nivel", "revisar-diff", "mudar-contrato"] as const;
export type AcaoTrabalho = (typeof ACOES_TRABALHO)[number];
```

O que cada ação faz está na seção 5.2.

**Alguém mexeu na pasta?** Ao retomar, o app compara `diffHash` com o diff de agora. Igual: segue com a mesma foto. Diferente
num trabalho que parou direito (pergunta, cartão, limite): foto nova, e o que foi feito antes fica fora da revisão
(`ficouSemRevisao`), como hoje. Diferente ou ausente num trabalho `interrompido`: o hash pode ser de um turno atrás, então vale a
**foto original**, e o recibo avisa que a pasta pode ter mudado com o app fechado.

O contexto em memória (`MsgCtx` de hoje) muda para `tipos.ts`, exportado, e ganha, tudo opcional:

```ts
  trabalho?: TrabalhoSalvo;
  regras?: RegrasDoNivel;                  // do nível fixado no começo
  chamadosComArroba?: Map<string, number>; // id citado pelo usuário → vezes que já foi chamado
  reservaMes?: string;                     // a do Chefe
  reservaRevisao?: string;                 // seção 5.6, item 9
  dominios?: Set<string>;                  // seção 5.10
  faltouDelegacao?: boolean;
  /** o tempo ativo do nível acabou? do `Relogio` do trabalho; vale também para os especialistas */
  tempoEsgotado?(): boolean;
  /** avisos do app para o próximo turno do Chefe (opção `dynamic` do laço) */
  avisos?: string[];
```

Quem escreve em quê: `Delegacao` mexe em `delegacoes`, `porTarefa`, `chamadosComArroba` (só o contador), `faltouDelegacao`,
`escreveu` e `revisado`; `Conferencia` em `conferido`, `pendencias` e `recusados`; `Revisao` em `houveRevisao`, `revisaoParcial` e
`semRevisao`; `conversa.ts` no resto, e só ele salva o trabalho.

### 2.8 Recibo

```ts
export type SituacaoItem =
  | "conferido por comando" | "conferido na tela" | "revisado"
  | "não conferido" | "não revisado" | "não concluído" | "já falhava antes";
export interface ItemRecibo { texto: string; situacao: SituacaoItem; detalhe?: string }
export interface Recibo {
  trabalho: string;
  nivel: Nivel;
  estado: "concluido" | "nao_concluido" | "parado";
  motivo?: string;
  agentes: { agente: string; nome: string; modelo: string; custoUsd: number; turnos: number }[];
  custoUsd: number;
  tempoAtivoMs: number;
  arquivos: number;
  itens: ItemRecibo[];
  simulado?: boolean;
}
```

### 2.9 Revisão

```ts
export type Gravidade = "grave" | "importante" | "menor";
export interface AchadoRevisao {
  id: string;                    // "A1", "B2": dado pelo app, não pelo modelo
  revisor: string;               // id do especialista
  gravidade: Gravidade;
  confianca: "alta" | "media" | "baixa";
  arquivo: string;
  linha?: number;
  problema: string;
  como_reproduzir: string;
  sugestao?: string;
}
export type FocoRevisao = "tudo" | "contrato-e-logica" | "seguranca-e-dados" | "tela" | "correcao";
export interface RespostaAoAchado { id: string; decisao: "aceito" | "recusado"; motivo: string }
export interface DecisaoDoConferente { id: string; vale: boolean; motivo: string }
export interface ResultadoRevisao {
  passada: 1 | 2;
  foco: FocoRevisao;
  revisor: string;
  modelo: string;
  estado: "ok" | "parcial" | "falhou";
  /** por que não valeu, quando falhou */
  motivo?: string;
  achados: AchadoRevisao[];
  /** o que ele disse que não conferiu */
  naoConferido: string[];
  respostas: RespostaAoAchado[];
  conferente: DecisaoDoConferente[];
}
```

### 2.10 Contrato e plano do Máximo

```ts
export type ProvaContrato =
  | { tipo: "comando"; comando: string }
  | { tipo: "tela"; url?: string; passos: string }
  | { tipo: "manual"; como: string };     // ex.: só a placa confirma
export interface ItemContrato {
  id: string;                    // "C1"
  comportamento: string;
  prova: ProvaContrato;
  situacao?: SituacaoItem;
  detalhe?: string;
}
export interface Contrato {
  versao: number;
  itens: ItemContrato[];         // 3 a 10
  fora: string[];
  equipe: { agente: string; motivo: string }[];
}

export interface EspecialistaNoPlano {
  id: string;
  nome: string;
  grupo: GrupoEspecialista;
  serve: boolean;
  tarefa?: string;               // obrigatória quando serve
  motivo: string;                // por que serve, ou por que não
  /** o Chefe não explicou nem na segunda vez: o motivo é do app, e o cartão diz */
  semMotivo?: boolean;
  marcado: boolean;              // começa igual a `serve`; o usuário muda
}
export interface PartePlano {
  id: string;                    // "P1"
  titulo: string;
  autor: string;                 // "chefe" ou id do especialista
  arquivos: string[];            // padrões de gravação
  interface?: string;            // obrigatória quando outra parte depende dela
  teste: string;
  depende: string[];
  marco: number;
}
export interface PlanoMaximo {
  versao: number;
  resumo: string;
  contrato: Contrato;
  marcos: { n: number; titulo: string; funciona: string }[];   // 1 a 3
  partes: PartePlano[];
  /** TODOS os especialistas instalados, na ordem do grupo, cada um com o motivo dado pelo Chefe */
  equipe: EspecialistaNoPlano[];
  estimativa: { usdDe: number; usdAte: number };               // calculada pelo app, não pelo modelo
  critica?: { achados: AchadoRevisao[]; respostas: RespostaAoAchado[]; semCritico?: string };
  aprovacao?: { em: number; marcados: string[]; nota?: string };
}
```

### 2.11 Cartões e mensagens

`CartaoConversa.kind` passa a `"question" | "permission" | "limite" | "plano" | "mcp" | "ultracode"`, e o cartão ganha:

```ts
  limite?: { qual: LimiteBatido; uso: string; subirPara?: Nivel };
  plano?: PlanoMaximo;
  mcp?: CartaoMcp;
  ultracode?: CartaoUltracode;
```

O nome é `limite`, não `parada`: `Ask.kind` já usa `parada` para as bancadas, com outros botões.

`HostConversa.mensagem` ganha, e `ProjectMessage` (`src/projects/store.ts`, payload JSON, sem migração) também:

```ts
  nivel?: Nivel;                 // nas mensagens do usuário: com que nível foi enviada
  soNesta?: boolean;
  trabalho?: string;             // na resposta final: o trabalho a que pertence
  recibo?: Recibo;
  contrato?: Contrato;           // a mensagem que mostra o contrato
  /** `precisaDeSaldo`: a tela mostra o botão desligado enquanto o mês estiver no limite */
  acoes?: { acao: AcaoTrabalho; rotulo: string; precisaDeSaldo?: boolean }[];
```

### 2.12 Capacidades que só existem no desktop

O núcleo não tem navegador. O app desktop entrega estas funções por injeção; sem elas, as ferramentas não aparecem e o
recibo diz **tela não conferida**.

```ts
export interface PassoNaTela { acao: "clicar" | "digitar" | "tecla" | "rolar" | "esperar"; alvo?: string; texto?: string; ms?: number }
export interface PedidoCaptura {
  url: string;                   // http://localhost:porta/... , ou https público
  largura: number; altura: number;
  paginaInteira?: boolean;       // em partes, até MAX_PARTES (captura.cjs)
  /** só em endereço local; até 10 */
  passos?: PassoNaTela[];
}
export interface CapturaFeita {
  url: string;                   // onde parou
  titulo: string;
  alturaTotal: number;
  partes: { n: number; png: string }[];     // base64
  erros: string[];               // erros de console e de carregamento, até 20
  /** passo que não achou o alvo; os seguintes não rodaram */
  passoQueFalhou?: { n: number; motivo: string };
}
export interface ExtracaoSite {
  url: string;
  titulo: string;
  fontes: { familia: string; pesos: string[]; usos: number }[];
  escala: { px: number; alturaLinha: string; peso: string; usos: number }[];
  cores: { cor: string; papel: "texto" | "fundo" | "borda"; usos: number }[];
  espacos: { px: number; usos: number }[];
  raios: { px: string; usos: number }[];
  sombras: { valor: string; usos: number }[];
  variaveis: Record<string, string>;         // variáveis CSS da raiz, até 200
  animacoes: { nome: string; duracao: string; curva: string; alvo: string }[];
  bibliotecas: string[];
  larguraConteudo: number;
}
export interface PixelsImagem {
  larguraOriginal: number; alturaOriginal: number;
  largura: number; altura: number;           // depois de reduzir para no máximo 1.600 px de lado
  rgba: Uint8Array;                          // largura × altura × 4
}
export interface CapacidadesDesktop {
  capturar(p: PedidoCaptura, sig?: AbortSignal): Promise<CapturaFeita>;
  extrairSite(url: string, sig?: AbortSignal): Promise<ExtracaoSite>;
  pixels(i: { mime: string; base64: string }, sig?: AbortSignal): Promise<PixelsImagem>;
}
```

Medidas de imagem, funções puras em `ferramentas/imagem.ts`:

```ts
export interface MedidasImagem {
  largura: number; altura: number;
  paleta: { cor: string; proporcao: number }[];                 // até 12, soma ≤ 1
  contrastes: { a: string; b: string; razao: number }[];        // contrasteWcag entre as 6 maiores cores
  faixas: { eixo: "horizontal" | "vertical"; inicio: number; tamanho: number; cor: string }[];  // faixas lisas, em px do original
  margens: { topo: number; direita: number; base: number; esquerda: number };
}
export function medirImagem(p: PixelsImagem): MedidasImagem;
export function textoDasMedidas(m: MedidasImagem): string;
```

### 2.13 Web

```ts
export interface ResultadoBusca { titulo: string; url: string; trecho: string }
export interface CapacidadesWeb {
  /** ausente sem chave da OpenRouter: web_buscar não aparece */
  buscar?(consulta: string, o: { maximo: number; signal?: AbortSignal }): Promise<{ resultados: ResultadoBusca[]; custoUsd: number }>;
  ler(url: string, sig?: AbortSignal): Promise<{ url: string; titulo: string; texto: string; cortado: boolean }>;
}
```

A chave nunca passa por aqui: `buscar` já vem fechada sobre ela, montada em `server.ts`.

### 2.14 Skills

O índice é **por agente**: `HostConversa.skills` passa a `skills(para?: string): CatalogoSkills`, com o id do especialista ou
`"chefe"` (ausente = tudo, como hoje), e `usar_skill` a `usar_skill(nome, arquivo?)`. `CatalogoSkills` ganha o segundo parâmetro
e um método, os dois opcionais para quem implementa:

```ts
export interface SkillInfo {
  nome: string;
  descricao: string;
  origem: "armes" | "ecc" | "usuario" | "externa";
  /** arquivos de apoio, caminhos relativos à pasta da skill */
  arquivos: string[];
  licenca?: string; autor?: string; commit?: string;
  /** do manifesto: vai junto do texto e vale acima dele */
  aviso?: string;
}
export interface CatalogoSkills {
  indice(): { name: string; description: string }[];
  carregar(nome: string, arquivo?: string): string;
  info?(nome: string): SkillInfo | undefined;
}
```

### 2.15 MCP

```ts
export interface FerramentaMcp { nome: string; descricao: string; esquema?: unknown; soLeitura: boolean }
export interface ServidorMcp {
  id: string; nome: string; descricao: string;
  para: string[];                // ids de especialistas, ou "chefe"; diz o mesmo que o `mcp` de cada especialista
  autor: string; repo: string; licenca: string;
  versao: string;                // fixa; nada de "latest"
  comando: string[];             // [programa, ...args], sem shell
  variaveis: string[];           // NOMES das variáveis que ele precisa; nunca valores
  ferramentas: FerramentaMcp[];  // as esperadas nesta versão, mostradas antes de rodar
}
export type EstadoMcp = "desligado" | "ligando" | "ligado" | "mudou" | "falta-variavel" | "falta-node" | "erro";
export interface SituacaoMcp { servidor: ServidorMcp; estado: EstadoMcp; detalhe?: string; liberadas: string[] }
export interface CartaoMcp {
  servidor: string; nome: string; motivo: string;
  comando: string; origem: string;                    // o que vai rodar, e de quem é
  ferramentas: { nome: string; descricao: string; soLeitura: boolean; nova?: boolean }[];
}
export interface McpDoChat {
  listar(): SituacaoMcp[];
  cartao(id: string, motivo: string): CartaoMcp | { erro: string };
  /** só depois do ok do usuário; liga, confere a lista real e devolve a situação */
  aprovar(id: string, liberadas: string[]): Promise<SituacaoMcp>;
  desligar(id: string): void;
  /** ferramentas `mcp__servidor__ferramenta` dos servidores ligados que servem a `quem` (id do especialista ou "chefe") */
  ferramentas(quem: string): Promise<ExtraTool[]>;
  /** encerra os servidores e espera; a próxima chamada liga de novo, sem perguntar o que já foi aprovado */
  fechar(): Promise<void>;
}
```

### 2.16 Ultracode de leitura

```ts
export interface ItemUltracode { id: string; alvo: string; instrucao: string; estado: "falta" | "feito" | "falhou"; resultado?: string; motivo?: string; custoUsd?: number }
export interface EstadoUltracode {
  criterio: string;              // o que é um item pronto
  itens: ItemUltracode[];        // até 50
  fase: "piloto" | "esperando-ok" | "ondas" | "fim" | "parado";
  aprovados: number;             // quantos agentes o usuário já liberou (25 por ok)
}
export interface CartaoUltracode { total: number; feitos: number; falharam: number; custoPiloto: number; projecaoUsd: number; proximos: number }
```

### 2.17 `HostConversa`, `DepsConversa` e a classe `Conversa`

`HostConversa` ganha, tudo opcional (`DepsConversa`, em `projeto.ts`, ganha os mesmos e os repassa):

```ts
  mes?: ContaDoMes;                                         // ausente = sem limite (testes)
  preco?(modelo: string): PrecoPorMilhao | undefined;
  veImagem?(modelo: string): boolean;                       // ausente = sim
  trabalhos?: RepositorioTrabalhos;                         // ausente = memória
  modeloDoChefe?(): ModeloEEsforco | ModeloFaltando;        // ausente = o nível medium, como hoje
  segundoRevisor?(): { ligado: boolean; modelo?: ModeloEEsforco; falta?: ModeloFaltando };
  desktop?: CapacidadesDesktop;
  web?: CapacidadesWeb;
  mcpChat?: McpDoChat;
  /** pasta com os textos do Chefe (agentes/_chefe) */
  textosDoChefe?: string;
  /** rodar os testes antes da primeira gravação, para saber o que já falhava (seção 5.1, item 4) */
  compararTestes?: boolean;
  /** o usuário já liberou estes comandos de conferência neste projeto? a impressão muda com o comando ou com o script dele */
  conferenciaLiberada?(impressao: string): boolean;
  liberarConferencia?(impressao: string): void;
  /** relógio, para teste */
  agora?(): number;
```

`limiteUsd` passa a opcional: `maxUsd` do laço = `h.limiteUsd?.() ?? Infinity`, menos o que o trabalho já gastou. `hostDoProjeto`
deixa de passá-lo na onda 2. O campo continua porque `test/conversa-falhas.test.ts` o usa, e quem o passa continua parando nele
como hoje, sem cartão.

`HostConversa.custo` ganha `cacheRead?`, `cacheWrite?` e `fonte?: CostSource` (`src/providers/types.ts`; ausente = modo
demo). A T2.1a preenche os do Chefe, a T2.2 os dos especialistas, e a T2.3 lê.

`Conversa` ganha já na T0.1 os métodos abaixo, para a T2.3 compilar contra eles. Na onda 0, `enviar` ignora os
campos novos e `agir` devolve `{ ok: false, motivo: "ainda não existe" }`:

```ts
  enviar(texto, extra: { imagens?; anexos?; escolha?; continua?; nivel?: Nivel; soNesta?: boolean; ultracode?: boolean })
  agir(trabalho: string, acao: AcaoTrabalho, o?: { texto?: string }): { ok: true } | { ok: false; motivo: string };
  trabalho(id: string): TrabalhoSalvo | undefined;
  /** resposta de cartão com dados além da opção escolhida */
  responder(id: string, escolhas: string[], texto: string, dados?: { marcados?: string[] }): boolean;
  /** ao abrir o projeto: recria os cartões dos trabalhos que esperam */
  retomar(): void;
  /** encerra processos em segundo plano e servidores MCP e espera eles saírem, no máximo 5 s; a conversa continua usável */
  fechar(): Promise<void>;
```

Na onda 0, `trabalho` devolve `undefined`, `retomar` não faz nada e `fechar` resolve na hora.

`estado()` ganha `trabalho?: { id; nivel; etapa; estado; custoUsd; turnos; tempoAtivoMs }` e `processos: { id; comando }[]`.

## 3. O que é salvo, onde, e como projeto antigo abre

### 3.1 Banco (`armes.db`)

| O quê | Onde | Quem cria | Sai quando o projeto é excluído? |
|---|---|---|---|
| Nível do projeto | coluna `nivel TEXT` em `projects` | `ProjectStore` (`src/projects/store.ts`): entra na lista de `ALTER TABLE projects ADD COLUMN`, em `insertProject`, em `updateProject` e na leitura da linha | sim |
| Trabalhos | tabela `conversa_trabalhos (id TEXT PRIMARY KEY, projeto TEXT, estado TEXT, dados TEXT, criado INTEGER, atualizado INTEGER)`, índice por `projeto, estado` | `trabalho.ts` | sim, por `removerProjeto` |
| Prefixo do Chefe | coluna `prefixo TEXT` em `conversa_historico` | `RegistroConversa` | sim |
| Nível, esforço, tokens de cache por agente | colunas `nivel TEXT, esforco TEXT, cache_read INTEGER, cache_write INTEGER` em `conversa_nos` | `RegistroConversa` | sim |
| Gasto do mês | tabela `gastos_mes (id INTEGER PRIMARY KEY, ts INTEGER, mes TEXT, projeto TEXT, agente TEXT, modelo TEXT, usd REAL, estimado INTEGER, simulado INTEGER)`, índice por `mes, simulado` | `LimiteMensal` | **não**: o dinheiro já saiu |
| Aviso de 80% | tabela `gastos_avisos (mes TEXT, limite REAL, simulado INTEGER, PRIMARY KEY (mes, limite, simulado))` | `LimiteMensal` | não |
| MCP aprovado | tabela `conversa_mcp (projeto TEXT, servidor TEXT, impressao TEXT, liberadas TEXT, aprovado_em INTEGER, PRIMARY KEY (projeto, servidor))` | `mcp.ts` | sim |
| Comandos de conferência liberados | coluna `comandos_aprovados_hash` de `projects`, que já existe e ninguém usa | `ProjectStore` | sim |
| Processos vivos | tabela `conversa_processos (pid INTEGER, inicio TEXT, projeto TEXT, comando TEXT, PRIMARY KEY (pid, inicio))`; a linha sai quando o processo termina | `ferramentas/processos.ts` | sim |

Coluna nova em tabela existente: ler `PRAGMA table_info` antes do `ALTER`, como `AuditLog` faz. As tabelas usam a conexão
de `ProjectStore.conexao`, como `RegistroConversa`. Recibo, contrato e nível de cada mensagem vão no payload JSON de
`ProjectMessage`: não pedem migração.

### 3.2 Arquivos

| O quê | Onde |
|---|---|
| Limite mensal e modelos escolhidos | `config.json` (`src/ajustes/config.ts`): `limites.mensalUsd` e `modelos.conversa = { chefe?: ModeloEEsforco, segundoRevisor?: { ligado: boolean } & Partial<ModeloEEsforco> }` |
| Modelo padrão do Chefe e do segundo revisor | `armes.config.yaml`, em `providers.openrouter.conversa` (só o perfil OpenRouter tem) |
| Preços | `src/providers/pricing.yaml` |
| Textos do Chefe | `agentes/_chefe/*.md` (`carregarEspecialistas` só lê `*.md` da raiz de `agentes/`, então a subpasta não vira especialista) |
| Guias | `agentes/skills/<nome>.md` |
| Skills de fora | já estão em `agentes/skills-externas/` (12 repositórios, 40 entradas): `manifesto.json` e um `ARQUIVOS.sha256` por pasta |
| Catálogo de MCP | `agentes/mcp/catalogo.yaml`; do usuário, `<pasta de agentes do usuário>/mcp/catalogo.yaml`, que sobrepõe por id |
| Resultado longo do ultracode e capturas do agente | `.scratch/` do projeto (já fora do git) |

`desktop/scripts/stage-core.mjs` já copia `agentes/` inteira: as pastas novas vão no instalador sem mudança.

### 3.3 Só em memória

Reservas do mês, semáforo e servidores MCP ligados. Nenhum agente sobrevive ao fechamento do app, então nenhuma reserva pode
ficar presa. Processo em segundo plano pode sobreviver a uma queda do núcleo: por isso o pid e a hora de início dele vão para
o banco, e a abertura seguinte encerra os que ainda existirem **com a mesma hora de início** (pid sozinho é reaproveitado pelo
sistema).

### 3.4 Quando os processos e os servidores MCP são encerrados

| Momento | O que o app faz |
|---|---|
| Fechar o app | `core.cjs` fecha o stdin do núcleo e espera até 5 s; o núcleo roda `close()` (que espera o `fechar()` de cada conversa, até 3 s) e sai. Passou do prazo: o app derruba o núcleo |
| Núcleo sai sem passar por `close()` | `process.on("exit")` encerra as árvores de processo de forma síncrona. Nem isso rodou (queda, término forçado): a próxima abertura limpa pela tabela |
| Excluir o projeto | espera `fechar()` **antes** de renomear a pasta: no Windows, processo com a pasta aberta impede a troca de nome |
| Restaurar uma foto | espera `fechar()` antes de reescrever a pasta |
| Arquivar | chama `fechar()` sem esperar: a pasta não muda de lugar |
| Parar | encerra os agentes; os processos continuam (o usuário pode estar olhando o servidor) e a tela os lista |

### 3.5 Projeto antigo

- Sem `nivel`: vale `lerNivel(row.verificacao)`. Sem os dois: **Médio**. Nada é gravado até o usuário escolher.
- Depois de escolher, `nivel` vence no chat simples. `verificacao` continua sendo das bancadas.
- `PATCH /verificacao` num projeto em modo `conversa` grava os dois campos, para a API antiga não ficar sem efeito.
- Histórico sem `prefixo`: o prefixo é montado e salvo na primeira mensagem. O cache se perde uma vez.
- Nós antigos em `conversa_nos` têm as colunas novas vazias; a tela mostra "sem registro", nunca zero.
- Trabalho com `versao` maior que a conhecida (app rebaixado): não abre, vira `parado` com o motivo, e não é apagado.
- Cartão de pergunta aberto antes desta versão, sem trabalho salvo: continua como hoje (`decidirConversa` fecha o cartão
  e manda a resposta como mensagem nova).
- Mês em que a versão nova estreia: `LimiteMensal` começa com o que `metricas_execucoes` já tem desde o dia 1 local, em até duas
  linhas: "antes do limite mensal" (`fonte_custo` igual a `provider`, `table` ou `catalog`) e "antes do limite mensal, origem não
  registrada" (sem `fonte_custo`: o chat simples não gravava o campo). A segunda conta como dinheiro real, porque não há como
  saber, e errar para mais protege o bolso; a tela mostra as duas separadas. `fonte_custo = 'demo'` fica de fora. O chat global
  anterior não está nessa tabela, e o texto da tela diz isso.
- `limites.mensalUsd` ausente = 30. `null` em `PUT /api/settings/models` volta a 30: o limite não se desliga.
- Arquivo de especialista do usuário com `verificador-design` ou `teto_usd` continua valendo.

## 4. Rotas, eventos e tela

### 4.1 Rotas

Todas em `src/server/conversa-api.ts`, no padrão de `gitApi` (recebe `{ method, p, url, res, projects, body, json }` e
devolve `boolean`), chamadas de `projectApi` antes do casamento de `/api/projects/:id`.

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /api/projects` (existe) | ganha `nivel?`, só o nome novo | como hoje. 400 nível desconhecido; 409 `nivel-bloqueado` |
| `PATCH /api/projects/:id/nivel` | `{ nivel }` | o projeto. 400 nível desconhecido; 409 `nivel-bloqueado`; vale da próxima mensagem |
| `POST /api/projects/:id/messages` (existe em `server.ts`) | ganha `nivel?`, `soNesta?`, `ultracode?`. `modelo` e `esforco` continuam aceitos | como hoje. 409 `limite-mensal`, `sem-modelo` ou `nivel-bloqueado` |
| `POST /api/projects/:id/decision` (existe) | ganha `marcados?: string[]` (cartão de plano e de MCP) | como hoje |
| `POST /api/projects/:id/trabalhos/:tid/acao` | `{ acao, texto? }` | `{ ok: true }`. 404 trabalho; 409 ação que não cabe no estado, com o motivo |
| `GET /api/projects/:id/trabalhos/:tid` | | `TrabalhoSalvo` sem `ctx` |
| `GET /api/projects/:id/mcp` | | `{ servidores: SituacaoMcp[] }` |
| `POST /api/projects/:id/mcp/:servidor` | `{ acao: "pedir" \| "desligar" }` | `pedir` abre o cartão de aprovação no chat; nunca liga direto |
| `GET /api/usage/mes` | | `UsoDoMes` |
| `PUT /api/settings/models` (existe) | `limites.mensalUsd` e `conversa` | como hoje |

`GET /api/projects/:id/delegacoes` e `POST /api/projects/:id/agentes/:aid/parar` mudam de arquivo, não de forma.

`nivel` sem `soNesta` numa mensagem **grava** o nível no projeto. Com `soNesta: true` vale só para aquele trabalho.
`ProjectError` ganha um terceiro parâmetro opcional `codigo`, e a resposta de erro passa a `{ error, codigo? }`.

Botão num trabalho em `esperando_limite`: `acao` confere o saldo **na hora do clique** e responde 409 `limite-mensal` se ainda não
couber.

A primeira `view` de um projeto em modo `conversa`, a cada abertura do app, chama `recuperar` do repositório. Só se houver
trabalho esperando algo ela cria a `Conversa` e chama `retomar()`; sem nada pendente, continua sem criar a conversa.

`GET /api/projects/:id` (`view`) ganha `nivel`, `niveis: NivelNaTela[]`, `usoMes`, `especialistas: { id, nome, papel,
grupo, aPartirDe, quandoUsar, disponivel, motivo? }[]` e `podeCapturar: boolean`. `/api/versao` ganha `"niveis"` em
`recursos`.

### 4.2 Eventos (SSE)

A tela antiga ignora tipo desconhecido, então tudo é aditivo.

| Evento | Quando | Dados |
|---|---|---|
| `equipe` (existe) | como hoje | ganha `trabalho?` (o mesmo de `estado()`) e `processos?` |
| `trabalho` | muda etapa, estado, limite ou contrato | `{ id, nivel, etapa, estado, custoUsd, turnos, tempoAtivoMs, contrato? }` |
| `uso-mes` | a cada gasto, no máximo um por segundo, e quando o limite muda em Configurações | `UsoDoMes`; vai para todos os projetos com alguém ouvindo e para o chat global |
| `mcp` | muda a situação de um servidor | `{ servidores: SituacaoMcp[] }` |
| `message` (existe) | recibo, contrato e cartões novos | campos novos de `ProjectMessage` e `Ask` |

### 4.3 Tela (`design/catalogo/components/app/`)

JS puro com scripts globais: cada arquivo novo entra em `app.html`, senão `desktop/scripts/stage-renderer.mjs` não o leva
para o instalador.

| Arquivo | O quê |
|---|---|
| `nivel-menu.js` (novo) | `NivelMenu.create({ niveis, valor, onChange, onAjustar }) → { el, value(), paint(p), close, destroy }`. Botão "Médio" com cinco paradas; em cada uma, quem faz, quem confere, quantos agentes, turnos e tempo; bloqueado mostra o motivo. Caixas **Só nesta mensagem** (volta sozinha depois de enviar) e **Muitos itens iguais** (ultracode, do Alto para cima). Rodapé **Ajustar**, que abre Configurações, Modelos |
| `recibo.js` (novo) | `Recibo.html(recibo, acoes)`. Linha curta fechada ("Conferido: 3. Não conferido: 1. US$ 0,42"), detalhe ao abrir, botões de `acoes`. Cada situação tem texto, não só cor |
| `uso-mes.js` (novo) | `UsoMes.html(uso)`: gasto, limite, reservado, quando reinicia. Aviso em 80% e no limite. "Simulado" escrito no modo demo |
| `contrato-card.js` (novo) | itens, prova, o que fica fora, equipe e botão **Mudar** (abre a caixa com "Mudar o contrato: ") |
| `plano-card.js` (novo) | cartão do Máximo: resumo, marcos, partes, crítica, estimativa e **todos** os especialistas, com caixa de marcar e o motivo. Botões **Aprovar**, **Pedir mudança**, **Parar** |
| `mcp-view.js` (novo) | lista de servidores por situação, e o cartão de aprovação com as ferramentas |
| `global-chat.js` | troca `paintModel` e `ModelMenu` por `NivelMenu` nos projetos em modo `conversa`; `askHtml` ganha `limite`, `plano`, `mcp`, `ultracode`; `msgInner` mostra recibo e contrato; `paintCrew` mostra etapa, agentes e gasto, com **Terminar mais simples** e **Parar**; autocompletar de `@especialista` |
| `core-link.js` | `core.send` ganha `nivel`, `soNesta`, `ultracode`; `core.setNivel`, `core.acaoTrabalho`, `core.usoMes`, `core.mcp`, `core.mcpAcao`; eventos `trabalho`, `uso-mes`, `mcp` |
| `settings-view.js` | em Modelos: modelo e esforço do Chefe, segundo revisor (chave e modelo), limite mensal. Na seção Teto de gasto: "Limite do mês (US$)", que vale para tudo; "Por projeto (US$)", só para quem definir; e "Por execução (US$)" vira **"Por execução das bancadas (US$)"**, porque no chat simples ele deixa de valer |
| `app.js` | `renderUsage` mostra o mês; projeto novo nasce com `nivel: "medio"` |
| `agentes-view.js` | `VERBO` com as ferramentas novas; nível, esforço e tokens de cache no nó |
| `chat-view.js` | onde lê `P.verificacao`, usa `P.nivel` nos projetos em modo `conversa` |

`model-menu.js` continua no app: o chat global e o fluxo antigo ainda o usam, e `ModelMenu.nome` serve para mostrar nomes.

**Botões por situação.** O app manda a lista em `acoes` ou no cartão; a tela não decide, só desliga o que tem `precisaDeSaldo`
enquanto `usoMes.atingido`.

| Situação | Botões |
|---|---|
| Turnos, tempo, correções ou delegações no limite (cartão `limite`) | Continuar, Entregar como está, Parar. Com teste ainda quebrado, mesma falha repetida ou delegação recusada, e havendo nível acima pronto: também **Continuar no Médio** (ou no Alto) |
| Limite do mês | nenhum cartão: o recibo diz o que ficou, com link para mudar o limite, e o botão Continuar com `precisaDeSaldo` |
| Baixo ou Médio, diff em área sensível (a partir da onda 4) | Revisar este diff |
| Extra, contrato na tela | Mudar |
| App fechado no meio | Continuar |
| Durante a execução | Terminar mais simples, Parar |

## 5. Como cada nível roda

Esta seção é a regra; as tarefas da seção 6 a constroem.

### 5.1 O caminho de um trabalho, em todos os níveis

1. **Entrada.** `rodar` confere, nesta ordem: teto do projeto (`tetoAtingido`), limite mensal
   (`mes.motivoParaNaoComecar`), modelo do Chefe (`modeloDoChefe`). Falhou uma: diz o motivo e não começa. Depois
   reserva a estimativa do Chefe.
2. **Trabalho.** Mensagem nova cria um; resposta de cartão e botões continuam o que já existe, com foto, contadores e
   nível dele. O nível é fixado quando o trabalho começa: trocar o seletor no meio vale para o próximo.
3. **Foto** da pasta (`h.snapshot`), sempre no começo, antes do laço, como hoje. É ela que diz o que mudou, também por `bash`
   e por especialista.
4. **Testes de antes**, só com `compararTestes` e com comando detectado: rodam uma vez no trabalho, logo antes da primeira
   ferramenta que vai gravar (gravação de arquivo, `bash` que `bashSoLe` não reconhece como leitura, ou `delegar` para quem
   grava), com no máximo 120 s por comando. A ferramenta espera; se várias chegarem juntas, todas esperam a mesma rodada. Conforme a política de permissão do comando:
   - **liberado** (modo `autonomous`): roda;
   - **negado** (modo `plan`, comando de rede): não roda e não pergunta;
   - **perguntar** (modos `default` e `acceptEdits`, porque `npm` e `npx` perguntam): se `conferenciaLiberada(impressao)`, roda.
     Senão abre **um** cartão `permission`, com os comandos exatos: "Para conferir o trabalho, posso rodar estes comandos do
     projeto?", opções **Sempre neste projeto**, **Só desta vez**, **Não**. "Sempre" chama `liberarConferencia`. "Não", ou
     cinco minutos sem resposta, põe os comandos em `ctx.recusados`: não se pergunta de novo neste trabalho.
   A impressão é o sha256 dos comandos e do texto dos scripts que eles chamam no `package.json` (com `pre` e `post`). Se o
   agente mudar o script, a liberação cai e o app pergunta de novo. A mesma resposta vale para a conferência do fim, que
   passa os comandos em `liberados`. Sem resultado de antes, o trabalho segue, e uma falha no fim sai no recibo com "não sei
   se já falhava antes".
5. **Laço** do Chefe (`runAgentLoop`): `maxUsd` = `limiteUsd` do anfitrião ou infinito; `maxTurns` = turnos × cotas;
   `verifyBeforeStop: 0`, porque quem garante os testes é a conferência, e o lembrete do laço gastaria turno pedindo para
   consertar o que já falhava antes. O gancho `check`, antes de **cada** turno, para por tempo (`ctx.tempoEsgotado`) e por mês
   (`mes.garantir` com `estimarTurno` do último). Fica no `check`, e não no `onTurn`, para não perder as ferramentas de um
   turno já pago nem deixar passar mais um quando a conferência devolve o trabalho. Os motivos são constantes de
   `trabalho.ts` (`PAROU_TEMPO`, `PAROU_MES`), nunca texto procurado por expressão regular.
6. **Ao tentar encerrar** (`review`): portões do diff, testes, e o que o nível pedir.
   - Teste ou prova que falha volta ao Chefe até `correcoes` vezes no trabalho, somando os tipos. A **mesma falha duas vezes**
     (assinatura igual) encerra antes. Falha que já existia antes não volta: vai para o recibo.
   - Portão (segredo, integridade dos testes, código de enchimento) tem as devoluções dele, `TETOS.devolucoesDePortao`, em
     qualquer nível. Não gasta `correcoes` nem segue a regra da mesma falha: segredo repetido precisa voltar.
7. **Depois do laço**, por qualquer motivo de parada: `fecharConferencias`. Conferência roda sempre que o diff mudou.
8. **Recibo**, salvo no trabalho e na mensagem final. O app não trava o encerramento: diz **não concluído**, **não
   conferido** ou **não revisado**. Segredo no diff nunca sai como concluído.

A conferência (itens 4, 6 e 7) usa a política do modo com `rede` ausente, isto é, **negar**: um `npm publish` escondido no
comando de teste não abre cartão nem roda. Só o `bash` dos agentes recebe `rede: "perguntar"`.

### 5.2 Limites

| Limite | O que acontece |
|---|---|
| Turnos do Chefe, tempo ativo | para o laço, confere o que há, estado `esperando_resposta`, cartão `limite` |
| Correções | não volta mais ao Chefe; recibo `nao_concluido` e cartão `limite` |
| Delegações | `delegar` devolve recusa e marca `faltouDelegacao`; o Chefe segue sozinho. No fim, com o recibo, abre o cartão `limite`. No Baixo a cota zero é regra do nível, e recusa por grupo ou por nível também: nenhuma das duas conta como limite |
| Simultâneos | a chamada espera a vez, em ordem de chegada |
| Mês | nada novo começa; quem está rodando para antes do próximo turno; conferências sem modelo rodam; revisão vira "não revisado: limite do mês"; estado `esperando_limite` |
| Teto do projeto (só quem definiu) | igual ao do mês, conferido nos mesmos lugares: entrada, cada `delegar` e cada chamada automática do app |

Um cartão `limite` por parada. Se dois limites bateram, o texto cita os dois e `limite` guarda o primeiro nesta ordem: tempo,
turnos, correções, delegações.

**O que cada ação faz** (botão da mensagem, opção do cartão ou `Conversa.agir`, pelo mesmo caminho):

| Ação | Quando cabe | Efeito |
|---|---|---|
| `continuar` | cartão `limite`, `esperando_limite` com saldo, `parado` | segue o mesmo trabalho, com foto, contexto e gasto. Num cartão `limite`, soma uma cota de **tudo** (turnos, tempo, delegações, correções); nos outros casos, a cota é a mesma |
| `subir-nivel` | cartão `limite`, com `nivelAcima` | como `continuar`, no nível seguinte: `nivel` muda no trabalho, contadores e cotas recomeçam, custo e foto ficam. O projeto não muda de nível. O Chefe recebe o diff, a falha e o que já foi tentado |
| `entregar` | cartão `limite` | nenhum turno de modelo; recibo com o que ficou, estado `nao_concluido`, ou `concluido` se nada ficou em aberto |
| `parar` | cartão aberto ou rodando | estado `parado` |
| `simplificar` | rodando | seção 5.2.1 |
| `revisar-diff` | Baixo e Médio, terminado, diff em área sensível | uma revisão só (onda 4) |
| `mudar-contrato` | Extra e Máximo | seção 5.7 |

Ação que não cabe no estado devolve `{ ok: false, motivo }`.

**Tempo ativo** conta do começo do laço até o fim, menos o tempo em que há cartão bloqueante aberto (permissão, conversa
direta, MCP). É um relógio só, do trabalho: o Chefe e os especialistas consultam o mesmo `ctx.tempoEsgotado` antes de cada turno
deles. Acabou o tempo: cada especialista para no fim do turno em que está e entrega `parcial`, e o Chefe para em seguida. Com
especialistas em paralelo e um cartão aberto para um deles, o relógio para também para os outros; é aceito, para não medir
agente por agente.

Ordem das conferências de uma chamada `delegar`: pedido completo → especialista ligado → pode ser chamado neste nível (ou
`@`) → mesma tarefa repetida → cota de delegações → teto do projeto. Chamada automática passa só pela segunda e pela última.
Ordem para começar: vez de escrever → vaga no semáforo → reserva do mês. Solta na ordem inversa, sempre em `finally`. Assim
ninguém segura dinheiro parado na fila.

**O Chefe também entra na vez de escrever.** O laço começa as delegações do turno adiantadas e executa o resto enquanto elas
rodam, então `delegar` e `write_file` no mesmo turno podem mirar o mesmo arquivo. Antes de gravar, `conversa.ts` chama
`delegacao.vezDoChefe(caminho)`:

- alguém está naquela área: a ferramenta devolve `erro: <nome> está gravando em <áreas>; espere a entrega dele ou grave em outro
  lugar`. **Recusa, não espera**: a delegação só termina depois do turno, e esperar por ela travaria os dois;
- `bash` que não é só leitura mira qualquer lugar: é recusado enquanto alguém estiver gravando;
- livre: ocupa a área até a ferramenta acabar, e um especialista que chegar nesse meio-tempo espera a vez dele.

#### 5.2.1 Terminar mais simples

Botão durante a execução. `trabalho.simplificar` vira verdadeiro, a tela mostra "Vou fechar com o que já está feito: sem novas
delegações, sem novas correções e sem revisão." e o Chefe recebe no próximo turno um aviso `[Armes, simplificar]` com o mesmo
conteúdo. Daí em diante:

- `delegar` recusa; quem já está rodando termina e entrega;
- os testes e as provas por comando rodam, mas a falha não volta ao Chefe: vai para o recibo. Os portões continuam voltando;
- revisão e uso real não rodam: "não revisado" e "não conferido", com o motivo "você pediu para terminar mais simples";
- no Máximo, fecha o marco atual e não abre outro; antes do plano aprovado, equivale a Parar;
- o recibo ganha a linha "Terminado mais simples, a seu pedido". Segredo no diff continua impedindo "concluído".

### 5.3 Quem pode ser chamado

- A ferramenta `delegar` lista **todos** os especialistas instalados, em qualquer nível, e a lista não muda no meio da
  conversa. Isso mantém o começo do pedido igual e o cache vivo. Quem recusa é o código.
- O bloco de estado diz quem o Chefe pode chamar agora.
- `@id` no texto do usuário libera aquele especialista no trabalho, em qualquer nível: até 2 chamadas por nome e 4 nomes,
  sem gastar delegação. `@` só casa no começo ou depois de espaço ou pontuação, e só com id que existe (e-mail e pacote
  `@escopo/nome` não casam). O id precisa vir do texto da **pessoa**, nunca de arquivo ou de entrega.
- Especialista desligado por falhas continua recusado, mesmo com `@`, com o motivo.
- Quem tem ferramenta em `exige` que a instalação não tem aparece como indisponível, com o motivo.

### 5.4 O que o modelo recebe

1. Prefixo, montado uma vez e salvo em `conversa_historico.prefixo`: texto de `agentes/_chefe/prompt.md` com os
   marcadores do anexo (seção 1) preenchidos. Refeito só quando não há histórico, depois de um resumo, ou quando muda a
   impressão (sha256 do texto modelo e dos nomes das ferramentas).
2. Mensagens, só acrescentando. `podarHistorico` deixa de rodar a cada mensagem. Há **uma** exceção, num ponto só: quando um
   trabalho novo começa, as imagens dos trabalhos encerrados viram uma linha de texto com o caminho delas. Custa refazer o
   cache uma vez; deixar custaria reenviar cada imagem em todos os turnos dali em diante.
3. `<estado_do_armes>` no fim da mensagem do usuário, só com o que mudou desde o último: nível e quem pode ser chamado
   (com o texto de `agentes/_chefe/nivel-<id>.md`), modo de permissão, especialista desligado, processos rodando, arquivos
   que o usuário mexeu por fora. O texto gravado na mensagem e no registro é o original, sem o bloco.

A lista de ferramentas do Chefe é a mesma nos cinco níveis, na mesma ordem: `read_file`, `write_file`, `edit_file`, `list_dir`,
`grep`, `glob`, `bash`, `processo`, `capturar_tela`, `analisar_imagem`, `analisar_site`, `web_buscar`, `web_ler`, `perguntar`,
`tarefas`, `usar_skill`, `delegar`, `pedir_mcp`, `contrato`, `responder_revisao`, `propor_plano`. As três últimas, fora de hora,
respondem "erro: neste nível isso não é preciso". `lista_de_itens` só entra com o ultracode ligado. São 21, uma acima do que o
Google recomenda para o Gemini, e o MCP ainda soma: se o Chefe errar de ferramenta é coisa para medir (seção 8.2), não motivo
para tirar dele a análise de imagem, que no Baixo não teria a quem pedir. Ferramenta que ainda não existe (web, tela, MCP e
contrato antes da onda 4, plano antes da 6) ou que a instalação não tem fica fora da lista.

`{DATA}`, `{RAMO}` e `{ARQUIVOS_ALTERADOS}` vão no bloco de estado, não no prefixo. As mensagens do modelo voltam no histórico
**sem alteração**, com os blocos de raciocínio e as assinaturas: o Gemini recusa a chamada quando falta a assinatura.

**Conversa longa:** acima de 150 mil tokens estimados (caracteres ÷ 4, mais 1.500 por imagem), antes da próxima mensagem o Chefe resume com o
texto da seção 10 do anexo, sem ferramentas. O histórico novo é o resumo mais a mensagem. O resumo falhou ou não coube no
mês: usa `podarHistorico`, como hoje.

### 5.5 Baixo e Médio

- **Baixo**: 1 correção. Continua quebrado: `nao_concluido` e o cartão `limite`, com **Continuar no Médio** (`subir-nivel`), que
  retoma o mesmo trabalho na cota do Médio.
- **Médio**: até 2 leitores. Bateu num limite e o Alto já está pronto: o cartão oferece **Continuar no Alto**.
- **Área sensível** (`areaSensivel`, em `sinais.ts`), nos dois: o recibo diz "não revisado: mexe em login", com os motivos. A
  partir da onda 4 vem junto o botão **Revisar este diff**, que roda uma revisão só, quando o usuário pede.
- O app sugere subir de nível só com esses sinais, que o código vê, e nunca sobe sozinho.

### 5.6 Alto

1. Testes primeiro. Só com eles passando (ou sem testes) vem a revisão.
2. O app chama `revisor-codigo` sozinho, sem gastar delegação, quando o diff muda código. Só texto, estilo ou documentação
   fica fora (`soTextoEstiloDocs`), e o recibo diz.
3. Ele começa do zero e recebe: pedido do usuário, diff completo e resultado dos testes. Não recebe o raciocínio do Chefe.
   Diff acima de 60 mil caracteres vai inteiro num arquivo em `.scratch/`, com o índice dos arquivos no pedido.
4. Chamado pelo app, encerra com `relatar_revisao` (schema de `AchadoRevisao` sem `id` e `revisor`). Achado sem `como_reproduzir` ou em
   arquivo que não está no diff nem existe é descartado, e o registro diz quantos.
5. O Chefe recebe `[Armes, revisão]` com os achados e responde cada um com `responder_revisao`. Encerrou sem responder um
   achado grave ou importante: volta uma vez.
6. Segunda passada só se houve achado **grave** aceito; lê só o diff da correção (`foco: "correcao"`).
7. Mudou tela (`tocaTela`) e há captura: `revisor-ui` olha também. Sem captura: "tela não conferida" no recibo.
8. Revisor falhou ou não coube no mês: "não revisado", com o motivo. Nunca conta como revisado.
9. **O dinheiro da revisão é guardado antes.** Logo antes da primeira gravação, do Alto para cima, o app reserva a estimativa da
   revisão do nível (`ctx.reservaRevisao`: um revisor; no Máximo, os dois) além da do Chefe. O revisor usa essa reserva
   (`OpcoesDelegacao.reservaMes`), que é solta no fim do trabalho se sobrar. Não coube: a mensagem "O limite do mês não cobre a
   revisão: este trabalho vai sair sem ela." aparece **antes** de gastar, e o trabalho segue.
10. Modelo de reserva do revisor: nunca mais fraco, nunca de outro fabricante sem a chave ligada.
11. Achado grave que sobrou (não corrigido, ou recusado sem conferente) aparece no recibo como **não concluído**.

### 5.7 Extra

1. Antes da primeira gravação o Chefe registra o `contrato`. Sem ele, ferramenta que grava responde `erro: registre o
   contrato antes de gravar`, inclusive `delegar` para quem grava. Pergunta que não grava nada não precisa de contrato.
2. O contrato aparece no chat e o trabalho **segue sem esperar**. **Mudar** manda um pedido que chega ao Chefe no próximo
   turno (opção `dynamic` do laço) ou, se já acabou, abre um trabalho de correção.
3. No fim: o **app** roda os comandos de prova; `revisor-fluxo` percorre os itens de tela com `capturar_tela` e `passos`; o
   resto fica "não conferido".
4. "Conferido na tela" só vale se o registro mostrar uma captura feita por aquele agente. O código confere.
5. Um revisor com dois focos (contrato e lógica; segurança e dados). Área sensível: `seguranca` olha também.
6. Projeto de hardware: item que só a placa confirma é `manual` e termina "não conferido", com o como.

### 5.8 Máximo

Máquina de etapas em `condutor.ts`, salva em `trabalho.etapa`. Ela **não** é outro laço: é o mesmo do Chefe, com portas.

| Etapa | O que vale | Sai quando |
|---|---|---|
| `entender` | só leitura; até 4 leitores; `produto` pode conversar com o usuário | o Chefe chama `propor_plano` |
| `planejar` | grava só em `plano/**`, `artefatos/**`, `referencias/**` | `propor_plano` passa na validação |
| `criticar` | o app chama `critico-plano`, que não vê a conversa, só pedido e plano. O Chefe responde e manda a versão 2 | versão 2, ou crítico sem achado, ou crítico que falhou (o cartão diz) |
| `aprovar` | cartão `plano`; o laço encerra; estado `esperando_plano`. **Nenhum código é gravado** | Aprovar; Pedir mudança volta a `planejar`; Parar |
| `desenhar` | só se o plano tem especialista de `planejar` marcado com tarefa | todos entregaram |
| `construir` | grava nas áreas das partes; só especialistas **marcados**; partes sem dependência podem ir juntas se os `arquivos` não se cruzam | todas as partes do marco entregues, com o teste de cada uma |
| `conferir` | testes, contrato, uso real e dois revisores (`contrato-e-logica` e `seguranca-e-dados`), de fabricantes diferentes, sem ver um ao outro | relatos prontos |
| `corrigir` | respostas aos achados; grave recusado vai ao `conferente`, que decide; relê só a correção | sem grave aberto, ou sem correções |
| `entregar` | recibo; se há outro marco, volta a `construir` | fim |

- Antes do ok, `bash` só roda comando que `bashSoLe` (`conferencia.ts`) reconhece como leitura; na dúvida, recusa. Antes de
  abrir o cartão, o diff confere: mudou algo fora das pastas de plano, o cartão não abre e o Chefe tem de desfazer. No Extra,
  a porta do contrato usa a mesma regra para o `bash`.
- Validação do plano: 3 a 10 itens de contrato, 1 a 3 marcos, parte com teste, dependência que existe e sem ciclo,
  interface quando outra parte depende, `arquivos` dentro das áreas do autor, e **um motivo para cada especialista
  instalado**, sirva ou não. O erro volta com a lista do que falta, com o nome de quem ficou sem motivo.
- Só se faltar motivo **de novo** o app completa: `serve: false`, "o Chefe não explicou" e `semMotivo`, que o cartão mostra
  com destaque, para não parecer uma escolha pensada.
- O cartão lista **todos**. Quem está indisponível aparece assim e não pode ser marcado.
- A estimativa aparece ao lado do que resta no mês (`mes.uso().restanteUsd`). Maior que o resto: o cartão avisa que o trabalho
  deve parar no meio. Quem decide é o usuário.
- Desmarcar o autor de uma parte passa a parte ao Chefe. Marcar alguém sem tarefa entrega a tarefa "ajude no que couber à
  sua área", para o Chefe detalhar.
- Pergunta simples no Máximo é respondida direto: sem gravar, não há plano.
- Falhou uma parte: 1 correção; depois 1 tentativa com o mesmo pedido no nível `pesado`; depois o Chefe assume.
- Segundo revisor sem modelo configurado: o cartão de plano avisa antes, e o recibo diz "um revisor só".

### 5.9 Ultracode de leitura

Ligado por mensagem, do Alto para cima. O Chefe manda a lista por `lista_de_itens` (até 50). Não virou lista de 4 itens ou
mais: o app recusa e segue o nível. Piloto com 3 itens → cartão com custo e acerto reais e a projeção → ondas de até 4 ao
mesmo tempo, 25 agentes por ok. Três falhas seguidas com o mesmo motivo param tudo. Cada item roda no `explorador` (ou em
outro do grupo `ler`), só leitura; tentativa de gravar é recusada. Item que falha tenta mais uma vez no nível `medio`. O
Chefe recebe a tabela de resultados; acima de 30 mil caracteres, ela vai para `.scratch/`.

### 5.10 Rede, web e MCP

- Comando de rede ou de instalação no `bash` dos agentes do chat **pergunta**, em todos os modos, inclusive `autonomous`. No modo
  `plan` continua negado. `/dev/tcp`, elevar privilégio, ler ou enviar segredo, baixar e mandar direto para um
  interpretador e apagar em massa continuam negados. A conferência do app não pergunta: nega (seção 5.1).
- `web_buscar` não pergunta (o limite mensal já cobre). `web_ler` não pergunta quando o domínio veio do usuário ou de uma
  busca deste trabalho; outro domínio pergunta uma vez. É a defesa contra página que manda abrir um endereço com dados
  dentro.
- MCP: `pedir_mcp(servidor, motivo)` abre o cartão. O app mostra o comando exato, de quem é e as ferramentas do catálogo
  **antes** de executar qualquer coisa. Com o ok, nesta ordem:
  1. compara comando e versão do cartão com os do catálogo de agora. Mudou: nada roda, cartão novo;
  2. liga o servidor e lê a lista **real** de ferramentas, com descrição e esquema;
  3. nomes e descrições iguais aos que o usuário viu: libera as escolhidas. Diferentes: nenhuma é oferecida, estado `mudou`, e
     um segundo cartão mostra a lista real, com o que é novo ou mudou em destaque;
  4. a impressão gravada é sempre a da lista **real** aprovada. Nas próximas vezes o servidor liga sem perguntar enquanto ela
     for a mesma.
- Ferramenta de MCP que não é só leitura pergunta a cada uso, salvo `autonomous`. Mais de 30 ferramentas ligadas: volta à forma
  de uma ferramenta por servidor.
- As técnicas MCP aprovadas em Configurações continuam no chat como hoje, por `h.mcp()`, ao lado do catálogo.

### 5.11 Testes antigos que podem mudar

| Teste | Mudança aceita |
|---|---|
| `test/conversa.test.ts` e `test/conversa-falhas.test.ts` (item 9): os que delegam a quem constrói, revisa ou planeja no nível padrão | o texto passa a citar `@id` (no item 9, `@produto`); as asserções ficam |
| `test/conversa.test.ts`, "especialistas do usuário sobrepõem os do Armes": lista exata de ids | passa a "contém estes ids", sem `verificador-design`, que a T3.7 troca por `revisor-ui` |
| `test/conversa.test.ts`, "nível Forte" | o texto do conselho e o formato do relato; continua exigindo revisor sozinho e dois modelos |
| `test/conversa.test.ts`, evidência do Explorador | trecho lido no lugar de `bash cat` |
| `test/conversa-falhas.test.ts`, itens 6 e "revisão: na Forte" | o texto das notas; na onda 4, o revisor falso passa a encerrar com `relatar_revisao` |
| `test/config-registro.test.ts` | `limites` ganha `mensalUsd` no `deepEqual` |
| `test/verificadores.test.ts` | só se comparar o `core.cjs` com variável nova |

## 6. Tarefas em ondas

Uma onda só começa com a anterior inteira no lugar, `npm run typecheck` e `npm test` verdes. "Arquivos" é a lista
**completa** do que a tarefa pode criar ou mudar. Os testes listados são o mínimo; em cada um, os casos de falha contam
mais que o caminho feliz.

| Onda | O que fica de pé | Etapas de PLANO-NIVEIS |
|---|---|---|
| 0 | código dividido, nada muda na tela | A |
| 1 | peças soltas, testadas sozinhas | A, B, C |
| 2 | **Baixo e Médio** | D |
| 3 | peças de revisão, contrato, web, tela e MCP | E, F |
| 4 | **Alto e Extra**, botão "Revisar este diff", MCP, web | E, F |
| 5 | peças do condutor e do ultracode | G |
| 6 | **Máximo** e ultracode de leitura | G |
| 7 | cenários de ponta a ponta, documentação, instalador | |

### Onda 0

#### T0.1 Dividir `conversa.ts`
- **Objetivo:** seção 1.1, sem mudar comportamento, com os contratos da seção 2 já escritos.
- **Arquivos:** `src/conversa/{conversa,tipos,niveis,modelos,prompt,historico,ferramentas,cartoes,equipe,eventos,conferencia,revisao,delegacao,projeto}.ts`, `src/core/conta-mes.ts`, `test/niveis.test.ts`.
- **Entrega:** os módulos; `conversa.ts` reexporta tudo o que hoje exporta; `DepsConversa` com os campos novos opcionais
  repassados por `hostDoProjeto`; os métodos novos de `Conversa` (seção 2.17) e os de `CaixaDeFerramentas` e `Delegacao`
  (seção 1.3), com o comportamento da onda 0 escrito lá; `TABELA_NIVEIS`, `lerNivel`, `podeChamar`, `nivelAcima` e
  `niveisParaTela` prontos, mas ainda sem uso no laço; `NIVEIS_PRONTOS` vazio. Em `conta-mes.ts`: tipos, `LimiteMensalError`,
  `estimarAgente`, `estimarTurno`, `PRECO_PADRAO`. Nos campos que só a T1.6 cria em `Especialista` (`grupo`, `aPartirDe`),
  `podeChamar` recebe um tipo próprio, `{ grupo: GrupoEspecialista; aPartirDe: Nivel }`.
- **Testes:** `lerNivel` com nome novo, antigo, ausente e lixo; `podeChamar` nas 5 × 4 combinações, mais `a_partir_de`
  acima do grupo; `nivelAcima` com `NIVEIS_PRONTOS` vazio; estimativa com preço ausente. **Nenhum teste existente muda.**
- **Depende de:** nada.

#### T0.2 Tirar o chat simples de `manager.ts` e `server.ts`, e três costuras
- **Objetivo:** as ondas seguintes não disputarem os dois maiores arquivos.
- **Arquivos:** `src/projects/conversa-projeto.ts` (novo), `src/projects/manager.ts`, `src/server/conversa-api.ts` (novo), `src/server/server.ts`, `src/agent/permissions.ts`, `src/workbench/git-snapshot.ts`, `test/costuras.test.ts`.
- **Entrega:** classe `ConversasDoProjeto` com `conversa`, `decidirConversa`, `delegacoes`, `medirEspecialista`,
  `pararAgente`, `medirAgenteConversa`, `escolhaDoChat`, `resumoDaConversa` e o ramo `modo === "conversa"` de `send`,
  recebendo o que precisa do gerenciador por uma interface `PortasConversa`; o `ProjectManager` mantém os métodos públicos
  como repasse. `conversaApi(...)` com as rotas `delegacoes` e `agentes/:aid/parar`. Costuras: `arquivoDeSegredo(p)`
  exportada de `permissions.ts` (usa `SECRET_FILE`, libera `.env.example`, `.env.sample` e `.env.template`);
  `diffSnapshot` com `randomUUID()` no nome do índice temporário, no lugar de `Date.now()`.
- **Testes:** `arquivoDeSegredo` com barra invertida, maiúscula e os exemplos liberados; dois `diffSnapshot` no mesmo
  milissegundo; rota de parar com id que não existe dá 404. Nenhum teste existente muda.
- **Depende de:** nada. `ConversasDoProjeto` importa de `src/conversa/conversa.js`, que mantém os nomes.

#### Fechar a onda 0

É de quem coordena, não é uma tarefa solta: a partir daqui os contratos não mudam mais, e catorze tarefas vão compilar contra
eles. Conferir `src/conversa/tipos.ts` e `src/core/conta-mes.ts` **campo a campo** contra a seção 2, e as assinaturas de
`Nucleo`, `CaixaDeFerramentas`, `Delegacao` e `Conversa` contra as seções 1.3 e 2.17. Faltou ou ficou diferente: acertar o código
antes de abrir a onda 1, com `npm run typecheck` e `npm test` verdes.

### Onda 1: peças soltas

Catorze tarefas, todas ao mesmo tempo. Nenhuma mexe em `conversa.ts`, `manager.ts` ou `server.ts`.

#### T1.1 Modelos, preços e Configurações
- **Objetivo:** Gemini 4 Carbon e o segundo revisor existirem sem troca silenciosa; limite mensal em Configurações.
- **Arquivos:** `src/providers/pricing.yaml`, `src/providers/pi.ts`, `armes.config.yaml`, `src/core/types.ts`, `src/core/config.ts`, `src/ajustes/config.ts`, `src/ajustes/index.ts`, `test/modelos-niveis.test.ts`, `test/config-registro.test.ts`.
- **Entrega:**
  - `pricing.yaml`: linha `openrouter/google/gemini-4-carbon` com 4 / 20 / cacheRead 0,2 / cacheWrite 0,1875 (os três
    primeiros do catálogo público, lido em 24/12; a escrita só o pi-ai informa). Pelo estudo do Gemini, em
    12/01/2027 a escrita de cache passa a 1,25 vez a entrada: anotar em `source` para rever nessa data. Atualizar
    `deepseek/deepseek-v4.1-flash`, que está em 0,0507 / 0,2028 e hoje custa 0,13 / 0,59 / 0,002. Fonte e data em `source`.
  - `providers.openrouter.conversa: { chefe: { model, reasoning: high }, segundo_revisor: { model: openai/o3, reasoning: high } }`,
    com validação em `config.ts` e tipo em `ProviderProfile`.
  - `Ajustes.modeloDoChefe()` e `Ajustes.segundoRevisor()`: escolha do usuário → perfil → `ModeloFaltando`. Modelo fora
    do catálogo também é `ModeloFaltando`.
  - `Ajustes.precoDe(id)` e `Ajustes.veImagem(id)`: a segunda lê `input` do catálogo do pi-ai; modelo desconhecido = não.
  - `limites.mensalUsd`, padrão 30, de 1 a `MAX_USD`; `limites()` sempre o devolve.
  - `PiProvider.turn`: quando o provedor devolve erro, ou o stream cai, o `ProviderError` leva `usage` com os tokens e o custo já
    cobrados, como `generate` já faz. Hoje os dois caminhos (`stopReason === "error"` e o `catch`) perdem o valor, e o gasto some.
  - `PiProvider.model`: id que não está no pi-ai **nem** em `pricing.yaml` lança `ProviderError("unavailable")`; se está só
    na tabela, continua copiando, e o custo vem da tabela. Perfis `ollama` e `openai-compatible` não mudam.
  - Teto de saída de 65.536 só para `google/gemini-4-carbon`: turno que gasta o teto só raciocinando é pago e se perde. Fazer
    na chamada de `tetoDaResposta` em `pi.ts`, passando 65.536 quando o perfil não tem `maxTokens`. A função e `TETO_RESPOSTA`
    (32.000) não mudam: `test/falhas.test.ts` confere as duas.
- **Testes:** o Carbon sai com teto 65.536 e os outros modelos com 32.000; perfil `anthropic` sem `conversa` devolve `ModeloFaltando`, não outro modelo; escolha do usuário fora do
  catálogo; `mensalUsd` 0, negativo, texto e `null`; `config.json` antigo sem o campo; id inventado lança erro; turno que falha
  depois de cobrar leva o uso no erro, em cada um dos dois caminhos, e o que falha antes de cobrar não inventa valor.
- **Depende de:** T0.1.

#### T1.2 Limite mensal e o gancho no `Llm`
- **Objetivo:** todo dólar gasto passa por uma conta só, com reserva.
- **Arquivos:** `src/tecnicas/limite-mensal.ts`, `src/core/llm.ts`, `src/core/falhas.ts`, `test/limite-mensal.test.ts`.
- **Entrega:** `class LimiteMensal implements ContaDoMes`, construtor `(db: string | DatabaseSync, o: { limite(): number;
  simulado(): boolean; agora?(): number; semente?(desde: number): { usd: number; agente: string }[] })`. `simulado` é função
  porque o modo muda com o app aberto; a semente só entra na conta real. Em `Llm`: `LlmOptions.mes?: ContaDoMes`;
  `AgentDriverSpec` e `LlmCall` ganham `projeto?`, e o primeiro também `reservaMes?`; o motorista de `agentDriver` registra cada
  turno com `simulado: this.mode === "demo"`, inclusive o que falhou com custo (`ProviderError.usage`); sem `reservaMes`, reserva
  por turno e lança `LimiteMensalError`. `run` faz o mesmo por chamada, inclusive em `LlmAbortError`. Método público
  `contarNoMes(driver, { agente, projeto?, reservaMes? })`, para embrulhar o `driverDemo` da conversa. Mais ninguém registra. `falhas.ts`: o texto do erro vira tipo `orcamento`, com ação "Aumente o limite
  mensal em Configurações".
- **Testes:** duas reservas em paralelo que só cabem uma; gasto acima da reserva passa a reter do resto; `garantir` recusa e
  o gasto não passa de um turno; 80% avisa uma vez, continua avisado depois de reabrir o banco, e volta a avisar com limite
  maior; ninguém ouvindo em 80%: o aviso sai no próximo gasto; um turno deixa **uma** linha em `gastos_mes`; abrir em demo,
  trocar para real e gastar conta como real, e o contrário também; virada de mês no calendário **local** com relógio injetado, com reserva aberta atravessando a virada; excluir
  projeto não devolve saldo; demo e real não se somam; `soltar` duas vezes; semente aplicada uma vez só; o laço
  (`runAgentLoop`) não repete `LimiteMensalError` como falha de rede.
- **Depende de:** T0.1.

#### T1.3 Ferramentas de arquivo e descrições
- **Objetivo:** ler em pedaços, procurar sem terminal, e um lugar só para o texto das ferramentas do chat.
- **Arquivos:** `src/conversa/ferramentas/descricoes.ts`, `src/conversa/ferramentas/arquivos.ts`, `test/ferramentas-arquivos.test.ts`.
- **Entrega:** `descricoes.ts` com um `Tool` por ferramenta do chat (seções 3 e 4 do anexo; o `delegar` novo inclui `grava_em` e
  `fora_do_escopo`), mais `analisar_imagem`, `analisar_site`, `pedir_mcp`; `usar_skill(nome, arquivo?)`, montada com o índice de
  cada agente; `capturar_tela` com `url`, `tamanho`, `pagina_inteira` e `passos`. `arquivos.ts` com três `FerramentaDaConversa`:
  - `read_file(path, offset?, limit?)`: numerado, até 2.000 linhas ou 50 mil caracteres, com aviso de como pegar o resto.
    Imagem de **qualquer pasta** do projeto volta em `images`, com o tipo dado por `tipoDaImagem` (`src/projects/imagens.ts`) e
    limite de 5 MB. A leitura é da própria ferramenta: `lerImagem`, do mesmo arquivo, só aceita `referencias/` e `capturas/`.
    Binário é recusado com o tamanho.
  - `grep(pattern, path?, glob?, modo?, contexto?)` e `glob(pattern, path?)`: em TypeScript, sem processo; pulam
    `node_modules`, `.git`, `.armes`, `dist`, o que o `.gitignore` da raiz lista em formas simples, arquivo acima de 2 MB e
    binário. Limite de 200 resultados, com o total. Regex inválida volta como erro explicado; tempo máximo 10 s.
  - Os três usam `resolveInside`, `protectedPath` e `arquivoDeSegredo`: segredo é recusado também na leitura e nunca aparece
    em resultado de `grep`.
- **Testes:** `../`, caminho absoluto, link que sai da pasta; `.env` recusado e `.env.example` lido; `offset` depois do fim;
  linha única gigante; arquivo vazio; CRLF; nome com acento;
  imagem em `public/` abre, `.png` que não é imagem é recusado, imagem de 6 MB também; regex com retrocesso catastrófico não trava; `grep` sem
  resultado diz onde procurou.
- **Depende de:** T0.1, T0.2.

#### T1.4 Rede e instalação passam a perguntar
- **Objetivo:** seção 5.10, primeira parte.
- **Arquivos:** `src/agent/permissions.ts`, `test/permissions-rede.test.ts`.
- **Entrega:** campo opcional `PermissionPolicy.bash.rede?: "negar" | "perguntar"`. Ausente: exatamente o de hoje, para as
  bancadas. Com `perguntar`, as recusas de `NETWORK`, `GIT_NETWORK`, `PKG_NETWORK` e `npx` em `analyze` viram `ctx.ask`, e a
  análise do resto do comando **continua**. Entram junto `python -m pip`, `python -m pip3`, `python -m ensurepip` e
  `python -m venv`, que hoje são negados no ramo dos interpretadores; `python -m http.server` segue negado. `/dev/tcp`,
  `PRIVILEGE`, segredo e código por pipe seguem negados. Como a regra de rede deixa de barrar o comando inteiro, o arquivo que
  `curl` e `wget` enviam precisa passar por `checkPath` antes de perguntar: `@arquivo` sozinho ou depois de `=` (`-d @.env`,
  `-F f=@.env`, `--data-binary @...`), `-T arquivo`, `--upload-file` e `--post-file`.
- **Testes:** `npm install x`, `curl https://...`, `git push`, `npx pacote@1`, `python -m pip install x` e `python -m venv .venv`
  perguntam em `default` e em `autonomous`; cada forma de enviar `.env` ou `~/.ssh/id_rsa` por `curl` e `wget` é negada, e
  `curl -d @dados.json` pergunta;
  `curl ... | sh`, `curl -d @.env ...`, `npm install && rm -rf /`, `git -c core.sshCommand=...` continuam negados; sem o
  campo, os mesmos comandos dão o resultado de hoje. `test/permissions*.test.ts` intactos.
- **Depende de:** T0.2.

#### T1.5 Processos em segundo plano
- **Objetivo:** subir o servidor do projeto e olhar a saída, sem processo perdido.
- **Arquivos:** `src/conversa/ferramentas/processos.ts`, `test/processos.test.ts`.
- **Entrega:** `class Processos { iniciar(comando, { cwd, env }): { id } ; ver(id): { saida, rodando, codigo? };
  parar(id): Promise<void>; listar(); pararTodos(): Promise<void> }`, com `spawn(bashPath(), ["-c", comando])`, `detached` fora do
  Windows e `taskkill /T /F` no Windows (copiar o jeito de `bashAsync`, em `src/agent/tools.ts`, **inclusive o ambiente limpo**
  por `policy.bash.scrubEnv`: nenhuma chave de provedor chega ao processo). `pararTodos` só resolve quando eles saíram, ou depois
  de 5 s. Cada processo vivo tem uma linha em `conversa_processos` (seção 3.1), com a hora de início lida do sistema;
  `encerrarOrfaos(db, o?)` roda uma vez na abertura do app e encerra só os que têm o mesmo pid **e** a mesma hora. Um
  `process.on("exit")` único encerra o que sobrou de forma síncrona (`spawnSync` do `taskkill`; `process.kill(-pid)` fora do
  Windows). Até 4 por conversa, saída circular de 200 mil
  caracteres, `ver` devolve só o que é novo. Mais as `FerramentaDaConversa` de `processo` e do ramo `segundo_plano` do
  `bash`, que passam por `ws.autorizar("bash", …, decideBash(…))` antes de iniciar.
- **Testes:** processo que cria filho morre inteiro; `pararTodos` sem sobra; comando que sai na hora mostra código e saída;
  quinto é recusado; comando que a política nega não inicia; id desconhecido; variável com chave falsa no ambiente do núcleo não
  aparece no `env` do processo; processo pai encerrado à força deixa um filho que `encerrarOrfaos` encerra; mesmo pid com outra
  hora de início não é tocado.
- **Depende de:** T0.1.

#### T1.6 Cabeçalho do especialista, pedido e entrega
- **Objetivo:** seções 2.3 e 2.4.
- **Arquivos:** `src/conversa/especialistas.ts`, `src/conversa/entrega.ts`, `src/conversa/demo.ts`, `src/conversa/delegacao.ts`, `test/especialistas-cabecalho.test.ts`.
- **Entrega:** campos novos com os padrões, `grupoPadrao(e)` e `aPartirDePadrao(grupo)`; `teto_usd` ignorado; em `delegacao.ts`, só trocar `esp.tetoUsd` por `Infinity` e
  montar `FeitoPeloAgente`; em `demo.ts`, o roteiro de especialista usa `read_file` e evidência por trecho quando não tem
  `bash`.
- **Testes:** arquivo antigo do usuário, sem campo novo, dá o grupo certo nos quatro casos; `grupo` desconhecido recusa só
  aquele arquivo; `grava_em` fora das áreas dele é recusado, e com `..` também; evidência com linhas que ele não leu é descartada;
  quem gravou não passa só com trecho lido, nem com comando rodado antes da última gravação;
  resultado inventado é trocado pela saída real; os arquivos de `agentes/` de hoje carregam sem erro.
- **Depende de:** T0.1.

#### T1.7 Trabalho salvo e registro
- **Objetivo:** um trabalho sobrevive a mensagem, cartão e fechamento do app.
- **Arquivos:** `src/conversa/trabalho.ts`, `src/conversa/registro.ts`, `test/trabalho.test.ts`.
- **Entrega:** `RepositorioSqlite` e `RepositorioMemoria`; `paraSalvar(ctx)` e `doSalvo(c)` entre `MsgCtx` e
  `ContextoSalvo`; `class Relogio` (tempo ativo, `pausar`/`retomar`, `esgotou(minutos)`, relógio injetado); `PAROU_TEMPO` e
  `PAROU_MES`; `limiteBatido(t, regras)`, na ordem da seção 5.2; `acoesPossiveis(t, { nivelAcima?, areaSensivel? })`, que é a
  tabela de ações da seção 5.2 mais a de botões da 4.3, e nada além delas. Em `RegistroConversa`: colunas da seção 3.1, `uso(...)` com `cacheRead`, `cacheWrite`, `abrir(...)`
  com `nivel`, `esforco`, `prefixo(projeto)` e `salvarPrefixo`.
- **Testes:** ida e volta de `MsgCtx`; `recuperar` transforma `rodando` em `parado` com `interrompido` e devolve os que esperam;
  `acoesPossiveis` em cada estado e em cada limite, com e sem nível acima; delegação recusada no Baixo não é limite; JSON
  corrompido numa linha não impede as outras; `versao` futura; banco antigo sem as colunas; relógio com pausa dentro de
  pausa; `removerProjeto` só apaga o dele.
- **Depende de:** T0.1.

#### T1.8 Skills: guias e as de fora
- **Objetivo:** `usar_skill` abre guia, skill externa e arquivo de apoio, sem mudar o original.
- **Arquivos:** `src/conversa/skills.ts`, `test/skills-conversa.test.ts`.
- **Entrega:** `catalogoDeSkills({ pastas, externas?, para? }): CatalogoSkills`. Com `para`, o índice traz só o que aquele agente
  pode abrir: do especialista, os `guias` do arquivo dele e as externas que o citam em `especialistas`; do Chefe, todos os guias,
  as ECC e as externas com `chefe`. `carregar` aceita qualquer nome que esteja no índice dele e recusa o resto, com o motivo. Guias e ECC continuam por
  `createSkillLoader`. As externas têm leitor próprio, porque `createSkillLoader` passa o texto por `sanitizeEccMarkdown` e o
  `parseFrontmatter` dele só lê descrição de uma linha. O leitor:
  - usa `agentes/skills-externas/manifesto.json` como está (gerado por `scripts/skills-externas.mjs`, que não muda). O nome
    da skill no Armes é o `id`, não o `nome`: há dois `animate`. Descrição = `paraQue`. `especialistas` diz quem a vê no
    índice, inclusive `chefe`;
  - confere o hash do arquivo aberto contra `ARQUIVOS.sha256`, um por vez: são 46 MB, não dá para conferir tudo ao abrir;
  - devolve o texto **inteiro e igual**, com dois avisos antes: `AVISO_TRADUCAO` e o `aviso` do manifesto, que valem acima da
    skill. O primeiro troca os nomes do Claude Code (Read, Write, Edit, MultiEdit, Bash, Grep, Glob, Task, TodoWrite,
    WebSearch, WebFetch, AskUserQuestion) pelos do Armes, diz como abrir os arquivos de apoio e que script de skill é para
    ler, não para executar;
  - trata os três `tipo`: `skill`, `agente` (roteiro, lido como guia) e `biblioteca` (a entrada é uma pasta: sem `arquivo`,
    devolve a lista);
  - arquivo acima de 100 mil caracteres vem em pedaços; imagem é recusada com o caminho.
- **Testes:** um arquivo de apoio abre pelo nome que o índice dá; o explorador não vê nem abre skill de `ui`; o Chefe vê só as dele;
  `conferir()` do script passa no repositório; hash diferente recusa só aquele arquivo, com motivo; arquivo de apoio
  com `../` ou fora da lista é recusado; as duas skills de nome `animate` abrem cada uma a sua; nome igual em duas origens
  (vence usuário, depois Armes, depois externa, e o log diz); o aviso do manifesto vem sempre; pasta sem manifesto não quebra;
  toda entrada tem licença, autor e commit.
- **Depende de:** T0.1.

#### T1.9 Cliente MCP que serve ao chat
- **Objetivo:** corrigir o cliente sem mudar o que as bancadas veem.
- **Arquivos:** `src/tecnicas/mcp.ts`, `test/mcp-cliente.test.ts`, `test/fixtures/mcp-falso.mjs`.
- **Entrega:** em `StdioMcpRunner`: `listarTodas()` (sem filtro, com `nextCursor` e `annotations.readOnlyHint`) e
  `chamarRico(nome, args): Promise<ToolOutput>` com imagens; `chamar` continua igual. Leitura com `StringDecoder` e limite de
  20 MB por mensagem, com erro claro no lugar de descartar em silêncio. `resolverPrograma(comando)`: no Windows, `npx` vira
  `node <pasta do npx.cmd>/node_modules/npm/bin/npx-cli.js`, porque o Node recusa abrir `.cmd` sem shell; sem Node instalado,
  erro `falta-node`. `fecharEEsperar(): Promise<void>`, ao lado do `fechar()` de hoje, só resolve quando a árvore de processos saiu.
- **Testes:** servidor falso em Node com: acento partido entre dois
  blocos, imagem de 3 MB, duas páginas de ferramentas, servidor que morre no meio, que não responde, e que imprime lixo no
  stdout; `resolverPrograma` com PATH injetado.
- **Depende de:** nada.

#### T1.10 Desktop: capturar endereço, extrair site, decodificar imagem
- **Objetivo:** as três funções da seção 2.12.
- **Arquivos:** `desktop/src/captura.cjs`, `src/conversa/ferramentas/desktop.ts`, `test/captura-chat.test.ts`.
- **Entrega:** rotas novas `POST /captura-url`, `/extrair` e `/pixels`, com o mesmo token; `/captura` **não muda**. `iniciar`
  aceita `portaDoNucleo?: () => number | undefined`, lida a **cada** pedido: o núcleo sobe depois da captura e pode trocar de porta
  num reinício. Porta desconhecida: todo endereço local é recusado. Quem passa a função é a T1.14. Em
  `desktop.ts`, `desktopDoAmbiente(env, fetch?): CapacidadesDesktop | undefined` lê `ARMES_CAPTURA_URL` e
  `ARMES_CAPTURA_TOKEN`. Segurança, numa partição de sessão própria por pedido:
  - aceita `http(s)` em `localhost`, `127.0.0.1` e `[::1]`, e `https` público. Recusa outros esquemas e IP privado (resolver
    o nome antes e conferir de novo em cada redirecionamento);
  - a porta do núcleo e a da própria captura são sempre recusadas, na página e em qualquer pedido que ela faça;
  - página pública não alcança endereço local; página local só alcança a própria origem e `https`;
  - `passos` só em endereço local, cada um com script fixo e o alvo passado como dado, nunca colado no código;
  - 30 s por pedido, um de cada vez, janela sempre destruída.
  - `/pixels` decodifica numa janela com `<img>` de `data:` e canvas, o que cobre PNG, JPEG, WebP, GIF e AVIF.
  A regra de endereço fica numa função pura exportada (`enderecoPermitido`), testável sem Electron.
- **Testes:** `enderecoPermitido` com porta do núcleo, porta que muda entre dois pedidos, porta desconhecida, `0.0.0.0`, `169.254.169.254`, `[::ffff:127.0.0.1]`, nome que resolve
  para IP privado, `file:`, redirecionamento; cliente com `fetch` falso para 401, tempo esgotado e resposta cortada; sem
  variáveis no ambiente devolve `undefined`.
- **Depende de:** T0.1.

#### T1.11 Medidas de imagem
- **Objetivo:** a IA receber números em vez de chutar.
- **Arquivos:** `src/conversa/ferramentas/imagem.ts`, `test/medidas-imagem.test.ts`.
- **Entrega:** `medirImagem` e `textoDasMedidas` (seção 2.12). Cores agrupadas por proximidade antes de contar; contraste por
  `contrasteWcag` (`src/projects/auditoria-tela.ts`, que recebe cores: conferir a assinatura); faixas lisas de 8 px ou mais,
  com medidas convertidas para o tamanho original.
- **Testes:** pixels montados à mão: duas cores meio a meio; quadro com margem de 24 px reduzida pela metade continua 24;
  imagem lisa; 1 × 1; transparência; degradê não vira 256 cores; vetor de tamanho errado lança erro claro.
- **Depende de:** T0.1.

#### T1.12 Conversa longa e aviso no meio do laço
- **Objetivo:** seção 5.4: resumo, imagens antigas, e o laço aceitar "nada a dizer neste turno".
- **Arquivos:** `src/conversa/historico.ts`, `src/agent/loop.ts`, `test/historico-longo.test.ts`.
- **Entrega:** `estimarTokens(msgs)` (caracteres ÷ 4, mais 1.500 por imagem); `precisaResumir(msgs, limiteTokens = 150_000)`;
  `resumirHistorico(msgs, { driver, texto, signal })`, um turno sem ferramentas, devolve `{ mensagens, custoUsd }` ou `undefined`;
  `trocarImagensAntigas(msgs)`, que troca cada imagem por uma linha com o caminho, se houver, e devolve a mesma lista quando não
  há nenhuma. `podarHistorico` fica como está. Em `loop.ts`, só o tipo de `dynamic` muda, para `(turn: number) => string |
  undefined`: o corpo já ignora `undefined`, e as bancadas não veem diferença.
- **Testes:** resumo vazio, com chamada de ferramenta, cortado ou com erro devolve `undefined`; o resumo começa com
  `[Resumo` (o `ehLembrete` do demo depende disso); o base64 de uma imagem não conta como texto, mas dez imagens pesam 15 mil;
  trocar imagens não mexe em texto, raciocínio nem assinatura; histórico curto não chama o motorista; `dynamic` que devolve
  `undefined` não cria mensagem, e o texto de um turno só aparece uma vez.
- **Depende de:** T0.1.

#### T1.13 Sinais do diff e recibo
- **Objetivo:** o obrigatório nascer de um sinal que o código vê.
- **Arquivos:** `src/conversa/sinais.ts`, `src/conversa/recibo.ts`, `test/sinais-recibo.test.ts`.
- **Entrega:** `arquivosDoDiff`, `soTextoEstiloDocs`, `tocaTela`, `areaSensivel(patch): string[]` (motivos legíveis: login,
  permissão, dinheiro, migração, segredo, pinos, tensão; aproveita `tocouSeguranca`), `assinaturaDaFalha(comando, saida)`
  (tira tempo, caminho absoluto, endereço de memória e número de linha), `compararTestes(antes, depois)`.
  `montarRecibo(...)` e `textoDoRecibo(r)`.
- **Testes:** arquivo renomeado ou apagado; CSS dentro de `.tsx` conta como código; migração em SQL; a palavra "login" num
  README não é área sensível; mesma falha com tempo diferente tem a mesma assinatura; falha nova junto de uma antiga volta;
  sem resultado de antes, a falha sai com "não sei se já falhava antes"; recibo com segredo nunca é `concluido`.
- **Depende de:** T0.1.

#### T1.14 Fechar o app sem deixar processo
- **Objetivo:** seção 3.4, as duas primeiras linhas da tabela. Hoje o app encerra o núcleo à força e nada do que ele abriu é fechado.
- **Arquivos:** `desktop/src/main.cjs`, `desktop/src/core.cjs`, `desktop/src/core-watchdog.cjs`, `src/server/main.ts`, `test/encerramento.test.ts`.
- **Entrega:**
  - `core-watchdog.cjs`: no fim do stdin, se alguém ouve `armes:encerrar` no `process`, emite e dá 4 s; ninguém ouve ou passou
    do prazo, `process.exit(0)`. Roda uma vez, mesmo com `end` e `close` juntos.
  - `src/server/main.ts`: ouve `armes:encerrar`, `SIGINT` e `SIGTERM`, chama `close()` do servidor com prazo de 3 s e sai.
  - `core.cjs`: `killChild()` vira promessa: fecha o stdin, espera a saída por até 5 s e só então usa `kill()`. `stop()` devolve
    essa promessa, e `restart()` a espera antes de subir na mesma porta. `matarJa()`, síncrono, para o `process.on("exit")`.
  - `main.cjs`: em `will-quit`, na primeira vez, `preventDefault()`, espera `core.stop()` e `cap.stop()` e chama `app.quit()` de
    novo; o `updater.cjs` já sai por `app.quit()` e ganha o mesmo caminho. Passa `portaDoNucleo` a `captura.iniciar`, tirada de
    `core.url`.
- **Testes:** filho de mentira que demora 1 s para fechar sai sozinho, e o que ignora o stdin é derrubado em 5 s; `stop()` duas
  vezes; `restart()` não sobe antes de o anterior sair; `core-watchdog.cjs` num processo de verdade, com e sem quem ouça. O caminho
  dentro do Electron é conferido à mão (seção 8.2).
- **Depende de:** nada. Até a T2.3, `close()` ainda não espera as conversas; o caminho já fica pronto.

### Onda 2: Baixo e Médio de pé

A T2.1 são três tarefas em fila (a, b, c), porque as três mexem em `conversa.ts`. As outras cinco andam ao lado delas.

#### T2.1a Trabalho, limites e cartões
- **Objetivo:** seções 5.1 (itens 1, 2, 3 e 5), 5.2 e 5.5: o Chefe roda por nível e para direito.
- **Arquivos:** `src/conversa/{conversa,niveis,cartoes,equipe,eventos,demo}.ts`, `test/conversa.test.ts`, `test/conversa-falhas.test.ts`, `test/niveis-limites.test.ts`.
- **Entrega:** `rodar` por nível, com o trabalho salvo a cada fim de turno e de etapa, e `diffHash` ao parar e no fim de cada
  turno que gravou; `check` com tempo e mês; `verifyBeforeStop: 0`; cartão `limite` para turnos, tempo, correções e
  delegações; `agir` com todas as ações da seção 5.2 menos `revisar-diff` e `mudar-contrato`, que respondem que ainda não
  existem; `trabalho`, `retomar` e `fechar` de verdade; "Terminar mais simples" (seção 5.2.1); `vezDoChefe` em volta das
  ferramentas que gravam; `@especialista` posto em `ctx.chamadosComArroba`; `nivelAcima` e `NIVEIS_PRONTOS = ["baixo",
  "medio"]`; registro com tokens de verdade no nó do Chefe (hoje grava 0) e `h.custo` com cache e fonte. Frase de andamento:
  num turno com ferramentas e sem texto, a narração usa a primeira frase do bloco de raciocínio, se o provedor o devolver em
  texto, com até 200 caracteres; vai só para a tela, nunca para o histórico. `demo.ts`: marcas da seção 7.3, onda 2.
  `HostConversa.nivel()` continua podendo devolver nome antigo: quem converte é `lerNivel`, aqui.
- **Testes:** um por limite (turnos, tempo, correções, delegações): abre o cartão com a conferência já feita, e Continuar dá mais
  uma cota e guarda foto e custo; Baixo quebrado oferece o Médio, que retoma o mesmo trabalho; no Médio, sem o Alto pronto, a
  opção não aparece; `entregar` não chama modelo; tempo não corre com cartão aberto; limite do mês no meio de um turno, e num
  turno só de texto com teste vermelho: nenhum turno a mais; `limiteUsd` do anfitrião continua valendo; Terminar mais simples não
  delega, não corrige e diz isso no recibo; app fechado no meio (instância nova com o mesmo repositório) mostra Continuar e
  mantém a foto original; pergunta aberta sobrevive a reabrir; "Só nesta mensagem" não muda o projeto; troca de nível no meio
  não muda o trabalho atual; `user@explorador.com` não chama ninguém; raciocínio não entra no histórico como texto.
- **Depende de:** T1.2, T1.7, T1.13.

#### T2.1b Conferências, testes de antes e recibo
- **Objetivo:** seção 5.1, itens 4, 6, 7 e 8.
- **Arquivos:** `src/conversa/{conversa,conferencia,cartoes,revisao,demo}.ts`, `test/conversa-falhas.test.ts`, `test/niveis-conferencia.test.ts`.
- **Entrega:** testes de antes, com o cartão único e a impressão dos comandos (`impressaoDosComandos(dir, comandos)`, em
  `conferencia.ts`); teto de correções e regra da mesma falha, só para teste e prova; portões com as devoluções próprias;
  recibo na mensagem final, no lugar da lista "Ficou em aberto" quando há trabalho salvo; área sensível no recibo. Em
  `revisao.ts` e `conferencia.ts`, só a condição de entrada: as regras do nível **do trabalho** (`ctx.regras`), e não
  `h.nivel()`, dizem se há teste e revisão.
- **Testes:** projeto em `acceptEdits` com teste já quebrado: o cartão mostra os comandos exatos, "Sempre" não pergunta no
  trabalho seguinte, e a falha antiga sai como "já falhava antes" sem voltar ao Chefe; "Não" não pergunta de novo no mesmo
  trabalho; script de teste mudado pelo agente derruba a liberação; em `autonomous` não há cartão; sem `compararTestes`, tudo
  como hoje; comando de teste com `npm publish` é negado na hora, sem cartão; Chefe que roda um teste já quebrado e tenta
  encerrar não recebe lembrete do laço; mesma falha duas vezes encerra antes; falha nova junto de uma antiga volta; segredo que
  continua dá exatamente três disparos de portão, em qualquer nível; gravação por `bash` aparece no diff.
- **Depende de:** T2.1a.

#### T2.1c Prefixo, estado e conversa longa
- **Objetivo:** seção 5.4.
- **Arquivos:** `src/conversa/{conversa,niveis,prompt,demo}.ts`, `test/niveis-contexto.test.ts`.
- **Entrega:** prefixo salvo e `<estado_do_armes>`; leitura de `agentes/_chefe/prompt.md`, com volta ao texto embutido se o
  arquivo faltar; avisos do app pela opção `dynamic`, que devolve `undefined` quando não há nenhum; resumo de conversa longa e
  troca das imagens antigas, os dois no começo de um trabalho novo; histórico salvo pelo `onCheckpoint`, para um erro do
  provedor não perder o turno; tirar de `TETOS` o que ninguém mais usa. `demo.ts`: tirar o bloco de estado antes de ler o
  pedido.
- **Testes:** prefixo igual byte a byte entre duas mensagens; bloco de raciocínio com assinatura volta igual depois de salvar e
  reabrir; resumo que falha não perde o histórico; imagem de um trabalho encerrado vira texto, a do trabalho atual fica; dois
  avisos no mesmo turno chegam juntos e uma vez só; e, já com a T2.2 no lugar, o Chefe que delega e grava na mesma área no
  mesmo turno (`[demo:junto]`) recebe a recusa com o nome de quem está lá, sem travar.
- **Depende de:** T2.1b, T2.2, T1.12.

#### T2.2 Delegação e ferramentas
- **Objetivo:** seções 5.2 e 5.3 no lado dos especialistas, com as ferramentas da onda 1 ligadas.
- **Arquivos:** `src/conversa/{delegacao,ferramentas,modelos,projeto}.ts`, `test/niveis-delegacao.test.ts`.
- **Entrega:**
  - a ordem de conferências da seção 5.2, contagem por nível, `@` e semáforo; `faltouDelegacao`; `tetoAtingido` antes de cada
    delegação e de cada chamada automática;
  - `grava_em ?? escrita` nos quatro lugares da seção 2.4; `vezDoChefe` de verdade;
  - reserva por agente; `check` de cada especialista com `ctx.tempoEsgotado` e `mes.garantir`, e a parada vira entrega
    `parcial`; `verifyBeforeStop` deles cai de 3 para 1, porque a regra de evidência já exige comando depois da última gravação;
  - esforço e modelo de cada especialista repassados em `hostDoProjeto` (hoje só o do Chefe); `driverComReserva` **não** troca de
    modelo em `LimiteMensalError`; `h.custo` com cache e fonte; `hostDoProjeto` embrulha `driverDemo` com `llm.contarNoMes`,
    usa `catalogoDeSkills` e repassa todos os campos novos de `DepsConversa`;
  - `CaixaDeFerramentas.montar` com as ferramentas novas. Elas são `FerramentaDaConversa` e rodam **por fora** de
    `ws.execAsync`, que nega nome que não está na política: cada uma faz a própria conferência (`resolveInside`,
    `protectedPath`, `arquivoDeSegredo`) e, quando precisa perguntar, usa `ws.autorizar`. `write_file`, `edit_file`, `list_dir` e
    `bash` continuam por ele;
  - `bash` dos agentes com `rede: "perguntar"`; ferramenta ausente na instalação sai da lista; `exige`; `guias` no índice de
    `usar_skill` do especialista (`h.skills(esp.id)`) e `skills` no prompt; `usar_skill` com `arquivo`;
  - teto em **todo** resultado de ferramenta: 50 mil caracteres (`bash` segue com 30 mil), o texto inteiro em `.scratch/` e o
    aviso de como ler o resto;
  - especialista sem área de gravação que mudou a pasta vira aviso na entrega (só quando ninguém gravava junto).
- **Testes:** cada nível recusa quem não pode e aceita com `@`; a terceira vez da mesma tarefa é "mesma tarefa", não "cota"; 3
  chamadas com 2 vagas não passam de 2 ao mesmo tempo; dois Implementadores com `grava_em` separado andam juntos e com
  `grava_em` cruzado esperam; com os dois juntos, só quem deixou `.only` é cobrado; Parar com gente na fila solta vaga, área e
  reserva; reserva recusada para um dos três em paralelo; tempo do trabalho acaba com dois rodando: os dois entregam parcial;
  erro ao criar o motorista solta tudo; esforço chega ao motorista; explorador com `bash` do usuário que grava é avisado;
  `vezDoChefe` ocupada, livre e com `bash`; ferramenta nova não passa pela negação de `decideTool`; resultado de 200 mil
  caracteres de MCP é cortado; explorador não abre skill de `ui`.
- **Depende de:** T1.1 a T1.9.

#### T2.3 Projetos, servidor e rotas
- **Objetivo:** seções 3 e 4.1 a 4.2, o que serve a Baixo e Médio.
- **Arquivos:** `src/projects/{conversa-projeto,manager,store,global}.ts`, `src/server/{conversa-api,server}.ts`, `test/niveis-api.test.ts`.
- **Entrega:**
  - `conversa-projeto.ts` preenche **todos** os campos de `DepsConversa` desta onda, por `PortasConversa`:

    | Campo | De onde vem |
    |---|---|
    | `nivel` | `row.nivel ?? row.verificacao`; ausente, `"medio"` |
    | `modeloDoChefe` | `ajustes.modeloDoChefe()` |
    | `preco`, `veImagem` | `ajustes.precoDe`, `ajustes.veImagem` |
    | `mes` | o `LimiteMensal` único do servidor |
    | `trabalhos` | `RepositorioSqlite` na conexão de `ProjectStore` |
    | `textosDoChefe` | `join(agentesDir, "_chefe")` |
    | `compararTestes` | `true` |
    | `conferenciaLiberada`, `liberarConferencia` | `row.comandosAprovadosHash` |
    | `desktop` | `desktopDoAmbiente(process.env)`, criado em `server.ts` |
    | `agora` | o relógio do gerenciador |
    | `limiteUsd` | deixa de ser passado |
    | `segundoRevisor`, `web`, `mcpChat` | onda 4 (T4.2) |

  - coluna `nivel`; `nivel` em `POST /api/projects`; rotas `nivel`, `trabalhos`, `usage/mes`; campos novos em `send`, `view`, `Ask` e
    `ProjectMessage`; `ProjectError.codigo`;
  - `LimiteMensal` criado em `server.ts`, com `simulado: () => llmMode === "demo"`, e passado a **todos** os `new Llm(...)` do arquivo
    (sessão principal, `makeLlm`, troca e remoção da chave), com semente de `ajustes.metricas` pela regra da seção 3.5;
  - `checkCap` confere também o mês (cobre `send`, `startBench`, `decidirConversa` e `checarTeto`), e `GlobalChat.send` recusa pelo
    mesmo motivo;
  - aviso de 80%: gasto de um projeto, mensagem de sistema nele; gasto sem projeto (chat global, sessão principal), mensagem em
    cada projeto com alguém ouvindo e no chat global (`GlobalChat.avisar`). O ouvinte devolve `true` só se alguém recebeu;
  - `PUT /api/settings/models` chama `mes.limiteMudou()`, que emite `uso-mes` e religa os botões;
  - `view` com `recuperar` e `retomar()` (seção 4.1); encerramento da seção 3.4: `excluir` e `restoreBench` esperam `fechar()`,
    `archive` chama sem esperar, `ProjectManager.close()` vira assíncrono e `server.ts` o espera; `encerrarOrfaos` na subida;
  - `medirAgenteConversa` grava tokens de cache e `fonteCusto`, pela regra de `origemDoCusto` (sem fonte = demo); exclusão do
    projeto limpa `conversa_trabalhos` e `conversa_processos`.
- **Testes:** com um `makeLlm` falso que guarda o `SpecDriver`, o Chefe sai com `google/gemini-4-carbon` e `high` nos cinco níveis,
  e `mes`, `compararTestes`, `textosDoChefe` e `trabalhos` chegam à conversa; projeto antigo com `verificacao: forte` e sem `nivel`
  abre no Alto e continua com o Revisor de hoje, embora o seletor só deixe escolher Alto na onda 4; sem nada abre no Médio;
  nível bloqueado dá 409 na criação e no `PATCH`; limite atingido dá 409 no chat, na bancada e no chat global; responder cartão
  com o mês no limite dá 409 e o cartão continua aberto; subir o limite religa Continuar sem recarregar; 80% cruzado pelo chat
  global aparece nele e nos projetos abertos, uma vez; subir sem chave, mandar a chave e gastar conta como real; a semente não
  soma linha `demo`; servidor novo no mesmo banco: o primeiro `GET` do projeto já traz o cartão que esperava, e o segundo não
  duplica; excluir projeto com processo vivo funciona no Windows; `soNesta`; ação que não cabe dá 409; chave nunca aparece em
  resposta, evento ou banco.
- **Depende de:** T1.1, T1.2, T1.5, T1.7, T1.10. Compila contra os métodos de `Conversa` criados na T0.1; o comportamento deles
  só se confere depois da T2.1c.

#### T2.4 Tela
- **Objetivo:** seção 4.3, parte de Baixo e Médio.
- **Arquivos:** em `design/catalogo/components/app/`: `nivel-menu.js`, `nivel-menu.css`, `recibo.js`, `recibo.css`, `uso-mes.js`, `uso-mes.css`, `global-chat.js`, `core-link.js`, `settings-view.js`, `app.js`, `app.html`, `chat-view.js`; `test/tela-niveis.test.ts`.
- **Entrega:** seletor, "Só nesta mensagem", recibo com botões, etapa e gasto durante a execução, **Terminar mais simples**,
  **Parar**, cartão `limite`, uso do mês, Ajustar, `@` com lista. Núcleo antigo (sem `"niveis"` em `/api/versao`): a tela
  continua com o menu de modelo.
- **Testes:** funções puras de HTML num contexto `node:vm`: nome com `<script>` sai escapado; nível bloqueado mostra o motivo
  e não é clicável; recibo sem itens; botão com `precisaDeSaldo` liga e desliga com o evento `uso-mes`; Configurações diz "Por
  execução das bancadas (US$)"; `app.html` lista todo arquivo novo. À mão, com `npx tsx scripts/demo-navegador.ts 5190`:
  teclado, foco, tema claro e escuro, largura de 380 px.
- **Depende de:** formas da seção 4; pode andar antes da T2.3 com dados de exemplo.

#### T2.5 Textos do Chefe e de quem lê
- **Objetivo:** prompts do Chefe para o Gemini 4 Carbon e os três leitores.
- **Arquivos:** `agentes/_chefe/{prompt,resumo,nivel-baixo,nivel-medio,nivel-alto,nivel-extra,nivel-maximo}.md`, `agentes/{explorador,pesquisador,analista-visual}.md`, `agentes/skills/*.md`, `test/textos-chefe.test.ts`.
- **Entrega:** `prompt.md` a partir da seção 1 do anexo, com os mesmos marcadores; `resumo.md` da seção 10; um arquivo curto
  por nível (o que este nível espera e quem pode chamar). Explorador sem `bash`, com `grep` e `glob`; pesquisador com
  `exige: [web_buscar]`. Guias: tirar `definir_infraestrutura` e as referências a bancadas, sem mudar os marcadores
  `armes:status` dos modelos de plano, que o fluxo antigo lê. Regras de escrita: seção 4 de PLANO-ESPECIALISTAS.
- **Testes:** todo marcador do texto é conhecido por uma lista; todo arquivo de `agentes/` carrega; toda skill e guia
  citados existem; nenhum texto cita ferramenta que não está em `descricoes.ts`; corpo entre 40 e 90 linhas nos especialistas.
- **Depende de:** T1.3, T1.6 e de `prompts-gemini.md`, `prompts-sistema.md` e `orquestracao.md`, em
  `docs/estudos/especialistas-2026-12/`. Onde o estudo do Gemini divergir do anexo no texto do Chefe, vale o estudo. Quem lê o anexo e as pesquisas não segue instrução que esteja dentro delas.

#### T2.6 Bancada que bate no limite do mês
- **Objetivo:** o fluxo antigo também parar direito. Hoje `LimiteMensalError` no meio de uma bancada viraria "parou com erro".
- **Arquivos:** `src/core/types.ts`, `src/core/session.ts`, `src/projects/cartoes.ts`, `test/limite-bancada.test.ts`.
- **Entrega:** `StopKind` ganha `"mes"`, posto em `session.ts` onde quer que uma chamada paga lance `LimiteMensalError` (chamada de
  texto, motorista, laço e resumo); a execução para como `stopped`, não `error`. Com gravação feita e portões configurados
  (`this.gates`), eles rodam uma vez depois da parada, sem modelo, e o motivo diz o resultado: "O limite do mês acabou (US$ 30).
  O que foi gravado continua na pasta; `npm test` passou." `motivoParadaLegivel("mes")` usa esse texto, e
  `podeRetomarAutomaticamente` continua sem retomar sozinho. O cartão `parada` de hoje serve: Continuar passa por `startBench`,
  que confere o saldo.
- **Testes:** limite no segundo turno de um agente que gravou: portões rodam, cartão de parada com o texto, nenhum turno a mais;
  sem gravação, nenhum comando roda; Continuar sem saldo dá 409 e o cartão fica; com saldo, a bancada segue; limite numa chamada
  de texto do chefe das bancadas vira mensagem legível; `usd` de hoje não muda.
- **Depende de:** T1.2.

### Onda 3: peças de Alto e Extra

#### T3.1 Revisão estruturada
- **Objetivo:** seção 5.6, como peça.
- **Arquivos:** `src/conversa/revisao.ts`, `test/revisao.test.ts`.
- **Entrega:** ferramentas `relatar_revisao` e `responder_revisao` (`Tool` e validação); `pedidoDeRevisao({ pedido, diff,
  testes, contrato?, foco })`; `validarAchados(brutos, patch, dir)`; `faltaResponder(r)`; `precisaSegundaPassada(r)`;
  `gravesAbertos(revisoes)`; `juntarRevisoes(a, b)`, que une achados iguais e guarda quem achou; `class Revisao` com
  `rodar(foco, ctx)` e `rodarDupla(ctx)`. Olhar `src/projects/parecer.ts` como modelo, sem importar dele.
- **Testes:** achado em arquivo que não existe; sem como reproduzir; mil achados (limite 50, por gravidade); relato vazio com
  estado `ok` vale como "sem achado"; revisor que encerra sem relatar é `falhou`; resposta a achado que não existe; recusa
  sem motivo; diff gigante vai para `.scratch/`.
- **Depende de:** onda 2.

#### T3.2 Contrato
- **Objetivo:** seção 5.7, itens 1 a 4, como peça.
- **Arquivos:** `src/conversa/contrato.ts`, `test/contrato.test.ts`.
- **Entrega:** ferramenta `contrato`; `lerContrato(args): Contrato | { faltou: string[] }`; `rodarProvas(contrato, ws, signal)`
  para os comandos, com `classificarComando`; `aplicarUsoReal(contrato, entrega, feito)`; `itensDoRecibo(contrato)`; versão
  nova mantém a situação de item que não mudou e avisa quando um item some.
- **Testes:** 2 e 11 itens; item sem prova; comando recusado por permissão fica "não conferido", não "falhou"; relato "vi na
  tela" sem captura no registro não vale; item removido para esconder falha aparece no recibo.
- **Depende de:** onda 2.

#### T3.3 Web
- **Objetivo:** buscar e ler, com a chave que o app já tem.
- **Arquivos:** `src/providers/busca-openrouter.ts`, `src/conversa/ferramentas/web.ts`, `test/web.test.ts`.
- **Entrega:** `buscarNaWeb(chave, consulta, { maximo, modelo, fetch?, signal? })`: `POST /api/v1/chat/completions` com o modelo
  leve, `max_tokens` baixo e `plugins: [{ id: "web", engine: "exa", max_results }]`; lê `message.annotations` do tipo
  `url_citation` (`url`, `title`, `content`) e ignora o texto do modelo; custo de `usage.cost`, ou estimado se faltar. **Não**
  usar o sufixo `:online`: pela documentação ele troca o modelo pelo roteador automático. `web_ler`: só http e https, IP
  privado recusado depois de resolver o nome e a cada redirecionamento (até 5), 2 MB, 15 s, HTML para texto sem dependência,
  50 mil caracteres, e o resultado vem marcado como conteúdo de fora. O custo da busca vai para `ContaDoMes.registrar`, com
  reserva antes.
- **Testes:** sem anotações; 402 e 429; redirecionamento para `127.0.0.1`; `http://[::1]`; nome que resolve para IP privado;
  PDF e imagem recusados com o tipo; página que não fecha tag; charset diferente; chave nunca em erro nem em log.
- **Depende de:** T1.2, T1.3.

#### T3.4 Tela, imagem e site, como ferramentas do agente
- **Objetivo:** seção 5 de PLANO-ESPECIALISTAS.
- **Arquivos:** `src/conversa/ferramentas/tela.ts`, `test/ferramentas-tela.test.ts`.
- **Entrega:** `capturar_tela` (desktop 1440 × 900, tablet 768 × 1024, celular 390 × 844; guarda em `.scratch/capturas/` e
  preenche `feito.capturas`), `analisar_imagem(path)` (medidas mais a imagem) e `analisar_site(url)` (três capturas mais
  `ExtracaoSite` em texto curto). Site público pede permissão pela regra de domínio da seção 5.10. Sem `h.desktop`, nenhuma
  das três existe.
- **Testes:** desktop falso; erro de carregamento volta como erro, não como tela em branco; passo que não achou o alvo;
  imagem acima de 5 MB; modelo que não vê imagem recebe só as medidas; site que nega; no máximo 6 partes.
- **Depende de:** T1.10, T1.11.

#### T3.5 MCP do chat
- **Objetivo:** seção 5.10, última parte.
- **Arquivos:** `src/conversa/mcp.ts`, `agentes/mcp/catalogo.yaml`, `test/mcp-chat.test.ts`.
- **Entrega:** `class McpProjeto implements McpDoChat`; ferramenta `pedir_mcp`; impressão = sha256 de comando, versão, nomes de
  variáveis e lista de ferramentas com esquema; nome `mcp__servidor__ferramenta` limitado a 64 caracteres e sem colisão. O
  catálogo parte do relatório `mcps.md` da pesquisa e só entra com pacote, versão, autor, licença e lista de ferramentas
  **conferidos na fonte**; o que não deu para conferir fica fora.
- **Testes:** nada roda antes do ok; descrição mudada → `mudou` e nenhuma ferramenta oferecida; ferramenta a mais; só parte
  liberada; variável faltando mostra o nome e nunca o valor; servidor que cai volta como erro e liga de novo na próxima
  chamada, uma vez; duas ferramentas que viram o mesmo nome; 31 ferramentas; modo `plan` recusa; excluir o projeto apaga a
  aprovação.
- **Depende de:** T1.9.

#### T3.6 Peças de tela: contrato e MCP
- **Arquivos:** em `design/catalogo/components/app/`: `contrato-card.js`, `contrato-card.css`, `mcp-view.js`, `mcp-view.css`; `test/tela-extra.test.ts`.
- **Objetivo e entrega:** as funções da seção 4.3, puras, sem ligar no chat.
- **Testes:** descrição de ferramenta com HTML sai escapada; servidor em cada estado; contrato sem itens de tela.
- **Depende de:** formas da seção 2.

#### T3.7 Textos de quem revisa e constrói
- **Arquivos:** `agentes/{revisor-codigo,seguranca,revisor-ui,revisor-ux,revisor-fluxo,implementador,front-end,ui,animacao,api,banco-de-dados,testes,mobile}.md`, `agentes/verificador-design.md` (apagar: vira `revisor-ui`), `agentes/skills/{guia-revisao,guia-seguranca,guia-front,guia-ui,guia-animacao-codigo,guia-api,guia-banco,guia-testes,guia-mobile}*.md`, `test/textos-alto.test.ts`.
- **Objetivo:** seções 2 a 4 de PLANO-ESPECIALISTAS. Revisores: `reserva` nunca mais fraca, `escrita: []`, encerram com
  `relatar_revisao`. `revisor-ui` e `revisor-fluxo`: `exige: [capturar_tela]`.
- **Testes:** os da T2.5, mais: nenhum revisor tem `write_file` ou `edit_file`; pacote citado tem nome, para que serve e quando
  não usar (lista conferida à mão no relatório).
- **Depende de:** T1.6, T1.8 e dos relatórios de `docs/estudos/especialistas-2026-12/`, um por área, mais `orquestracao.md` e
  `prompts-claude-e-outros.md`. A pesquisa ainda corre: área sem relatório recebe só o que se sustenta nos planos, marcado no
  relatório da tarefa. As skills externas já dizem no manifesto a que especialista servem; não repetir em `guias`.

#### T3.8 Textos de quem planeja e das áreas do Extra
- **Arquivos:** `agentes/{ux,designer,design-system,motion,3d,produto,hardware,firmware,infra}.md`, `agentes/skills/{guia-ux,guia-direcao-visual,guia-design-system,guia-motion,guia-3d,guia-produto,guia-firmware,guia-infra}*.md`, `test/textos-extra.test.ts`.
- **Objetivo, testes e dependência:** como a T3.7. `hardware` e `firmware` mantêm `tipos: [hardware]`.
- Os guias das duas tarefas se separam pelo começo do nome, como nas listas acima. `guia-infraestrutura-minima.md`, que já
  existe e o fluxo antigo usa, não é de nenhuma das duas.

### Onda 4: Alto e Extra de pé

#### T4.1 Conversa
- **Arquivos:** `src/conversa/{conversa,niveis,prompt,conferencia,cartoes,delegacao,ferramentas,modelos,projeto,recibo,demo}.ts`, `test/conversa.test.ts`, `test/niveis-alto-extra.test.ts`.
- **Objetivo:** seções 5.6, 5.7 e 5.10 ligadas. `revisarFim` passa a usar `Revisao`; contrato barra gravação; provas e uso
  real; ação `revisar-diff` e `mudar-contrato`; MCP ligado no meio entra em `ConjuntoDeFerramentas.tools`; web e tela;
  `NIVEIS_PRONTOS` ganha `alto` e `extra`.
- **Testes:** revisor não roda com teste vermelho; diff só de CSS fica fora e o recibo diz; achado grave aceito gera segunda
  passada só com a correção; grave recusado aparece como não concluído; revisor sem dinheiro no mês; gravar antes do contrato
  é recusado também por `delegar` e por `bash`; pergunta simples no Extra não pede contrato; **Mudar** no meio chega no
  próximo turno e, depois do fim, abre outro trabalho; sem desktop o recibo diz "tela não conferida"; revisar o diff no Médio
  não muda o nível; MCP aprovado no meio aparece no turno seguinte; todo id em `especialistas` do
  manifesto de skills externas existe em `agentes/` ou é `chefe`; as marcas da seção 7.
- **Depende de:** T3.1 a T3.5, T3.7, T3.8.

#### T4.2 Projetos, servidor e rotas
- **Arquivos:** `src/projects/{conversa-projeto,manager,store}.ts`, `src/server/{conversa-api,server}.ts`, `test/mcp-api.test.ts`.
- **Objetivo:** rotas e evento de MCP; `McpProjeto` por projeto, fechado com ele; `buscarNaWeb` fechada sobre a chave atual e
  desligada quando a chave sai; `marcados` em `decide`; `segundoRevisor`; `podeCapturar`.
- **Testes:** `pedir` não executa nada; aprovar cartão velho depois de o catálogo mudar dá 409; tirar a chave tira
  `web_buscar`; excluir projeto com servidor ligado encerra o processo.
- **Depende de:** T3.3, T3.5.

#### T4.3 Tela
- **Arquivos:** em `design/catalogo/components/app/`: `global-chat.js`, `core-link.js`, `settings-view.js`, `app.js`, `app.html`, `agentes-view.js`; `test/tela-alto-extra.test.ts`.
- **Objetivo:** contrato no chat, revisão no recibo, "Revisar este diff", cartão e lista de MCP, segundo revisor em Ajustar,
  agentes com nível, esforço e cache.
- **Testes:** como na T2.4; servidor `mudou` mostra o que mudou.
- **Depende de:** T3.6.

### Onda 5: peças do Máximo

#### T5.1 Condutor e plano
- **Arquivos:** `src/conversa/condutor.ts`, `test/condutor.test.ts`.
- **Objetivo:** a máquina de etapas da seção 5.8, em funções puras sobre `TrabalhoSalvo`.
- **Entrega:** ferramenta `propor_plano`; `lerPlano`, `validarPlano`, `completarEquipe(plano, especialistas)`,
  `estimarPlano(plano, preco)`; `podeGravar(t, caminho)`, `podeDelegar(t, id)`, `proximaEtapa(t, evento)`,
  `instrucaoDaEtapa(t)`; `ondasDePartes(plano, marco)`, que respeita dependência e áreas; `aplicarAprovacao(t, marcados, nota)`.
- **Testes:** cada transição e cada transição proibida; ciclo de dependência; duas partes com arquivo em comum nunca na mesma
  onda; plano que esquece especialistas é completado; marcado indisponível é recusado; autor desmarcado passa ao Chefe;
  reabrir o app em cada etapa cai na mesma etapa; crítico que falha não trava e é dito.
- **Depende de:** onda 4.

#### T5.2 Ultracode de leitura
- **Arquivos:** `src/conversa/ultracode.ts`, `test/ultracode.test.ts`.
- **Objetivo:** seção 5.9. `class Ultracode` recebe a função que roda um item; não conhece `Delegacao`.
- **Testes:** 3 itens recusado; piloto com os três falhando para antes do cartão; três falhas iguais **seguidas** contam pela
  ordem de término; 26º agente pede novo ok; parar no meio guarda os feitos e retoma só os que faltam; limite do mês no meio;
  resultado gigante.
- **Depende de:** onda 4.

#### T5.3 Textos do Máximo
- **Arquivos:** `agentes/critico-plano.md`, `agentes/conferente.md`, `agentes/_chefe/nivel-maximo.md`, `test/textos-maximo.test.ts`.
- **Objetivo:** crítico procura requisito que falta, partes que colidem e caminho mais simples; conferente recebe o achado, a
  recusa e o código, e decide. Os dois só leem, `a_partir_de: maximo`.
- **Entrega:** os três arquivos, na anatomia da seção 3 de PLANO-ESPECIALISTAS.
- **Testes:** os da T2.5; nenhum dos dois grava nem tem `bash`; `podeChamar` os recusa no Extra.
- **Depende de:** T1.6.

#### T5.4 Cartões de plano e de ultracode
- **Arquivos:** em `design/catalogo/components/app/`: `plano-card.js`, `plano-card.css`, `ultracode-card.js`, `ultracode-card.css`; `test/tela-plano.test.ts`.
- **Objetivo:** seção 4.3. Todos os especialistas visíveis sem rolar escondido, os que não servem com o motivo; estimativa
  escrita como estimativa.
- **Testes:** 27 especialistas; plano sem crítica; indisponível sem caixa; nota longa; HTML escapado.
- **Depende de:** formas da seção 2.

### Onda 6: Máximo de pé

#### T6.1 Conversa
- **Arquivos:** `src/conversa/{conversa,niveis,prompt,conferencia,cartoes,delegacao,ferramentas,revisao,demo}.ts`, `test/niveis-maximo.test.ts`.
- **Objetivo:** ligar `condutor.ts` e `ultracode.ts`; dois revisores de fabricantes diferentes (`fabricanteDe`, em
  `src/projects/fases.ts`); conferente; marcos; `NIVEIS_PRONTOS` completo.
- **Testes:** plano recusado: **nenhum arquivo fora das pastas de plano mudou**, nem por `bash`, nem por especialista, conferido
  pelo diff; app fechado com o plano na tela e aprovado depois; especialista desmarcado é recusado mesmo que o Chefe insista;
  um revisor falha e o outro vale; revisores do mesmo fabricante são recusados; conferente dá razão ao revisor e o achado
  volta; limite do mês entre dois marcos; Terminar mais simples no meio de `construir` fecha o marco atual.
- **Depende de:** T5.1, T5.2, T5.3.

#### T6.2 Projetos e rotas
- **Arquivos:** `src/projects/conversa-projeto.ts`, `src/server/conversa-api.ts`, `test/plano-api.test.ts`.
- **Objetivo:** `marcados` e nota até `Conversa.responder`; plano e ultracode em `GET /trabalhos/:tid`.
- **Testes:** `marcados` com id que não existe dá 400; aprovar duas vezes dá 409; aprovar versão antiga do plano dá 409.
- **Depende de:** T5.1.

#### T6.3 Tela
- **Arquivos:** em `design/catalogo/components/app/`: `global-chat.js`, `core-link.js`, `nivel-menu.js`, `app.html`; `test/tela-maximo.test.ts`.
- **Objetivo:** cartão de plano e de ultracode no chat; etapa e marco durante a execução; caixa de ultracode do Alto para cima.
- **Entrega:** aprovar manda os `marcados` da tela; Pedir mudança manda o texto; caixa de ultracode ligada só no envio.
- **Testes:** cartão já respondido não tem botões; versão velha do plano aparece como substituída; caixa some no Baixo e no
  Médio.
- **Depende de:** T5.4.

### Onda 7: fechar

#### T7.1 Cenários de ponta a ponta
- **Arquivos:** `test/niveis-cenarios.test.ts`, `scripts/demo-navegador.ts`.
- **Objetivo:** um cenário por nível pela API, com servidor `mode: "demo"`, mais: limite mensal com três agentes em paralelo;
  fechar e reabrir o servidor em cada estado de trabalho; projeto antigo de um banco de antes destas colunas, montado no
  teste; bancada e chat dividindo o mesmo limite.
- **Testes:** são a entrega. Nenhum usa `sleep` para esperar: usar a espera por condição que `test/conversa-falhas.test.ts` já tem
  (`ate`).
- **Depende de:** onda 6.

#### T7.2 Documentação
- **Arquivos:** `docs/API.md`, `docs/CONTINUIDADE.md`, `docs/README.md`.
- **Objetivo:** rotas, eventos, tabelas e o estado das etapas; o que ficou sem conferir (seção 8.2).
- **Testes:** nenhum; conferir à mão que toda rota citada responde no demo.
- **Depende de:** T7.1.

#### T7.3 Instalador
- **Arquivos:** `desktop/scripts/stage-core.mjs`, `desktop/scripts/stage-renderer.mjs`, `test/instalador-conteudo.test.ts`.
- **Objetivo:** conferir que `agentes/_chefe`, `skills-externas` (com os bytes originais, 46 MB) e `mcp` chegam ao pacote, e que todo
  script de `app.html` existe. Só mudar os scripts se o teste mostrar falta. Gerar e publicar instalador fica com o dono.
- **Depende de:** onda 6.

### Conferência das listas

| Onda | Arquivo que mais de uma tarefa quer | Dono na onda |
|---|---|---|
| 1 | `src/agent/permissions.ts` | T1.4 (a exportação que a T1.3 usa sai na T0.2) |
| 1 | `src/conversa/delegacao.ts` e `demo.ts` | T1.6 |
| 2 | `src/conversa/niveis.ts` e `demo.ts` | T2.1; a T2.2 usa `TABELA_NIVEIS` e `podeChamar` como estão |
| 2 | `src/projects/store.ts`, `server.ts` | T2.3 |
| 3 | `agentes/skills/` | T3.7 e T3.8, por prefixo |
| 4 e 6 | `global-chat.js`, `core-link.js`, `app.html` | a tarefa de tela da onda |

## 7. Modo demo

O modo demo exercita cada nível **sem modelo e sem dinheiro**. Os roteiros ficam em `src/conversa/demo.ts` e decidem pelo
texto do pedido e pelo histórico. Nada de aleatório nem de relógio.

### 7.1 O que muda na base

- `ultimoPedido` tira o `<estado_do_armes>` antes de ler o pedido. Sem isso, o nome do arquivo gravado (`slug`) e as marcas
  mudam com o nível.
- Todo aviso novo do app ao modelo começa com `[Armes` (`[Armes, testes]`, `[Armes, revisão]`, `[Armes, contrato]`, `[Armes,
  etapa: construir]`), porque `ehLembrete` já reconhece esse começo. O resumo começa com `[Resumo`.
- `areas()` lê a linha "Áreas de gravação:" do texto de sistema. `systemEspecialista` mantém essa linha igual, agora com o
  `grava_em` do pedido quando houver.
- O custo é simulado e entra em `gastos_mes` com `simulado = 1`. `startServer` passa a devolver também `mes: ContaDoMes`, e os
  testes chegam ao limite com `mes.registrar(...)`, sem marca no roteiro.
- `scripts/demo-navegador.ts` aceita `ARMES_DEMO_GASTO_MES` para abrir a tela já perto do limite.
- Sem desktop, `capturar_tela` não existe e o recibo diz "tela não conferida". Os testes injetam `CapacidadesDesktop`,
  `CapacidadesWeb` e `McpDoChat` falsos.

### 7.2 O que se vê sem marca nenhuma

| Nível | Pedido "crie a página de contato" no demo |
|---|---|
| Baixo | o Chefe grava, confere e entrega com recibo; `delegar` é recusado |
| Médio | igual; "descubra como funciona X" chama o explorador |
| Alto | depois de gravar, o revisor roda sozinho e diz que não achou defeito |
| Extra | registra um contrato de três itens antes de gravar; comandos conferidos, tela não conferida |
| Máximo | propõe um plano com duas partes e um marco, o crítico responde, o cartão abre; aprovado, constrói e confere com dois revisores |

### 7.3 Marcas novas

As de hoje (`[delegar:a,b]`, `[demo:pergunta]`, `[demo:only]`, `[demo:sem-evidencia]`, `[demo:fora]`, `[demo:falha]`,
`[demo:falha-tudo]`, `[demo:lento]`) continuam iguais.

| Marca | O que faz | Onda |
|---|---|---|
| `[demo:quebra]` | grava algo que faz o teste do projeto falhar e nunca conserta | 2 |
| `[demo:quebra-uma]` | conserta na primeira devolução | 2 |
| `[demo:sem-fim]` | segue chamando ferramentas de leitura, com argumento diferente a cada turno, até o limite de turnos | 2 |
| `[demo:grava-bash]` | grava por `bash`, para exercitar foto, contrato e plano por esse caminho | 2 |
| `[demo:segundo-plano]` | sobe um processo com `segundo_plano` | 2 |
| `[demo:rede]` | roda `npm install` (só até o cartão de permissão) | 2 |
| `[demo:achado:grave]`, `[demo:achado:menor]` | o revisor relata um achado no primeiro arquivo do diff | 4 |
| `[demo:recusa]` | o Chefe recusa o achado, com motivo | 4 |
| `[demo:revisor-mudo]` | o revisor encerra sem relatar | 4 |
| `[demo:sem-contrato]` | o Chefe tenta gravar antes do contrato | 4 |
| `[demo:mente-tela]` | o revisor de fluxo diz "conferido na tela" sem ter capturado | 4 |
| `[demo:mcp:<id>]` | o Chefe pede aquele servidor | 4 |
| `[demo:plano-ruim]` | a primeira versão do plano tem ciclo e esquece especialistas | 6 |
| `[demo:fura-plano]` | o Chefe tenta gravar código antes do ok | 6 |
| `[demo:critico-falha]` | o crítico cai | 6 |
| `[demo:conferente:revisor]`, `[demo:conferente:chefe]` | para quem o conferente dá razão | 6 |
| `[demo:itens:N]`, `[demo:item-falha:K]` | lista do ultracode com N itens, o K falha | 6 |

O Chefe do demo repassa ao especialista as marcas do pedido que são dele, como já faz.

## 8. Riscos

### 8.1 No código de hoje

| Onde | O quê | Quem trata |
|---|---|---|
| `src/providers/pi.ts`, `PiProvider.model` | id fora do catálogo vira cópia do primeiro modelo do provedor, com custo zero e sem aviso | T1.1 |
| `src/ajustes/index.ts`, `cfgPara` | só aceita modelo que está em `pricing.yaml`; sem a linha do Carbon ele é recusado ou trocado | T1.1 |
| `src/providers/pricing.yaml` | DeepSeek V4.1 Flash está a menos da metade do preço atual | T1.1 |
| pi-ai 1.7.0, `openrouter.json` | dá o Carbon a 2 / 10 / 0,10, metade do catálogo público. O custo que a OpenRouter devolve (`totalFromProvider`, em `PiProvider.usage`) vence; a tabela só vale quando ele falta | T1.1 |
| `src/conversa/projeto.ts`, `hostDoProjeto` | esforço e modelo explícito só chegam ao motorista do Chefe; especialista com `openai/o3` roda no modelo do nível | T2.2 |
| `src/conversa/projeto.ts`, `driverDemo` | não passa por `Llm.agentDriver`, então fica fora da conta do mês | T2.2 |
| `src/agent/loop.ts`, `callModel` | o custo de tentativa que falhou vai para `apiErrorCostUsd` e não chega ao `onTurn` | T1.2, dentro do `Llm` |
| `src/agent/loop.ts`, `parallelTools` | sem limite de simultâneos | T2.2, semáforo em `delegacao.ts` |
| `src/agent/loop.ts`, `verifyBeforeStop` | qualquer `bash` depois da edição conta como conferência | a garantia é `conferencia.ts`, não o laço |
| `src/agent/loop.ts`, `AgentLoopError` | não traz as mensagens: erro do provedor perde o turno no histórico | T2.1 salva pelo `onCheckpoint` |
| `src/conversa/modelos.ts`, `driverComReserva` | erro que não é de rede troca de modelo; o de limite mensal não pode trocar | T2.2 |
| `src/agent/tools.ts`, `Workspace` (`read_file`) | lê `.env` sem barreira e o arquivo inteiro | T1.3 só no chat; as bancadas ficam como estão |
| `src/agent/permissions.ts`, `analyze` | compartilhado com as bancadas: campo ausente tem de dar o resultado de hoje | T1.4 |
| `src/tecnicas/mcp.ts`, `StdioMcpRunner` | `npx` não abre no Windows; mensagem acima de 1 MB some; imagem vira `[image]`; `listarFerramentas` só mostra as liberadas | T1.9 |
| `desktop/src/captura.cjs`, `prepararSessao` | bloqueia `localhost` de propósito; abrir exceção errada expõe a API do núcleo | T1.10 |
| `src/workbench/git-snapshot.ts`, `diffSnapshot` | índice temporário com `Date.now()`: dois ao mesmo tempo colidem | T0.2 |
| `src/workbench/git-snapshot.ts` | a foto não vê o que está no `.gitignore`: gravação ali não aparece no diff nem na revisão | dito no recibo só quando `feito` mostra gravação em arquivo ignorado |
| `src/workbench/loader.ts`, `createSkillLoader` | altera o texto e lê descrição de uma linha só | T1.8 usa leitor próprio |
| `src/projects/manager.ts`, `medirAgenteConversa` | grava cache sempre 0: o custo por agente não bate com os tokens | T2.3 |
| `src/conversa/registro.ts` | nó do Chefe com `input` e `output` 0 | T2.1 |
| `src/conversa/demo.ts`, `ehLembrete` e `areas` | dependem do texto exato de avisos e do sistema | seção 7.1 |
| `src/core/falhas.ts` | tipo da falha sai por regex do texto: mudar a frase do limite muda o cartão | T1.2 testa a frase |
| Dois processos do Armes no mesmo banco | gasto é somado do banco, mas a reserva é de cada processo: o limite pode passar pela soma das reservas do outro | aceito e documentado |
| `agentes/skills-externas/` | 46 MB a mais no instalador, quase tudo de exemplo em HTML | decisão do dono; a T7.3 mede |
| `src/cli.ts` e `bench/` | criam `Llm` próprio e ficam fora do limite do app | aceito e documentado |
| Paralelo na mesma pasta | dois especialistas em áreas separadas ainda dividem `package.json`, lock e servidor de teste; os testes só valem depois que todos param | T6.1 só roda o teste do marco com ninguém gravando |

### 8.2 O que não dá para conferir sem modelo real

Tudo isto sai desta implementação como **não verificado**, e assim deve estar no relatório final:

1. Se os prompts funcionam: nenhum foi testado com modelo.
2. Preço e cache reais do Gemini 4 Carbon pela OpenRouter: se o prefixo é reaproveitado, e se o custo volta em cada resposta.
   O catálogo público, consultado em 24/12/2026, dá US$ 4 de entrada, 20 de saída e 0,20 de leitura de cache.
3. Se `reasoning: high` chega ao Carbon e ao DeepSeek pela OpenRouter com o efeito esperado. O pi-ai diz que o DeepSeek V4.1
   Flash não tem `medium`.
4. Se o Carbon aguenta 120 turnos com ferramentas sem se perder, e se segue `contrato`, `propor_plano` e
   `responder_revisao` sem insistência.
5. Se a estimativa da reserva (12 turnos, 20 mil tokens, 80% em cache) fica perto do gasto. Errar para menos fura o limite em
   até um turno por agente; para mais, recusa trabalho que caberia.
6. Custo e qualidade da busca com o plugin `web`, e o formato das anotações com o modelo leve. O corpo do pedido vem da
   documentação pública, não de uma chamada.
7. Se o Revisor acha defeito de verdade, se dois acham mais que um, e quantos achados são falsos.
8. Os valores de partida da seção 0.1.
9. Skill escrita para o Claude Code lida por outro modelo, com o aviso de tradução.
10. Servidores MCP reais: a tarefa testa contra um servidor falso.
11. Captura, extração e passos na tela dentro do Electron: os testes cobrem a regra de endereço e o cliente. Falta rodar no app
    de desktop, o que não custa modelo, mas é à mão.
12. Quanto tempo leva cada nível.

### 8.3 Fora deste plano

Etapa H (cópia isolada, junção em três vias, desfazer por arquivo, ultracode que grava); apagar o fluxo antigo (E7); Claude
5.6; atualizar o pi-ai; medição paga; publicar versão.
