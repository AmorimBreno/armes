---
name: guia-3d
description: "Cena 3D na web com three e React Three Fiber: orçamento, versões que quebram código, luz, material, câmera, laço, lentidão, plano B, acessibilidade e a página de vistas para conferir. Carregue antes de escrever ou mudar código de cena."
---
# Cena 3D na web

Cobre o código e a aparência da cena, e como provar os dois. Modelo, Blender, compressão e licença são do `guia-3d-ativos`.

## Qual caminho

| O que a pessoa faz | Caminho |
|---|---|
| vê um objeto de um ângulo só | imagem gerada da cena, ou vídeo |
| gira um produto pronto | `@google/model-viewer`, ou a cena mínima abaixo |
| troca cor, abre, desmonta | cena com nós nomeados e botões em HTML |
| anda por um lugar | peças repetidas em instância, versões por distância, carga por área |
| vê milhares de pontos ou caixas | uma instância só; a partir de centenas de milhares, WebGPU |
| vê um lugar captado por foto | gaussian splats: `@sparkjsdev/spark` |

## Contrato de partida

| Caso | Download | Triângulos | Chamadas, alvo (teto) | Textura |
|---|---|---|---|---|
| um item, celular | 3 MB | 150 mil | 20 (500) | 2048 |
| um item, computador | 3 MB | 250 mil | 100 (800) | 2048 |
| vários itens, cada um | 1 MB | 40 mil | 5 (50) | 1024 |
| faixa no topo da página | 500 KB | 30 mil | 5 (100) | 512 |

Vêm do padrão aberto da Khronos para catálogo, de 2020: folgados em triângulo e apertados em download. O teto é da página
inteira. Memória de vídeo é outra conta: uma textura de 2048 × 2048 ocupa uns 22 MB, seja PNG ou WebP; em KTX2, de 3 a 6.

## Versões que quebram código

| Você lembra | Vale agora | Desde |
|---|---|---|
| `outputEncoding`, `sRGBEncoding` | `outputColorSpace`, `texture.colorSpace` | r152 |
| `examples/js`, `three/examples/jsm` | `three/addons/`; o primeiro sumiu do pacote | r148 |
| `PCFSoftShadowMap` | `PCFShadowMap`; no Fiber 9, `shadows="percentage"` | r182 |
| `renderAsync()` | `await renderer.init()` uma vez, depois `render()` | r181 |
| `Clock` | `Timer` | r183 |
| `PostProcessing` (WebGPU) | `RenderPipeline` | r183 |
| `GTAOPass`, `SSAOPass`, `SAOPass`, `SSRPass` | removidos; em WebGL, `n8ao` | r188 |
| luz ambiente só clareava | também dá brilho em material PBR: reilumine ao atualizar | r188 |
| `@react-three/fiber/webgpu` | só existiu em versão de teste do 10; no 9, `gl` assíncrono | |

- Estáveis: Fiber 9 com drei 10 e React 19. Fiber 10 e drei 11 são pré-lançamento.
- `postprocessing` 6.39 exige `three` abaixo de 0.188. Com efeitos em WebGL, fixe o `three` na 0.187 e diga isso na entrega.
- O Fiber 9 usa `Clock` por dentro: o aviso de depreciação dele é esperado com `three` da r183 em diante. Registre e siga.
- `@react-three/rapier` traz a própria versão do motor: não instale `@dimforge/rapier3d-compat` à parte.

