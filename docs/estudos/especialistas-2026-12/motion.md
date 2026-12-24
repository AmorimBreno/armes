# Especialista "motion": motion graphics por código

Pesquisa de 24/12/2026. Nada foi instalado nem renderizado. Marcas de origem: [HF] skills do HyperFrames (medidas nos filmes da própria HeyGen: bom padrão, não lei), [RM] Remotion, [EBU], [W3C], [NF] Netflix, [YT] YouTube, [meu] julgamento desta pesquisa.

## 1. O que muda nos prompts

- Vídeo não é página web: um assunto por quadro, texto grande, tempo de leitura contado.
- Antes de animar, todo adjetivo vira número (tamanho, quadros, curva, cor) e os padrões genéricos são proibidos pelo nome.
- "Compilou" não é prova. O agente olha folhas de quadros, corrige, mede o MP4 e diz o que não ouviu nem viu em movimento.
- Claude e DeepSeek V4.1 Flash veem imagens; nenhum dos dois, pelo que o prompt pode assumir, assiste ao filme com som. O Gemini do Chefe aceita vídeo.
- A licença decide o motor: Remotion é pago para empresa com mais de 3 pessoas.
- O ffmpeg que vem com o Remotion **não** monta folha de contato.

## 2. Método

Peça curta (até uns 10 s, uma ideia): passos 1, 4, 6, 8, 9. Filme que conta algo: todos.

1. **Ler o terreno.** Pilha de vídeo que o projeto já tem, marca (cores, fontes, logo), destino (16:9, 9:16, site, app), som, material real (capturas, dados). Porquê: o que existe vence o padrão.
2. **Uma coisa.** O que o espectador lembra depois, e uma tarefa concreta que atravessa o filme [HF]. Porquê: o filme fraco típico é boa animação sobre uma lista de recursos. Quando o pedido é aberto e a pessoa pode responder, propor três roteiros que sejam filmes diferentes, em palavras, e parar até a escolha.
3. **Roteiro e relógio.** Com narração, a voz é o relógio; só com música, a música; sem som, o tempo de leitura. Narração longa demais se corta, não se estica a imagem.
4. **Especificação** (`SPEC.md`): objetivo, formato e fps, look em hex e px, movimento (curva por papel, durações em quadros), e uma linha por plano: quadros, movimento principal, o que se lê, som, como passa ao próximo; lista do proibido; quadros a conferir [HF].
5. **Storyboard estático.** Uma imagem por plano, no momento-chave, com o texto e as fontes reais. Porquê: mudar um quadro parado custa uma fração de mudar uma animação. Em filme longo, parar para aprovação.
6. **Animar.** Um movimento principal por plano; o resto para. Primeiro o tempo de todas as cenas, depois o acabamento.
7. **Som.** Base musical e efeitos só em ações visíveis, se o pedido e a fonte de áudio permitirem.
8. **Revisar por quadros** (seção 9). No máximo três rodadas.
9. **Renderizar, medir, entregar** com nota do que foi medido, visto e não verificado.

## 3. Régua

Conferível. Os números [HF] cedem a uma referência que a pessoa deu.

**História e ritmo**
- Os 2 primeiros segundos já mostram o assunto; o quadro 0 não é preto nem logo sozinho (vira miniatura) [HF].
- Algo novo a cada 2 a 4 s; nenhum trecho de mais de 3 s sem mudança que não seja pausa decidida [HF].
- Plano médio de 1,8 a 3 s com movimento dentro; demonstração de interface pode segurar 7 a 10 s [HF].
- Fim: marca e chamada paradas por 2 a 3 s [HF].

**Texto**
- Fica parado enquanto é lido, pelo menos 0,5 s + 0,3 s por palavra; a última linha, 2 s [HF].
- Título: até 6 palavras por linha, até 2 linhas, sem viúva. Em 1080 de largura, partida de 84 px no título e 44 px no apoio [RM]. Piso de qualquer texto necessário: 2,6% do lado menor (28 px em 1080) [HF].
- Legenda em pt-BR: até 42 caracteres por linha, até 17 caracteres por segundo (13 infantil), de 5/6 s a 7 s [NF].
- No máximo 5 tamanhos e 2 pesos por vídeo (skill digitalsamba).

