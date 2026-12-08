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

web: Front-end, Banco de dados, API · mobile: Interface, API, Publicação · hardware: Esquemático, Firmware, Placa. Hoje existem `api` (web, mobile) e `banco-de-dados` (web); as demais ainda não.

## Segurança da biblioteca

`skills.dir` precisa ficar dentro da biblioteca; o manifesto ECC adulterado recusa a bancada; ids, caminhos e `gravarEm` são validados com mensagem clara.
