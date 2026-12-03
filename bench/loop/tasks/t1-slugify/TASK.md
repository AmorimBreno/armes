# Tarefa: slugify

Implemente `slugify(texto, { max })` em `src/slugify.js` (export nomeado, ESM).

Regras:
- Remove acentos (ex.: "Ação" -> "acao"), converte para minúsculas.
- Qualquer sequência de caracteres que não seja [a-z0-9] vira um único "-".
- Sem "-" no início nem no fim.
- Se `max` (inteiro > 0) for informado, o resultado tem no máximo `max` caracteres e nunca termina em "-".
- Se `texto` não for string, lança `TypeError`.
- Texto vazio ou só com símbolos devolve "".
