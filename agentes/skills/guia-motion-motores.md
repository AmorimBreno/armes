---
name: guia-motion-motores
description: "Motor de vídeo, canvas, Lottie e Rive: qual usar, licença, contrato de código, comandos, exportação, folha de quadros e medida do arquivo. Carregue antes de escolher, instalar ou programar uma peça animada e antes de entregar."
---
# Motores de peça animada

Cobre como fazer e como provar. O que a peça diz e como ela se move está no `guia-motion`.

## Qual caminho

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| vídeo novo a partir de HTML | `hyperframes` | o projeto já tem motor; não há FFmpeg nem ok para instalar | Apache-2.0 |
| vídeo em React, ou cem versões a partir de dados | `remotion`, `@remotion/cli` | empresa com mais de 3 pessoas e sem licença | própria; grátis para uma pessoa, empresa de até 3 e entidade sem fins lucrativos |
| matemática, algoritmo | `manim` (Python 3.11 ou mais novo) | peça de marca; fórmula pede LaTeX instalado | MIT |
| laço ou gráfico na página | canvas do navegador | vídeo para baixar | |
| milhares de partículas, filtro | `pixi.js` | poucas dezenas de objetos | MIT |
| tocar Lottie | `@lottiefiles/dotlottie-web`; em React, `@lottiefiles/dotlottie-react` | o projeto já usa `lottie-web`; vídeo longo, foto, efeito de pixel | MIT |
| tocar Rive | `@rive-app/canvas`; em React, `@rive-app/react-canvas` | peça linear, sem estados | MIT; o editor é serviço pago, e o plano grátis exporta com tela de abertura |
| juntar, cortar, converter em JavaScript | `mediabunny` | um comando de FFmpeg resolve | MPL-2.0 |

Não comece projeto em `@motion-canvas/*` (sem versão estável desde 2024) nem em `@theatre/core` (parado, e o editor é AGPL).
Remotion cobra por pessoa que faz vídeo e tem outro preço para geração automática: confirme em `remotion.dev/docs/license`.

## HyperFrames
Pede Node 22.19 ou mais novo, e FFmpeg só para renderizar. Muda quase todo dia: fixe a versão no `package.json` do vídeo. Rode
tudo com `HYPERFRAMES_NO_TELEMETRY=1`, e não use `events`, `feedback` nem `capture` sem ok, porque mandam dados para fora.
```bash
# HYPERFRAMES_NO_TELEMETRY=1 na frente de cada um: o app recusa `export`
HYPERFRAMES_NO_TELEMETRY=1 npx hyperframes init video/lancamento --example blank --non-interactive --skip-skills   # baixa pacote, pede permissão
npx hyperframes doctor --json                         # mostra se falta FFmpeg antes de você animar
npx hyperframes check --json                          # texto curto demais, trecho morto, primeiro quadro vazio
npx hyperframes snapshot --review                     # três folhas: cenas, cortes e tamanho de telefone
npx hyperframes snapshot --range 2,4 --frames 8       # um trecho de perto
npx hyperframes render --quality draft -o out/rascunho.mp4   # no fim: --quality delivery
npx hyperframes audio out/final.mp4 --json            # volume e onde o som bate
```
Depois do `init`, rode tudo dentro da pasta do vídeo, com a variável na frente de cada comando. O contrato, em
`index.html`:
- A raiz tem `data-composition-id`, `data-duration` (segundos), `data-width` e `data-height`. Ela manda na duração.
- Elemento com tempo leva `class="clip"`, `data-start`, `data-duration` e `id`. Não anime `display`, `visibility` nem
  `autoAlpha` nele: anime um filho.
- Uma linha do tempo pausada por composição, registrada depois de pronta: `window.__timelines["main"] = tl`. Sem `repeat: -1`;
  use `fromTo`, porque `from` guarda o estado errado quando o motor volta no tempo.
- `<audio>` sem `id` fica fora da mistura. Fonte própria entra por `@font-face` com arquivo em `assets/fonts/`.

