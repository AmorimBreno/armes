---
name: guia-animacao
description: Níveis de animação de interface, quando usar cada um e o que evitar.
---
# Guia de animação (bancada Front-end)

Três níveis. O nível vale para o app inteiro; o plano registra o escolhido e as exceções. Em todos os níveis:
- só `transform` e `opacity` animam (nada de `width`, `top`, `box-shadow` animado em lista);
- `prefers-reduced-motion: reduce` troca movimento por troca instantânea ou fade curto (≤ 120 ms);
- animação nunca atrasa a ação: o clique responde na hora, a animação acompanha;
- nada pisca, nada anima em loop sem motivo (carregando é a exceção).

## 1. Pouco — "um site normal"
**Quando**: ferramentas de trabalho, apps de uso longo, painéis densos, leitores e editores.
- Hover e foco em elementos interativos (botões, links, linhas de lista): cor/fundo em 120–160 ms, `ease-out`.
- Pressionar: `scale(0.98)` em 80 ms.
- Abrir menus, popovers e diálogos: fade + 4–8 px de deslocamento, 160–200 ms.
- Sem transição de página, sem aparição em sequência, sem scroll-trigger.
- CSS puro (`transition`), sem biblioteca.

## 2. Normal — "app com vida"
**Quando**: apps de consumo, produtos com onboarding, sites de produto.
Tudo do nível 1, mais:
- Ícones reagem ao hover (girar 8–15°, deslocar 2 px, traço que se desenha) em 160–220 ms.
- Transição entre páginas: fade + deslize curto (12–24 px), 200–280 ms (View Transitions API quando houver; senão, CSS).
- Aparição de itens ao entrar na tela: fade + 8 px, em sequência de 30–50 ms por item, no máximo 8 itens.
- Esqueleto (skeleton) no carregando, com brilho lento (1,2–1,6 s).
- Feedback de sucesso/erro com um movimento curto (check que se desenha, tremida de 2–3 px no erro).
- Curvas: `cubic-bezier(.2,.8,.2,1)` para entrar, `ease-in` curto para sair.

## 3. Bem animado — "portfólio de web design"
**Quando**: landing pages, portfólios, experiências de marca, apps onde a experiência é o produto.
Tudo do nível 2, mais:
- Interação própria por página (cursor que reage, elementos que seguem o mouse, parallax leve).
- Scroll-triggers: seções que entram, fixam (pin) e trocam de estado conforme a rolagem; progresso ligado ao scroll.
- Formas e máscaras animadas (SVG morph, clip-path, traços que se desenham), tipografia animada por letra/palavra.
- Transições de página coreografadas (elemento compartilhado que viaja entre páginas).
- Duração de 400–900 ms nas coreografias, com molas (spring) onde fizer sentido.
- Orçamento: 60 fps num notebook comum; nada de animar mais de ~12 elementos ao mesmo tempo; desliga tudo com movimento reduzido.
- Pode usar biblioteca vendorizada (sem rede), registrada no plano.

## Como escolher (o designer recomenda)
- Uso longo e foco na tarefa → **pouco**.
- Produto que precisa parecer vivo, mas é usado todo dia → **normal**.
- A experiência é o produto ou o objetivo é impressionar → **bem animado**.

## O artefato da fase
`artefatos/animacoes/index.html`: os 3 níveis lado a lado, aplicados aos mesmos componentes do design system aprovado
(botão, cartão, item de lista, menu, troca de página), cada coluna com um botão "repetir", e um aviso de que o movimento
reduzido está sendo respeitado quando estiver.
