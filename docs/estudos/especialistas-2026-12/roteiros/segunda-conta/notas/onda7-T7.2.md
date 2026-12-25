Para a documentação (seção 8.2, o que não foi conferido):
- Fechar o app: conferido no Electron fora da tela (311 ms; núcleo travado, 5,4 s). Falta: app empacotado, updater.cjs, fechar com
  conversa ou processo em segundo plano ativo. Se o app cair no Windows, só `encerrarOrfaos` limpa os processos das conversas.
- Abrir o atalho enquanto o app fecha (0,3 s, até 9 s no pior caso) não deve fazer nada: leitura do código, sem teste.
- Cartões de contrato, MCP, plano e ultracode: conferidos numa página de exemplo, sem leitor de tela.
- Tela e imagem: nada rodou no Electron de verdade; JPEG real sem teste; cor de texto miúdo pode não aparecer nas medidas (a ferramenta avisa).
- Busca na web: nunca chamada de verdade (é paga). Formato das citações e preço estimado (US$ 0,007 por busca) vêm da documentação; o
  plugin `web` está obsoleto, sem data para sair (documentação de 25/12/2026), e a troca é `openrouter:web_search`. Conferir com a primeira verba liberada.
- Limite mensal: nada com modelo real. Perfil openai-compatible pago e sem preço na tabela registra custo zero. Parar durante a espera entre
  tentativas (src/providers/chain.ts, defeito antigo) perde o custo das que já falharam.
- Tela dos níveis: vista com núcleo de exemplo. Falta com o núcleo real: botões do recibo, respostas do cartão `limite`, salvar Chefe e
  limites, criar projeto com nível, uso do mês em Geral > Uso e no popover. Em 380 px a conversa rola uns 50 px por causa de `ce-trail` e
  `ce-files` (já era assim).