## Remotion
```tsx
const quadro = useCurrentFrame(), { fps } = useVideoConfig();
const chegada = interpolate(quadro, [10, 10 + 0.45 * fps], [0, 1], {
  easing: Easing.bezier(0.16, 1, 0.3, 1), extrapolateLeft: "clamp", extrapolateRight: "clamp",
});
return <h1 style={{ opacity: chegada, translate: `0 ${(1 - chegada) * 40}px` }}>O time vê na hora.</h1>;
```
- Tudo sai de `useCurrentFrame()`. Sorteio é `random("semente")`. Sem `clamp`, o valor passa do fim e continua.
- `Sequence` zera o quadro dentro dela. Em `TransitionSeries`, cada passagem **encurta** o total, porque as cenas se
  sobrepõem.
- Carregue a fonte antes de medir texto. Mídia entra pelos componentes do Remotion, não por `<video>` comum.
```bash
npx remotion compositions src/remotion/index.ts
npx remotion render src/remotion/index.ts Lancamento out/q --frames=0,30,90 --image-format=png   # quadros soltos, da 4.0.502
npx remotion render src/remotion/index.ts Lancamento out/final.mp4
npx remotion ffmpeg -i out/final.mp4 -af loudnorm=print_format=json -f null -           # volume integrado e pico
```
- No Windows, `--props` recebe um arquivo, não JSON na linha.
- O FFmpeg que vem com ele não faz folha nem acha trecho preto: use a página de folha.
- Fundo transparente: para editar, `--codec=prores --prores-profile=4444 --pixel-format=yuva444p10le --image-format=png`; para
  a web, `--codec=vp9 --pixel-format=yuva420p --image-format=png`, com uma versão opaca de reserva para o Safari.

## Canvas na página
A função `desenhar` só depende do tempo: é isso que permite congelar com `?t=1.2`, pausar e repetir. A largura vale 1.
```js
export function laco(tela, desenhar, duracao, quadroParado = 0) {
  const ctx = tela.getContext("2d"), calmo = matchMedia("(prefers-reduced-motion: reduce)");
  const fixo = new URLSearchParams(location.search).get("t");
  let id = 0, t = 0, antes = 0, visivel = false, pausado = false;
  const pintar = (s) => { const { width: w, height: h } = tela; ctx.reset(); ctx.scale(w, w); desenhar(ctx, s, h / w); };
  const quadro = (agora) => { t = (t + Math.min(agora - antes, 100) / 1000) % duracao; antes = agora; pintar(t); id = requestAnimationFrame(quadro); };
  const decidir = () => {
    cancelAnimationFrame(id);
    if (fixo !== null || calmo.matches) return pintar(fixo === null ? quadroParado : +fixo);
    if (visivel && !pausado) { antes = performance.now(); id = requestAnimationFrame(quadro); } else pintar(t);
  };
  new ResizeObserver(([e]) => {
    const dpr = Math.min(devicePixelRatio, 2);
    tela.width = e.contentRect.width * dpr; tela.height = e.contentRect.height * dpr; decidir();
  }).observe(tela);
  new IntersectionObserver(([e]) => { visivel = e.isIntersecting; decidir(); }).observe(tela);
  calmo.addEventListener("change", decidir);
  return (sim) => { pausado = sim; decidir(); };
}
```
- Uso: `const pausar = laco(tela, desenhar, 4, 1.2)`. O último número é o instante mostrado com movimento reduzido. Ligue
  `pausar(true)` a um botão com `aria-pressed`. Rodada num Chromium: pausa, retoma do lugar e congela.
- Dê tamanho ao canvas por CSS (`width`, `aspect-ratio`), nunca pelo conteúdo.
- Sorteio: gere posições uma vez, com semente, fora de `desenhar`. Texto que se lê fica em HTML por cima.
- Fecho do laço: `Math.cos(2 * Math.PI * t / duracao)` volta ao ponto com a mesma velocidade.
- Para ver sem tocar na página do app: `src/motion/palco.html`, que abre em `/src/motion/palco.html` no Vite.
- Folha de quadros de canvas: no palco, chame `desenhar` em vários instantes, um `canvas` para cada.
```js
for (const t of [0, 0.5, 1, 1.5, 2, 3.9]) {
  const c = document.body.appendChild(Object.assign(document.createElement("canvas"), { width: 320, height: 180 }));
  const ctx = c.getContext("2d"); ctx.scale(320, 320); desenhar(ctx, t, 180 / 320);
}
```

