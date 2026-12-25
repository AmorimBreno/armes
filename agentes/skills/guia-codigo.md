---
name: guia-codigo
description: Receitas de data e fuso, dinheiro, CSV e planilha, arquivo, chamada para fora, paralelo, script e comando de terminal, com a biblioteca de cada caso. Carregue antes de escrever código que toca um desses assuntos.
---
# Código sem dono de área

Cobre o que erra com frequência em regra, importação, script e integração simples. Não cobre rota, do `guia-api`; webhook
e fila, do `guia-api-integracao`; consulta e migração, do `guia-banco`; teste e refatoração, do `guia-testes-refatoracao`.

As receitas são de TypeScript em Node. Em outra linguagem, vale a decisão, com o que ela oferece.

## Que pergunta fazer antes de escrever

| O código toca | Decida antes | Erro comum |
|---|---|---|
| dia, mês, vencimento | fuso de quem? o último dia entra? | meia-noite em UTC mostra o dia anterior no Brasil |
| dinheiro, porcentagem | centavo inteiro? quem fica com a sobra? arredonda em que momento? | somar partes arredondadas não dá o total |
| arquivo que alguém mandou | separador, acentos, linha ruim, arquivo vazio, o mesmo arquivo duas vezes | parar na linha 312 com 311 já gravadas |
| chamada para fora | quanto espera? pode repetir? o que a pessoa vê se cair? | repetir uma cobrança porque a resposta se perdeu |
| lista grande | cabe na memória? quantos por vez? | mil chamadas juntas, e o outro lado bloqueia |
| gravação em mais de um lugar | se parar no meio, o que fica? dá para rodar de novo? | rodar de novo duplica |
| texto de gente | acento, espaço sobrando, maiúscula, nome igual | "José" e "Jose " viram dois clientes |
| comando do sistema | de onde vêm os argumentos? Windows também? | nome com espaço ou `;` vira outro comando |

## Receitas

### Dia, período e vencimento
Guarde o instante em UTC. Guarde como texto `AAAA-MM-DD` o que é só dia (nascimento, vencimento): ele não tem fuso. Período é
sempre "do início, incluído, ao início do próximo, fora": `>= inicio && < fim`. Assim nada cai em dois meses nem em nenhum.
```ts
/** "2026-03-31", no fuso de quem vende, qualquer que seja o da máquina */
export const diaEm = (instante: Date, fuso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: fuso, dateStyle: "short" }).format(instante);

/** primeiro instante do dia "AAAA-MM-DD" naquele fuso */
export function inicioDoDia(dia: string, fuso: string): Date {
  const alvo = Date.parse(`${dia}T00:00:00Z`);
  if (Number.isNaN(alvo)) throw new Error(`dia inválido: ${dia}`);
  const relogio = (t: number) => Date.parse(new Date(t).toLocaleString("sv-SE", { timeZone: fuso }).replace(" ", "T") + "Z");
  let t = alvo;
  for (let i = 0; i < 3; i++) t += alvo - relogio(t);   // até o relógio de lá marcar 00:00
  return new Date(t);
}
```
Com mais contas de data que essas, use `date-fns` com `@date-fns/tz`. Onde `node -p "typeof Temporal"` não diz `undefined`, o
`Temporal` da linguagem resolve sem pacote.

Cobrança mensal conta a partir da data original. Somar um mês à última cobrança faz o dia 31 virar 28 para sempre:
```ts
export function somarMeses(dia: string, meses: number): string {
  const [a, m, d] = dia.split("-").map(Number);
  const ultimo = new Date(Date.UTC(a, m - 1 + meses + 1, 0));
  ultimo.setUTCDate(Math.min(d, ultimo.getUTCDate()));
  return ultimo.toISOString().slice(0, 10);   // 31/01 mais 1 é 28/02; mais 2 é 31/03
}
```

### Dinheiro
Centavo inteiro do banco até a tela; `Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })` só na hora de mostrar.
Arredonde uma vez, no ponto que a regra manda, e escreva qual é. A sobra da divisão tem dono.
```ts
/** "1.234,56", "R$ 1.234,5" e "1234" viram centavos. Recusa o que não entende. */
export function lerReais(texto: string): number {
  const limpo = texto.replace(/R\$|\s/g, "");
  const m = /^(-?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpo);
  if (!m) throw new Error(`valor não entendido: "${texto}"`);
  const centavos = Number(m[2].replaceAll(".", "")) * 100 + Number((m[3] ?? "").padEnd(2, "0"));
  return m[1] ? -centavos : centavos;
}
/** 100 em 3 dá 34, 33, 33; o estorno, -100, dá -34, -33, -33 */
export function repartir(centavos: number, partes: number): number[] {
  const base = Math.trunc(centavos / partes), sobra = centavos - base * partes;
  return Array.from({ length: partes }, (_, i) => base + (i < Math.abs(sobra) ? Math.sign(sobra) : 0));
}
```

