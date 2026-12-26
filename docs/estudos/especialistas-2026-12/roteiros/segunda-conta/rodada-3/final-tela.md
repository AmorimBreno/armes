# Consertos da revisão final: tela

Leia antes: `base.md` (mesma pasta) e docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md. Relato inteiro, com capturas (abrem com Read) e
como reproduzir: docs/estudos/especialistas-2026-12/roteiros/segunda-conta/rodada-3/revisao-tela.md.

Quem usa o app não programa e quer um chat simples. Cada conserto tem que deixar a tela dizendo menos e melhor, não mais.

Seus arquivos: design/catalogo/components/app/**, src/projects/artefatos.ts e os testes de tela. Outro agente mexe no núcleo (src/conversa/**,
src/projects/conversa-projeto.ts) ao mesmo tempo, com a lista em final-nucleo.md (mesma pasta): leia, porque alguns itens têm um lado em cada um. O que
precisar dele, peça por SendMessage (o id vem no pedido).

Os itens, com os números do relato:
1. Quando a pessoa escreve com um cartão aberto e o núcleo entende como resposta, a tela fecha ou atualiza o cartão e rola até o que mudou.
2. A faixa, o link "Mudar o limite" e o botão desligado também quando o saldo não cobre mais um passo (sinal que vem do núcleo).
5. O retrato do trabalho que espera resposta não é apagado (core-link.js:506).
6. Painel Agentes com o estado do recibo e o pedido da pessoa como título.
8. Depois de responder plano ou lista, o cartão respondido e as falas do Chefe ficam na ordem em que aconteceram.
9. Cartão de limite: uma linha embaixo de cada escolha, com o texto que o núcleo manda.
11. "Mudar o limite" leva ao campo do limite do mês, com foco nele, e a seção tem o mesmo nome em todo lugar.
12. "Orquestrador do chat" e os "níveis" pesado, médio e leve: no chat simples não mudam nada. Some dali, ou fica dentro de "Bancadas" dizendo que só vale
   lá; e "peso" no lugar de "nível".
14. Cartões de permissão com o mesmo jeito e as mesmas palavras; dizer em uma linha o que "Não" faz, e o prazo quando houver.
15. Cartão do MCP: avisa que baixa e roda um programa da internet; descrição em português quando o catálogo tiver, senão recolhida.
16. Menu de nível: uma frase por nível em palavras comuns, com noção de custo relativa (sem inventar número), e os detalhes recolhidos.
17. Plano: quem o Chefe acha que não precisa fica recolhido ("22 que ele acha que não precisa"); revisores não aparecem como "sem trabalho"; desmarcar
   quem faz uma parte muda "Quem faz" na hora.
20. Parar dito uma vez só (o que for da tela).
22. Nome longo de modelo não sai da caixa; opção recomendada não parece escolhida.
23. Em janela estreita a barra lateral recolhe sozinha; o seletor de Configurações não passa do cartão.
Mais dois, de antes: a caixa de texto recalcula a altura quando a largura do chat muda; `<iframe src=a.html>` sem aspas num artefato é embutido como o
que tem aspas (src/projects/artefatos.ts).

Ordem: 1, 2, 5, 8, 9, 17, 16, 14, 11, 12, 6, o resto. Veja no navegador embutido com o demo (npx tsx scripts/demo-navegador.ts <porta livre acima de
5280>), em claro, escuro, 1280 e 380 px, com cliques de verdade; aba sua, e feche tudo no fim. Teste novo para o que é regra. Use só os tokens do
catálogo. Grave cedo; não faça commit.
Entregue: o que mudou por item, o que viu na tela, testes, o que não fez e por quê, arquivos.
