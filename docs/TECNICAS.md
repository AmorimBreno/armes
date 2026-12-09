# Técnicas: como o Armes melhora conforme ganha peças novas

Uma **técnica** é uma peça versionada que muda (ou pode mudar) como os agentes trabalham: uma skill, um perfil de agente, um conjunto de ferramentas, um verificador ou um fluxo. Cada técnica vive numa pasta com um manifesto `tecnica.yaml`. O núcleo carrega as técnicas, mostra todas na tela de Configurações e **mede cada execução** com as técnicas que estavam ativas nela. A ideia: acrescentar uma técnica nova, comparar com a anterior pelos números e só então promovê-la. A promoção é sempre feita por uma pessoa; nada é promovido sozinho.

Código: `src/tecnicas/registry.ts` (carregador, validação, tipos), `src/tecnicas/metricas.ts` (medições), `src/ajustes/` (config.json e regras de uso). Rotas: `docs/API.md`, seção "Configurações". Testes: `test/config-registro.test.ts`.

## Onde ficam

O registro lê três fontes, nesta ordem (havendo id repetido, vale o primeiro e o seguinte entra em `issues`):

| Fonte | Pasta | Origem | Pode remover pela API |
|---|---|---|---|
| ECC curado | `bancadas/ecc/` (manifesto `manifest.json` com sha256) | `ecc` | não |
| Embutidas | `tecnicas/` na raiz do repositório (vai no app empacotado por `desktop/scripts/stage-core.mjs`) | `embutida` | não |
| Do usuário | `<dados>/tecnicas/` (no app de desktop: `%APPDATA%\Armes\tecnicas`) | `usuario` | sim, só skills |

`<dados>` é `ARMES_DATA_DIR`, ou a pasta do `ARMES_DB` (no desktop, a pasta de dados do usuário). O `config.json` fica na mesma pasta.

Para acrescentar uma técnica: crie `<dados>/tecnicas/<id>/tecnica.yaml` (e os arquivos que ela citar) e chame `POST /api/tecnicas/reload` (botão "Recarregar" na aba Técnicas). Skills também podem ser criadas pela tela (`POST /api/settings/skills`), que grava a pasta pelo mesmo caminho.

## Manifesto (`tecnica.yaml`)

```yaml
id: padrao-de-commits        # igual ao nome da pasta; [a-z0-9-], até 61 caracteres
tipo: skill                  # skill | tool-perfil | perfil-agente | verificador | fluxo | (tipo registrado)
versao: 1                    # inteiro ou x.y.z; suba a cada mudança que deva ser medida à parte
nome: Padrão de commits
descricao: Mensagens curtas no imperativo, em português.   # uma linha; é o que o agente lê no índice
autor: Breno                 # opcional
ativa: true                  # opcional (padrão true); o config.json pode desligar sem tocar no arquivo
escopo: [bancada]            # opcional: bancada, chat ou os dois (padrão: [bancada, chat])
# ...campos do tipo (abaixo)
```

Regras do carregador (a técnica é **recusada** com uma mensagem em `issues` se falhar alguma):

- id ausente, fora do padrão ou diferente do nome da pasta; tipo desconhecido; versão que não é inteiro nem `x.y.z`; `nome` ou `descricao` vazios.
- `metricas` no manifesto: métricas são do núcleo, nunca declaradas.
- Pasta com arquivo bloqueado (o mesmo filtro do ECC: scripts, hooks, binários, `package.json`, `.env`...).
- Campos do tipo inválidos (abaixo).

**Execução zero**: nenhuma técnica roda código ao ser carregada. Os campos são lidos como dados; o comando de um verificador é só declarado e só seria executado por um nó de workflow, passando pela política do bash (`docs/PERMISSOES.md`).

### Campos por tipo

