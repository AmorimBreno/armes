# Bancadas

Modelo: é como entrar no ambiente de trabalho. O projeto começa, cada parte dele é feita em uma bancada, e a bancada fica **fora do projeto**. O projeto só referencia as bancadas; a saída delas cai na pasta do projeto.

## Duas camadas

1. **Definição** (biblioteca, `bancadas/<id>/bancada.yaml`): reutilizável por vários projetos. Tem skills, agentes, etapas, fluxo e verificadores.
2. **Instância** (projeto × bancada): plano, arquivos, decisões, agentes em andamento e custo daquele projeto. Mora no projeto.

Código: `src/workbench/bancada.ts` (`loadBancadas`, `bancadasDoTipo`, `promptDoAgente`).

## Agentes por bancada (seguindo o front)

Papéis de `agents-kit.js`. O papel define nível, modelo e ferramentas padrão; o YAML pode sobrescrever.

| Papel | Nível | Modelo padrão | Ferramentas |
|---|---|---|---|
| planejador | heavy | claude-opus-5-5 | leitura |
| implementador | medium | claude-sonnet-5-5 | completas |
| verificador | medium | claude-sonnet-5-5 | completas |
| pesquisador | light | claude-haiku-5-5 | leitura |
| revisor | medium | claude-sonnet-5-5 | leitura |
| chefe | — | — | **não entra em bancada**: orquestra no nível do projeto |

Regras: um agente principal por bancada; cada agente carrega só as skills listadas para ele; `gravarEm` limita onde ele escreve (via `writePaths`; o bash não é restringido por isso). Começar com um principal; especialistas extras e delegação só depois de medir. O verificador independente é o caso mais forte.

## Tipos de projeto e bancadas sugeridas

web: Front-end, Banco de dados, API · mobile: Interface, API, Publicação · hardware: Esquemático, Firmware, Placa. Todas têm definição:

| Bancada do tipo | Definição (`bancadas/<id>`) | Agentes | `gravarEm` do principal | Skills (ECC) |
|---|---|---|---|---|
| Front-end (web), Interface (mobile) | `front-end` | implementador (principal), revisor | `src/**, app/**, public/**, test/**, index.html, package.json` | 05, 06 (implementador); 08, 10 (revisor) |
| Banco de dados (web) | `banco-de-dados` | implementador, revisor | `db/**, src/db/**, test/**, package.json` | 03, 07; 07, 10 |
| API (web, mobile) | `api` | implementador, verificador, revisor | `src/**, test/**, openapi/**, package.json` | 01, 02, 05, 06; 04, 05, 10; 08, 04 |
| Publicação (mobile) | `publicacao` | implementador, revisor | `publicacao/**, app.json, eas.json, package.json` | nenhuma serve (lojas de apps) |
| Esquemático (hardware) | `esquematico` | implementador, revisor | `hw/esquematico/**, hw/bom.csv` | nenhuma serve (eletrônica) |
| Firmware (hardware) | `firmware` | implementador, verificador | `fw/**, test/**` | 05, 06, 10; 05, 10 |
| Placa (hardware) | `placa` | implementador, revisor | `hw/placa/**` | nenhuma serve (placa de circuito) |

Mapeamento tipo → bancadas: `BANCADAS_DO_TIPO` em `src/projects/manager.ts` (`[nome no projeto, ícone, definição]`). O id da instância é o slug do nome (o front usa esse id: `interface`, `publicacao`...); só a Interface aponta para uma definição de outro id (`front-end`), para não manter duas bancadas de telas quase iguais. O verificador entra onde há contrato ou caso de borda para conferir de forma independente (API, Firmware); nas outras, um revisor só de leitura. O primeiro `gravarEm` de pasta define o arquivo de plano (ex.: `hw/esquematico/PLANO-esquematico.md`).

## Instância e execução (src/projects)

A instância projeto × bancada mora na tabela `project_benches` (estado, etapas, agentes, decisões, arquivos, diagramas, pergunta pendente, snapshots). Bancadas do tipo sem definição na biblioteca entram com `definida: false` e não iniciam. Iniciar uma bancada (`POST /api/projects/:id/benches/:bid/start`) roda o agente principal numa sessão própria do núcleo, com `system` = `promptDoAgente`, ferramentas do papel e `writePaths` = `gravarEm`, e tira snapshot da pasta do projeto antes e depois (restaurar: `POST .../benches/:bid/restore`). O agente pode apresentar diagramas com um bloco ```diagrama na saída (instrução no `system`). Detalhes: docs/API.md.

## Segurança da biblioteca

`skills.dir` precisa ficar dentro da biblioteca; o manifesto ECC adulterado recusa a bancada; ids, caminhos e `gravarEm` são validados com mensagem clara.