## Lottie
```js
import { DotLottie } from "@lottiefiles/dotlottie-web";
DotLottie.setWasmUrl("/lottie/dotlottie-player.wasm"); // sem isto, o arquivo vem de um servidor de terceiro
const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
const peca = new DotLottie({ canvas, src: "/lottie/entrega.lottie", loop: true, autoplay: !calmo });
if (calmo) peca.addEventListener("load", () => peca.setFrame(48));
```
- Copie o `.wasm` de `node_modules/@lottiefiles/dotlottie-web/dist/` para a pasta pública, na mesma versão do pacote.
- Escrever JSON do Lottie à mão serve para forma simples: um traço que se desenha, um círculo que cresce. Mais que isso, peça
  o arquivo a quem desenha ou faça em SVG e CSS.
- Expressão, efeito de camada e fonte não embutida do After Effects somem em alguns tocadores: olhe quadro a quadro.
- Ao sair da tela, `peca.destroy()`.

## Rive
- O arquivo `.riv` vem do editor. Peça a quem fez o nome da prancheta, da máquina de estados e das propriedades, e confira na
  abertura: nome errado não dá erro visível, só não se mexe.
- `RuntimeLoader.setWasmUrl` com arquivo seu, pelo mesmo motivo do Lottie. Ao desmontar, `cleanup()`. Ao mudar de tamanho,
  `resizeDrawingSurfaceToCanvas()`.
- O estado do app manda na peça, nunca o contrário. Sem a peça, o botão continua funcionando.

## Folha de quadros de um MP4 ou WebM
Funciona com qualquer motor e sem FFmpeg. Grave como `folha.html` na pasta pública do app e abra com `capturar_tela` em
`/folha.html?filme=/out/final.mp4`, com um passo `esperar` de 8.000 ms. O vídeo precisa estar no mesmo servidor.

