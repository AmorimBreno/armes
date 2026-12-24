# Estudo: Nyxera0x/blueprint

Commit `2d3463e42de902bef64157fdfb0dc1d09790b740` (24/11/2026). Autor no git: Nyxera0x. Baixado em
`C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/blueprint`. Nada foi executado.

## Licença

MIT (`LICENSE`), com dois titulares: "Nyxera0x" e "whaleyxbt". Quem redistribui precisa levar junto os dois avisos de
copyright e o texto da licença. Não há NOTICE nem licença própria dentro de pastas. Os 12 áudios são CC0
(`sfx/samples/SOURCES.md`, que também diz que vieram da skill `sound-effects` de `Barty-Bart/motion-graphics`, MIT).
Os nomes "simulator-out", "figure" e "sims/airport-shared" sugerem que o motor de som também veio de outro projeto;
isso não foi confirmado.

## A skill

Há uma só: `blueprint` (`SKILL.md` na raiz, 94 linhas). Especialista: **3d** (motion pode aproveitar a parte do filme).

- **Ensina:** transformar planta, croqui ou referências em casa 3D no Blender, toda por script, comparar os renders com
  as referências e filmar a casa se montando peça por peça, com som.
- **Manda executar:** `fetch_assets.py` (baixa do Poly Haven), `blender -b -P build.py` e `film.py`, `hud.py`,
  `tools/music.py`, ffmpeg.
- **Depende de:** Blender 4.2+, Python 3 (`pillow`; `opencv-python` e `numpy` para planta; `requests` só na música),
  ffmpeg, internet e placa NVIDIA. O texto diz "OptiX ou CUDA" (`SKILL.md:15-16`), mas o código fixa OptiX
  (`kit/bkit.py:59-68`, `apartment/build.py:65-74`, `villa/build.py:55-64`): em AMD, Mac ou só CPU espere falha ou
  ajuste. ElevenLabs (pago, `ELEVENLABS_API_KEY`) é opcional. Sem subagentes, hooks, MCP ou comandos do Claude Code.
- **No Armes:** serve. Leitura, gravação, bash e ver imagens bastam. Os renders longos precisam rodar em segundo plano.

## O que entra e o que fica fora

**Entra** (49 arquivos, cerca de 1,35 MB): `SKILL.md`, `LICENSE`, `kit/`, `houses/` (código e JSON), `sfx/` com os
áudios, `tools/`, `run_sfx.py`.

**Fica fora:** `docs/*.gif` (cerca de 20 MB de demonstração) e `README.md` (página do projeto).

**A decidir:** `houses/courtyard/sketch.png` (3 MB) ficou fora por ser imagem grande, mas `courtyard/film.py:113,132` a
carrega. Sem ela o filme do exemplo do pátio não roda como está. A planta `plan.png` do apartamento nem está no
repositório.

## Segurança

Não achei telemetria, envio oculto de dados, código baixado e executado, nem instrução para ignorar regras ou esconder
algo. Pontos de atenção:

1. **Grava dentro da pasta da skill:** `timeline.json` (`courtyard/film.py:761`, `apartment/film.py:373`,
   `villa/film.py:401`) e `walls.json` (`apartment/extract_walls.py:101`). Isso altera o original guardado em
   `skills-externas` e muda o hash. O app deve copiar a skill para uma pasta de trabalho antes de usar.
2. **Lê `.env`:** `tools/music.py:61-70` procura a chave no `.env` da pasta atual (o projeto do usuário) e a envia só a
   `api.elevenlabs.io` (`:75`), junto com o plano musical. Gera custo sem pergunta se a chave já estiver lá.
3. **Grava fora do projeto:** assets em `~/.blueprint/polyhaven` (`fetch_assets.py`; muda com `BLUEPRINT_ASSETS`).
4. **Downloads sem hash:** URLs e nomes relativos vêm da API do Poly Haven; `rel` é usado no caminho sem validação
   (`courtyard/fetch_assets.py:44-45`). Só baixa dados.
5. **Executa Python indicado por argumento:** `--score` é importado e executado (`sfx/__main__.py:25`). Os filmes usam
   `exec` do `build.py` vizinho.
6. **Apaga todos os objetos da cena aberta** (`kit/bkit.py:54-55`). Seguro com `--factory-startup`; perigoso se o
   código for reaproveitado num `.blend` do usuário ou por um MCP do Blender.

O `README.md:42` sugere instalar com `npx skills add`; o app não precisa disso.

## Defeitos para saber

- Citados e ausentes: `tools/sfx_fetch.py` (`tools/music.py:14`), `render_film.ps1` (`courtyard/film.py:777`) e
  `sfx/cues/effort.py` (`sfx/__init__.py:3`).
- A skill é muito presa às três casas de exemplo: casa nova se faz copiando e editando scripts de mais de mil linhas.

## Cinco ideias de método

1. **Número antes de geometria.** Planta ou croqui vira primeiro uma tabela de cômodos, paredes e vãos em metros. Cota
   escrita vale mais que pixel; o que o detector automático erra se lê à mão sobre uma grade métrica.
2. **Construir como marceneiro.** Cada peça é um objeto, marcado com a etapa da obra. A mesma estrutura serve para
   revisar, contar e animar.
3. **Comparar lado a lado.** Render barato ao lado da referência, lista das diferenças, correção, novo render. A luz se
   decide por último, mostrando duas opções.
4. **Conferir quadros antes do render caro.** Instantes soltos, prévia pulando quadros, folha de contato; o render
   longo retoma de onde parou.
5. **Um relógio só para imagem e som.** A animação exporta a linha do tempo dos eventos e o áudio é gerado a partir
   dela, sem sincronizar na mão.

## Observação sobre o download

Um `git ls-tree -l` meu fez o clone parcial buscar todos os blobs, inclusive os GIFs e o `sketch.png`. Eles estão só
dentro de `.git`, não na árvore de arquivos. Ao copiar para o app, copie a árvore sem o `.git`.
