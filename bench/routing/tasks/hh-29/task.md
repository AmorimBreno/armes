`src/inventory.mjs` virou um módulo-deus: ~300 linhas misturando configuração, estado global, eventos, cadastro de itens, estoque por lotes, preços, relatórios e snapshot/restore. Ninguém quer mexer nele sem medo de quebrar outra coisa. Preciso que você o divida em módulos coesos dentro de `src/`, **sem mudar comportamento nem a API pública**.

Requisitos:

- `src/inventory.mjs` continua existindo e exportando exatamente os mesmos nomes de hoje (e só esses), com o mesmo comportamento observável, mas passa a ser só uma fachada de re-exports (no máximo 40 linhas, sem declarar funções ou variáveis próprias). Quem importa `./inventory.mjs` não pode perceber a diferença, inclusive o objeto `config` exportado (mesma identidade, ainda reconfigurável e restaurável por `resetAll`/`restore`) e o fato de `restore`/`resetAll` valerem para qualquer parte do sistema depois de chamados.
- Pelo menos 6 módulos novos em `src/`, cada um com no máximo 150 linhas e uma responsabilidade clara (por exemplo: config, estado/ids, eventos, itens, estoque, preços, relatórios, persistência).
- Sem dependências circulares entre os módulos, e nenhum módulo além da fachada pode importar `inventory.mjs`.
- Os testes em `test/` continuam passando sem alteração.
- Sem dependências externas. Não precisa escrever testes novos.
