# pbakaus/impeccable

Commit `d6b483b8a53d48b1df8397bac117201d7f165ad6`, de Paul Bakaus. Versão da skill: 4.13.20. Nada do repositório foi executado.
Cópia em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/impeccable` (temporária).

## Licença

Apache 2.0 (`LICENSE`, "Copyright 2025 Paul Bakaus"). A pasta da skill não traz licença própria, só `license: Apache 2.0`
no cabeçalho. Para redistribuir:

- entregar cópia do `LICENSE` e do `NOTICE.md` junto (os dois ficam na raiz, fora da skill);
- marcar arquivo modificado e manter os avisos de direito autoral;
- não usar o nome como marca nossa.

O `NOTICE.md` diz que `reference/ios.md` e `android.md` derivam de `ehmo/platform-design-skills` (MIT). O texto da MIT não
vem junto, então convém anexá-lo. `scripts/modern-screenshot.umd.js` é código de terceiro sem licença no arquivo nem no
NOTICE. Fontes e `autoconsent` (MPL) do NOTICE são da extensão, que não entra.

## O que entra

É **uma skill só**, `impeccable`, com 24 comandos. A fonte canônica é `plugin/skills/impeccable/` (versão montada para o
Claude Code, 62 arquivos, cerca de 2,3 MB). `skill/` é o molde com `{{scripts_path}}`, e `.claude/`, `.agents/`,
`.cursor*` e afins são cópias para outros editores.

| Parte | Entra? | Especialista |
|---|---|---|
| `SKILL.md` e `reference/*.md` | sim, sem alterar | designer, ui, revisor-ui (também ux e animacao) |
| `plugin/agents/` finish-reviewer e motion-reviewer | sim, como texto de apoio | revisor-ui |
| demais agentes (asset-producer, documenter, manual-edit) | não | dependem de gerador de imagem e modo live |
| `scripts/` (lançador, live, dados de fonte) | não, na primeira versão | |
| `plugin/hooks/hooks.json` | não | |
| `crates/`, `cli/`, `extension/`, `tests/`, `demos/`, outros editores | não | |

Divisão sugerida: **designer** com `new-work*`, `shape`, `init`, `document`, `operate`, `mode-*`; **ui** com `craft-floor`,
`layout`, `typeset`, `colorize`, `harden`, `adapt`, `polish`; **revisor-ui** com `critique*`, `audit*`, `polish`.

## O que ensina, executa e exige

Ensina direção visual, construção, crítica, auditoria e acabamento de interface web e nativa (iOS, Android).

Manda executar `scripts/impeccable <verbo>` (contexto, detector, captura, medição, sorteio de direções, modo live). Esse
lançador **baixa um binário** dos releases do GitHub na primeira execução. Também pede subagentes, `AskUserQuestion`,
MCP `browser_*` se houver, `xcrun`/`adb` no nativo e, opcionalmente, geração de imagem (ferramenta própria ou
`OPENAI_API_KEY`). Há serviço pago (planos Pro/Team, `impeccable.style`), que não é obrigatório.

**No nosso app:** dá para usar. Leitura, gravação, busca, bash e captura cobrem o método; a delegação dos revisores fica
com o agente principal. Sem `scripts/`, o próprio `SKILL.md` prevê a falha do lançador: avisa uma vez, lê `PRODUCT.md` e
`DESIGN.md` e segue. Perdem-se detector, live, hooks, medições e o sorteio de direções (parte central do `new-work`).
Ligar o motor é decisão do dono; se ligar, definir `IMPECCABLE_OFFLINE=1` (corta o sorteio por API e a checagem de
versão), `DO_NOT_TRACK=1`, sem login e sem hooks. O download do binário não é desligado por essas variáveis.

## Segurança

Li o `SKILL.md`, os principais arquivos de referência (vários só em parte, o resto por busca) e trechos do lançador. O
motor em Rust e o `live-browser.js` foram apenas pesquisados por padrão, não auditados.

- **Download e execução:** `scripts/impeccable:688` e `impeccable.cmd:258`. O download é conferido por SHA-256, mas
  `IMPECCABLE_BIN`, o binário ao lado, o de `~/.impeccable/bin` e o do `PATH` rodam sem hash (`impeccable:4-19`, `:139`,
  `:567`).
- **Hooks:** `plugin/hooks/hooks.json` roda o motor no início da sessão, a cada edição e no fim. `reference/hooks.md:76`
  admite: sem sandbox e com rede.
- **Rede por padrão:** o sorteio chama `impeccable.style/api/roll` mesmo com telemetria recusada
  (`crates/context/src/concept_seed.rs:215-240`). Há checagem de versão (`context_cli.rs:1229`), que manda oferecer
  `npx impeccable update` (`:1344`).
- **Telemetria:** o registro da escolha só sai com "sim" explícito (`telemetry.rs:189`). A pergunta marca "Yes
  (recommended)" (`usage_question.rs`).
- **Envio de dados:** com login e chave ligada, sobem `DESIGN.md` e críticas (`account/src/design_sync.rs:1-5`,
  `uploads.rs:1-10`). Geração de imagem manda prompt e referências à OpenAI (`generate_image.rs:331`).
- **Gravação fora do projeto:** `~/.impeccable/`; `hooks on` pode escrever em `~/.claude/settings.json`
  (`reference/hooks.md:10`). O modo live injeta script no HTML e propõe mudar a CSP, com consentimento
  (`live-setup.md`).
- **Ocultação e propaganda:** "Do not mention hooks" (`context_cli.rs:659`, só no plugin da OpenAI na web);
  "build without announcing it" (`craft-floor.md:3`, inofensivo); fechar a resposta com convite ao "Foundations"
  (`new-work.md:157`).

Não vi pedido para ignorar as regras do usuário. O `SKILL.md` manda tratar texto de página e repositório como dado.

## Cinco ideias para os guias

1. **O modo vem da tela, não do produto.** Convencer, operar, ler ou explorar. Define quanta ousadia cabe: num painel,
   ambição é precisão; numa landing, ponto de vista.
2. **Refinar preserva, redesenhar substitui.** Nunca o meio-termo de polir um visual que será descartado. O piso de
   acabamento (contraste, estados, medida de linha) confere-se na tela renderizada, em lotes.
3. **Dois olhares isolados.** Um julga o design, outro roda as checagens mecânicas, e o primeiro não vê o segundo. Se
   não der para isolar, o relatório declara isso no topo.
4. **Revisor com contexto limpo e prova válida.** Captura ruim manda recapturar antes de opinar. O veredito é um de
   quatro (recapturar, refazer, corrigir, entregar), e a segunda passada só confere as correções pedidas.
5. **Nomear os vícios do modelo e escrever a direção antes do código.** Lista explícita de fontes e paletas-padrão, mais
   um contrato curto (tese, mundo visual, história, primeira dobra) contra o qual se revisa.
