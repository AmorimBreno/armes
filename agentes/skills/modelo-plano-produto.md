---
name: modelo-plano-produto
description: Modelo do plano de produto (plano/produto.md), com visão, público, escopo, capacidades, critérios de aceite AC-NNN e glossário. Carregue antes de criar ou completar esse plano.
---
# Plano de produto: {{projeto}}

> Modelo de `plano/produto.md`. Preencha conforme a conversa avança. Apague a seção que este produto não tem.
> `a definir` marca só o que falta alguém responder; hipótese aberta fica como `a validar: <método>`.
> Os blocos entre marcadores `armes:` são do Armes: deixe os marcadores onde estão.

## Visão
- **O que é**: uma frase clara, nas palavras do usuário.
- **Problema que resolve**: a dor ou a necessidade real.
- **Resultado esperado**: o que muda para quem usa, e como vamos saber.

## Público e situação
- **Para quem**: perfil principal, e secundários se houver.
- **Situação de uso**: onde, quando e com que frequência.
- **Restrições do contexto**: tempo, ambiente, conexão, aparelho, conhecimento técnico.

## Plataformas e Design System
- **Plataformas escolhidas**: lista (`web-desktop`, `web-responsivo`, `mobile`, `desktop`, `hardware`), ou `a definir`.
- **Responsividade**: se precisa se adaptar a computador, tablet e celular, e em quais telas.
- **Design System compartilhado**: com 2 ou mais plataformas visuais, como o mesmo conjunto de tokens atende todas e o
  que varia (navegação, densidade, gestos).
- **Evolução prevista**: plataformas que ficam fora da v1, mas não podem ser travadas por ela.

## Anti-objetivos
- O que seria fracasso neste produto: armadilha, complexidade ou caminho a evitar.

## Escopo v1
- **Abordagem escolhida**: qual das alternativas conversadas, e por quê.
- **Entregas da v1**: lista curta do que precisa existir na primeira versão.

## Fora de escopo
- O que fica fora da v1 e o usuário poderia esperar.

## Capacidades
- Uma frase por capacidade: "Quem usa consegue <ação> para <resultado>".

## Regras, estados, dados e papéis
- **Regras de negócio**: restrições, cálculos, limites e exceções, com o valor.
- **Estados principais**: o ciclo de cada coisa guardada e de cada tela (vazio, carregando, erro, sucesso, sem
  permissão).
- **Dados principais**: o que se guarda, altera, exporta ou apaga, e por quanto tempo.
- **Papéis e permissões**: quem vê e quem faz o quê.

## Critérios de aceite
Um título por critério, neste formato. `P0` é o que não pode faltar, `P1` importa, `P2` pode esperar. Em `Esperado`, um
número, um texto literal entre crases ou um estado que se vê; "corretamente", "rápido" e "intuitivo" não contam. Os dois
abaixo são exemplo: troque pelos do produto.

### AC-001 [P0] Reservar um horário livre
- **Cenário**: agenda com o horário das 14h de amanhã livre.
- **Ação**: escolher 14h, preencher o nome e tocar em Reservar.
- **Esperado**: a tela mostra `Reservado para amanhã, 14h`, e a lista passa a ter 1 reserva nesse horário.
- **Não pode**: aceitar duas reservas para o mesmo horário.
- **Verificação**: comando: `npm test -- reserva`, com o caso das duas reservas ao mesmo tempo.

### AC-002 [P1] Avisar quando falta o nome
- **Cenário**: formulário de reserva aberto, com o nome vazio.
- **Ação**: tocar em Reservar.
- **Esperado**: o campo mostra `Diga seu nome`, e o horário escolhido continua marcado.
- **Não pode**: gravar a reserva sem nome.
- **Verificação**: tela: tocar em Reservar sem nome e olhar o campo e o horário.

## Contratos externos
- Serviços de terceiros, moeda e fuso que aparecem, dados pessoais e por quanto tempo ficam, equipamento ligado ao app,
  regra legal ou de operação que só o usuário conhece.

## Infraestrutura e especialistas
- **Onde roda e onde os dados ficam**: local, grupo conhecido com contas, ou público. O menor que atende a v1, e o
  motivo.
- **Quem entra na v1**: os especialistas que o trabalho pede, com o que cada um faz.

## A validar
- Hipótese assumida sem prova, no formato `- <hipótese>, a validar: <método>`.

## Glossário do domínio
<!-- armes:glossario:inicio -->
<!-- armes:glossario:fim -->

## Restrições globais
- Valores literais que toda parte do trabalho respeita.

## Foco de revisão
- Até 5 pontos que nenhum teste automático cobre e alguém precisa olhar.

## Decisões
<!-- armes:decisoes:inicio -->
<!-- armes:decisoes:fim -->

## Suposições
<!-- armes:suposicoes:inicio -->
<!-- armes:suposicoes:fim -->

## Estado das aprovações
<!-- armes:status:inicio -->
<!-- armes:status:fim -->
