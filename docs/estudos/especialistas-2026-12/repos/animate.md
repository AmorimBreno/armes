# cth9191/animate

Commit `7e5eb56feb2dd573f890e1b7b34748af43d58263` (versão 0.4.0). Cópia parcial em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/animate` (pasta temporária). Nada foi executado.

## Licença

MIT, "Copyright (c) 2026 cth9191" (`LICENSE`). Sem NOTICE e sem licença própria dentro da skill. Quem redistribui precisa manter o aviso de copyright e o texto da licença em todas as cópias ou partes substanciais. Como o `LICENSE` fica na raiz, copiar junto da pasta da skill. Sem garantia.

## A skill (uma só): `animate`, para o especialista `motion`

`plugins/animate/skills/animate/`: `SKILL.md` de 134 linhas, 107 arquivos, cerca de 3,7 MB (3 MB são sete `sample.png`). Os documentos somam uns 1.200 linhas; o resto é código.

**O que ensina.** Fazer vídeos curtos (explicação, história, peça de produto) inteiramente em código: um `<canvas>` determinístico, trilha sintetizada, saída em MP4. Três aprovações antes de animar (roteiro, visual, storyboard), sete estilos, estilo novo a partir de referências, oito formatos narrativos e uma revisão medida (cortes na grade, volume, texto cortado, trechos parados).

Não cobre movimento de interface; isso é do especialista `animacao`.

**Manda executar.** `node tools/*.mjs` (build, tile, still, storyboard, export, review, textcheck, compare, gallery, beats, capture, voice, measure/refs); `ffmpeg`/`ffprobe`; `python tools/measure/shotlog.py`; `npm i -g playwright && npx playwright install chromium` e `pip install faster-whisper` (`SKILL.md:11`).

**Depende de.**
- Node 18+, Playwright global com Chromium, ffmpeg. Opcionais: Python com faster-whisper e numpy (shotlog).
- `AskUserQuestion` (`SKILL.md:24`), busca na web para todo fato na tela (`SKILL.md:19`), subagentes em peças longas (`SKILL.md:106-113`).
- Conector ElevenLabs opcional (MCP, pago por caractere, OAuth). Sem hooks e sem chave de API.

**Cabe no app?** Sim, com leitura, gravação, busca e bash. Ressalvas:
- O especialista precisa **ver PNG/JPG** (amostras, folhas de contato). Só captura de tela não basta: a leitura de arquivo tem de aceitar imagem.
- Perguntas e aprovações passam pelo agente principal, se o especialista não falar com o usuário.
- Divisão por cenas: só o principal delega. Funciona se ele abrir vários `motion`; senão, faz em série.
- A checagem de fatos precisa de busca na web, ou vai para o `pesquisador`.
- Renderização é demorada; bash precisa de tempo limite alto ou segundo plano.
- Windows é previsto no código (SAPI, fontes, GPU), mas não testei.

## O que entra e o que fica fora

Entra: a pasta `skills/animate/` inteira (documentos, `kit/`, `tools/`, `styles/` com `sample.png` e `demo/`, `templates/`, `examples/history-of-ai`), mais `LICENSE` e `plugin.json` (autor e versão). As demos aqui não são enfeite: o passo 2 copia delas o ponto de partida, e `gallery.mjs` monta a galeria com as amostras. O exemplo é o único dispensável (80 KB), mas o `SKILL.md` aponta para ele.

Fora: `docs/*.png`, `README.md` da raiz, `marketplace.json`, `.gitignore`. Não há testes, node_modules nem duplicata por editor.

## Segurança

Não achei telemetria, envio de dados pelos scripts, pedido de chave, download seguido de execução, nem instrução para ignorar regras ou esconder algo. Não há URL nem `fetch` no código, e `build.mjs:61-62` recusa URL e `data:` no código das peças.

Pontos de atenção:
- **Instalação global** sem versão travada (`SKILL.md:11`). O app deve pedir confirmação.
- **Download implícito:** `voice_words.py:18` carrega `WhisperModel`; na primeira vez a biblioteca baixa o modelo da internet. A skill só diz que roda localmente.
- **Grava na própria skill:** `SKILL.md:62` (acrescentar regra em `craft.md`, `STYLE.md` ou kit, com ok do usuário) e `new-style.md:47` (copiar estilo novo para `styles/`). Choca com "sem alterar o original": o app deve deixar a pasta somente leitura e guardar o aprendizado no projeto.
- **Captura de site:** `capture.mjs:25` abre qualquer endereço, inclusive `file://` e rede local. A regra de só capturar o que é do usuário (`SKILL.md:90-91`, cabeçalho do script) é convenção.
- **Código da peça roda no Chromium** (`export.mjs:87` e demais ferramentas) sem bloqueio de rede.
- **Fora do projeto:** `build.mjs:30` procura `styles/<nome>/` subindo até a raiz do disco, e `piece.json` pode apontar arquivos fora da peça (`build.mjs:47`, `export.mjs:143,156`).
- **Apagamento:** `export.mjs:101` apaga `f*.png` excedentes na pasta de quadros da peça. Escopo estreito.
- **Gasto:** ElevenLabs cobra por caractere; a skill manda avisar o total antes (`SKILL.md:70`).

## Cinco ideias de método

1. **Três aprovações baratas antes da obra cara:** tabela de batidas em texto, dois a quatro quadros de estilo e o storyboard completo. O código do quadro aprovado é o mesmo do vídeo, nada é redesenhado.
2. **"Pronto" é medido.** Uma ferramenta confere cortes, pausas, volume e texto cortado; o agente ainda olha as folhas, entrega os números, aponta a cena mais fraca e diz o que não verificou (não consegue ouvir a trilha).
3. **A história vem de um processo verdadeiro, com uma constante visual:** um herói ou palco que não muda, uma cor com um único significado, o final igual ao começo porém transformado, e fatos conferidos com fonte.
4. **Silêncio antes da virada e o som mais forte nela.** O momento mais movimentado não é o mais alto; com narração ou música do usuário, é ela que manda no relógio.
5. **Referência se mede, não se imita no olho:** paleta, espessura de linha, ritmo de corte e proporções em porcentagem do quadro, comparação lado a lado, registro do que ficou diferente. A mídia de referência fica local e fora do git.