## Cena mínima em React
```tsx
<ErroNo3D fallback={<Foto />}>
  <Canvas shadows="percentage" dpr={[1, 2]} frameloop="demand" camera={{ fov: 28, position: [0.5, 0.35, 0.7], near: 0.05, far: 10 }}
    gl={{ toneMapping: NeutralToneMapping }} role="img" aria-label="Garrafa de aço com tampa vermelha">
    <Suspense fallback={null}>
      <Environment resolution={256}>
        <Lightformer intensity={6} position={[0, 5, 0]} scale={[6, 6, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={3} position={[-5, 1, 2]} scale={[2, 6, 1]} target={[0, 0, 0]} />
        <Lightformer intensity={1.5} position={[5, 2, -2]} scale={[3, 5, 1]} target={[0, 0, 0]} />
      </Environment>
      <directionalLight position={[1, 2, 1]} intensity={2} castShadow shadow-mapSize={1024} />
      <Garrafa />
      <ContactShadows frames={1} opacity={0.4} blur={2} scale={1} />
      <OrbitControls makeDefault enablePan={false} minDistance={0.4} maxDistance={1.2} target={[0, 0.11, 0]} />
      {import.meta.env.DEV && <Pronto />}
    </Suspense>
  </Canvas>
</ErroNo3D>
```
- `ErroNo3D` é um limite de erro comum do React. O `fallback` do próprio `Canvas` não basta: quando a placa recusa, o erro
  sobe.
- Enquanto carrega, mostre a mesma `<Foto />` por cima do canvas e troque quando ficar pronto: sem giratório, sem salto.
  A foto sai de uma captura da própria cena: copie de `.scratch/capturas/` para a pasta pública.
- Página do app fora das suas áreas: monte o palco em `src/estados/palco.html` e `palco.tsx` (Vite), com a cena e a foto.
- O palco tem altura por CSS. `Canvas` dentro de caixa sem altura não aparece.
- Os painéis são o estúdio: nenhum arquivo de ambiente para baixar. Sem React, monte os mesmos planos com `MeshBasicMaterial`
  numa cena à parte e use `new PMREMGenerator(gl).fromScene(estudio, 0.04).texture` como `scene.environment`.

`Pronto` liga a cena à página de vistas, e só existe em desenvolvimento. Sem React, atribua o mesmo objeto depois do
primeiro quadro, com `parar: () => renderer.setAnimationLoop(null)`.
```tsx
function Pronto() {
  const { gl, scene, camera, setFrameloop } = useThree();
  useEffect(() => { Object.assign(window, { __cena: { gl, scene, camera, pronto: true, parar: () => setFrameloop("never") } }); });
  return null;
}
```

## Luz, câmera e material
- **Ordem:** ambiente, luz principal, contato com o chão, e só depois luz de recorte. Se o objeto ficou sem volume, há luz
  demais vindo de todo lado: tire, em vez de somar.
- **Metal** reflete o que há em volta. Preto ou sem forma quer dizer ambiente vazio, não falta de luz. Faixas claras longas e
  estreitas é que contam a curva.
- **Tom:** `NeutralToneMapping` para cor de produto; `ACESFilmicToneMapping` (o padrão do Fiber) escurece e satura;
  `AgXToneMapping` para cena de muito contraste. Escolha antes de iluminar: trocar depois obriga a refazer.
- **Câmera:** 20 a 35 graus para produto, porque ângulo aberto entorta; 40 a 60 para lugar. `near` e `far` justos evitam
  faixas piscando: 0,05 e 10 para objeto de mesa.
- **Escala** em metros. Sombra, física e névoa contam com isso.
- **Textura:** cor em `SRGBColorSpace`; normal, aspereza, metal e oclusão sem conversão. O carregador de glTF já faz isso; o
  `TextureLoader`, não. Ligue `anisotropy` em piso visto de lado.

| Material | `metalness` | `roughness` | O que dá vida |
|---|---|---|---|
| aço escovado | 1 | 0,25 a 0,4 | aspereza que varia por mapa; faixas do estúdio |
| plástico fosco | 0 | 0,5 a 0,7 | chanfro que pega luz |
| plástico brilhante, pintura | 0 | 0,15 a 0,3 | `clearcoat` 1 com aspereza 0,1 |
| borracha | 0 | 0,85 a 0,95 | cor nunca preta pura: use perto de `#1c1c1e` |
| vidro | 0 | 0 a 0,1 | `transmission` custa um desenho a mais da cena: um objeto, não dez |
| tecido | 0 | 0,8 a 1 | `sheen`, e mapa normal na escala certa do fio |

