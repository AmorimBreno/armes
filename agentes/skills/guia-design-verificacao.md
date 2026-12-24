---
name: guia-design-verificacao
description: Lista de AI slop, o que buscar num design de alto nível e como dar nota de 1 a 5 a uma interface.
---
# Guia de verificação de design (bancada Front-end)

Lido pelo designer (para não errar antes) e pelo verificador de design (para cobrar). Cada item é verificável olhando a
tela ou o código.

## AI slop — recusar sempre
1. Gradiente roxo→azul (ou rosa→laranja) genérico como fundo ou em botão, sem relação com a marca.
2. Glassmorphism (vidro fosco, `backdrop-filter`) sem motivo funcional.
3. Emoji no lugar de ícone, ou ícones de famílias diferentes misturados.
4. Sombra grande e difusa em todo cartão; cartão dentro de cartão dentro de cartão.
5. Tudo centralizado, inclusive texto longo e formulários.
6. Cantos muito arredondados em tudo (raio de 16–24 px em botão, input, cartão e tela ao mesmo tempo).
7. Cor de destaque usada como decoração (títulos, bordas, ícones aleatórios) em vez de marcar ação ou estado.
8. Vários botões primários na mesma tela.
9. Título de marketing vazio ("Unlock the power of…", "Seamless experience", "Revolucione seu…").
10. Lorem ipsum, "Lorem", "Item 1/2/3", "John Doe", números redondos falsos (1.000.000 usuários).
11. Ilustração 3D genérica ou blob decorativo no hero sem função.
12. Espaçamentos fora da escala (13 px aqui, 17 px ali), alinhamentos quase-iguais.
13. Mais de 2 famílias de fonte, ou pesos demais (≥ 4) da mesma família.
14. Animação em tudo (todo elemento entra deslizando; hover que pula).
15. Estados ausentes: sem vazio, sem carregando, sem erro, sem desabilitado, sem foco.
16. Texto secundário cinza-claro com contraste abaixo de 4,5:1.
17. Barras de rolagem, sombras e bordas padrão do navegador misturadas com componentes estilizados.
18. Ícone sem rótulo em ação importante, ou rótulo genérico ("Clique aqui", "Enviar").

## Bom design — exigir
- **Hierarquia**: um foco por tela; o olho sabe onde começar; no máximo 3 níveis de importância visíveis.
- **Grade e ritmo**: colunas e margens consistentes; espaçamento vertical da escala; elementos alinhados entre si.
- **Tipografia**: escala curta (4–6 tamanhos), altura de linha confortável (1,4–1,6 no corpo), linhas de 50–80 caracteres.
- **Cor com função**: neutros para a estrutura, uma cor de ação, cores de estado (sucesso, alerta, erro) só para estado.
- **Contraste**: texto AA (4,5:1; 3:1 para texto grande e ícones de interface); foco sempre visível.
- **Consistência**: mesmo raio, borda e sombra para a mesma família de componente; mesmo ícone para a mesma ação.
- **Densidade adequada ao uso**: ferramenta de trabalho pode ser densa; app de consumo respira mais.
- **Microcopy específico**: verbos de ação ("Salvar anotação", "Abrir PDF"), mensagens de erro que dizem o que fazer.
- **Toque e teclado**: alvos de 44×44 px no toque; tudo alcançável no Tab, com ordem lógica.
- **Detalhes**: ícone alinhado opticamente ao texto; números tabulares em tabelas e contadores; texto longo truncado com
  reticências e título completo no hover; imagens com proporção fixa (sem pular layout).
- **Estados completos** em todo componente interativo: normal, hover, foco, pressionado, desabilitado, erro, carregando.
- **Fidelidade**: respeita o design system aprovado (nenhum valor fora dos tokens) e o nível de animação escolhido.

## Qualidade — buscar
Não errar é o mínimo. A entrega precisa parecer de um produto de alto nível, feito para ESTE app:
- **Caráter**: uma personalidade clara e coerente com o app e as referências (sóbrio e editorial, técnico e denso,
  caloroso…). Quem olha sabe que não é um template.
- **Tipografia com intenção**: a fonte e a escala dão o tom; contraste de tamanho e peso entre título e corpo é
  decidido, não "um pouco maior". Sem rede não há fonte da internet: escolha bem entre as do sistema e trabalhe
  peso, tamanho, espaçamento entre letras e altura de linha.
- **Cor contida e decidida**: poucos tons, bem escolhidos; superfícies em camadas por tom, não por borda em tudo.
- **Espaço como material**: respiro generoso onde há leitura, densidade onde há ferramenta; ritmo vertical visível.
- **Forma consistente**: raio, peso de linha e ícones conversam entre si.
- **Acabamento**: estados com transição sutil, alinhamento óptico, detalhes que só aparecem de perto.
- **Mostrar, não explicar**: o design system aparece numa tela real do app; texto explicativo curto.
- **Teste do olhar**: com a página inteira capturada, ela parece um produto que você usaria, ou um documento técnico?

## Como o verificador dá a nota (1 a 5)
- 5: nada a corrigir neste critério. 4: um detalhe pequeno. 3: um problema visível. 2: vários problemas. 1: ignora o critério.
- **Qualidade e caráter**: 5 = parece produto de alto nível, com personalidade própria; 4 = bom, falta refinamento;
  3 = correto mas genérico (cara de template ou de documentação); 2 = amador; 1 = sem direção.
- A nota vale para a página INTEIRA: capture todas as partes, no tamanho da plataforma do projeto (desktop no web,
  celular no app de celular), antes de dar nota.
- Aprovar só sem nenhum item de AI slop e sem nota abaixo de 4 (inclusive qualidade e caráter).