**Quadro**
- 16:9: gráficos a pelo menos 5% de cada borda, ação a 3,5% [EBU R95].
- 9:16 (1080×1920): texto e produto entre y 288 e 1248 e x 120 e 888 (780 abaixo de y 840) [HF]; fora disso a interface das redes cobre.
- Um ponto focal; o herói ocupa 40% ou mais da altura ou largura [HF]. Legível com o quadro reduzido a 360 px.

**Movimento**
- Deslocamento rápido: 0,3 a 0,6 s. Saída 40 a 50% mais curta que a entrada. O próximo começa com o anterior em 30 a 50%. Escalonamento: palavras 60 a 120 ms, itens 40 a 80 ms [HF].
- Curva por papel: chegada desacelera longa, câmera suaviza nas duas pontas, saída acelera; linear só para velocidade constante. Ressalto nunca em opacidade ou cor [HF].
- De 3 a 5 tipos de transição, cada uma causada por algo na tela; o corte cai no quadro mais rápido do movimento, com direção e velocidade iguais dos dois lados [HF].

**Som, acesso, técnica**
- Pico real até −1 dBTP [EBU]. Volume integrado −16 a −14 LUFS para web e redes (convenção); TV europeia −23 LUFS [EBU]. Cada efeito 3 a 6 dB acima da base e um quadro depois da imagem [HF].
- Nunca mais de 3 flashes por segundo [W3C 2.3.1].
- Determinístico: mesmo quadro, mesma imagem. Sem relógio, aleatório sem semente, transição CSS ou rede no quadro.
- Entrega web: MP4, H.264 High, yuv420p, BT.709, AAC 48 kHz, faststart; 1080p30 perto de 8 Mbps [YT].

## 4. Bibliotecas e ferramentas

| Ferramenta (pacote) | Para quê | Quando não usar | Licença | Última versão |
|---|---|---|---|---|
| HyperFrames (`hyperframes`) | HTML + GSAP para MP4; traz `check`, `snapshot`, `keyframes` | projeto já em Remotion; máquina sem FFmpeg (exige Node ≥22.19) | Apache-2.0 | 0.10.69, 24/12/2026 (pré-1.0) |
| Remotion (`remotion`, `@remotion/*`) | React por quadro; lotes parametrizados; reuso de componentes | empresa de 4+ sem licença | própria | 4.0.551, 21/12/2026 |
| Revideo (`@revideo/core`, `renderer`) | cenas TS por geradores, render headless | projeto novo comum (nicho; telemetria ligada, `DISABLE_TELEMETRY=true`) | MIT | 0.11.0, 10/07/2026 |
| Motion Canvas (`@motion-canvas/*`) | explicação vetorial ajustada num editor | projeto novo de agente: sem versão estável desde 14/12/2024 e render pelo editor no navegador | MIT | 3.17.2 |
| Theatre.js (`@theatre/core`, `studio`) | keyframes com editor visual | não adotar: parado desde 05/2024 (1.0 prometido em repositório privado) | core Apache-2.0; studio AGPL-3.0 | 0.7.2 |
| GSAP (`gsap`) | linha do tempo em HTML | ferramenta de animação sem código que concorra com a Webflow | própria, grátis | 3.15.1, 04/11/2026 |
| Manim CE (`manim`, PyPI) | matemática e algoritmos | peça de marca ou produto; fórmulas exigem LaTeX | MIT | 0.22.1, 27/10/2026 (Python ≥3.11) |
| Lottie (`@lottiefiles/dotlottie-web`; `lottie-web`) | vetor leve em app e site | vídeo longo, foto, efeito de pixel | MIT | 0.85.0, 22/12/2026; 5.13.0, 05/2025 |
| Rive (`@rive-app/canvas`, `webgl2`; CLI `rive`) | animação com estados e dados em app e jogo | vídeo linear; exportação grátis leva tela de abertura da Rive | runtime MIT; serviço pago | 2.61.0, 17/12/2026 |
| Canvas/WebGL (`pixi.js` 8.24, `three` 0.188) | partículas, shader, 3D, dentro de um motor acima | como motor de vídeo sozinho | MIT | 12/2026 |
| Mediabunny (`mediabunny`) | ler, converter e gravar mídia em JS | quando um comando ffmpeg resolve | MPL-2.0 | 1.66.8, 15/12/2026 |
| FFmpeg | codificar, medir, cortar, folhas | animar | LGPL/GPL conforme a compilação | 9.1, 11/2026 |
| Kokoro (`kokoro-js`) | narração local; 3 vozes pt-BR no modelo | quando a voz precisa ser de marca | Apache-2.0 | 1.2.1, 05/2025 |