## Laço, interação e memória
```tsx
useFrame((_, dt) => {
  if (calmo) return;
  peca.current.rotation.y = MathUtils.damp(peca.current.rotation.y, alvo.current, 6, dt);
});
```
- Mude o objeto por `ref`. `setState` por quadro redesenha o React inteiro. Vetor de trabalho se cria uma vez, fora do laço.
- `frameloop="demand"` quando nada se move sozinho; chame `invalidate()` ao mudar algo. Fora da tela, pare.
- Repetidos: `<Instances limit={2000}>` com `<Instance>`, ou `InstancedMesh`. Duas mil esferas dão uma chamada, não duas mil.
- O mesmo modelo duas vezes pede `<Clone>`: um objeto só tem um pai.
- O Fiber descarta o que você declarou em JSX. `<primitive>`, textura criada à mão e alvo de desenho você descarta.
- Clique em malha densa: `three-mesh-bvh`, ou uma caixa invisível no lugar. Alvo pequeno pede área maior que o desenho.
- Arraste e clique se confundem: só conta clique se o ponteiro andou menos de 5 px.
- A página ainda precisa rolar no celular: `touch-action: pan-y` no canvas, e nada de zoom pela roda sem a pessoa pedir.
- Cada ação da cena tem um `<button>` em HTML fora do canvas, com foco visível, e o resultado escrito numa região `aria-live`.
- Prova de vazamento: em desenvolvimento, escreva `JSON.stringify(gl.info.memory)` em `document.title` a cada segundo. A
  resposta de `capturar_tela` traz o título. Compare antes e depois de trocar de opção e voltar, com `passos`.

## Está lento: ache qual

| Sinal | Causa provável | Conserto |
|---|---|---|
| melhora ao encolher a janela | pixels: `dpr`, transparência, pós, sombra grande | `dpr` até 1,5; menos camadas; meia resolução no efeito |
| muitas chamadas, igual em janela pequena | objetos e materiais separados | instância; juntar o que nunca se move sozinho; menos materiais |
| muitos triângulos e poucas chamadas | malha densa demais | versões por distância (`<Detailed>`), simplificar conferindo a silhueta |
| engasga só no começo | textura subindo, material compilando | KTX2; `gl.compileAsync(scene, camera)` antes de mostrar |
| piora com o tempo | geometria e textura sem descarte | olhe `gl.info.memory` ao entrar e sair dez vezes |
| demora a aparecer | download | comprimir, texturas menores, foto primeiro |

Aparelho variado: `<PerformanceMonitor onDecline={() => setDpr(1)}>`. Diga no contrato o que se perde.

## Plano B, forçado
Em desenvolvimento, antes de tudo, no arquivo de entrada do app ou do palco:
```ts
if (import.meta.env.DEV && new URLSearchParams(location.search).has("sem3d")) HTMLCanvasElement.prototype.getContext = () => null;
```
Capture `/?sem3d`: tem de aparecer a foto, o texto e as ações. Um erro do three no console é esperado aí. Contexto perdido
acontece no celular: `gl.getContext().getExtension("WEBGL_lose_context")` tem `loseContext()` e `restoreContext()`. Depois de
voltar, a cena precisa redesenhar; em `demand`, chame `invalidate()` no evento `webglcontextrestored`. Movimento reduzido:
leia `prefers-reduced-motion` e desligue giro automático, voo de câmera e deslocamento por rolagem. Para ver, use o `emulate`
do servidor `chrome-devtools`, ou um parâmetro de desenvolvimento como o `sem3d`: duas capturas seguidas têm de sair iguais.

