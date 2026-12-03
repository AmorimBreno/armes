Preciso de um componente de abas (tabs) acessível, só HTML/CSS/JS puro, sem biblioteca. Três abas: "Resumo", "Detalhes" e "Histórico", cada uma com um parágrafo qualquer de conteúdo. O esqueleto está em start: index.html, styles.css (já tem as variáveis de cor) e script.js vazio.

Tem que seguir o padrão WAI-ARIA de tabs:
- container com role="tablist" e nome acessível; abas com role="tab", id, aria-controls e aria-selected; painéis com role="tabpanel" e aria-labelledby apontando pra aba
- só a aba ativa fica no tab order (tabindex 0, as outras -1) e só o painel ativo visível (atributo hidden nos outros)
- teclado: setas esquerda/direita (com volta circular), Home e End movem o foco e ativam a aba; clique também
- :focus-visible com contorno bem visível usando --color-focus, e respeitar prefers-reduced-motion
- cores todas por variáveis no :root, contraste do texto e da aba ativa >= 4.5:1 (--color-text/--color-bg e --color-tab-active-text/--color-tab-active-bg), e o anel de foco >= 3:1 contra o fundo
