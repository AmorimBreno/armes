---
name: guia-design-system-adocao
description: Como contar valor solto, migrar telas prontas sem mudar o visual, juntar parecidos, travar com lint ou teto, renomear token sem quebrar e provar. Carregue antes de contar, migrar, travar ou renomear.
---
# Adotar um design system

Cobre o que já existe: medir, migrar, travar, versionar, documentar. Não cobre desenhar tokens e componentes, que é do
`guia-design-system`, nem valores de cor, do `guia-design-system-cores`.

## Em que ordem

| Passo | Muda o visual? | Pede ok? | Prova |
|---|---|---|---|
| 1. contar | não | não | número por pasta |
| 2. dar nome ao que existe: um token para cada valor usado, igual a ele | não | não | capturas iguais |
| 3. trocar valor por token, uma pasta por vez | não | não | capturas iguais, conta menor |
| 4. travar a pasta que ficou limpa | não | não | o comando falha com um valor solto de propósito |
| 5. juntar valores parecidos | sim | sim, com a lista | antes e depois lado a lado |
| 6. trocar peça repetida pela peça base | costuma mudar | sim, se mudar | os dois lados em todos os estados |

O erro que estraga a adoção é fazer 3 e 5 juntos. Se 13 px vira 12 px no meio de 120 arquivos, toda diferença depois parece
defeito, e ninguém consegue revisar.

Comece pela pasta mais usada, não pela mais fácil: cabeçalho, botões e formulários aparecem em toda tela.

## Contar

Grave em `scripts/valor-solto.mjs`, se for virar trava, ou em `.scratch/`, se for só para medir. Os argumentos são a pasta, o arquivo de
tema (fica fora da conta) e, na trava, o teto.

```js
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
const [, , raiz = "src", tema = "src/index.css", teto] = process.argv;
const tons = "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const regras = {
  cor: /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\([\d.]/gi,
  paleta: new RegExp(`\\b(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|shadow)-(?:(?:${tons})-\\d{2,3}|white|black)\\b`, "g"),
  medida: /(?<![\w-])-?(?:p|m|gap|space|w|h|size|text|rounded|top|left|right|bottom|inset|leading|tracking)[trblxyse]?(?:-[xytrbl]{1,2})?-\[[^\]]+\]/g,
  escuro: /\bdark:/g,
};
const total = {}, valores = {}, pastas = {}, soma1 = (o, k) => (o[k] = (o[k] ?? 0) + 1);
for (const e of readdirSync(raiz, { recursive: true, withFileTypes: true })) {
  const pasta = e.parentPath.replaceAll("\\", "/"), f = join(pasta, e.name);
  if (!e.isFile() || !/\.(tsx?|jsx?|css|scss|vue|svelte|html)$/.test(f) || /node_modules|\.(test|spec|d)\./.test(f) || !relative(tema, f)) continue;
  const s = readFileSync(f, "utf8");
  for (const [nome, re] of Object.entries(regras)) for (const [v] of s.matchAll(re)) {
    soma1(total, nome); soma1(pastas, pasta); if (nome !== "escuro") soma1(valores, v.toLowerCase());
  }
}
const maiores = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `  ${v}  ${k}`).join("\n");
const soma = Object.values(total).reduce((a, b) => a + b, 0);
console.log(`soltos: ${soma}`, total, `\npastas:\n${maiores(pastas, 10)}\nvalores:\n${maiores(valores, 25)}`);
if (teto && soma > +teto) { console.error(`passou do teto de ${teto}: use um papel de ${tema}`); process.exit(1); }
```

- **Falso positivo:** `#` em âncora e em `url(#id)`, cor de logotipo, de e-mail e de gráfico em `<canvas>`. Tire da conta por pasta, e
  diga qual tirou. `bg-white` sobre foto pode ser certo.
- **O que ele não vê:** passo fora da escala escrito como classe (`p-13`, `gap-7`), classe montada por texto (`bg-${cor}-500`),
  estilo em objeto de JavaScript. Procure o segundo com `grep` por `-\$\{`: ele também quebra o Tailwind, que não acha a classe.
- **Ler a lista de valores:** os 10 mais usados costumam ser o sistema de verdade, sem nome. Os que aparecem uma vez são
  descuido ou exceção; abra cada um.

## Dar nome e migrar

1. Para cada valor muito usado, descubra o papel pelo uso, não pela cor. `text-slate-500` em legenda é `muted-foreground`; em ícone
   desabilitado é outra coisa.
2. Crie o papel com o valor exato de hoje, mesmo que ele reprove no contraste. A correção é uma decisão separada, na lista do
   passo 5.
3. Capture as telas da pasta antes. Congele o que muda sozinho: dado fixo, data fixa, animação desligada.
4. Troque. Até 20 lugares, à mão. Acima disso, um script que troca o texto exato e uma leitura de todo o diff.
5. Capture de novo e compare os arquivos: `cmp antes.png depois.png`. Calado quer dizer idêntico. Se acusa, abra as duas; se a tela
   tem hora ou animação, repita a de antes duas vezes para saber se ela é estável.
6. `dark:` manual: o par vira um papel, com o valor claro no `:root` e o escuro no `.dark`. Se dois lugares usam escuros diferentes
   para o mesmo claro, são dois papéis ou um engano: pergunte.
7. Conte de novo e escreva: "`src/components/form`: 87 para 0; total: 412 para 325".

**Trocar por regra.** `jscodeshift` ou `@ast-grep/cli` (MIT os dois) valem a pena quando a troca depende da estrutura, como mudar
`isPrimary` para `variant="primary"` em 60 lugares. Para trocar uma classe por outra, texto exato basta.