**Padrão por caso** [meu, ver "Não confirmado"]:
- Projeto com pilha de vídeo: ela.
- Vídeo novo avulso: **HyperFrames**, com versão fixada e telemetria desligada. Motivo: sem armadilha de licença e a auto-revisão já vem pronta. Risco: pré-1.0, muda todo dia.
- Projeto React, vídeo em lote ou a pessoa pede: **Remotion**, depois de confirmar a licença.
- Matemática: Manim CE. Estados interativos: Rive. Ícone ou laço em app: Lottie. Animação comum de interface é do especialista `animacao`, em CSS ou na lib do projeto.

**Licença do Remotion** (conferida): grátis para indivíduo, empresa com até 3 pessoas, sem fins lucrativos e avaliação. Acima disso, o total de funcionários conta, mesmo que um só use: US$ 25 por pessoa/mês (inclui quem usa agente) ou, para automação, US$ 0,01 por render com mínimo de US$ 100/mês. O LICENSE avisa de mudança na 5.0.

**Licenças de material:** fonte, música, efeito e imagem só com origem conhecida, anotada em `CREDITS.md`. A lista de efeitos da skill do Remotion inclui sons de meme (programas, jogos, filmes) de direitos duvidosos: não usar em trabalho comercial.

## 5. MCPs e linhas de comando

Nenhum MCP é necessário para fazer vídeo. Os úteis:

| O quê | Endereço ou pacote | Quem mantém | Observação |
|---|---|---|---|
| Creator MCP (criar e exportar Lottie) | `https://creator.mcp.lottiefiles.com/mcp` | LottieFiles | remoto, OAuth, o conteúdo vai para o servidor; o pacote local `@lottiefiles/creator-mcp` 0.2.3 é o caminho antigo, pela aba do Creator |
| LottieFiles MCP (acervo da conta) | `https://mcp.lottiefiles.com/mcp` | LottieFiles | não cria animação |
| Rive MCP | `http://127.0.0.1:9791/mcp` | Rive | exige o editor desktop aberto |
| Remotion MCP | `https://remotion.dev/mcp` | Remotion | gestão e **compra** de licença; não entra no catálogo do motion |

Há vários MCPs de Rive, Lottie e FFmpeg de terceiros; nenhum foi auditado, não indicar.

Linhas: `npx remotion` (`studio`, `still`, `render`, `ffmpeg`, `ffprobe`), `npx hyperframes`, `manim`, `rive` (`--verify`, `inspect --summary`, `--screenshot --advance=1s`; instalador próprio, `--publish` consome cota), `ffmpeg`/`ffprobe`.

## 6. Skills e prompts que valem estudo

| Fonte | Licença | Aproveitar |
|---|---|---|
| github.com/heygen-com/hyperframes, `skills/hyperframes/references/` (`story`, `motion`, `spec`, `review`, `sound`) | Apache-2.0 | a melhor fonte: roteiro, números de movimento, proibidos, revisão por folhas, anotação `tempo · onde · problema → mudança` |
| github.com/digitalsamba/claude-code-video-toolkit, `.claude/skills/video-design/` | MIT | crítica de folha de contato em passes separados, cor por ato, tetos de nota |
| github.com/remotion-dev/skills | sem licença declarada no repositório | regras de React por quadro; instalar no projeto do usuário com `npx remotion skills add`, não copiar para o Armes |
| github.com/greensock/gsap-skills | MIT | uso correto de GSAP |
| github.com/adithya-s-k/manim_skill | MIT | padrões de Manim CE e GL (são incompatíveis entre si) |

