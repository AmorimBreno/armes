# apekshik/anymachine

Estudo de 24/12/2026. Commit `13dfead28a5a09d1d5c80091ece1d0862deee2b7` (main, 09/12/2026). Autor: Apekshik Panigrahi.

## Resultado

**O repositório não tem nenhuma skill. Não há o que instalar "como vem".** Não existe `SKILL.md`, pasta `.claude`, `AGENTS.md`, `CLAUDE.md`, hook, plugin nem MCP; a lista de arquivos da outra branch (`rl-walks`) também não tem. É um conjunto de experiências: máquinas e objetos modelados por script Python no Blender, mais um piloto de caminhada por aprendizado por reforço.

O que se aproveita é o método escrito, como inspiração para o guia do especialista **3d**:

| Arquivo | O que é |
|---|---|
| `PIPELINE.md` | método em duas partes: máquinas que se movem e objetos estáticos complexos |
| `hardsurface/rig2_blender/kit/README.md` | o briefing dado a cada agente construtor (é o mais perto de uma skill, mas preso ao mapa do jogo do autor) |
| `*/NOTES.md`, `stilt/PARTS.md` | o que deu certo, o que falhou, medidas |
| `hardsurface/hs_ops.py` | biblioteca bpy de superfície dura (1.308 linhas); o README diz que nenhum objeto do repositório foi refeito com ela |

## Licença

MIT, `LICENSE` na raiz, "Copyright (c) 2026 Apekshik Panigrahi". Sem NOTICE. Quem redistribui cópia ou parte substancial precisa incluir o aviso de copyright e o texto da permissão. Sem garantia. Guia próprio em português, com as ideias reescritas, não copia o texto; se `hs_ops.py` ou o briefing forem copiados, levam a licença junto. Os fuzis usam malhas de um pacote comprado, que não está no repositório.

## Dependências, se alguém quiser rodar os scripts

Blender 5.0/5.2, ffmpeg, Git Bash ou PowerShell. Referências e vídeos: fal (pago, `FAL_KEY`; GPT Image, image-to-video), Meshy e Tripo. Treino: PyTorch com CUDA, MuJoCo Warp, GPU NVIDIA, fal Serverless. O método em si cabe no Armes (leitura, gravação, bash, captura/leitura de imagem, delegação); só a geração de referências exige serviço de imagem.

## Segurança

Não achei telemetria, instrução para ignorar regras nem para esconder algo. Os prompts pedem o contrário: não imprimir chave e não gastar (`kit/README.md`, regra 8). A varredura foi por padrões nos `.py`, `.mjs`, `.sh`, `.ps1`, não por leitura linha a linha. Pontos de atenção:

- **Execução de texto vindo de arquivo**: `eval` em `backpacks/scripts/export.py:96` e `:192`, `backpacks/scripts/cuttest.py:21`; `exec` em `spider/scripts/build.py:428` (código embutido no `.blend`), `hardsurface/guns/svd/svd_build.py:278`, `rl/multi/bake/bake_walker.py:67`.
- **`np.load(allow_pickle=True)`**: `rl/bake/bake_rollouts.py:442`, `rl/multi/report.py:13` e outros. Um `.npz` de terceiro executa código.
- **Envio a serviço externo, com chave**: `hardsurface/tools/detail_fal.mjs:28` manda imagens locais em base64 ao fal; `stilt/edit.ps1:18-22` e `stilt/video.ps1:17-22` enviam e baixam do fal; `rl/fal_app/client.py` sobe o treinador zipado.
- **Código remoto**: o app em `rl/fal_app/app.py` baixa e roda o que o chamador enviar; o próprio README avisa que precisa ser privado.
- **Fora do projeto / destrutivo**: `backpacks/run_bag.sh:6-13`, `quadruped/run_all.sh:7-21` e `spider/scripts/render_all.sh:5-12` fazem `source` de scripts em caminhos fixos da máquina do autor (outro repositório) e `rm -rf`. Não rodar como estão.

## Cinco ideias de método

1. **Referência antes da geometria.** Uma imagem de corpo inteiro não basta. Primeiro vista de vários lados, depois vistas isoladas, depois um detalhe por mecanismo (não por região), cada imagem alimentando a seguinte, com escala dita no pedido e aprovação humana entre etapas. Se uma peça não dá para modelar pelo que se vê, falta referência; não se chuta.
2. **O modelo é código, e a lista de peças vem antes.** Escrever eixos, origem, dimensões, peças, ossos, como a estrutura sustenta o próprio peso e qual vista vence quando divergem. Depois um script que reconstrói tudo, com orçamento de triângulos e caixa envolvente verificados por asserção e saída diferente de zero em falha.
3. **Comparar no mesmo enquadramento e planejar a segunda passada.** Render do modelo da mesma câmera da referência, lado a lado, diferenças escritas. "Rodou sem erro" não diz nada sobre aparência. A primeira versão sai mais pobre que a referência: poucas peças e regulares demais.
4. **Juntas provadas por máquina antes de alguém olhar.** Varrer cada parâmetro de 0 a 1 (e pares acoplados) procurando interpenetração, testar limites, medir deslizamento de pé, reimportar o GLB em cena vazia e comparar, inclusive no sentido referência para importado, para pegar peça sumida. Melhor ainda é projetar para não colidir: tampa com barril coaxial ao eixo da dobradiça.
5. **Malha gerada é pele, não mecanismo.** Medir os eixos sobre ela (pedir o objeto em pose articulada torna a junta mensurável), reconstruir limpo o que se move e manter a pele no resto. Para peça de destaque, o autor abandonou image-to-3D. Geometria real só para o que muda a silhueta; abaixo de cerca de 8 mm vira detalhe de normal map.

Bônus: cada entrega traz a seção honesta "onde fica aquém da referência". Vale como exigência no resumo do especialista 3d.

## Recomendação

Não criar `agentes/skills-externas/anymachine/`. Usar `PIPELINE.md` e o briefing como fonte do guia 3d em português, citando autor, commit e MIT. Skill pronta de 3D precisa vir de outro repositório. Os repositórios irmãos citados no README (anyscene, anykit, anyshot) não foram examinados.

Cópia de estudo (só LICENSE, `.gitignore`, textos e scripts): `C:\Users\breno\AppData\Local\Temp\claude\s\375292949410\scratchpad\repos\anymachine`; lista de arquivos ao lado, em `anymachine-tree.txt`.
