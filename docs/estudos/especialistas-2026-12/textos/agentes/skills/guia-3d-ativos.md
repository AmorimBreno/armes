---
name: guia-3d-ativos
description: "Modelo 3D para a web: de onde vem, licença, modelagem e exportação no Blender por linha de comando, inspeção, compressão glTF, textura e carregadores. Carregue antes de modelar, baixar, gerar, exportar ou comprimir um modelo."
---
# Modelos para a web

Cobre o caminho do arquivo até entrar na cena. A cena em si é do `guia-3d`.

## Qual caminho

| Tenho | Faça |
|---|---|
| forma simples: cápsula, caixa, garrafa, peça de revolução | geometria em código (`LatheGeometry`, `ExtrudeGeometry` com chanfro, `RoundedBox` do drei) |
| `.blend` leve | script de exportação abaixo, e depois compressão |
| `.blend` pesado ou com material procedural | assar textura antes; veja "O que o arquivo não leva" |
| `.glb` pronto | inspecionar, corrigir, comprimir |
| `.fbx`, `.obj`, `.step` | converter no Blender (`.step` pede programa de CAD) e conferir escala e eixo |
| nada, e o assunto é comum | acervo com licença clara |
| nada, e o assunto é único | alguém modela. Até lá, peça provisória dita como provisória |

**Acervos.** Poly Haven e ambientCG: CC0, sem crédito obrigatório. Sketchfab e semelhantes: a licença é por modelo; `NC` não
serve a produto, `ND` não deixa nem converter, e `BY` pede crédito visível. Modelo de marca ou personagem conhecido não se
usa, mesmo com licença escrita na página.

**Gerado por IA.** É rascunho, custa dinheiro ou envia imagem para fora: só com ok.

| Gerador | Uso comercial |
|---|---|
| Meshy, plano grátis | sim, com crédito (CC BY 4.0) |
| Tripo, plano grátis | trate como não: as páginas dela se contradizem |
| Hunyuan3D 2.1 | a licença não vale na União Europeia, no Reino Unido e na Coreia do Sul, inclusive para o que ele gera: evite em site aberto |
| TRELLIS.2 | código MIT, mas pede Linux e placa NVIDIA de 24 GB |

Confira nele: escala, base em zero, buracos, luz assada na cor, letras tortas, peças coladas numa malha só.

## Contrato do arquivo
Escreva em `3d/CONTRATO.md` antes de modelar, porque o código da página depende destes nomes:
```text
garrafa.glb   1,2 MB   60 mil triângulos   Blender 5.3
  Garrafa               raiz, origem no centro da base, frente em +Z (depois de exportar)
    Corpo               não se mexe             material Aco
    Tampa               gira em Y, abre 0,03 m  material Plastico, cor trocável
    Rotulo              textura 1024            material Papel
  medidas 0,20 x 0,20 x 0,23 m
```

## No Blender
Confira se existe: `blender --version`. Se não houver, não instale por conta: diga o que falta e siga com peça provisória.
Trabalhe numa cópia do `.blend` e guarde o script em `3d/`, para a exportação se repetir igual.

**Antes de exportar**
- Metros, escala aplicada (1, 1, 1), origem onde a peça gira. Um nó por parte que se mexe ou se clica, com nome.
- Chanfro nas bordas que pegam luz: 1 a 2% do tamanho da peça, com 2 segmentos. É barato e muda tudo.
- Normais para fora, sem face dupla. Apague o que nunca se vê: parafuso por dentro, fundo colado no chão.
- Só o nó Principled BSDF passa. Material em nós (ruído, mistura, coordenada de objeto) precisa virar textura.

```bash
blender -b 3d/garrafa.blend --python-exit-code 1 --python 3d/exporta.py -- 3d/saida/garrafa.glb
```
```python
import bpy, sys
saida = sys.argv[sys.argv.index("--") + 1]
malhas = [o for o in bpy.context.scene.objects if o.type == "MESH" and not o.hide_render]
tem_forma = any(o.data.shape_keys for o in malhas)
for o in malhas:
    if any(abs(s - 1) > 1e-4 for s in o.scale):
        raise SystemExit(f"escala não aplicada: {o.name}")
bpy.ops.export_scene.gltf(filepath=saida, export_format="GLB", export_yup=True,
    export_apply=not tem_forma, export_extras=True, use_renderable=True)
```
- `export_apply` aplica os modificadores e, por isso, impede levar shape keys. Com elas, aplique os modificadores à mão antes.
- Sem `--python-exit-code 1`, o Blender termina com sucesso mesmo quando o script falha.
- Exporte sem compressão e comprima depois, para poder inspecionar o arquivo do meio.
- Assar e renderizar leva minutos: use `segundo_plano`.

