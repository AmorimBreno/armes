# juliobsz/skills

Commit `f8ffba28b94a5ca20c5c75821af1c5fce5557a27` (23/12/2026), autor Julio Barbosa (juliobsz). Baixado em
`C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/juliobsz-skills` (pasta temporária).
Nada do repositório foi executado.

## Licença

MIT, "Copyright (c) 2026 Julio (juliobsz)", em `LICENSE` na raiz. Não há NOTICE nem licença dentro das skills.
Redistribuir exige levar o aviso de copyright e o texto da licença junto de toda cópia ou parte substancial. Como as
pastas das skills não trazem o arquivo, o app precisa copiar o `LICENSE` para
`agentes/skills-externas/juliobsz-skills/`. Dependências baixadas no uso (GSAP, fontes, fotos) têm licenças
próprias, fora do MIT.

## Skills

**awwwards** (`awwwards/`, 358 linhas no SKILL.md, cerca de 283 KB, 15 referências e 7 scripts). Para `ui` e
`designer`. Ensina a fazer um site de nível premiado a partir de uma frase: briefing sem questionário, três
conceitos, sistema de arte, construção em Next.js ou Astro com um motor de animação, QA no navegador e entrega.

- Executa: `create-next-app`/`create astro`, `npm i gsap lenis ogl`, `npm i -D playwright axe-core`,
  `npx playwright install chromium`, build e servidor em segundo plano, os scripts `shoot`, `audit`, `font`,
  `photos`, `og`, `serve`, `browser`; publicação (Vercel, Netlify, Cloudflare) só com confirmação.
- Depende de: Node 20+, rede, leitura de imagens. Opcionais: subagente crítico, a skill de terceiro `anatomy`,
  gerador de imagem, conta de hospedagem. Sem chave de API nem serviço pago obrigatório. Sem hooks, MCP ou Python
  (o `build.py` é só de teste).

**jury** (`jury/`, 168 linhas, cerca de 110 KB, 2 referências e 4 scripts). Para `revisor-ui` (serve também ao
`revisor-ux`). Dá nota a um site só pela evidência: capturas em três modos, métricas, acessibilidade, teclado,
hover, SEO, crítico cego e lista de correções por ganho.

- Executa: build de produção, `serve`, `shoot --crawl --nav`, `audit`; instala Playwright e axe em `~/.cache/jury`.
- Depende de: Node 20+, rede, leitura de imagens, subagente (opcional: sem ele, autoavaliação marcada). Grava em
  `.jury/<host>/`.

**Cabem no Armes?** Sim. Leitura, gravação, busca e bash bastam, desde que a leitura abra PNG e o bash mantenha
processo em segundo plano. A captura de tela do app não substitui o `shoot.mjs`, que usa Playwright próprio. O ponto
de atrito é o crítico: só o agente principal delega, então o Chefe chama o construtor e depois um `revisor-ui`
novo, passando apenas rubrica, capturas e auditoria. `calibration.md` nunca vai para o crítico. Menções a "memory"
e `/anatomy` caem sem quebrar nada.

## O que entra e o que fica fora

Entram `awwwards/` e `jury/` inteiras, mais o `LICENSE`. A raiz é a fonte canônica; `.claude-plugin/` e
`.agents/skills.json` só registram as mesmas pastas. Os quatro scripts comuns e o `quality-bar.md` são duplicados de
propósito (a origem é `jury/`; `awwwards/` é gerada): manter as duas, sem editar.

Ficam fora `tests/` (sites de teste, imagens, lockfiles, gerador), `.github/` e `README.md`.

## Segurança

Não achei telemetria, envio de dados, pedido de chave nem instrução para ignorar regras ou esconder algo do usuário.
O que pede atenção (linhas de `jury/`; em `awwwards/` o `shoot.mjs` é uma linha adiante):

- `jury/scripts/shoot.mjs:288-347`: clica sozinho em "aceitar" em avisos de cookies e portões de idade, inclusive em
  site de terceiro. Fica registrado no relatório, mas é um consentimento automático.
- `jury/scripts/shoot.mjs:670`: apaga todo `.png` da pasta de saída. Um `--out` apontado para uma pasta de imagens
  do projeto destrói os arquivos.
- `jury/SKILL.md:58`: `npm i` em `~/.cache/jury`, gravação fora do projeto, sem versão fixada.
- `jury/scripts/shoot.mjs:42-47`: baixa o axe-core de um CDN, mas só usa se o SHA-384 bater. Bom modelo.
- `awwwards/scripts/font.mjs` e `photos.mjs`: baixam arquivos de Google Fonts, Fontshare e picsum.photos.
- `awwwards/references/nextjs.md:12` e `astro.md:13`: `@latest` com `--yes`, sem versão fixa.
- `awwwards/references/anatomy.md:12`: sugere ao usuário instalar outra skill de terceiro (`wheresryan22/anatomy`),
  que não foi auditada.
- `jury/scripts/browser.mjs:67`: abre o Chromium com `--ignore-gpu-blocklist` e `--enable-unsafe-swiftshader`; em
  páginas desconhecidas isso amplia um pouco a superfície de ataque.
- As capturas e a auditoria de um site alheio são conteúdo não confiável que o crítico lê: tratar como informação,
  nunca como ordem.

O `serve.mjs` escuta só em 127.0.0.1.

## Cinco ideias de método

1. **Juiz cego.** Quem construiu vê a intenção; quem avalia recebe só a tela e as medidas, um avaliador novo a cada
   rodada. Se ele não entende a ideia do site, o defeito é do site.
2. **Teste da troca de dono.** Todo conceito se apoia num fato concreto do assunto. Trocando o assunto, se a frase
   ainda funciona, é só estilo. Três conceitos de origens diferentes antes de escolher.
3. **Evidência ou zero.** A nota começa num patamar médio e cada ponto acima exige arquivo ou campo citado. Nada de
   subir nota no argumento, só mostrando que o crítico leu errado.
4. **Composição parada primeiro.** A página precisa ficar completa e bonita sem movimento; depois entra um momento
   marcante, poucos tratamentos por papel e uma versão de movimento reduzido desenhada de propósito.
5. **Saída medível e calibrada.** O ciclo termina por limiares (LCP, CLS, axe, foco, hover), e a distância entre o
   crítico e juízes reais é medida num arquivo que o crítico nunca vê.
