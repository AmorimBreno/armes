# cth9191/blender-to-web

Commit `23c7eebd0b5b8d4ea537b1492a5c4a9c7f304470` (03/12/2026), autor cth9191 ("Chase AI"). Cópia parcial, sem imagens, em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/blender-to-web` (pasta temporária). Nada do repositório foi executado.

## Licença

MIT, "Copyright (c) 2026 Chase AI" (`LICENSE`). Sem NOTICE e sem licença própria nas skills. Quem redistribui precisa levar o aviso de copyright e o texto da licença em toda cópia ou parte substancial. Como o arquivo fica na raiz, copiar junto. Three.js (MIT) e Inter (OFL) só estão em `examples/`, que fica fora.

## As duas skills, para o especialista `3d`

### blender-by-parts (`skills/blender-by-parts/`)

SKILL.md com 115 linhas; 40 arquivos, cerca de 480 KB (300 KB são imagens de prova).

- **Ensina:** modelar um objeto complexo no Blender sem janela a partir de um `parts.json` com todas as medidas, um construtor por seção, inspetores novos, juízes às cegas e quadros finais.
- **Executa:** `new_project.py`, `bl.py` (chama o Blender), `envelope_check.py`, `assembly_check.py`, `blind_sheet.py` (usa ffmpeg), `farm/*.py` e `box_run.sh`.
- **Depende de:** Blender 5.x, Python 3.10 e Pillow, ffmpeg (só com vídeo), subagentes, leitura de imagem, gerador de imagens (galeria e vistas planas). Opcional: GPU alugada e paga (o autor usou o Higgsfield por MCP).
- **No app:** serve, mas quem conduz é o **Chefe**, não o `3d`. Só o principal delega, e a skill pede um líder que não modela. Os construtores seriam instâncias do `3d`, um arquivo cada; inspetor e juízes, agentes novos de leitura que devolvem o relatório na resposta. O isolamento do juiz depende só da instrução. Sem gerador de imagens, o usuário traz o desenho (`SKILL.md:21`). O `3d` só entra a partir do nível Extra.

### blender-to-web (`skills/blender-to-web/`)

SKILL.md com 99 linhas; 30 arquivos, cerca de 1,9 MB (1,7 MB são imagens).

- **Ensina:** levar um modelo pesado do Blender para Three.js sem perder a aparência (medir por seção, cortar o invisível, assar materiais, meshopt, comparar com o original) e padrões de página.
- **Executa:** `blender -b ... -P scripts/*.py`, `finish.py`, `gltf_tools.mjs`, `npm install`, ffmpeg.
- **Depende de:** Blender 5.x, Node 20+, pacotes `@gltf-transform/*`, `meshoptimizer` e `sharp`, Python e Pillow, ffmpeg. Sem MCP, hooks ou chave de API.
- **No app:** cabe com leitura, gravação, bash, captura de tela e leitura de imagem. As aprovações (três mockups, escolha) passam pelo Chefe. A verificação de arrastar e rolar pede um navegador automatizável; só captura não basta.

## O que entra e o que fica fora

Entram as duas pastas de `skills/` e o `LICENSE`, sem alteração. `agents/openai.yaml` e `AGENTS.md` são para o Codex: inofensivos, mas não usados.

Fora: `docs/img/` (7 MB), `examples/` (22 MB), `install.py`, README da raiz e os PNG de `references/fiber-source/`. `references/infinity.md` aponta para o exemplo que fica fora. Não há duplicata da skill em outro formato.

## Ajustes no app (sem mudar o original)

- `blender-to-web/SKILL.md:60` manda rodar `npm install` dentro da skill, o que a altera. Copiar `scripts/` para o projeto (a própria linha permite).
- Dar tempo limite alto ou segundo plano ao bash: assar e renderizar leva minutos ou horas.
- A máquina precisa de GPU razoável; o autor só testou Windows com NVIDIA.

## Segurança

Não achei telemetria, pedido de chave, instrução para ignorar regras ou esconder algo do usuário. As instruções pedem ok antes de gastar e proíbem publicar.

- `template/farm/links_from_session.py:28` **lê o transcript da sessão do Claude Code** para extrair links de upload (citado em `references/farm.md:44`). Recomendo bloquear: o transcript pode ter qualquer coisa da conversa.
- `template/farm/pack.py:90` e `box_run.sh:28` **enviam dados para fora** (PUT por curl) a endereços de um JSON do projeto. `pack.py --include` aceita qualquer arquivo no pacote.
- `template/farm/fetch.py:80` baixa zips de URL arbitrária (grava só PNG, pelo nome base). `box_run.sh:5-6` baixa um pacote e o extrai; o código dele é o que o Blender roda.
- `references/farm.md`: aluguel de GPU cobra por minuto. Exigir confirmação do app, além do texto.
- `template/tools/bl.py:35-37` executa o binário indicado em `blender_path.txt` do projeto. Em pasta de terceiro, pode ser outro programa.
- `template/build.py:121-126` executa todo `parts/NN_*.py`: é código escrito por agentes, ou que veio no projeto.
- `scripts/finish.py:140-146` com `--copy-to` sobrescreve arquivos em qualquer pasta indicada; `finish.py:71` reserva até 16 GB para o Node.
- `scripts/package.json` usa versões com `^` e não há lockfile; `sharp` traz binário nativo.

A parte de GPU alugada (`farm/`) é a de maior risco e é opcional. Como a skill entra como vem, o controle fica nas permissões do app.

## Cinco ideias de método

1. **Os números mandam.** Um arquivo de medidas, com envelope por seção e um bloco dizendo quem constrói cada junção, vale mais que qualquer imagem. É o que permite várias pessoas ou agentes em paralelo.
2. **Conferir no papel antes de construir.** Um agente novo checa só por aritmética encaixe, choques, contato e extremos de movimento. O erro custa uma linha, não uma rodada de render.
3. **Ninguém dá nota ao próprio trabalho, e a régua é escrita antes.** Dois juízes novos comparam A e B sem saber qual é o nosso, citam os três defeitos mais graves, e o critério de aprovação não muda depois. Se a nota empaca, muda-se a abordagem. "Passou" significa apenas "pronto para mostrar ao dono".
4. **O orçamento segue onde o arquivo é visto.** Para a web, cortar primeiro o que ninguém consegue ver, decimar por último e de leve, preservar os parafusos, assar os materiais e pôr o original ao lado, com a mesma câmera e luz, antes de construir a página.
5. **Testes provam comportamento, não aparência.** 28 verificações passaram com um motor preto sobre preto. Alguém precisa abrir e olhar; todo número exibido vem do manifesto; desempenho medido em maquete não vale para o arquivo real.
