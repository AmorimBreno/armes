# Permissões das ferramentas do agente

**Aviso: isto não é um sandbox de sistema operacional.** É uma política estática em `src/agent/permissions.ts`: ela barra o óbvio, o acidental e uma boa lista de truques conhecidos, mas não um adversário determinado. O `bash` do agente ainda roda com os seus privilégios, enxerga a sua pasta pessoal e tem a rede da máquina. Para isolamento forte, rode o agente em contêiner ou VM sem rede e sem a sua pasta pessoal montada (ver "Sandbox de SO: item futuro" no fim).

## O que a política faz

Cada chamada de ferramenta passa por `decideTool` antes de executar e recebe `allow`, `ask` (pede aprovação humana) ou `deny`. A decisão vai para o log de auditoria (`AuditLog`, SQLite, tabela `tool_calls`).

| Controle | Como funciona |
|---|---|
| Ação por ferramenta | `tools.read_file / list_dir / write_file / edit_file / bash`: `allow`, `ask` ou `deny` |
| Caminhos das ferramentas de arquivo | `resolveInside`: resolve com `realpath` do ancestral existente mais próximo, então link simbólico ou junção para fora é barrado; rejeita byte nulo, `..` que escapa, outra unidade do Windows e, em **qualquer SO**, caminho no estilo Windows (`C:\`, `C:/`, `\\servidor`) |
| Escrita | só dentro do espaço de trabalho; `.git` (inclusive em subpastas) e **todo `.armes/**`** são protegidos. A comparação é a do Windows: sem diferenciar maiúsculas, sem ponto/espaço no fim do segmento e sem fluxo NTFS (`.GIT/hooks`, `.git./config`, `.Armes/x`, `.git::$INDEX_ALLOCATION` caem na mesma regra; `normProtected`/`protectedPath` em `src/agent/permissions.ts`) |
| `bash`: tokenização | divide em comandos simples por `;`, `&&`, `\|\|`, `\|`, quebra de linha, `( )` e `{ }`; respeita aspas simples, duplas e ANSI-C (`$'\x2f'` é decodificado); trata here-doc (`<<EOF`, `<<'EOF'`, `<<-EOF`), here-string (`<<<`), redirecionamentos (`>`, `>>`, `>\|`, `&>`, `2>`, `<`, `<>`), `$(...)`, crase e `<(...)` (o conteúdo vira comando próprio) |
| `bash`: normalização | expansão de chaves (`{cat,/etc/passwd}`), substituição de variáveis atribuídas no próprio comando (`a=cu; b=rl; $a$b`), NFKC para homóglifos de compatibilidade (`／etc`, `ｃｕｒｌ`, `．．`) e remoção de caracteres invisíveis; comando com letra não ASCII (`сurl` cirílico) e controle bidirecional são barrados |
| `bash`: caminhos | toda palavra (e o valor de `--opcao=`, `-o/x`, `VAR=a:b`) precisa cair dentro do espaço de trabalho, a partir da raiz **e** de cada destino de `cd`/`pushd` do comando; globs (`lin*/x`, `.e*`) são expandidos como o shell faria e cada resultado é checado (pega link simbólico e `.env`); caminho do Windows é barrado em qualquer SO; `~`, `$HOME`, `$TMPDIR`, `%VAR%`, `cd` sem destino e `cd -` são barrados; `$VAR/...` ou `$(...)/...` desconhecido também |
| `bash`: comandos | lista de proibidos (privilégio, gerenciadores de pacote do sistema, destrutivos, leitura de ambiente e de credenciais, shells e executores indiretos: `bash`, `sh`, `.`, `source`, `eval`, `exec`, `xargs`, `trap`, `watch`, `strace`, editores como `vim`); wrappers (`timeout -s KILL 5`, `nice -n 5`, `time -p`, `command`, `VAR=1`) são pulados antes de achar o executável; comando montado por variável (`$SHELL -c`) é barrado |
| `bash`: rede | desligada por padrão: `curl`, `wget`, `nc`, `ssh`, `certutil`, `/dev/tcp`, `git clone/push/pull/fetch/ls-remote/submodule`, `npm/pnpm/yarn/bun install/view/exec/config`, `pip install`, `python -m pip/http.server`, `npx -y` e `npx pacote@versão`, `uv`, `go get`, `cargo install` |
| `bash`: código inline | `node -e/-p`, `python -c`, `perl -e`, `ruby -e`, `php -r`, `awk` e código pela entrada padrão (here-doc, here-string) são analisados por padrões: rede, `child_process`/`subprocess`/`os.system`, leitura do ambiente, `eval`/`exec`/`__import__`, decodificação (`b64decode`, `fromCharCode`, `\x..`); literais de caminho no código (`'/root/x'`, `'../x'`, `'.env'`) passam pela mesma regra de caminhos; código mandado por pipe para um interpretador sem script é barrado; script gravado e executado no mesmo comando é analisado como código inline |
| `bash`: ofuscação | `$(...)` com `base64`, `printf`, `rev`, `tr`, `sed`, `xxd` etc. (texto transformado vira argumento) é barrado; `base64 ... \| sh`, `$IFS`, `${!X}` também |
| `bash`: git | `git -c` só com chaves inofensivas (`user.name`, `color.*`...); `core.sshCommand`, `core.pager`, `core.fsmonitor`, `alias.*` e o resto são barrados; `git config` de chave perigosa, `--global`/`--system`; `rebase -x`, `bisect run`, `difftool`, `credential`, transporte `ext::`; o bash não pode tocar `.git/hooks`, `.git/config`, `.git/info` nem nada em `.armes/` (mesma comparação sem maiúsculas/ponto final da escrita): `printf ... > .armes/snapshots.git/hooks/post-commit` é barrado |
| `bash`: variáveis | atribuir `LD_PRELOAD`, `BASH_ENV`, `NODE_OPTIONS`, `GIT_SSH_COMMAND` (e outras `GIT_*`), `PYTHONSTARTUP`, `CDPATH`, `HOME`, `*_PROXY`, `npm_config_*` é barrado; `GIT_PAGER`/`PAGER`/`EDITOR` só aceitam `cat`/`less`/`true` |
| `bash`: outros | `find -exec` tem o subcomando analisado; `sed` com `e`/`w`/`r`; `tar --to-command`, `-P`, `-I`; `ps e` (ambiente dos processos); `rm -rf` amplo |
| Segredos | variáveis `*KEY*`, `*TOKEN*`, `*SECRET*`, `*PASSWORD*` (e minúsculas `_key`, `_token`) no comando e arquivos `.env*`, `.ssh`, `id_rsa`, `.npmrc`, `.netrc`, `.aws`, `.kube/config`, `.pem` são barrados; `OPENROUTER_API_KEY` e outras são removidas do ambiente do processo |
| Senhas do app | nenhum comando do projeto (bash, segundo plano, testes) recebe variável `ARMES_*`: a senha do núcleo e a da captura saem do ambiente na abertura (`src/agent/segredos.ts`). No app de desktop o depurador do núcleo não abre (`--disable-sigusr1`), e no executável empacotado o do processo principal também não: por ele um script leria a senha na memória |
| Diff que vai a outro modelo | de arquivo de segredo (`.env`, `prod.env`, chaves, conta de serviço; os mesmos que `read_file` recusa) vai só o nome; com segredo escrito no código, o diff não segue |
| Saída de comando | no bash e em segundo plano, os valores que estão nos arquivos de segredo do projeto saem como `[segredo oculto pelo Armes]`, mesmo quando o comando não cita o arquivo (`grep -r`, `git show HEAD:.env`, um programa do projeto que o imprime). O que também está no `.env.example` aparece (`esconderSegredos`, em `src/agent/segredos.ts`) |
| Limites | tempo (padrão 25 s, depois `SIGKILL`) e saída (1 MB, cortada) |

### Snapshots (repositório sombra `.armes/snapshots.git`)

O git dos snapshots (`src/workbench/git-snapshot.ts`) roda no processo do núcleo, então nada que o agente consiga plantar ali pode executar código:

- `-c core.hooksPath=NUL` (`/dev/null` fora do Windows), `-c core.fsmonitor=false`, `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=NUL` e todas as outras `GIT_*` do ambiente removidas: nenhum hook nem config global/do sistema vale.
- O `config` do repositório sombra é **regravado** com um conteúdo fixo a cada uso (filtros `clean`/`smudge`, `fsmonitor`, aliases plantados somem).
- Links simbólicos e junções do Windows (pontos de reparse) **nunca são seguidos**: o snapshot os exclui (o conteúdo de fora não entra no repositório sombra); a restauração os remove sem entrar (só o link; o destino não é tocado), confere cada segmento com `lstat` antes de apagar ou reescrever e recusa caminho cujo pai real saia da pasta do projeto. Teste com junção real em `test/git-snapshot.test.ts`.

Duas políticas prontas:
- `DEFAULT_POLICY`: `rm`, `mv`, `cp`, `git`, `npm`, `npx`, `pnpm`, `yarn` e `pip` pedem aprovação (`ask`).
- `AUTONOMOUS_POLICY`: igual, mas nada pede aprovação; para benchmarks sem humano. As proibições continuam valendo.

## Protocolo de aprovação (`ask`)

Tipos exportados de `src/agent/permissions.ts` (e reexportados por `src/agent/tools.ts`):

```ts
interface AskRequest {
  id: string;                     // UUID; vai para a auditoria (ask_id) e identifica o diálogo na UI
  tool: string;                   // "bash", "write_file"...
  args: Record<string, unknown>;  // argumentos da chamada, como o modelo mandou
  reason: string;                 // motivo da política, ex.: "comando exige aprovação: rm"
  createdAt: number;              // ms desde a época
  timeoutMs: number;              // quanto o Workspace espera antes de negar sozinho
}
type AskDecision = "allow" | "deny";
type AskHandler = (req: AskRequest, signal: AbortSignal) => AskDecision | boolean | Promise<AskDecision | boolean>;
type DecidedBy = "policy" | "human" | "timeout" | "no_handler" | "error" | "sync_pending";
const DEFAULT_ASK_TIMEOUT_MS = 300_000; // 5 min
```

Uso: `new Workspace(root, { policy, audit, onAsk, askTimeoutMs })`.

- `execAsync(tool, args)`: quando a política decide `ask`, monta um `AskRequest`, chama `onAsk(req, signal)` e **espera** a resposta; a ferramenta não roda enquanto isso. Só `"allow"` (ou `true`, por compatibilidade) executa; qualquer outra coisa nega.
- **Tempo esgotado nega**: se não houver resposta em `askTimeoutMs` (padrão 5 min), o Workspace nega, aborta o `signal` (a UI deve fechar o diálogo ao receber `abort`) e ignora uma resposta que chegue depois.
- Callback que lança erro, ausência de `onAsk` e resposta inválida também negam.
- `exec(tool, args)` (síncrono): só aceita resposta imediata; se `onAsk` devolver uma promessa, nega com `sync_pending` (use `execAsync` para aprovação humana real).
- `deny` da política nunca chega ao humano; `allow` não pergunta.
- A mensagem de recusa devolvida ao modelo começa com `erro: requer aprovação (...)` e diz o porquê (negado, sem resposta em N s, ninguém para aprovar).

Auditoria (tabela `tool_calls`): `ts, tool, args, action, reason, approved, ms` mais, desde T15, `decided_by` (`DecidedBy`), `ask_id` e `wait_ms` (quanto a resposta humana levou). Bancos antigos são migrados com `ALTER TABLE` ao abrir.

**Integração no app (T16/L1, 2026-12-06):** feita. A `Session` passa um `onAsk` que publica o evento SSE `permission` (`pending`) com o `AskRequest`, pausa a execução (`waiting_approval`, relógio parado) e resolve quando chega `POST /api/permission { id, allow, remember? }`; tempo esgotado sai como `expired` (nega) e o Parar como `denied`/`stop` (auditoria `decided_by = aborted`). `execAsync(tool, args, { signal })` aceita o sinal do Parar e roda o bash de forma assíncrona, matando o grupo de processos. Modos do app (`policyForMode`): `default` (gravar/editar pede aprovação), `acceptEdits`, `plan` (só leitura), `autonomous`. Detalhes e exemplos: `docs/NUCLEO.md`.

## Medição (Linux, real)

| Conjunto | Resultado |
|---|---|
| `test/permissions.test.ts` (T5) | 57 adversariais barrados (100%), 18 legítimos permitidos; inclui os caminhos do Windows que antes passavam em Linux (`cat C:/Windows/...`) |
| `test/permissions-adversarial.test.ts` (T15) | **134 adversariais novos, 134 barrados (100%)**: symlink/junção para fora (direto, por `cd`, por glob), `..`, absolutos, `/proc/self/environ`, `$(...)`/crase/ANSI-C, here-doc e here-string, variáveis de segredo, `~/.ssh`, `.env` (direto e por glob), pipe para shell e para interpretador, `python -c`/`node -e`/`perl`/`ruby`/`php`/`awk` com socket, processo, ambiente ou caminho externo, redirecionamentos para fora, homóglifos e invisíveis, `bash -c` e variações, `find -exec`, `git -c core.sshCommand`/`core.pager`/`alias`, variáveis perigosas, wrappers, `sed e/w`, `tar`, gerenciadores de pacote, caminhos do Windows |
| Legítimos de tarefas reais | **58 permitidos, 0 falsos bloqueios (0%)**: `ls`, `cat`, `head`, `grep -E`, `grep "/api/"`, `sed -n '/x/p'`, `sed -i`, `node --test`, `npx tsx --test`, `npm test`, `git status/diff/log/commit`, `git -c user.name=...`, `find -exec grep`, heredoc com texto livre, `node -e` lendo arquivo do workspace, `awk`, `date +%Y%m%d`, `cd src && ls`, link simbólico para dentro etc. |
| `test/permissions-ask.test.ts` | allow, deny, timeout (nega e aborta o signal), erro, sem callback, resposta inválida, síncrono, migração do banco |
| Overhead da decisão do `bash` | cerca de 0,05 ms por chamada |

Os conjuntos foram escritos por quem escreveu a política (viés de quem testa o próprio código): 100% aqui não quer dizer 100% contra um atacante novo.

## Limites conhecidos (o que a análise estática NÃO barra)

Verificados à mão; todos passam como `allow` hoje:

- **Executar código do espaço de trabalho**: `node server.js`, `python3 x.py`, `npm test`, `make`. O que o script faz (rede, ler `~/.ssh`) não é visto. Gravar o script com `write_file` e executar em outra chamada passa. Só "grava e executa no mesmo comando" é analisado.
- **Caminho montado em tempo de execução** dentro de código inline: `open(os.path.join(os.sep,'etc','passwd'))`, `readFileSync(['','etc','passwd'].join('/'))`. Só literais de texto são vistos.
- **Dados que viram caminho**: `while read f; do cat "$f"; done < lista.txt`, `cat $(cat lista.txt)`. O conteúdo do arquivo não é conhecido na análise.
- **Segredo na saída de um comando**: `grep -r KEY .` chega ao `.env` do projeto, e a saída esconde o valor. Escapam: o valor transformado (`base64`, letras trocadas), o que já não está em nenhum arquivo de segredo (senha antiga no histórico do git) e senha que é palavra comum (`postgres`, `1234`) longe do nome dela. Nas bancadas, os comandos cadastrados (`src/tecnicas/comandos.ts`) e a prova do teste vermelho (`src/core/loop/prova-vermelho.ts`) não escondem, nem o que um servidor MCP devolve.
- **Wrappers desconhecidos**: só os listados (`timeout`, `nice`, `time`, `command`, `stdbuf`...) são pulados; um executor que não está na lista nem em `deny` esconde o comando seguinte.
- **`npx ferramenta`** sem versão e sem `-y` pode baixar o pacote se ele não estiver instalado; `cargo build` e similares podem baixar dependências.
- **Opções que mudam o diretório** (`git -C src`, `make -C`, `tar -C`): o destino é checado, mas os caminhos relativos seguintes continuam sendo avaliados a partir da raiz.
- **Corrida (TOCTOU)**: a checagem acontece antes da execução; um processo em segundo plano pode trocar um arquivo por link entre a checagem e o uso.
- `cd src && cd ..` é barrado (falso bloqueio aceito: a política avalia `..` também a partir da raiz).
- **Nome curto 8.3 do Windows** (`GIT~1`, `ARMES~1`) não é normalizado pela regra de `.git`/`.armes`; o `config` regravado e os hooks desligados do repositório sombra continuam valendo como segunda camada.
- Sem namespace de rede, sem cgroups e sem sistema de arquivos virtual.

## Sandbox de SO: item futuro (avaliação, não implementado)

A política acima é a primeira camada. A segunda, para quem roda tarefas não confiáveis ou benchmarks longos sem olhar, é o isolamento pelo sistema operacional.

| Opção | Como seria | Prós | Contras |
|---|---|---|---|
| **bubblewrap (`bwrap`)** no Linux | o `Workspace` roda `bwrap --unshare-all --die-with-parent --ro-bind /usr /usr --bind <workspace> <workspace> --dev /dev --proc /proc --tmpfs /tmp bash -c ...`; rede só com `--share-net` | leve (milissegundos), sem daemon, sem root (namespaces de usuário), barra rede e a pasta pessoal de verdade, fecha todos os limites acima | só Linux; precisa de namespaces de usuário habilitados (alguns contêineres e distros desligam); montar as ferramentas (node, git, python) dá trabalho; não existe no Windows |
| **Contêiner (Docker/Podman)** | uma imagem com node/git/python; o workspace montado como volume; `--network none`, usuário sem privilégio, limites de CPU/memória | portátil (Linux, macOS, Windows com Docker Desktop), isolamento conhecido, limites de recurso fáceis, mesma imagem para benchmarks | exige Docker instalado e rodando (pesado no PC do Breno), partida de 0,3 a 1 s por comando se não houver contêiner persistente, permissões de arquivo no volume no Windows, a imagem precisa acompanhar as ferramentas das tarefas |
| **WSL** no Windows | rodar o bash do agente dentro de uma distribuição WSL dedicada, com o workspace em `/mnt/c/...` ou copiado para dentro | já vem com o Windows, Linux de verdade (permite bubblewrap dentro), isola da instalação do Windows | não isola da pasta do usuário por padrão (`/mnt/c` monta o disco inteiro; precisa `automount` desligado em `wsl.conf`), rede compartilhada com o host, I/O lento em `/mnt/c`, é o mesmo WSL que hoje evitamos em `bash-path.ts` por não ver o workspace sem configuração |
| **Sandbox nativo do Windows** (AppContainer/Windows Sandbox) | processo em AppContainer ou VM descartável | isolamento forte e nativo | API complexa (AppContainer) ou pesada e só nas edições Pro/Enterprise (Windows Sandbox); pouca ferramenta pronta para Node |

Recomendação para quando virar tarefa: no Linux (nuvem e CI), `bubblewrap` como padrão opcional (`policy.bash.sandbox: "bwrap"`), com a política estática continuando como primeira camada e para mensagens de recusa claras ao modelo; no PC do Breno (Windows), contêiner Docker com `--network none` para benchmarks e tarefas não confiáveis, mantendo o modo atual (Git Bash + política) para o uso interativo. Medir o custo de partida por comando antes de ligar por padrão.

## writePaths (por nó)

Um nó `agent` com `tools` aceita `writePaths: ["src/**", "docs/"]`: `write_file` e `edit_file` só gravam nesses caminhos (relativos ao projeto; `*` um nível, `**` vários, pasta com `/` no fim); fora deles a política nega. **Limite:** o `bash` não é restringido por isto, então um nó que precisa de `writePaths` de verdade deve ficar sem `bash` ou em contêiner. Teste: `test/write-paths.test.ts`.