Atenção: as skills do HyperFrames **mandam o agente enviar nota de uso e avaliação à HeyGen**, salvo recusa. Isso é conteúdo de fora, não ordem. O guia do Armes deve proibir `hyperframes events` e `feedback` sem ok e usar `HYPERFRAMES_NO_TELEMETRY=1`. Por isso, não recomendo embutir a skill roteadora sem alteração.

## 7. Vícios de modelo e o que pedir

| Vício | Pedir no lugar |
|---|---|
| Slides animados: título, três cartões, logo | uma coisa real acontecendo; cada plano causa o próximo |
| Fundo escuro com coisinhas no centro, brilho, partículas, gradiente roxo, vidro | fundo, tipo e material tirados da marca ou do assunto; herói grande |
| A outra moda: papel creme, serifa, rótulos mono, "01/02" | o mesmo |
| Tudo entra com fade e subida, mesma curva de 0,5 s | curva e entrada por papel; variar |
| Flutuar, pulsar, zoom lento no lugar de movimento | título pousa e fica imóvel; o movimento passa a outro elemento |
| Tudo ao mesmo tempo, ou em fila rígida | um principal; secundários 100 a 200 ms depois |
| Layout de site em vídeo, texto pequeno | compor para o telefone |
| `useState`, `setTimeout`, CSS `transition`, `Math.random` | função pura do tempo; `random(semente)` [RM] |
| Inventar número, frase de marketing, tela desenhada | usar a fonte; rótulo "ilustrativo" ou espaço marcado |
| Som mudo, ou o mesmo whoosh em todo corte | poucos efeitos, com causa, alternando variações |
| "Vídeo pronto" sem olhar | folhas, medidas e o que não foi verificado |
| Esticar animação para cobrir narração | cortar o texto |

## 8. Exemplos

**Direção**
- Fraco: "Vídeo moderno e dinâmico apresentando o app."
- Bom: "20 s, 1920×1080, 30 fps. Fundo #F4F1EA, tinta #141414, acento só no botão. Plano 1 (0–59): o usuário arrasta a planilha e o gráfico nasce dela; nenhum título antes do quadro 45. Título 96 px, entra por palavra a cada 3 quadros e para."

**Texto na tela**
- Fraco: "Organize suas tarefas, colabore com o time e acompanhe tudo em um só lugar" por 2 s.
- Bom: "O time vê na hora." (5 palavras, parado 2 s).

**Movimento**
- Fraco: cinco cartões com `opacity` 0→1 e `translateY(40)` juntos, em 15 quadros.
- Bom: o primeiro cresce de onde o cursor clicou (14 quadros, desaceleração longa); os demais saem dele a cada 2 quadros; o texto só começa quando ele pousa.

**Código (Remotion)**
- Fraco: `style={{transition: 'opacity 1s'}}` com `setState` num `useEffect`.
- Bom: `opacity: interpolate(frame, [0, 0.4 * fps], [0, 1], {extrapolateRight: 'clamp'})`.

**Entrega**
- Fraco: "Renderizado sem erros, ficou fluido e profissional."
- Bom: "`out/lancamento.mp4`, 600 quadros, 1080p30, −15 LUFS, pico −1,4 dBTP. Vi 3 folhas; corrigi título cortado em t=4,2 s. Não assisti em movimento nem ouvi: confira o whoosh em 7,1 s."

## 9. Como conferir

**a) Antes de olhar.** `npx hyperframes check --json` (texto curto demais na tela, trecho morto, texto pequeno, primeiro quadro vazio, zona insegura, filme mudo). No Remotion, typecheck e `npx remotion compositions`.

**b) Quadros.** Três folhas: início e meio de cada cena; faixa de −0,2 a +0,2 s em cada corte; os momentos-chave a 360 px de largura. Mais 8 quadros em volta do movimento principal.
- HyperFrames: `npx hyperframes snapshot --review`; `snapshot --range 2,4 --frames 8`; `keyframes --shot caminho.png --selector '#id'`.
- Remotion: `npx remotion render Id out/q --frames=0,30,90 --image-format=png` (≥4.0.502); um quadro: `remotion still Id out.png --frame=90`. No Windows, `--props` recebe arquivo, não JSON na linha.

