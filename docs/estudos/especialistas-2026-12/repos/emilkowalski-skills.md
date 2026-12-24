# emilkowalski/skills

Commit `82d613b20ae1ef6e8c1951232d8f8edabf784f95` (17/12/2026, autor Emil Kowalski). Cópia parcial (1,1 MB com o `.git`) em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/emilkowalski-skills`, pasta temporária. Nada foi executado.

## Licença

MIT, "Copyright (c) 2026 Emil Kowalski" (`LICENSE` na raiz; `plugin.json` também diz MIT). Sem NOTICE e sem licença dentro das skills. Quem redistribui precisa levar o aviso de copyright e o texto da licença em todas as cópias ou partes substanciais: copiar o `LICENSE` para `agentes/skills-externas/emilkowalski-skills/`. Sem garantia. A MIT não cede marcas: `apple-design` resume palestras da Apple, com citações, e não deve ser apresentada como material oficial.

## O que entra

São 28 skills, só Markdown (nenhum script, hook, MCP, Python, serviço pago ou chave). Entram 27; fica fora `ask-emil`.

| Especialista | Skills |
|---|---|
| `animacao` | animate, animate-expo (também `mobile`), animation-performance, animation-vocabulary, choreograph, gestures, interrupt-ui, find-animation-opportunities, improve-animations, remove-animations |
| `ui` | emil-design-eng, apple-design (ambas também `animacao`), pick-ui-library, prototype |
| `revisor-ui` | review-animations |
| `front-end` | ask-sonner, fix-layout-shift, break-ui, mobile-native (as duas últimas também `ui` ou `mobile`) |
| `designer` / `pesquisador` | ui-research |
| `mobile` | write-swift |
| Chefe | learn-taste (precisa da conversa inteira) |

Fora: `ask-emil` (roteador entre as skills, papel do Chefe), `README.md`, `marketplace.json`, `.gitattributes`, `.gitignore` e os dois `*-cheatsheet.md` da raiz (tabelas soltas que repetem as skills). Não há testes, mídia nem duplicata por editor.

## Cabe no app?

A maioria cabe só com leitura, gravação, busca e bash. Ajustes no **app**, sem tocar nos originais:

- **Invocação só pelo usuário:** `ask-emil`, `learn-taste`, `pick-ui-library`, `prototype` e `review-animations` têm `disable-model-invocation: true`. O Armes precisa decidir se o especialista pode carregá-las; senão `ui` e `revisor-ui` não as recebem.
- **"Initial Response":** quase todas mandam responder só uma frase fixa em inglês quando chamadas sem pedido. O prompt do especialista deve dizer que sempre há pedido e que a resposta é em português.
- **Caminhos relativos** (`../pick-ui-library/SKILL.md`, `STANDARDS.md`): manter os nomes das pastas e permitir ler os arquivos de apoio.
- **Navegador:** `fix-layout-shift` pede Node, `playwright-core`, Google Chrome e ffmpeg; `interrupt-ui` e `ui-research` pedem ler valores em um navegador controlado. Captura de tela sozinha não basta; sem navegador elas preveem raciocinar pelo código e dizer isso.
- **Subagentes:** só `improve-animations` (opcional na auditoria; `execute` usa worktree, `SKILL.md:65,108`). Só o principal delega: o especialista faz em série.
- **Web:** `ui-research` precisa abrir sites.

## Segurança

Não achei telemetria, envio de dados, pedido de chave, download seguido de execução, ordem para ignorar regras nem para esconder algo. Várias mandam tratar conteúdo do repositório como dado (`break-ui:36`, `fix-layout-shift:36`). A busca por caracteres invisíveis não achou nada.

Pontos de atenção:

- **Instalações:** `fix-layout-shift/SKILL.md:51` (`npm i -D playwright-core`, `npx playwright-core install ffmpeg`), sem versão travada; `animate-expo/RECIPES.md:10,259` e `SKILL.md:84` (`npx expo install`); `pick-ui-library/SKILL.md:23`. Pedir confirmação.
- **Sessão autenticada em disco:** `fix-layout-shift/SKILL.md:45` salva `auth.json` (cookies). A skill manda pôr no `.gitignore` e o usuário faz o login; o app deve conferir.
- **Leitura fora do projeto:** `learn-taste/SKILL.md:25` lê transcrições em `~/.claude/projects/`. No Armes, limitar ao histórico do próprio app.
- **Gravação de regras persistentes:** `learn-taste:58,93-99` propõe gravar em `DESIGN.md`, regras globais e `CLAUDE.md`/`AGENTS.md`, só após aprovação.
- **Edição e apagamento:** `remove-animations` edita código; `prototype:31,84` apaga a pasta de protótipo.
- **Propaganda:** rodapé com link para `aiforui.dev` em quase todas; `pick-ui-library` indica bibliotecas do próprio autor e do gosto dele, sem nomes de pacote nem versões.

## Ressalvas de conteúdo

- Limiar de arrasto não bate: `velocity > 0.11` px/ms (`emil-design-eng:441`) contra `> 500` px/s (`gestures:68`). São APIs diferentes, mas cinco vezes de diferença.
- Afirmações de versão (Motion 14.2, Swift 6.3/6.4, "WWDC 2026") não foram conferidas.
- Tudo em inglês e centrado em React/CSS.

## Cinco ideias de método

1. **Portão antes do código:** primeiro perguntar quantas vezes por dia a pessoa vê aquilo e que função o movimento cumpre. Ação de teclado não anima; "não fazer" é resultado válido, e a entrega lista o que foi recusado.
2. **Ser o usuário adverso de propósito:** dados longos, vazios e de um item só, rede lenta sem cache, clique no meio da animação. Os dados plausíveis quebram o que a demonstração esconde.
3. **Provar com o mesmo instrumento antes e depois:** o roteiro de medição é escrito antes do conserto e não muda; corrige-se a causa, nunca se esconde o sintoma.
4. **Declarar o que não dá para saber pelo código:** separar o verificado do inferido e dizer o que exige olho, câmera lenta ou aparelho real.
5. **Correção do usuário vira regra com motivo:** no nível de classe, sem inventar o porquê, propondo antes de gravar; se uma verificação automática resolve, ela vale mais que uma frase.
