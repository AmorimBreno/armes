Notas para a T2.1c
- A coluna `prefixo` do registro é um texto só: guarde a impressão (hash do que gerou o prefixo) dentro dela.
- A moldura do prompt dos especialistas é a da seção 1 de docs/estudos/especialistas-2026-12/GUIA-DE-REDACAO.md.
- `systemEspecialista` ainda só fala de comando como evidência e cita `entregar` fixo: quem encerra com `relatar_revisao` ou
  `decidir_achado` precisa do texto dele; evidência por trecho lido também vale. `TOOL_DELEGAR` já cita "o estado do Armes".
- Textos do Chefe já em agentes/_chefe/ (prompt.md, resumo.md, nivel-<id>.md). Marcadores do prompt: {NOME}, {MEMORIA}, {PASTA}, {SISTEMA},
  {COMANDO_DE_TESTE}, {COMANDO_DE_RODAR}. Valor que contém `{…}` ou `$&` não pode ser trocado de novo: substitua numa passada só, com função.
  {COMANDO_DE_RODAR}: tire do package.json (`dev`, depois `start`), com a mesma cautela de comandosDeTeste; sem achar, um texto como "não
  encontrado: descubra antes de usar". O mesmo para o de teste.
- Os nivel-*.md repetem as cotas de TABELA_NIVEIS (delegações e simultâneos): ponha um teste que compare.
- Na moldura dos especialistas, a regra "resumo com até 15 linhas" precisa de exceção para o `analista-visual`, cuja especificação vai
  inteira no resumo. Faça a exceção genérica (por exemplo: "a não ser que o seu texto peça mais").