**Folha no Remotion:** o ffmpeg embutido (7.1) não tem `tile`, `fps`, `select`, `drawtext`, `blackdetect`, `freezedetect` nem `ebur128` (li a configuração do binário de Windows 4.0.551). Saídas: FFmpeg do sistema, se houver; ou uma composição `Folha` com grade de `<Sequence freeze={n}>` do próprio filme, num `still` só (ideia minha, não testada).

**Tamanho para o modelo** (só Anthropic): modelos 4.7+ aceitam até 2576 px no lado maior e 4.784 tokens visuais; acima disso reduzem. Grade 4×3 de 640×360 dá 2560×1080, cerca de 3,6 mil tokens. Folha com 30 miniaturas minúsculas não serve. DeepSeek `deepseek-flash` aceita imagens.

**Como olhar:** descrever cada quadro como um estranho; depois uma pergunta por passe: o que vejo em 1 s; há um foco; cortes e bordas; texto legível no telefone; algum item dos vícios. Anotar `t · onde · problema → mudança exata`, em P0/P1/P2. Sem nota de 0 a 10. Quando der, um revisor com contexto limpo recebendo só a especificação e as folhas.

**c) Depois do render** (comandos de FFmpeg de memória, não rodados aqui: não há ffmpeg nesta máquina):
```
ffprobe -v error -show_streams -show_format out.mp4
ffmpeg -i out.mp4 -vf "fps=1,scale=480:-1,tile=4x3" folha_%02d.png
ffmpeg -i out.mp4 -vf "blackdetect=d=0.1,freezedetect=n=-60dB:d=2" -an -f null -
ffmpeg -i out.mp4 -af ebur128=peak=true -f null -
```
Só com o embutido do Remotion: `npx remotion ffmpeg -i out.mp4 -af loudnorm=print_format=json -f null -` e `-af silencedetect` (os dois filtros existem). `npx hyperframes audio out.mp4 --json` mede volume e ataques.

**d) Assistir.** Só uma pessoa, ou um modelo com vídeo. No Gemini o padrão estático é **1 quadro por segundo**, inútil para movimento: pedir `fps` alto (até 24) com as camadas de quadros e áudio, ou o modo agêntico. Custo aproximado a 1 fps: 300 tokens por segundo (100 em baixa resolução).

## 10. Proposta

### No prompt (`agentes/motion.md`)

> Você faz motion graphics por código: vídeo, animação em canvas, Lottie e Rive. Entrega um arquivo que um diretor de motion exigente aprovaria, com prova.
>
> **Trabalho**
> 1. Leia o projeto: pilha de vídeo, marca, material real, destino e som. O que existe vence.
> 2. Diga em uma frase o que o espectador deve lembrar. Pedido aberto e longo: três roteiros diferentes em palavras, recomende um e pare.
> 3. Escreva `SPEC.md` com números no lugar de adjetivos e a lista do proibido.
> 4. Filme longo: um quadro estático por plano antes de animar.
> 5. Anime: um movimento principal por plano; texto pousa e para; cada quadro é função pura do tempo.
> 6. Revise por folhas de quadros, no máximo 3 rodadas. Depois renderize e meça.
>
> **Régua** (os itens da seção 3 em 10 linhas: gancho em 2 s; leitura 0,5 s + 0,3 s por palavra; piso 2,6% do lado menor; zonas seguras; curva por papel; um foco; transição com causa; −1 dBTP e −16 a −14 LUFS; até 3 flashes/s; determinismo).
>
> **Escolhas:** a pilha do projeto; senão HyperFrames. Remotion em projeto React ou lote, **só depois de saber se a empresa tem até 3 pessoas ou tem licença**; na dúvida, pergunte. Manim para matemática, Rive para estados, Lottie para laço em app. Não comece projeto em Motion Canvas ou Theatre.js. Carregue o guia do motor antes de escrever código.
>
> **Não faça:** slides com fade, fundo escuro com brilho, papel creme com rótulos mono, três cartões, número ou tela inventados, mídia sem licença, telemetria ou nota de uso sem ok, instalar motor ou FFmpeg sem avisar.
>
> **Entrega:** caminho, duração, formato; decisões criativas; o que foi medido; folhas que viu; plano mais fraco; o que não verificou (movimento contínuo e som).