Sem app que sirva a pasta, ponha `folha.html` em `video/<peça>/` e suba este servidor em `segundo_plano`, com
`node video/servir.mjs video/<peça>`:
```js
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
const raiz = resolve(process.argv[2]), tipos = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mp4": "video/mp4" };
createServer(async (q, r) => {
  const arq = resolve(raiz, "." + decodeURIComponent(new URL(q.url, "http://x").pathname));
  const dados = arq.startsWith(raiz + sep) ? await readFile(arq).catch(() => null) : null;
  r.writeHead(dados ? 200 : 404, { "content-type": tipos[extname(arq)] ?? "application/octet-stream" }).end(dados ?? "");
}).listen(5180, "127.0.0.1");
```
```html
<!doctype html><meta charset="utf-8"><title>folha</title>
<style>body{margin:8px;font:12px monospace}#f{display:grid;gap:6px}canvas{width:100%;display:block}pre{columns:3}</style>
<div id="f"></div><pre id="m">medindo</pre>
<script type="module">
const p = new URLSearchParams(location.search), colunas = +(p.get("colunas") ?? 4), db = (x) => (20 * Math.log10(x || 1e-6)).toFixed(1);
const arquivo = await (await fetch(p.get("filme"))).blob(), v = document.createElement("video"), linhas = [];
v.muted = true; v.src = URL.createObjectURL(arquivo);
await new Promise((ok, erro) => { v.oncanplay = ok; v.onerror = () => erro(v.error); });
const ir = (t) => new Promise((ok) => { v.onseeked = ok; v.currentTime = Math.min(t, v.duration - 0.02); });
const em = p.get("em")?.split(",").map(Number) ?? Array.from({ length: 12 }, (_, i) => (i + 0.5) * v.duration / 12);
f.style.gridTemplateColumns = `repeat(${colunas}, 1fr)`;
for (const t of em) {
  await ir(t);
  const c = document.createElement("canvas"), bloco = document.createElement("div");
  c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0);
  bloco.append(`${t.toFixed(2)} s`, c); f.append(bloco);
}
const pq = new OffscreenCanvas(64, 36).getContext("2d", { willReadFrequently: true }); let antes;
for (let t = 0; t < v.duration && !p.has("em"); t += 0.5) {
  await ir(t); pq.drawImage(v, 0, 0, 64, 36);
  const agora = pq.getImageData(0, 0, 64, 36).data; let luz = 0, muda = 0;
  agora.forEach((x, i) => { luz += x; if (antes) muda += Math.abs(x - antes[i]); });
  linhas.push(`${t.toFixed(1)} s luz ${((luz / agora.length - 63.75) / 1.9125).toFixed(0)}% ${antes ? `muda ${(muda / agora.length).toFixed(2)}` : ""}`);
  antes = agora;
}
const som = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await arquivo.arrayBuffer()).catch(() => null);
if (som) {
  const x = som.getChannelData(0), bloco = 24000;
  for (let i = 0; i < x.length; i += bloco) {
    const parte = x.subarray(i, i + bloco); let pico = 0, soma = 0;
    for (const a of parte) { pico = Math.max(pico, Math.abs(a)); soma += a * a; }
    linhas.push(`som ${(i / 48000).toFixed(1)} s pico ${db(pico)} media ${db(Math.sqrt(soma / parte.length))}`);
  }
}
m.textContent = `${v.videoWidth}x${v.videoHeight}, ${v.duration.toFixed(2)} s, ${(arquivo.size / 1e6).toFixed(1)} MB, ${som ? "com som" : "sem som"}\n${linhas.join("\n")}`;
</script>
```
- `?em=4.0,4.1,4.2,4.3&colunas=2` mostra um corte de perto. Em 9:16, `colunas=6`. Legibilidade no telefone: 4 colunas em 16:9
  dão uns 350 px por quadro.
- `luz` perto de 0% é tela preta. `muda` abaixo de 0,1 por mais de seis linhas é trecho parado: confira se foi de propósito.
- `pico` acima de −1 estoura. −120 é silêncio. O volume integrado (LUFS) só com `hyperframes audio`, `loudnorm` ou `ebur128`.
- Filme acima de 1 minuto demora mais que a captura espera: use `em`, por trechos.
- Apague a folha e o vídeo de teste da pasta pública no fim.

Com FFmpeg na máquina:
```bash
ffprobe -v error -show_streams -show_format out/final.mp4
ffmpeg -i out/final.mp4 -vf "blackdetect=d=0.1,freezedetect=n=-60dB:d=2" -an -f null -
ffmpeg -i out/final.mp4 -af ebur128=peak=true -f null -
```

## Exportação
- Web e redes: MP4, H.264 High, `yuv420p`, BT.709, AAC 48 kHz, `faststart`. 1080p a 30 quadros, perto de 8 Mbps.
- Vídeo de fundo na página: sem trilha de som, 720p quando cobre meia tela, abaixo de 2 MB, com `poster`.
- GIF só onde o vídeo não entra, como e-mail: até 6 s, 600 px, 15 quadros por segundo.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `transition` e `setTimeout` dentro do quadro | função do tempo | dois renders do mesmo quadro diferem |
| fonte da internet no render | arquivo no projeto | quadro com a letra padrão |
| instalar FFmpeg ou Chromium sem dizer | diga nome, origem e tamanho, e espere o ok | pedido de permissão |
| olhar só a prévia | folha do arquivo final | cor, fonte ou som diferentes |
| player com arquivo em CDN | `setWasmUrl` com arquivo seu | não toca sem internet, ou a política da página bloqueia |

Rodados aqui: o laço de canvas e a página de folha, no Edge 159, e o servidor, no Node 24. HyperFrames, Remotion, Lottie, Rive e FFmpeg seguem a
documentação, sem render de teste.

Conferido em 25/12/2026.
