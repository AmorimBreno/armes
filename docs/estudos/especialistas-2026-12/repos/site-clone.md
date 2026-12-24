# cth9191/site-clone

Commit `f01d396b64afa07870c6fc6757a35b92993791e2` (21/08/2026). Autor: Chase Hannegan (cth9191). Cópia de estudo, sem o JPG de exemplo, em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/site-clone` (pasta temporária). Nada foi executado.

## Licença

- `LICENSE` na raiz: MIT, "Copyright (c) 2026 Chase Hannegan". Quem redistribui precisa manter o aviso de copyright e o texto da licença. Sem garantia. Não há NOTICE nem licença por skill.
- `skills/shader-extract/vendor/web-shader-extractor/` é cópia de `lixiaolin94/skills`, com contribuição de Huazi. O `ATTRIBUTION.md` manda manter a atribuição e o texto da licença de origem, mas esse texto **não vem no repositório**. Conferi a origem: não tem arquivo LICENSE (a API do GitHub responde 404); o README só diz "License: MIT", sem linha de copyright. Ao embutir: levar o `ATTRIBUTION.md`, a URL, os dois autores e o texto MIT, registrando que a origem não publica o arquivo.
- A MIT cobre as skills, não o que elas baixam de sites (logos, textos, fotos, fontes, shaders).

## Skills

| Skill | Linhas / KB | Ensina | Executa | Entra em |
|---|---|---|---|---|
| clone-site | 273 / 88 | reconhecer a página, separar DOM de GPU, relatório com evidência, diff de pixel | `build-bundle.js`, 3 sondas no navegador, `curl` de bundle, Playwright | ui; analista-visual |
| dom-clone | 145 / 18 | extrair estilos computados, escrever spec, construir, comparar | `tokens-probe.js`, `motion-probe.js`, diff | ui, front-end |
| shader-extract | 104 / 11 (sem vendor) | capturar um efeito WebGL/WebGPU/canvas | Spector.js (CDN), extensão WebGPU Inspector | 3d, ui |
| web-shader-extractor (vendor) | 123 / 107 | máquina de estados com portões de evidência | `fetch-rendered-dom.mjs`, `scan-bundle.sh`, `curl` | só como apoio da anterior |
| remix-site | 196 / 58 | tokenizar o clone, trocar marca, 3 direções, painel de ajuste | `tokenize-css.js`, `apply-overrides.js`, `gallery.js`, `tweak-panel.js` | ui, designer, design-system |

Entram as quatro pastas de `skills/`, inteiras e **lado a lado**: elas se chamam por caminho relativo (`../dom-clone/...`), e `clone-site` manda parar se faltar uma irmã. O vendor não se registra como skill separada.

Fica fora: `examples/` (teardowns, JSON, CSS e imagem de demonstração) e o README. Ressalva: `remix-site` pede um `qa/diff.mjs`, e o único modelo é `examples/qa-diff.mjs`. Não há duplicatas para outro editor.

## O que não encaixa sozinho no app

- **Navegador dirigível é obrigatório.** Com bash funciona via Node 18+ e Playwright (mais `pixelmatch` e `pngjs`), que precisam estar instalados. Só captura de tela não basta. `playwright-cli` é a ferramenta preferida.
- **Delegação:** `clone-site` e `dom-clone` mandam disparar construtores em paralelo. No app só o principal delega: o especialista faz em série ou o Chefe divide.
- **analista-visual não grava**, e até o `--analyze-only` grava `TEARDOWN.md` e JSONs.
- Recursos do Claude Code: `$ARGUMENTS`, `user-invocable`, `argument-hint`, `Skill: remix-site`.
- Serviços: Higgsfield MCP (pago, opcional) e `/taste-vault` (não incluído). Nenhuma chave própria, hook ou subagente definido.

## Segurança

Li as instruções e os scripts de `remix-site`, do vendor e de `build-bundle.js`; das sondas, li `surface-map.js` e parte das outras, e busquei chamadas de rede em tudo. Não achei telemetria, envio de dados, instalação automática nem ordem para ignorar regras. Atenção a:

1. `vendor/.../references/unicorn-studio.md:36-45`: manda pescar a `apiKey` do Firebase no código de um terceiro e usá-la para ler o Firestore dele.
2. `vendor/.../references/shaders-com.md:56-64` e `source-analysis.md:100-115`: decodificar definições ofuscadas (XOR) de produto de terceiro. Contraria `operating-contract.md` (regra 16, não burlar controle de acesso).
3. `clone-site/SKILL.md:81-83`: se o usuário tiver uma "pasta de pesquisa", oferecer copiar o teardown para lá (fora do projeto). A frase seguinte, "Don't ask first — run and report", é ambígua e pode ser lida como copiar sem perguntar.
4. Nenhuma skill manda tratar o conteúdo da página clonada como dado. Bundles, HTML e comentários baixados podem trazer instrução injetada. O app precisa impor essa regra por fora.
5. `clone-site/scripts/build-bundle.js:10`: sem argumento, grava `probes.bundle.js` dentro da pasta da skill, o que quebra a conferência de hash. Passar destino no projeto.
6. `remix-site/scripts/gallery.js:19,35,41`: título e tese entram no HTML sem escape (só em desenvolvimento). `apply-overrides.js:39-41` copia qualquer caminho listado no JSON para `public/`, que é publicado.
7. `spector.js` vem de CDN e é injetado na página, sem versão fixada (`capture-backends.md`).
8. Uso indevido: clonar site alheio. Há travas (phishing, login, checkout; re-skin obrigatório), mas a descrição de `clone-site` dispara até com "steal this website's design".

Defeito de origem: `clone-site/SKILL.md:165-180` traz o mesmo parágrafo duas vezes, o segundo mutilado.

## Cinco ideias de método para os guias

1. **Separar por material antes de construir.** DOM se mede; o que o canvas pinta é invisível ao CSS. Mapear cada região e mandar para a técnica que a enxerga.
2. **Perguntar à página viva, não adivinhar pelo código minificado.** Estilos computados e bibliotecas de animação em execução entregam os valores exatos.
3. **Etiqueta de evidência que nunca sobe de graça.** Confirmado, observado ou inferido em cada afirmação; "ficou parecido" não promove palpite a fato, nem autoriza ajustar número para esconder a diferença.
4. **A especificação é o contrato.** Se quem constrói teria de inventar um valor, a spec não está pronta. Na conferência, decidir se o erro foi de medição ou de construção e corrigir na origem.
5. **Conferir com régua.** Primeiro alturas das seções, depois pixels fatia por fatia, em três larguras, mascarando o que anima e verificando isso à parte.

Menção: três direções de design que diferem em pelo menos três eixos (cor, tipografia, hero, densidade, movimento, superfície), mostradas vivas lado a lado.
