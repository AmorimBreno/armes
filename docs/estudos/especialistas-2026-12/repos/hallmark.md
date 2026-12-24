# Nutlope/hallmark

- Commit: `04977e15f3dfd6ee4b74c887dac3eb52665d6c92` (11/11/2026)
- Autor: Together AI e "Hallmark contributors" (conta Nutlope)
- Licença: MIT
- Cópia local: `C:\Users\breno\AppData\Local\Temp\claude\s\375292949410\scratchpad\repos\hallmark` (esparsa; pasta temporária, copiar antes de limpar)

## Licença

`LICENSE` na raiz e `skills/hallmark/LICENSE` são idênticos. Não há NOTICE. Quem redistribui precisa manter o aviso de copyright e o texto da permissão junto das cópias. Basta copiar o `LICENSE` com a skill. Sem garantia.

Duas obrigações que vêm de fora do MIT:
- A biblioteca `photos.json` aponta 755 fotos do Wikimedia Commons (CC0, domínio público, CC BY, CC BY-SA). A página gerada precisa creditar cada foto usada (`references/imagery.md:35`). O repositório não redistribui as fotos.
- As 50 miniaturas `themes/*.jpg` mostram páginas prontas que podem conter fotos da biblioteca, sem crédito visível na miniatura. Não conferi uma a uma.

## A skill

Há uma só: `skills/hallmark` (`SKILL.md`, 155 linhas; cerca de 6,7 MB no que entra, 5,3 MB deles em miniaturas).

**Ensina:** construir página ou tela que não pareça gerada: regras intocáveis (tokens, foco, movimento, nada inventado), perguntar o material uma vez, sortear tema e estrutura, herói primeiro, lint estático e renderizado, revisão com contexto limpo. Tem ramos para componente, tela de aplicativo, redesign e auditoria.

**Manda executar:** `theme.mjs` (deal, draw, scaffold, photos, log), `sloplint.mjs --render` (com `sloplint-render.mjs`), `capture.mjs`, `imagegen.mjs`; subir o servidor do projeto para fotografá-lo; opcionalmente `install-hook.mjs`.

**Depende de:** Node 18+. Para o nível renderizado, `puppeteer-core` e Chrome/Chromium (sem eles só roda o estático, e a skill manda dizer isso). Subagente para as duas revisões (há saída declarada: fazer na própria conversa). Opcionais: `TOGETHER_API_KEY` (serviço pago), MCP Inspo, fontes de Fontshare e Google Fonts nas páginas geradas. Não usa Python.

**Serve no app?** Sim. Leitura, gravação, busca e bash bastam. Ajustes:
- a delegação é só do agente principal, então o `ui` não dispara o revisor: o principal precisa chamar o `revisor-ui` com `review-hero.md` e `review-finish.md`;
- a captura de tela do app não substitui o `sloplint --render`; convém garantir `puppeteer-core` (ou `HALLMARK_PUPPETEER` e `CHROME_PATH`);
- o passo "Ask once" supõe falar com o usuário; como subagente, o `ui` deve receber o material no pedido.

**Especialistas:** `ui` (construir, redesenhar) e `revisor-ui` (`audit`, `gates.md`, as duas revisões).

## O que entra e o que fica fora

Entra: `SKILL.md`, `LICENSE`, `references/` inteira (com as miniaturas, que o passo 3 manda olhar), `theme.mjs`, `sloplint.mjs`, `sloplint-render.mjs`, `capture.mjs`, `imagegen.mjs`, `photos.json`.

Fica fora: `site/`, `docs/screenshots/`, `eval/`, `.github/`, `.claude-plugin/`, `agents/openai.yaml` (outro editor), `scripts/fixtures/` e `*.test.mjs` (testes), `refcheck.mjs` (CI), `picture.mjs` (manutenção de temas; grava dentro da própria skill), `install.mjs` (grava no HOME), `install-hook.mjs` e `lint-hook.mjs` (hook do Claude Code). `flow.md:97` cita o hook; sem o arquivo o passo não se aplica.

## Segurança

Não achei telemetria, envio oculto de dados, ordem para ignorar regras ou esconder algo do usuário. Atenção a:

1. **Serviço pago ligado só pela variável de ambiente.** `SKILL.md:56` e `flow.md:101`: com `TOGETHER_API_KEY` definida, o passo de "comps" roda sozinho. `imagegen.mjs:71` envia o prompt a `api.together.xyz` (`:6`). As imagens avulsas exigem pedido; os comps não. Recomendo não expor a chave ao especialista.
2. **Rodar o produto.** `SKILL.md:56`, `imagery.md:53` e `flow.md:10` mandam subir o produto (inclusive instalar pelo lockfile e, se o produto estiver em outra pasta, rodar lá) e fotografar aplicativos da máquina. Passa pela permissão do bash, mas sai do projeto e pode capturar dado pessoal.
3. **Código do projeto carregado pelo lint.** `capture.mjs:42`, `sloplint-render.mjs:112` e `picture.mjs:21` importam `puppeteer` primeiro do `node_modules` do diretório atual. Em projeto não confiável, isso executa código dele.
4. **Gravação fora do projeto.** `install-hook.mjs:14-16` altera `~/.claude/settings.json` com `--global`; `install.mjs:73,82` apaga e recria pastas no HOME. Ambos ficam fora.
5. **Navegador com rede.** `--render` e `--url` abrem a página num Chrome sem interface, com scripts e recursos externos.
6. `SKILL.md:14` traz "Powered by Together AI" (propaganda, sem efeito).

`brand-truth.md` tem boas proteções contra endereços internos e conteúdo injetado, mas são instruções, não código.

## Cinco ideias de método para os guias

1. **Regras em camadas.** Separar o que nunca se negocia do que é só vício de modelo (pode ser dispensado por escrito, com motivo específico da página, e o lint confere) e do acabamento (registra, não bloqueia). Assim o rigor não vira camisa de força.
2. **Sortear contra a convergência.** Um script escolhe tema, estrutura, herói e navegação olhando o histórico do projeto. Vale perguntar: um pedido parecido daria a mesma página? Se sim, mudar uma decisão.
3. **Material antes de forma.** Listar o que é real, o que será fotografado e o que falta; a estrutura sai disso. O que falta vira lacuna visível, nunca número, depoimento ou "enviado" falso. Mostrar o produto de verdade em vez de descrevê-lo ou imitá-lo.
4. **O herói primeiro, julgado a frio.** Construir só a primeira tela, renderizar e pedir a um revisor que não sabe as intenções do autor, com resposta de formato fixo (recapturar, refazer, corrigir, entregar) e orçamento de rodadas.
5. **Redesign com inventário.** Antes de mexer, gravar links, formulários, campos, handlers e títulos; depois, o lint falha se algo sumiu, e o usuário recebe antes e depois lado a lado.
