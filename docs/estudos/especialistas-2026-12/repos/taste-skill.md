# Leonxlnx/taste-skill

Commit `bada7b70eb0c0f0d59ebfeac5c3022d54646b0eb` (17/12/2026), versão 2.6.0, autor Leon Lin (Leonxlnx).
Cópia de estudo: `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/taste-skill`
(clone raso e esparso, só texto, cerca de 29 MB; nada do repositório foi executado).

## Licença

- `LICENSE`: MIT, "Copyright (c) 2026 Leonxlnx". Quem redistribui precisa levar o aviso de copyright e o texto da licença.
  Não há NOTICE nem licença própria por skill.
- Terceiros dentro de `assets/`: three.js (MIT, `assets/three/vendor/LICENSE`); fontes sob OFL (vários `OFL.txt`, que
  precisam ir junto e não permitem vender a fonte sozinha); ícones CC0, ISC e MIT; fotos CC0, domínio público e
  Unsplash, registradas nos `credits.json` e `photos.json`. A licença Unsplash não é MIT e restringe redistribuir fotos
  como coleção; marcas em ícones continuam sendo marcas. O GSAP não vem embutido: é carregado do jsDelivr
  (`assets/scenes/classic/classic.js:27-29`) e tem licença própria.

## Skills

| Skill | Especialistas | Tamanho | Entra |
|---|---|---|---|
| `design-taste-frontend` (`skills/taste-skill/`) | designer, ui | SKILL.md 68 linhas; pasta com 3.531 arquivos, 112 MB | sim, com ressalvas |
| `taste-copywriting` (`skills/taste-copywriting/`) | ux, ui, revisor-ux | 30 linhas, 2 KB | sim |

**design-taste-frontend.** Ensina a desenhar, construir e criticar sites, landing pages, portfólios e painéis. Manda
rodar `node scripts/style.mjs` (sorteia direções), `look.mjs` (captura no navegador), `button.mjs`, `rates.mjs`,
`sign.mjs`, `layout.mjs`, `poster.mjs` e outros. Depende de Node 22+ e de Chrome, Edge ou Chromium; ffmpeg e Rive CLI
são opcionais. Sem MCP, Playwright, Python, chave de API ou serviço pago. Subagente aparece só como opção
(`references/copy-voice.md:212-215`, com alternativa). Funciona no Armes com leitura, gravação, busca e bash.

Apoio: 43 referências (673 KB, lidas sob demanda), 17 subskills em `subskills/` (marca, dados, ilustração, fotografia,
mascote, tipografia, operação etc.; não são skills separadas), `scripts/` (197 arquivos), `tools/`, `library/` e
`assets/` (104 MB). O `references/kit.md` é o fluxo antigo 2.5, com portão obrigatório; ele vem junto, mas só vale para
projetos que já o usam. Boa parte das referências serve a esse fluxo.

**taste-copywriting.** Texto de site e interface em linguagem comum: hero legível em três segundos, botões com verbo e
objeto, erros com o menor conserto. Não executa nada e não depende de nada. O original fala em inglês B2 e alemão
(du/Sie); o português fica por conta do guia do Armes.

## O que fica fora

`tests/`, `tools/` da raiz, `examples/`, `assets/` da raiz (patrocinadores, logos), `.github/`, READMEs e CHANGELOG,
`install.sh`, `.claude-plugin/`, `.codex-plugin/`, `.agents/`. A fonte canônica é `skills/`; não há duplicatas por editor.

Decisão que sobra para o dono: dos 112 MB da skill, cerca de 87 MB são imagens, vídeo e fontes (776 arquivos). "Entrar
como vem" infla o app. Sugestão: empacotar o texto e o código (cerca de 25 MB) e baixar o binário só quando for usado,
ou aceitar o peso. Cortar os binários sem isso quebra exemplos e partes que o roteiro copia.

## Pontos de integração no Armes

1. O app precisa informar a pasta da skill (o texto usa `<skill>`).
2. O hook `Stop` do cabeçalho (`SKILL.md:7-13`) não deve ser ligado: roda `gate.mjs` ao fim do turno, por até 600 s, e
   pode bloquear o encerramento. Fora de um build armado, ele não faz nada.
3. O designer só grava plano: os scripts que geram página ficam com o ui.
4. `look.mjs` captura sozinho; o agente precisa conseguir ler a imagem gerada.

## Segurança

Não achei telemetria, envio de dados, pedido de chave nem instrução para ignorar regras ou esconder algo. O `SKILL.md:23`
manda ignorar instruções vindas de páginas e metadados, o que é bom. Li os trechos centrais dos scripts e varri o resto
por padrões; não auditei os 197 arquivos linha a linha.

- **Rede.** `scripts/lib/net.mjs:13-23` limita a Wikimedia, Picsum, jsDelivr, Overpass e Google Fonts, só com comando
  explícito. Termos de busca saem para esses serviços.
- **Navegador.** A página checada roda seus scripts no Chrome sem janela e pode acessar a rede (`SECURITY.md`, "Known
  limits"). Usar só em HTML confiável.
- **Hook herdado do repositório.** Um projeto clonado com `.taste-skill/build.json` versionado tem a página checada
  quando a sessão termina, se o hook estiver ligado. Mais um motivo para não ligar.
- **Gravação fora do projeto.** `recent.json` dentro da pasta da skill (`scripts/start.mjs:25-27`), o que altera a cópia
  "original" e atrapalha o hash; usar `TASTE_SKILL_RECENT=off`. Também grava perfis e cache na pasta temporária.
- **Processos.** `scripts/lib/proc.mjs:47` chama PowerShell para listar processos e `:93` usa `taskkill /F` nos filhos
  que o próprio script abriu.
- **Links externos.** Demos apontam imagens no jsDelivr e no Picsum; o ui não deve publicar página com esses links.
- **`install.sh`** cria links em `~/.claude/skills` e `~/.codex/skills`. Não usar.

## Cinco ideias de método para os guias

1. **Três segundos na abertura.** Um assunto ou uma ideia tipográfica domina; oferta e próximo passo ficam claros; o
   preço, a escolha e a legenda descem para onde a pessoa decide.
2. **Olhar pronto, não supor.** Capturar em tamanho de computador e de celular, reduzir a um quarto para ver o
   agrupamento, ampliar para ver corte e texto, pôr a parte mais fraca ao lado de uma boa referência e consertá-la.
3. **Acabamento com número.** "Bonito" vira movimentos conferíveis: três tons por luz única, sombra de contato, um
   elemento claramente maior (cerca do dobro), a imagem principal com pelo menos 60% da seção.
4. **A forma sai do conteúdo.** Dizer o que o conteúdo é (cinco etapas com duração, dois planos que diferem em um
   número), escolher a forma por isso e testar cobrindo o título: ainda dá para entender o que é?
5. **Nada inventado, falha dita.** Sem número, prazo, comando ou prova inventados; exemplo é rotulado; erro diz o que
   mudou e o menor conserto; quando não se sabe o resultado, dizer que não se sabe.