### Importar arquivo de alguém
1. Leia os acentos certos: o Excel brasileiro costuma salvar CSV em windows-1252, com `;`.
```ts
export async function lerTexto(caminho: string): Promise<string> {
  const bytes = await readFile(caminho);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }   // já tira a marca do começo
  catch { return new TextDecoder("windows-1252").decode(bytes); }
}
```
2. Separe com `csv-parse`: `columns: true`, `delimiter` descoberto pela primeira linha, `skip_empty_lines: true`. Confira os nomes
   das colunas antes de qualquer linha, e diga quais faltam.
3. Confira todas as linhas antes de gravar a primeira. O resultado é um plano: criar, mudar, igual, recusar (com o número da linha
   do arquivo e o motivo). A pessoa conserta tudo de uma vez, não um erro por tentativa.
4. Decida a chave que diz "é o mesmo" (código, CPF, e-mail normalizado). Sem chave, importar de novo duplica: pergunte qual é.
5. Grave numa transação, ou em blocos que dá para repetir. Na segunda vez, o plano mostra zero a criar.

### Exportar
CSV que o Excel brasileiro abre certo: `\uFEFF` no começo, `;` entre colunas, vírgula decimal. Célula de texto de gente que começa
com `=`, `+`, `-` ou `@` roda como fórmula em quem abre: ponha `'` na frente. Teste abrindo de volta com a sua própria importação.

### Gravar arquivo sem deixar metade
```ts
export async function gravarInteiro(caminho: string, conteudo: string): Promise<void> {
  const provisorio = `${caminho}.${process.pid}.tmp`;
  try {
    await writeFile(provisorio, conteudo, { flush: true });
    await rename(provisorio, caminho);   // troca de uma vez; precisa estar no mesmo disco
  } catch (e) {
    await rm(provisorio, { force: true });
    throw e;
  }
}
```
No Windows, `rename` falha com `EPERM` se outro programa está com o arquivo aberto. Diga isso na mensagem, com o nome dele. Dois
processos que leem, mudam e gravam o mesmo arquivo perdem mudança mesmo assim: aí o lugar do dado é um banco, como o SQLite.

### Chamar algo de fora
Repita só leitura, ou gravação que leva chave de idempotência. Repita só o que pode melhorar: rede, 429 e 5xx. Um 400 vai dar 400
de novo.
```ts
export async function buscar(url: string, init: RequestInit = {}, tentativas = 3): Promise<Response> {
  const leitura = (init.method ?? "GET") === "GET" || new Headers(init.headers).has("idempotency-key");
  if (!leitura) tentativas = 1;   // gravação sem chave não se repete
  for (let n = 1; ; n++) {
    let espera = 300 * 2 ** n * (0.5 + Math.random() / 2);
    try {
      const r = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
      if (r.ok) return r;
      const pedido = Number(r.headers.get("retry-after")) * 1000;
      if (pedido > 0) espera = Math.min(pedido, 30_000);
      const vale = r.status === 429 || r.status >= 500;
      if (!vale || n >= tentativas) throw Object.assign(new Error(`${new URL(url).host} respondeu ${r.status}`), { final: true });
      await r.body?.cancel();
    } catch (e) {
      if ((e as { final?: boolean }).final || n >= tentativas) throw e;
    }
    await new Promise((ok) => setTimeout(ok, espera));
  }
}
```
O corpo que volta passa por um esquema antes de virar dado seu: a API de fora muda sem avisar.

### Muitos de uma vez
`Promise.all` sobre a lista inteira dispara tudo junto e desiste no primeiro erro, com os outros ainda rodando. Use `p-limit` com
5 a 10 e `Promise.allSettled`, e devolva a lista do que falhou com o motivo. Arquivo de centenas de megabytes se lê em fluxo (
`for await` sobre o leitor), não com `readFile`. Se o trabalho não pode se perder quando o programa cai, ele precisa de fila: é do
`guia-api-integracao`.

### Script e linha de comando
Mostrar é o padrão, gravar é opção. Código de saída: 0 fez tudo, 1 algo falhou, 2 foi chamado errado.
```ts
import { parseArgs } from "node:util";
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { gravar: { type: "boolean", default: false } },
});
if (positionals.length !== 1) {
  console.error("uso: node scripts/importar.ts <arquivo.csv> [--gravar]");
  process.exit(2);
}
const plano = await planejar(positionals[0]);
console.log(plano.resumo);
if (values.gravar) await aplicar(plano);
else console.log("Nada foi gravado. Repita com --gravar.");
process.exitCode = plano.recusar.length ? 1 : 0;
```
Resultado em `stdout`, aviso e andamento em `stderr`. Não espere resposta no terminal: quem automatiza fica preso.

