---
name: modelo-plano-produto
description: Modelo do plano de produto (plano/produto.md): visão, público, escopo, capacidades, critérios de aceite AC-NNN, glossário.
---
# Plano de produto — {{projeto}}

> Modelo canônico da bancada Produto. Cada seção é preenchida conforme a conversa avança; o que ainda não foi
> conversado permanece como `a definir` (ou `a validar: <método>` quando for uma hipótese aberta).

## Visão
- **O que é**: uma frase clara, nas palavras do usuário.
- **Problema que resolve**: qual dor ou necessidade real o produto atende.
- **Resultado esperado**: como sabemos que o produto entregou valor.

## Público e situação
- **Para quem**: perfil principal (e secundários, se houver).
- **Situação de uso**: onde, quando e com qual frequência as pessoas usam o produto.
- **Restrições do contexto**: tempo, ambiente, conectividade, dispositivo ou conhecimento técnico.

## Plataformas e Design System
- **Plataformas escolhidas**: lista (`web-desktop`, `web-responsivo`, `mobile`, `desktop`, `hardware`) — ou `a definir` antes da F1.
- **Responsividade**: se exige adaptação entre computador, tablet e celular, e em quais telas.
- **Design System compartilhado**: quando há 2+ plataformas visuais, indicar como o mesmo `plano/design-system.md` (tokens de cor, tipografia, espaçamento, raios e componentes) atende todas e o que varia por plataforma (navegação, densidade, gestos).
- **Evolução prevista**: plataformas futuras deixadas fora da v1, mas consideradas para não travar a arquitetura.

## Anti-objetivos
- O que seria fracasso neste produto (armadilhas, complexidade desnecessária ou caminhos a evitar).

## Escopo v1
- **Abordagem escolhida**: qual entre as alternativas discutidas foi escolhida e por quê.
- **Entregas da v1**: lista curta e objetiva do que precisa existir na primeira versão.

## Fora de escopo
- O que fica explicitamente fora da v1 (para evitar crescimento silencioso de escopo).

## Capacidades
- Uma frase por capacidade, no formato "O usuário/sistema consegue <ação> para <resultado>".

## Regras, estados, dados e papéis
- **Regras de negócio**: restrições, cálculos, limites e exceções importantes.
- **Estados principais**: ciclo de vida das entidades e das telas (vazio, carregando, erro, sucesso, sem permissão).
- **Dados principais**: o que o produto armazena, altera, exporta ou apaga (e por quanto tempo mantém).
- **Papéis e permissões**: quem acessa o quê (ex.: visitante, usuário comum, administrador).

## Critérios de aceite
- `AC-001 [P0]` — Cenário, ação, resultado esperado observável, o que não pode acontecer e forma de verificação.

## Contratos externos
- Integrações com terceiros, moeda e fuso horário visível, dados pessoais/retenção, hardware acoplado ou regras legais/operacionais que só o usuário conhece.

## Infraestrutura e bancadas necessárias
- Premissas gerais de operação (local, pequena equipe ou multiusuário) e bancadas recomendadas para construir a v1.

## A validar
- Hipóteses assumidas sem comprovação ainda, no formato `- <hipótese> — a validar: <método>`.

## Glossário do domínio
<!-- armes:glossario:inicio -->
<!-- armes:glossario:fim -->

## Restrições globais
- Valores literais e invariantes que todas as bancadas precisam respeitar.

## Foco de revisão
- Até 5 itens críticos que nenhum critério automático sozinho cobre.

## Decisões
<!-- armes:decisoes:inicio -->
<!-- armes:decisoes:fim -->

## Suposições
<!-- armes:suposicoes:inicio -->
<!-- armes:suposicoes:fim -->

## Estado das aprovações
<!-- armes:status:inicio -->
<!-- armes:status:fim -->
