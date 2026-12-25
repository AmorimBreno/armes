Notas de quem fez contrato-card e mcp-view (commit "cartões de contrato, MCP, plano e ultracode")
- Usam as classes `.gask` de global-chat.css. Incluir .js e .css em app.html.
- Botões são `[data-act="rótulo"]`, que global-chat.js já trata, mas ele chama `decide(..., null)`: falta mandar `marcados`
  (`McpView.marcados(cartao)`) e o recado de `[data-txt]`. Outros: `[data-contrato-mudar]` e `[data-mcp-acao][data-mcp]`.
- Rótulos padrão são escolha da tela: passe `acoes: ask.opts` para usar os do app.
- **Ligar** sem nenhuma ferramenta marcada não é barrado pelo cartão: barre.
Ajustar, segundo revisor: `GET /api/settings` traz `modelos.conversa.segundoRevisor` com `{ padrao, escolhido, atual, falta, ligado }`;
`PUT /api/settings/models` aceita `conversa.segundoRevisor: { ligado?, modelo?, esforco? } | null`.