## Juntar parecidos

É a parte que a pessoa decide, e ela decide vendo. Faça a lista com o número de usos e a diferença:

| Hoje | Usos | Vira | O que muda na tela |
|---|---|---|---|
| `#6b7280`, `#71717a`, `#737373` | 31, 12, 4 | `muted-foreground` | quase nada; o terceiro fica um pouco mais azulado |
| 13 px e 14 px em rótulo | 22, 57 | 14 px | rótulo cresce 1 px; confira o menu lateral |
| raio 4, 6 e 8 em botão | 9, 40, 3 | 6 px | três botões mudam: login, busca, rodapé |

- Fraco: "Há inconsistências de cor. Posso padronizar?" Ninguém sabe o que está aprovando.
- Bom: a tabela, com a captura da tela mais afetada antes e depois, e a sua recomendação.

## Travar

Regra escrita em documento não segura. Escolha a trava mais barata que falha sozinha.

| Caso | Trava |
|---|---|
| muito legado, sem lint | o script acima com teto, no `package.json`: `"tema": "node scripts/valor-solto.mjs src src/index.css 325"`. O teto só desce |
| Tailwind 4 com React | `@shadcn/lint` no ESLint; erro nas pastas limpas, fora das outras |
| Tailwind em Vue ou Svelte | o mesmo no ESLint; no Oxlint ele só lê o `<script>` |
| Tailwind 3, ou projeto que quer mais maturidade | `eslint-plugin-better-tailwindcss`: `no-unknown-classes`, `no-restricted-classes` |
| CSS sem Tailwind | `stylelint` com `stylelint-declaration-strict-value` em cor, raio, sombra, `font-size`, `z-index` |
| tema novo | tirar a paleta de fábrica: a classe errada não gera nada, e `no-unknown-classes` a acusa |

```js
import { plugin as shadcn } from "@shadcn/lint";
import tsParser from "@typescript-eslint/parser";
export default [{
  files: ["src/components/**/*.tsx"],                       // aumente a lista a cada pasta limpa
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  plugins: { shadcn },
  rules: { "shadcn/no-raw-colors": "error", "shadcn/no-arbitrary-values": "error", "shadcn/no-unknown-classes": "error" },
}];
```

- `@shadcn/lint` (MIT) pede ESLint 9.30 ou Oxlint 1.80 e é novo, de 09/2026: some à configuração que o projeto tem, não a
  substitua.
- Ele sugere trocar `p-[13px]` por `p-3.25`. Não aceite: continua fora da escala.
- Prove a trava: ponha `bg-red-500` num arquivo da pasta, rode, veja falhar, tire e rode de novo.
- Exceção leva comentário na linha com o motivo. `eslint-disable` no topo do arquivo, não.
- O script de contraste do `guia-design-system-cores` entra no mesmo comando: ele sai com erro.

## Renomear e tirar

| Mudança | Para quem usa é | Como fazer |
|---|---|---|
| token ou variante nova | nada | acrescente |
| valor de um papel | mudança visual | avise, com captura |
| renomear token ou prop | quebra | no mesmo projeto, troque todos os usos agora |
| renomear em pacote que outros instalam | quebra, versão maior | o nome antigo aponta para o novo por uma versão, com aviso do substituto |
| tirar componente | quebra | ache os usos com `grep`; sem uso, apague; com uso, migre antes |

Em CSS, `--cor-marca: var(--primary); /* saiu: use --primary */` mantém o antigo vivo. Em TypeScript, `/** @deprecated use variant */`
risca o nome no editor. No arquivo de tokens, `"$deprecated": "use cor.primary"`.

## Documentar

Perto do código, e só o que ele não mostra. Para cada peça, no comentário acima dela:

- para que serve, em uma frase; quando não usar, e o que usar no lugar;
- a variante de cada caso, se o nome não basta;
- o que quem usa precisa dar: rótulo, `aria-label`, texto do vazio.

Fraco: "`Badge`: componente de selo. Props: variant, children." Repete o tipo.
Bom: "Situação de um item, em uma ou duas palavras. Não use para contar (use `Contador`) nem para clicar. `destructive` só para o que
já deu errado; prazo perto é `warning`."

Se agentes trabalham no projeto, proponha duas linhas para o `AGENTS.md`: onde está o tema e qual comando confere. Arquivo
fora das suas áreas não se grava: as linhas vão em `pendente`.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| troca global em 120 arquivos de uma vez | uma pasta, conferida, depois a próxima | diff que ninguém lê |
| papel escolhido pela cor igual | papel pelo sentido: duas coisas da mesma cor hoje podem se separar | mudar um muda o outro sem querer |
| `className` da tela que vence a peça | variante, ou posição e largura só | `grep` por `<Button className="(bg\|text\|p)-` |
| aprovar por "parece igual" | `cmp` ou as duas imagens abertas | sombra e borda de 1 px somem no olho |
| migrar e atualizar versão do Tailwind juntos | um por vez | na 4, borda, anel e sombra mudaram de padrão |

## Como conferir

- A conta antes e depois, com o mesmo comando e as mesmas pastas.
- Capturas de cada tela tocada, nos dois temas, iguais no passo 3.
- A trava falha com o valor plantado e passa sem ele.
- Verificação de tipos e testes do projeto depois da última troca.
- As telas fora do pedido que usam a peça mudada: ache com `grep` e capture uma de cada tipo.

Conferido em 25/12/2026.