| Tipo | Campos | O que o núcleo faz hoje |
|---|---|---|
| `skill` | `arquivo` (padrão `SKILL.md`), markdown de até 16 000 caracteres / 110 linhas, sanitizado como o ECC (sem front-matter executável, sem comentários HTML) | Entra no prompt dos agentes das bancadas onde estiver ligada. Skills do usuário entram com o texto inteiro (seção "Skills do usuário", até 12 000 caracteres somados); as do ECC entram no índice. |
| `tool-perfil` | `ferramentas` (lista de `read_file`, `write_file`, `edit_file`, `list_dir`, `bash`), `descricoes` opcional | Registrada e medida. O liga/desliga por ferramenta e por papel é o do `config.json` (aba Ferramentas). |
| `perfil-agente` | `parametros` com só estas chaves: `truncateChars`, `verifyBeforeStop`, `defaultMaxTurns`, `defaultReasoning`, `richTools`, `parity`, `stablePrefix`, `verifyResult` | Registrada e medida (a embutida `perfil-v17` espelha o perfil em uso). |
| `verificador` | `regra` (obrigatória), `comando` e `maxTentativas` opcionais | Registrada e medida; declarativa. |
| `fluxo` | `arquivo` (YAML na pasta) **ou** `workflow` (nome em `workflows/<nome>.yaml`), validado com o carregador de grafos | Registrada e medida. |

Hoje só `skill` altera o comportamento diretamente; os outros tipos ficam registrados, visíveis e medidos, para que a versão nova de um perfil, fluxo ou verificador possa ser comparada antes de virar código padrão. Ligar um desses tipos ao comportamento é o próximo passo de cada um (ver "Estender").

## Medições

Toda execução que termina (bancada ou chat do projeto, status `done`, `error`, `cancelled`...) grava uma linha, uma vez só por execução:

- `metricas_execucoes(run PK, origem 'bancada'|'chat', projeto, bancada, modelo, custo, sucesso, turnos, status, ts)`: `modelo` é o do agente que mais gastou; `custo` é o total da execução; `sucesso` = terminou `done`; `turnos` = soma dos turnos dos agentes.
- `metricas_tecnicas(run, tecnica, versao)`: as técnicas ativas naquela execução, com a versão de então. Skills contam quando estavam no prompt do agente principal da bancada; os outros tipos contam quando ativos e com o escopo da execução.

Ficam no mesmo SQLite do núcleo. `GET /api/tecnicas/:id/metricas` devolve `amostras`, `custoTotal`, `custoMedio`, `taxaSucesso` (null sem amostras), `turnosMedios`, `porVersao`, `porModelo` e as 20 últimas.

## Ciclo

1. **Adicionar**: uma técnica nova, ou uma versão nova de uma existente (suba `versao`; para comparar lado a lado, crie outro id, como `perfil-v18`).
2. **Medir**: use o sistema normalmente. A aba Técnicas mostra execuções, sucesso e custo médio; "Métricas" abre `porVersao` e `porModelo`.
3. **Comparar**: versão nova contra a anterior, com o mesmo modelo e amostras parecidas. Sucesso maior com custo e turnos parecidos (ou menores) é sinal de promoção. Para decidir com controle, rode o bench (`docs/IMPLEMENTACAO.md`) com uma e outra.
4. **Promover (manual)**: desligue a antiga (`PATCH /api/tecnicas/:id {ativa:false}` ou o interruptor) e, se a técnica muda código padrão (perfil, fluxo), leve a mudança para o código e para `tecnicas/` com a versão nova. Nada disso acontece sozinho.

## Estender

Um tipo novo é um handler registrado no carregador:

```ts
import { registrarTipo } from "../tecnicas/registry.js";

registrarTipo("prompt-de-revisao", {
  descricao: "Checklist extra que o revisor recebe.",
  validar(raw, { bad }) {
    if (typeof raw.checklist !== "string") bad("checklist precisa ser texto");
    return { checklist: String(raw.checklist ?? "").slice(0, 4000) };
  },
});
```

Registre antes do `reload()` (ou chame `POST /api/tecnicas/reload`). O tipo aparece em `GET /api/tecnicas` (`tipos`), as técnicas dele são carregadas e medidas, e o ponto de uso fica no núcleo (por exemplo, em `Ajustes.skillsDoAgente` ou no `benchWorkflow` do manager), lendo `registry.list("<tipo>")` filtrado por `ajustes.ativa(t)`.
