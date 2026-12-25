---
name: modelo-plano-interface
description: Modelo do plano de interface (plano/front-end.md), com referências, design system, animações, fluxo, telas e tarefas. Carregue antes de criar ou completar esse plano.
---
# Plano do front-end: {{projeto}}

> Modelo de `plano/front-end.md`. Quem cuida da direção visual preenche uma seção por vez, conforme o usuário decide.
> O que ainda não foi conversado fica como `a definir`, ou como `a validar: <método>`; não invente para completar.
> Os blocos entre marcadores `armes:` são do Armes: deixe os marcadores onde estão.

## Visão
- **O que é**: uma frase, nas palavras do usuário.
- **Para quem**: quem usa e em que situação.
- **O que não é**: o que fica de fora desta versão.

## 1. Referências - `a definir`
| Referência | O que levar | O que evitar |
|---|---|---|
| (imagem em referencias/, endereço ou descrição) | | |

**Direção escolhida**: uma frase sobre o caráter, com a cena de uso (ex.: "caderno de balcão: claro, denso, lido em
pé").

## 2. Design system - `a definir`
- **Onde está**: arquivo de tokens do projeto, e a amostra em `artefatos/telas/` (`tema.css` e `estados.html`).
- **Cores**, com função: fundo, superfície, texto 1/2/3, borda, ação primária, sucesso, alerta, erro, foco.
- **Contraste**: cada par de texto e fundo, com a razão.
- **Tipografia**: até 2 famílias, com licença; escala com tamanho, altura de linha e peso.
- **Espaçamento**: escala (ex.: 4, 8, 12, 16, 24, 32, 48).
- **Raios, bordas e sombras**: valores e onde cada um entra.
- **Ícones**: uma família e o tamanho base.
- **Componentes base**: botão (primário, secundário, fantasma), campo, seleção, cartão, lista, barra, menu, diálogo e
  aviso, com os estados: normal, hover, foco, pressionado, desabilitado, erro, carregando.

## 3. Animações - `a definir`
- **Nível**: pouco, normal ou bem animado, e por quê.
- **Regras**: o que anima, durações, curvas e o que nunca anima.
- **Movimento reduzido**: o que muda com `prefers-reduced-motion`.

## 4. Fluxo do usuário - `a definir`
- **Caminho principal**: da entrada ao resultado, em passos, com o que a pessoa faz em cada tela.
- **Entrada**: como a pessoa chega e o que vê primeiro.
- **Sempre visível**: as funções principais e onde ficam.
- **Navegação**: lateral, abas ou outra, e por quê.
- **Voltar e listas longas**: como se volta de cada tela; paginação, rolagem ou carregar mais.
- **Telas**: cada uma com o propósito e os estados (vazio, carregando, erro, sem permissão).
- **Larguras**: em quais tamanhos cada tela precisa funcionar.

## 5. Tarefas de implementação - `a definir`
Uma tarefa tem uma intenção, diz o que não mexer e traz a prova. Marque `- [x]` só depois da prova.

### Estrutura (layout)
- [ ] …
### Peças finais (elementos)
- [ ] …
### Movimento (animacoes-ui)
- [ ] …
### Acabamento (detalhes)
- [ ] …

## Restrições globais
- Valores literais que ninguém muda: cores da marca, rotas, limites, bibliotecas.

## Foco de revisão
- Até 5 pontos que nenhum teste automático cobre e alguém precisa olhar.

## Decisões
<!-- armes:decisoes:inicio -->
<!-- armes:decisoes:fim -->

## Pendências
- (o que ficou em aberto e quem decide)

## Estado das aprovações
<!-- armes:status:inicio -->
<!-- armes:status:fim -->