## Página de vistas
Seis câmeras numa captura, com contagem e placa de vídeo. Vite: `src/estados/vistas.html`. Next: `public/vistas.html`, apagada
no fim. Ajuste `pagina` (a do app, ou `/src/estados/palco.html`), `alvo` (o centro do objeto) e as posições. Abra com `capturar_tela` e `esperar` de 8.000 ms.
```html
<!doctype html><meta charset="utf-8"><title>vistas</title>
<style>body{margin:8px;font:12px monospace;display:grid;grid-template-columns:repeat(3,1fr);gap:8px}iframe{width:100%;height:380px;border:0;display:block}</style>
<script type="module">
const pagina = "/", alvo = [0, 0.11, 0], vistas = {
  abertura: null, frente: [0, 0.11, 0.8], lado: [0.8, 0.11, 0], costas: [0, 0.11, -0.8], cima: [0, 0.9, 0.001], detalhe: [0.15, 0.3, 0.2],
};
for (const [nome, de] of Object.entries(vistas)) {
  const bloco = document.body.appendChild(document.createElement("div")), q = document.createElement("iframe");
  await new Promise((ok) => { q.onload = ok; q.src = pagina; bloco.append(q); });
  const w = q.contentWindow, espera = () => new Promise((ok) => w.requestAnimationFrame(ok));
  while (!w.__cena?.pronto) await espera();
  for (let i = 0; i < 10; i++) await espera();
  const { gl, scene, camera, parar } = w.__cena;
  if (de) { parar(); camera.position.set(...de); camera.lookAt(...alvo); }
  gl.info.autoReset = false; gl.info.reset(); gl.render(scene, camera);
  const { render: r, memory: m } = gl.info, ctx = gl.getContext(), ext = ctx.getExtension("WEBGL_debug_renderer_info");
  bloco.prepend(`${nome}: ${r.calls} chamadas, ${Math.round(r.triangles)} triângulos, ${m.geometries} geometrias, ${m.textures} texturas`);
  gl.info.autoReset = true;
  if (!de) document.title = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "GPU desconhecida";
}
document.body.append(document.title);
</script>
```
- A contagem é de um quadro sem pós-processamento. A sombra desenha os objetos de novo: por isso o número passa do que você
  vê.
- Com pós, o renderizador zera a conta a cada passe: `gl.info.autoReset = false` e `gl.info.reset()` uma vez por quadro.
- Em WebGPU, o campo é `render.drawCalls`; `render.calls` conta desde o início.
- "SwiftShader" ou "Basic Render" no fim da página: quem desenhou foi o processador. Serve para composição, nunca para
  velocidade.
- Capture também a página real em `celular`, porque o objeto que cabe no largo costuma sair cortado no estreito.

**O que procurar em cada vista.** Abertura: é o melhor ângulo? Frente e lado: proporção e prumo. Costas: buraco, face virada.
Cima: a sombra encosta no objeto? Detalhe: chanfro, emenda de textura, faixas piscando.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| `<Environment preset="city">` | `Lightformer`, ou `files="/3d/estudio.hdr"` | busca em servidor de terceiro na lista de rede |
| importar `three` e `three/webgpu` juntos | um só | aviso de duas cópias; `instanceof` falha |
| `rotation.y += 0.01` | `+= velocidade * dt` | gira o dobro em tela de 120 Hz |
| `transparent` em tudo | `alphaTest` ou opaco | peças somem conforme o ângulo |
| sombra com câmera enorme | caixa justa em volta do objeto | sombra em degraus |
| subir `bias` até sumir o risco | `normalBias` de 0,02 | sombra descolada do pé |
| `cannon-es`, `@react-three/a11y`, `@react-three/offscreen` | parados: `rapier`, HTML ao lado | data da última versão |

Rodados aqui, com o three r170 num Edge 159: a página de vistas, o estúdio de painéis, `?sem3d` e a perda de contexto. O
código do Fiber foi conferido com a fonte da versão 9.8 e do drei 10.7, sem rodar.

Conferido em 25/12/2026.
