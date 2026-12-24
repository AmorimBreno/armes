---
name: modelo-plano-interface
description: Modelo do plano de interface (plano/front-end.md): referências, design system, animações, fluxo, layout e tarefas.
---
# Plano do front-end — {{projeto}}

> Modelo da bancada Front-end. O designer preenche uma seção por fase; o Armes registra automaticamente
> o estado de aprovação (e o hash do plano) entre os marcadores `armes:status`. Nada de seção inventada:
> o que ainda não foi conversado fica como `a definir` (ou `a validar: <método>`).

## Visão
- **O que é**: uma frase, nas palavras do usuário.
- **Para quem**: quem usa e em que situação.
- **O que não é**: o que fica de fora desta versão.

## 1. Referências — `a definir`
| Referência | O que levar | O que evitar |
|---|---|---|
| (imagem em referencias/… ou descrição) | | |

**Direção escolhida**: uma frase sobre o caráter visual (ex.: "sóbrio, editorial, muito espaço em branco").

## 2. Design system — `a definir`
- **Artefato**: `artefatos/design-system` (versão aprovada: N)
- **Cores** (com função): fundo, superfície, texto 1/2/3, borda, ação primária, sucesso, alerta, erro, foco.
- **Tipografia**: família(s) (no máximo 2), escala (tamanho/altura de linha/peso por nível).
- **Espaçamento**: escala (ex.: 4, 8, 12, 16, 24, 32, 48).
- **Raios, bordas e sombras**: valores e onde cada um entra.
- **Ícones**: família única e tamanho base.
- **Componentes base**: botão (primário, secundário, fantasma), input, select, cartão, lista, barra de ferramentas, menu, diálogo, aviso — cada um com os estados (normal, hover, foco, pressionado, desabilitado, erro, carregando).

## 3. Animações — `a definir`
- **Nível**: pouco | normal | bem animado (e por quê).
- **Regras**: o que anima, durações, curvas, o que nunca anima.
- **Movimento reduzido**: o que muda com `prefers-reduced-motion`.

## 4. Fluxo do usuário — `a definir`
- **Diagrama**: "Fluxo do usuário" (bancada Front-end).
- **Entrada**: como o usuário chega e o que vê primeiro.
- **Sempre visível**: as features principais e onde ficam.
- **Navegação**: sidebar, abas, navegação espacial… e por quê.
- **Páginas que andam juntas**: grupos de páginas usados no mesmo assunto e o atalho entre elas.
- **Voltar e paginação**: como volta de cada página; listas longas (paginação, rolagem infinita, carregar mais).
- **Telas**: lista com o propósito de cada uma e os estados (vazio, carregando, erro).

## 5. Tarefas de implementação — `a definir`
Uma tarefa = uma intenção. Registradas com `definir_tarefas` e marcadas automaticamente pelo Armes quando `concluir_tarefa` passa.

### Layout em mockup (layout)
- [ ] …
### Elementos (elementos)
- [ ] …
### Animações na interface (animacoes-ui)
- [ ] …
### Detalhes e acabamento (detalhes)
- [ ] …

## Restrições globais
- Valores literais e invariantes obrigatórios (cores, rotas, limites, bibliotecas).

## Foco de revisão
- Até 5 pontos críticos de revisão que nenhum critério automático sozinho cobre.

## Decisões
<!-- armes:decisoes:inicio -->
<!-- armes:decisoes:fim -->

## Pendências
- (o que ficou em aberto e quem decide)

## Estado das aprovações
<!-- armes:status:inicio -->
<!-- armes:status:fim -->
