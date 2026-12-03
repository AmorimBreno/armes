Monta a página de um painel de métricas (dashboard) em HTML/CSS puro, index.html + styles.css. Tema claro e escuro automático, responsivo e acessível. Já deixei um esqueleto com as variáveis do tema claro.

Requisitos:
- html lang pt-BR, meta viewport, link "Ir para o conteúdo" como primeiro elemento do body apontando para o <main id=...>
- <nav> com aria-label; pelo menos 3 cards de métrica em <section aria-labelledby="..."> (o id do título precisa existir)
- uma tabela com <caption> e cabeçalhos <th scope="col"> (3 colunas ou mais)
- tema escuro via @media (prefers-color-scheme: dark) redefinindo as mesmas variáveis (--color-bg, --color-surface, --color-text, --color-muted, --color-accent) e color-scheme: light dark
- contraste >= 4.5:1 nos dois temas para: text sobre bg, text sobre surface, muted sobre surface e accent sobre surface
- layout com CSS grid, que aumenta o número de colunas com pelo menos duas media queries min-width diferentes (mobile first)
- :focus-visible estilizado; nenhuma cor hex fora dos blocos :root
