---
name: guia-implementacao-interface
description: Como implementar telas a partir do design aprovado: estados, acessibilidade, componentes e testes.
---
# Guia das fases de implementação (bancada Front-end)

A implementação vai em 4 fases. Cada tarefa tem UMA intenção e roda numa execução própria: misturar layout, estilo e
animação na mesma execução desperdiça raciocínio e produz meio-termo em tudo.

## Como quebrar em tarefas (designer, fase "Resumo e tarefas")
- 3 a 8 tarefas por fase; cada uma cabe numa execução (uma tela ou um tipo de elemento).
- `foco` diz o que fazer E o que não fazer ("só os botões; não mexa em layout nem em cores de fundo").
- `arquivos` (opcional) aponta onde mexer.
- A ordem importa: o que outras tarefas usam vem primeiro (tokens antes de componentes, componentes antes de telas).

## Fase "layout" — Layout em mockup
**Faz**: todas as telas do fluxo, a grade, as regiões (barra, sidebar, conteúdo), a navegação funcionando entre as telas,
os estados (vazio, carregando, erro) como blocos, texto real nos rótulos.
**Mockup simples**: retângulos neutros (cinza do design system) no lugar de imagens, ícones e componentes ricos; uma fonte;
sem sombras, sem gradientes, sem animação.
**Não faz**: estilo final, ícones definitivos, imagens, animação.
Tarefas típicas: estrutura da aplicação e rotas; uma tarefa por tela principal; estados vazio/carregando/erro.

## Fase "elementos" — Elementos finais
**Faz**: troca o mockup pelo elemento final, aplicando os tokens do design system aprovado, um tipo de elemento por tarefa.
Ordem sugerida: tokens (variáveis CSS) → textos e tipografia → botões → inputs e formulários → ícones, imagens e mídia →
cards e listas → navegação (barra, sidebar, abas, menus) → diálogos e avisos.
**Não faz**: muda o layout aprovado; anima.

## Fase "animacoes-ui" — Animações na interface
**Faz**: aplica as regras do nível escolhido (guia de animação), começando pelos estados de interação e depois as
transições e aparições; movimento reduzido em tudo.
**Não faz**: muda layout, cores ou componentes.

## Fase "detalhes" — Detalhes e acabamento
**Faz**: microinterações, estados caprichados (vazio com ação, erro com o que fazer, carregando com esqueleto),
acessibilidade (teclado, rótulos, contraste, foco), responsivo quando o plano ou a plataforma pedir (no web, desktop
por padrão; só inclua versão mobile/tablet se o plano pedir), textos finais, testes passando.

## Ao terminar cada tarefa
1. Marque a tarefa no plano (`- [x]`).
2. Diga em 2 ou 3 linhas o que mudou e onde.
3. O verificador de design confere; se ele pedir correção, a próxima execução é a correção (só os itens dele).
