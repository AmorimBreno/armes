No pacote `bookstore/` os livros precisam ganhar ISBN. Quero que o campo atravesse tudo: modelo, validação, armazenamento e CLI (e os testes em `tests/`).

- `Book` ganha `isbn` (opcional, `None` por padrão). O valor guardado é SEMPRE o ISBN-13 normalizado, só dígitos, sem hífens.
- Crie `bookstore/isbn.py` com `normalize_isbn(raw: str) -> str`: aceita ISBN-10 ou ISBN-13, com hífens/espaços, e devolve o ISBN-13 (ISBN-10 é convertido: prefixo 978 + 9 primeiros dígitos + novo dígito verificador). Dígito verificador errado, tamanho errado ou caracteres inválidos levantam `ValueError`. Em ISBN-10 o último caractere pode ser `X`/`x`.
- `validate_book` acusa um erro que contenha a palavra `isbn` se o valor existir e for inválido.
- `Library.add` rejeita (com `ValueError` cuja mensagem contém `duplicate`) livro cujo ISBN já exista na biblioteca, mesmo que um tenha sido informado como ISBN-10 e o outro como ISBN-13 do mesmo livro.
- Salvar/carregar (`dumps`/`loads`) preserva o ISBN; arquivos antigos sem o campo carregam com `None`; arquivo com ISBN inválido levanta `ValueError`.
- CLI: `add TITULO AUTOR [--isbn X]` (guarda normalizado; ISBN inválido levanta `ValueError`), `find --isbn X` imprime `<id>: <titulo> (<autor>)` ou `not found`, achando o livro por qualquer forma do ISBN, e `list` mostra ` [<isbn13>]` no fim da linha só para quem tem ISBN.
