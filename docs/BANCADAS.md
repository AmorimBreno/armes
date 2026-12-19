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
| chefe | — | — | **não entra em bancada**: é o chefe do projeto (um por projeto, o chat do projeto; ver API.md, "Chefe do projeto e chat global") |

Regras: um agente principal por bancada; cada agente carrega só as skills listadas para ele; `gravarEm` limita onde ele escreve (via `writePaths`; o bash não é restringido por isso). Começar com um principal; especialistas extras e delegação só depois de medir. O verificador independente é o caso mais forte.

## Tipos de projeto e bancadas sugeridas

web: Front-end, Banco de dados, API · mobile: Interface, API, Publicação · hardware: Esquemático, Firmware, Placa. Todas têm definição:

| Bancada do tipo | Definição (`bancadas/<id>`) | Agentes | `gravarEm` do principal | Skills (ECC) |
|---|---|---|---|---|
| Front-end (web), Interface (mobile) | `front-end` | designer, infra-front, implementador (principal), verificador-design, revisor* | `src/**, app/**, public/**, test/**, index.html, package.json, plano/**` | 09 (infra-front); 08, 10 (implementador, revisor) |
| Banco de dados (web) | `banco-de-dados` | implementador (principal), revisor* | `db/**, src/db/**, test/**, package.json` | 03, 07 (implementador); 07, 09, 10 (revisor) |
| API (web, mobile) | `api` | implementador (principal), verificador*, revisor* | `src/**, test/**, openapi/**, package.json` | 01, 02, 04, 05, 06, 08 (implementador); 04, 05, 10 (verificador); 08, 04, 09 (revisor) |
| Publicação (mobile) | `publicacao` | implementador (principal), revisor* | `publicacao/**, app.json, eas.json, package.json` | nenhuma serve (lojas de apps) |
| Esquemático (hardware) | `esquematico` | implementador (principal), revisor* | `hw/esquematico/**, hw/bom.csv` | nenhuma serve (eletrônica) |
| Firmware (hardware) | `firmware` | implementador (principal), verificador* | `fw/**, test/**` | 10 (implementador, verificador) |
| Placa (hardware) | `placa` | implementador (principal), revisor* | `hw/placa/**` | nenhuma serve (placa de circuito) |

Mapeamento tipo → bancadas: `BANCADAS_DO_TIPO` em `src/projects/manager.ts` (`[nome no projeto, ícone, definição]`). O id da instância é o slug do nome (o front usa esse id: `interface`, `publicacao`...); só a Interface aponta para uma definição de outro id (`front-end`), para não manter duas bancadas de telas quase iguais. `*` Agentes auxiliares (`verificador` e `revisor` das bancadas sem fases, além do `revisor` da `front-end`) estão declarados no YAML para etapas futuras, mas **ainda não executam automaticamente**: hoje `benchWorkflow` roda apenas o agente `principal` nas bancadas sem `fases:`, e o único verificador executado automaticamente é o `verificador-design` nas fases da `front-end`. O primeiro `gravarEm` de pasta define o arquivo de plano padrão quando `plano:` não é informado (ex.: `hw/esquematico/PLANO-esquematico.md`).

## Instância e execução (src/projects)