### Rodar outro programa
`execFile("git", ["log", "--", nome])`, com lista de argumentos. Nunca `exec` com texto montado: aspas e `;` no nome do arquivo
viram comando. Ponha `--` antes do que veio de fora, `timeout`, e leia o código de saída. No Windows, `npm` e outros `.cmd` não
abrem com `execFile`: chame o arquivo `.js` deles com `process.execPath`.

## Bibliotecas

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| conferir a forma de dado de fora | `zod` | é valor entre funções do projeto | MIT |
| contas de data com fuso | `date-fns` e `@date-fns/tz` | é só mostrar: `Intl` basta | MIT |
| ler e escrever CSV | `csv-parse`, `csv-stringify` | o CSV é lido no navegador: `papaparse` | MIT |
| ler planilha `.xlsx` | `read-excel-file`, importado de `read-excel-file/node` | precisa manter fórmula e estilo | MIT |
| criar `.xlsx` com largura, cor e formato | `write-excel-file`, de `write-excel-file/node` | precisa mudar um arquivo pronto e manter o resto: `exceljs`, sem versão estável desde 2023 | MIT |
| teto de chamadas ao mesmo tempo | `p-limit` | o trabalho precisa sobreviver a queda | MIT |
| ler HTML de uma página | `cheerio` | a página só existe depois de rodar script | MIT |
| subcomandos e ajuda no terminal | `commander` | são duas ou três opções: `parseArgs` | MIT |
| registro de servidor em JSON | `pino` | script curto: `console.error` | MIT |
| banco num arquivo | `better-sqlite3` | vários servidores gravam no mesmo dado | MIT |
| tarefa em horário, no mesmo processo | `croner` | há mais de uma cópia do servidor rodando: usa-se fila | MIT |

O `xlsx` do npm parou na 0.18.5, com falhas conhecidas; as versões novas saem só pelo site do autor. Não instale em projeto novo.

## Armadilhas

| O que se escreve por hábito | O que vale | Como se descobre |
|---|---|---|
| `new Date("2026-03-01")` para mostrar dia | texto `AAAA-MM-DD`, formatado sem virar `Date` | rode com `process.env.TZ = "America/Sao_Paulo"` |
| `new Date(a, m, d)` no servidor | `inicioDoDia` com o fuso do negócio | o mesmo teste em três fusos |
| `valor \|\| 10` | `valor ?? 10` | teste com 0 e texto vazio |
| `nome === outro` com texto de gente | `normalize("NFC").trim()` antes; `Intl.Collator("pt-BR", { sensitivity: "base" })` para comparar | "José", "JOSE", "José " |
| `lista.sort()` | `toSorted((a, b) => ...)` | `[10, 9, 1]`, e a original intacta |
| `for (const x of lista) await chamar(x)` com mil itens | teto com `p-limit` | tempo com 100 itens |
| `lista.forEach(async ...)` | `for...of` com `await`, ou `Promise.allSettled` | o programa termina antes de gravar |
| `JSON.parse` direto em dado de fora | `zod` no resultado | arquivo com um campo a menos |
| caminho com `"/"` colado | `path.join`; `new URL("./x", import.meta.url)` para arquivo do próprio código | pasta com espaço, Windows |
| `split("\n")` | `split(/\r?\n/)` | arquivo salvo no Windows |
| `Math.random()` para id ou código secreto | `crypto.randomUUID()`, `randomBytes` | |
| guardar tudo em memória até o fim | gravar por blocos, com onde parou | matar o processo no meio e repetir |

## Como conferir
- **Fuso:** o teste troca `process.env.TZ` dentro do código, antes da primeira data. No Git Bash do Windows, `TZ=... node` não
  chega ao Node.
- **Importação:** um arquivo com acento em windows-1252, uma linha vazia, uma ruim e uma repetida. Rode duas vezes: a segunda não
  cria nada.
- **Chamada para fora:** um servidor de `node:http` no teste que responde 503 duas vezes e depois 200, um que responde 404 e um
  que nunca responde. Conte as chamadas: 3, 1 e o prazo cumprido.
- **Script:** sem opção, nada muda no disco (com git, `git status --short`); com argumento errado, sai com 2 (`echo $?`).
- **Volume:** gere um arquivo com dez vezes o tamanho real, meça o tempo e a memória (`process.memoryUsage().rss`).

Conferido em 25/12/2026.
