O `app/processor.py` virou um monólito de ~150 linhas: cada passo do tratamento de texto (normalização, redação de dados pessoais, títulos, links...) está inline na função `process`, e toda semana alguém pede um passo novo. Quero extrair um **sistema de plugins**, sem alterar NENHUM resultado do que existe hoje (vamos comparar a saída antiga e a nova em centenas de textos).

Critérios de aceitação:

- `app/registry.py` com `register(name, fn, *, order)`, `unregister(name)`, `ordered()` (lista de `(name, order)` por ordem de execução) e `get(name)`. Registrar um nome que já existe levanta `ValueError`.
- Cada passo atual vira um plugin em seu próprio módulo dentro de `app/plugins/` (um módulo por passo, 13 no total) e é registrado no registro. A assinatura de um plugin é `fn(ctx)`; o `ctx` carrega o texto atual, as opções, o `meta` e o que mais os passos precisarem compartilhar.
- Os plugins embutidos usam as ordens 100, 200, ..., 1300 na sequência atual de execução, para que alguém consiga encaixar um passo novo entre dois existentes (ex.: ordem 750).
- `process(text, options=None, extra_plugins=None)`: `extra_plugins` é uma lista de `(name, fn, order)` válida **só para aquela chamada** (não pode vazar para chamadas seguintes nem para o registro global). As opções `only` e `disable` valem também para plugins extras e o nome deles entra em `meta["steps"]`.
- `app/processor.py` fica só com a orquestração: sem regex nem `import re`, com menos de 60 linhas.
- O contrato do README (formato do retorno, `meta`, opções) continua exatamente igual, inclusive nos casos esquisitos.
- Testes existentes passando e alguns testes novos para o registro e para plugins extras. Só stdlib.