A instância projeto × bancada mora na tabela `project_benches` (estado, etapas, agentes, decisões, arquivos, diagramas, pergunta pendente, snapshots). Bancadas do tipo sem definição na biblioteca entram com `definida: false` e não iniciam. Iniciar uma bancada (`POST /api/projects/:id/benches/:bid/start`) roda o agente principal numa sessão própria do núcleo, com `system` = `promptDoAgente`, ferramentas do papel e `writePaths` = `gravarEm`, e tira snapshot da pasta do projeto antes e depois (restaurar: `POST .../benches/:bid/restore`). O agente pode apresentar diagramas com um bloco ```diagrama na saída (instrução no `system`). Detalhes: docs/API.md.

Para pôr mais uma bancada num projeto que já existe: `POST /api/projects/:id/benches { id }` (botão "Adicionar bancada" no Resumo do projeto). Só aceita definições da biblioteca cujos `tipos` incluem o tipo do projeto (422 se não), e recusa a que o projeto já tem (409). O projeto só referencia a definição; ela continua fora dele.

## Descoberta em fases (bancada Front-end)

Uma bancada com `fases:` no YAML (hoje só a Front-end, `bancadas/front-end/bancada.yaml`) não vai direto ao código: conduz uma descoberta com o usuário e só depois implementa, uma intenção por execução. Lógica pura em `src/projects/fases.ts`; o ProjectManager só cola.

- **Fases**: Referências, Design system, Animações, Fluxo do usuário (designer), Infraestrutura (infra-front), Resumo e tarefas (designer) e as quatro de implementação: Layout em mockup, Elementos, Animações na interface, Detalhes (implementador). Cada fase tem `agente`, `objetivo`, `entrega`, `guias` (arquivos da pasta da bancada: `guias/animacao.md`, `guias/infra.md`, `guias/implementacao.md`, `guias/design-verificacao.md`) e `verificar`.
- **Uma execução por passo, o plano é a memória**: o agente lê o plano (`plano/front-end.md`, criado a partir de `modelo-plano.md`) e termina com `perguntar` (cartão com opções, a recomendada destacada, escolha múltipla, resposta livre e imagens anexadas) ou `concluir_fase` (cartão com duas ações: **Aprovar e seguir** / **Pedir ajuste**; o antigo botão "Pular para a implementação" não aparece em cartões novos, apenas continua aceito em cartões antigos salvos). As duas encerram a execução; a resposta do usuário começa a próxima. Fechar e abrir o app mantém o cartão respondível.
- **Tarefas**: na fase Resumo o designer registra as tarefas de cada fase de implementação com `definir_tarefas`. Cada tarefa roda numa execução própria, só com o foco dela; no fim de cada fase há um cartão de checkpoint.
- **Verificador de design**: depois de cada entrega com `verificar: true`, o `verificador-design` avalia contra os critérios da fase (quando declarados em `criterios:`, como em `layout`, que verifica mockup neutro sem cobrar caráter visual final nem tipografia final) ou contra o guia de verificação de design e responde `VEREDITO: aprovado | corrigir`. "corrigir" volta ao autor com as correções (até 2 rodadas); o cartão da fase leva o parecer. Pela regra `outroProvedorQue`, o código escolhe automaticamente um modelo de outro fabricante disponível no catálogo e grava na instância (`b.fase.modelos`), sem parar a bancada em um cartão de escolha de modelo (se não houver outro fabricante disponível, segue no mesmo provedor com aviso).
- **Imagens**: o usuário anexa referências no cartão (vão para `referencias/`, `POST /api/projects/:id/asset`); `ver_imagem` mostra referências e capturas ao modelo; no app de desktop, `capturar_tela` desenha uma página do projeto ou um artefato numa janela escondida (`desktop/src/captura.cjs`: partição própria, rede só https e arquivos da pasta, token próprio) e grava o PNG em `capturas/`. Sem o app (modo servidor, testes) o verificador avalia pelo código e diz isso no parecer.
- **Estado**: `b.fase` na instância (`{ atual, aprovadas, puladas, tarefas, passo, modelos }`); `GET` do projeto devolve `fase: { atual, nome, aprovadas, passo: { tipo, agente, rodada, tarefa } }` e o app mostra "Fase atual: …" na bancada.

## Editar, criar e versionar (aba Configurar e Configurações > Bancadas)

- **Duas bibliotecas**: as embutidas (`bancadas/` do repositório, somente leitura) e as do usuário (`<dados>/bancadas`, gravadas pelo editor). Uma bancada do usuário com o mesmo id de uma embutida a **sobrepõe**: editar uma bancada do Armes grava a sua cópia e é ela que vale dali em diante, para todos os projetos que referenciam o id. Para voltar à do Armes, apague a pasta da cópia em `<dados>/bancadas/<id>` (o app relê ao subir).
- **Criar**: "Nova bancada" (em branco, com um agente principal implementador gravando em `src/**` e `test/**`, servindo a **todos os tipos** de projeto até você restringir `tipos`; antes nascia com `tipos: []` e não podia ser anexada) ou "Duplicar" (cópia com outro id, versão 1). Uma bancada nova fica na biblioteca; os projetos usam as do mapeamento `BANCADAS_DO_TIPO`, então uma nova só entra num projeto quando o mapeamento (ou um id sobreposto) aponta para ela.
- **Validar**: o editor grava numa pasta temporária e passa pelo mesmo carregador da biblioteca (um principal, sem `chefe`, `gravarEm` relativo, prompts até 8000 caracteres, etapas de 1 a 200 caracteres, campos desconhecidos recusados). Só depois troca o arquivo, de forma atômica.
- **Versões**: editar uma bancada usada por projetos pede a escolha: aplicar a todos (vale já) ou criar uma nova versão (`versao` + 1; a anterior vai para `versoes/<n>/` e as instâncias que já rodaram ficam presas nela, `versaoFixa`). Instâncias ainda paradas seguem a nova.
- **Agentes**: papel, nível, modelo fixo (vale se estiver no catálogo), ferramentas (padrão do papel, todas, só leitura ou escolhidas), `gravarEm`, principal e prompt. Skills por agente são do registro (Configurações > Skills) e valem na hora.
- **Técnicas por bancada** (`tecnicas: [ids]`): comandos, MCP, verificador, perfil de agente e perfil de ferramentas. Regras em docs/API.md, "Configurar a bancada".
- **Propostas**: o agente principal pode propor um especialista (`propor_agente`); aprovado, entra na definição pelo mesmo validador, nunca como principal, com `gravarEm` dentro do que o principal já grava (ou `.scratch/**`). Como a definição é compartilhada, a aprovação com escopo `bancada` (agente, comando/MCP ligado na bancada) mostra no cartão "usada por N projetos" e, se outros projetos a usam, sobe a versão como o editor ("nova versão"). Escopo `projeto` **não** toca na definição: a técnica/skill fica no registro do projeto (`projects.extras`) e vale só nele.
- **Estado da instância**: iniciar zera o progresso (etapas) da execução nova; Parar/arquivar durante o snapshot de antes desfaz o início; terminar `done` sem gravar nada marca `semAlteracoes` ("concluída sem alterações"); restaurar um snapshot recalcula `files` pelo disco e volta a bancada a não concluída (`restaurado`). "Aplicar a todos" atualiza etapas e `versao` das instâncias paradas ou concluídas.

## Segurança da biblioteca

`skills.dir` precisa ficar dentro da biblioteca; o manifesto ECC adulterado recusa a bancada; ids, caminhos e `gravarEm` são validados com mensagem clara.