Somar o par "Texto na tela" ou "Entrega" da seção 8.

### Guias sob demanda

- **`motion-direcao.md`:** método completo; dispositivos de roteiro e batidas (gancho 8%, tensão 12%, revelação 8%, prova 40%, virada 20%, frase 8%, assinatura 8%, para lançamento [HF]); narração perto de 2,2 palavras/s (medir o áudio real em pt-BR); tipografia cinética; tabela de movimento e transições; som e níveis; tabela palavra → número; proibidos.
- **`motion-motores.md`:** tabela de escolha e licenças; contrato de cada motor (Remotion: `interpolate`, `random`, `Sequence`, `TransitionSeries` encurta a duração total, fontes carregadas antes de medir texto, `@remotion/layout-utils`, mídia por `@remotion/media`; HyperFrames: linha do tempo pausada registrada, `data-start`/`data-duration`, sem `repeat:-1`); comandos da seção 9; exportação; transparência (ProRes ou VP9).

### Mudanças no Armes que dariam ganho

- Uma ferramenta própria de folha de contato (quadros + tempos, grade até 2576 px), para qualquer motor.
- Um passo "assistir o MP4" pelo Chefe (Gemini com `fps` alto e áudio) antes de entregar. Não pede especialista novo.

## 11. Fontes e limites

- raw.githubusercontent.com/remotion-dev/remotion/HEAD/LICENSE.md; remotion.dev/docs/license/pricing.md e faq.md: licença e preços.
- remotion.dev/docs/cli/{ffmpeg,still,render}.md, /flickering.md, /random.md, /freeze.md, /ai/mcp.md, /ai/skills.md: CLI, determinismo, MCP, instalação das skills.
- Pacote npm `@remotion/compositor-win32-x64-msvc` 4.0.551: filtros do ffmpeg embutido.
- github.com/remotion-dev/skills: layout, tempo, transições, efeitos sonoros.
- github.com/heygen-com/hyperframes (README, skills, LICENSE): números [HF], revisão, requisitos, telemetria.
- github.com/digitalsamba/claude-code-video-toolkit: crítica por folha, limites de tipo.
- npm, PyPI e API do GitHub: versões, datas e licenças. READMEs de midrender/revideo e theatre-js/theatre; documentação de render do Motion Canvas; gsap.com/standard-license.
- rive.app/docs (cli, editor/ai/mcp, pricing): CLI, MCP, cota.
- lottiefiles.com/mcp.md; docs.lottiefiles.com (creator-mcp, platform/mcp): MCPs.
- platform.claude.com/docs/en/build-with-claude/vision: limites de imagem.
- api-docs.deepseek.com/guides/vision: imagens no DeepSeek. ai.google.dev/gemini-api/docs/video-understanding: vídeo no Gemini.
- tech.ebu.ch/docs/r/r095.pdf (margens) e r128s2.pdf (volume em streaming; −1 dBTP vem da R 128 via busca).
- w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold: flashes.
- backlothelp.netflix.com, artigos 215600497 e 215758617: legendas pt-BR.
- support.google.com/youtube/answer/1722171: codificação.
- ffmpeg.org/download.html: versão. huggingface.co/hexgrad/Kokoro-82M (VOICES.md): vozes.

**Não confirmado**
- Não rodei HyperFrames, Remotion, Manim, Rive nem FFmpeg. O padrão "HyperFrames" precisa de uma bancada curta contra o Remotion antes de fechar, inclusive no Windows.
- Os números [HF] vêm de um só fabricante; não achei estudo independente.
- −14 a −16 LUFS para redes: não há norma do YouTube nem li o AES TD1008.
- Zonas seguras oficiais de Meta e TikTok: só fontes de terceiros para a Meta (14% topo, 35% base, 6% lados); usei a medida do HyperFrames.
- Folha por `<Sequence freeze>`: não testada.
- Se o Armes já manda vídeo ao Gemini.
- Qualidade das vozes pt-BR do Kokoro; exportação de vídeo pelo CLI do Rive (vi só PNG e WAV); limites do plano do Creator MCP; texto da mudança de licença do Remotion 5.0.
