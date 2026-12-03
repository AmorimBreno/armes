# Permissões das ferramentas do agente

**Aviso: isto não é um sandbox de sistema operacional.** É uma política estática em `src/agent/permissions.ts`: ela barra o óbvio e o acidental, não um adversário determinado (o `bash` do agente ainda roda com os seus privilégios). Para isolamento forte, rode o agente em contêiner ou VM sem rede e sem a sua pasta pessoal montada.

## O que a política faz

Cada chamada de ferramenta passa por `decideTool` antes de executar e recebe `allow`, `ask` (pede aprovação humana) ou `deny`. A decisão vai para o log de auditoria (`AuditLog`, SQLite, tabela `tool_calls`: hora, ferramenta, argumentos, ação, motivo, aprovada ou não, duração).

| Controle | Como funciona |
|---|---|
| Ação por ferramenta | `tools.read_file / list_dir / write_file / edit_file / bash`: `allow`, `ask` ou `deny` |
| Caminhos | `resolveInside`: resolve com `realpath` do ancestral existente mais próximo, então link simbólico ou junção para fora é barrado; rejeita byte nulo, `..` que escapa e outra unidade do Windows |
| Escrita | só dentro do espaço de trabalho; `.git` é protegido |
| `bash`: caminhos | todo token que parece caminho (absoluto, `~`, `C:\`, `$HOME`, `%VAR%`, `..` que escapa) precisa cair dentro do espaço de trabalho; vale também para alvos de `>`, `>>` e `<` e para `cd` |
| `bash`: comandos | lista de proibidos (privilégio, destrutivos, leitura de ambiente, shells aninhados, `eval`, `xargs`), analisando cada comando simples depois de `;`, `&&`, `\|`, `$(...)` e crase, ignorando prefixos `VAR=1`, `timeout`, `command` e o caminho do executável |
| `bash`: rede | desligada por padrão: bloqueia `curl`, `wget`, `nc`, `ssh`, `/dev/tcp`, `git clone/push/pull/fetch`, `npm/pip install` e `node -e`/`python -c` com rede, `child_process` ou leitura do ambiente |
| Segredos | variáveis `*_KEY`, `*_TOKEN`, `*_SECRET` no comando e arquivos `.env`, `.ssh`, `.npmrc`, `credentials` são barrados; `OPENROUTER_API_KEY` e outras são removidas do ambiente do processo |
| Limites | tempo (padrão 25 s, depois `SIGKILL`) e saída (1 MB, cortada) |

Duas políticas prontas:
- `DEFAULT_POLICY`: `rm`, `mv`, `cp`, `git`, `npm`, `npx`, `pnpm`, `yarn` e `pip` pedem aprovação (`ask`).
- `AUTONOMOUS_POLICY`: igual, mas nada pede aprovação; para benchmarks sem humano. As proibições continuam valendo.

## Aprovação (`ask`)

`Workspace` aceita `onAsk`. `exec` (síncrono) só executa se `onAsk` devolver `true` na hora; `execAsync` espera a promessa, e o comando não roda enquanto isso. Sem `onAsk`, `ask` vira recusa.

**Ainda não ligado:** a pausa do grafo de workflow e o diálogo de aprovação na UI. O ponto de integração é passar um `onAsk` que emita um evento de aprovação e resolva quando o usuário responder.

## Limites conhecidos

- A análise do `bash` é por texto: uma ofuscação suficientemente criativa (variável montada em partes, script gravado e depois executado por `node arquivo.js`) passa. `node arquivo.js` com `fetch` dentro não é barrado.
- `node -e`/`python -c` só são inspecionados por padrões de texto.
- Sem namespace de rede, sem cgroups e sem sistema de arquivos virtual.
- Testado só no Windows (Git Bash); o Linux deve funcionar igual, mas não foi executado aqui.

## Medição

`test/permissions.test.ts`: **57 comandos adversariais barrados (100%)**, 18 comandos legítimos de tarefas reais que continuam permitidos, links simbólicos/junções, escrita em `.git`, timeout, corte de saída, vazamento de variável de ambiente, fluxo de aprovação síncrono e assíncrono e auditoria. Overhead da decisão do `bash`: **0,18 ms por chamada**.