**O que o arquivo não leva:** nós procedurais, luz do Cycles, simulação, restrições, `Geometry Nodes` sem aplicar. Diga na
entrega o que ficou de fora e como a página compensa: textura assada, ambiente, animação no código.

**MCP do Blender.** O oficial é o do Blender Lab, para Blender 5.1 ou mais novo. Ele executa Python no computador da pessoa:
só com ok dela. O da comunidade, `mcp-for-blender`, tem telemetria, baixa modelos e gera com serviço pago: não ligue por
padrão.

## Inspecionar e comprimir
```bash
npx @gltf-transform/cli inspect 3d/saida/garrafa.glb      # baixa um pacote e pede permissão na primeira vez
npx @gltf-transform/cli validate 3d/saida/garrafa.glb
npx @gltf-transform/cli optimize 3d/saida/garrafa.glb public/3d/garrafa.glb \
  --compress meshopt --texture-compress webp --texture-size 2048 \
  --join false --flatten false --instance false --palette false --simplify false
npx @gltf-transform/cli inspect public/3d/garrafa.glb
```
As cinco últimas vêm **ligadas** por padrão. `join`, `flatten` e `palette` fundem nós e materiais: o clique na tampa para de
funcionar e a cor trocável some. Ligue uma por vez, nesta ordem, conferindo na página:
1. `instance`, quando a mesma peça aparece muitas vezes.
2. `palette`, quando há dezenas de materiais lisos que ninguém troca.
3. `join` e `flatten`, em cenário parado, sem clique nem animação.
4. `simplify`, por último, com a silhueta comparada na vista de perto.

| No `inspect` | Olhe |
|---|---|
| malhas | uma com metade dos triângulos do arquivo; a mesma peça repetida como cópia |
| texturas | 4096 em peça pequena; PNG onde não há transparência; a mesma imagem duas vezes |
| materiais | dezenas iguais com outro nome; `BLEND` no que é opaco |
| animações | faixas que ninguém toca |

**Textura.** 2048 só para o que enche a tela; 1024 para o resto; 512 para detalhe e celular. WebP encolhe o download, não a
memória de vídeo. Quando a memória é o limite: `--texture-compress ktx2`, que pede o programa `ktx` (KTX-Software 4.4 ou mais
novo) instalado. Mapa normal estraga primeiro: compare o brilho de perto.

## Carregar
| Compressão | No drei | No three puro |
|---|---|---|
| meshopt | `useGLTF` já lê | `loader.setMeshoptDecoder(MeshoptDecoder)`, de `three/addons/libs/meshopt_decoder.module.js` |
| Draco | `useGLTF.setDecoderPath("/3d/draco/")`; sem isso, busca no Google | `DRACOLoader` com `setDecoderPath` |
| KTX2 | não vem ligado: quarto argumento de `useGLTF` | `KTX2Loader` com `setTranscoderPath` e `detectSupport(gl)` |
| WebP | nada a fazer | nada a fazer |

```tsx
const ktx2 = new KTX2Loader().setTranscoderPath("/3d/basis/");
const gl = useThree((s) => s.gl);
const { nodes, materials } = useGLTF("/3d/garrafa.glb", false, true, (l) => l.setKTX2Loader(ktx2.detectSupport(gl)));
```
- Copie os decodificadores de `node_modules/three/examples/jsm/libs/` (`draco/` e `basis/`) para a pasta pública.
- O `useGLTF` usa o leitor do pacote `three-stdlib`, que conhece a extensão `EXT_meshopt_compression`, e não a `KHR_`. O
  `gltf-transform` grava a `EXT_` por padrão; no exportador do Blender, confira qual está marcada.
- Meshopt encolhe também animação; Draco, só geometria. Um dos dois, não os dois.
- `npx gltfjsx` escreve o componente a partir do arquivo. Útil uma vez; está parado desde 2024 e a saída precisa de revisão.

## Como conferir
1. `inspect` antes e depois, na mesma tabela: megabytes, triângulos, nós, materiais, maior textura.
2. Os nomes do contrato ainda existem: `grep` do nome no código e no segundo `inspect`.
3. `validate` sem erro. Aviso se explica.
4. A mesma vista de perto com o arquivo original e o comprimido, na página de vistas. Procure letra borrada, brilho em blocos,
   contorno quebrado e emenda aberta.
5. Com esqueleto ou shape keys, toque cada animação até o fim: é onde a compressão costuma estragar.
6. Linha nova em `3d/LICENCAS.md`: arquivo, origem, autor, licença, endereço, data.

Fraco: "Otimizei o GLB, ficou 80% menor." Bom: "8,4 MB para 1,9 MB. Os 12 nós do contrato continuam. Texturas de 4096 para
2048. Validador sem erro. Na vista de perto da tampa, o logo segue nítido."

Os scripts do Blender e do `gltf-transform` seguem a documentação e a fonte, sem execução aqui.

Conferido em 25/12/2026.
