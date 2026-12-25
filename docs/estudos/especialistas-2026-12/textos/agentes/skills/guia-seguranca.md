---
name: guia-seguranca
description: O que faz cada parte do código segura, com receitas, bibliotecas, falsos alarmes e prova com duas contas. Carregue ao escrever ou revisar login, permissão, rota, upload, pagamento, webhook, dado pessoal ou IA.
---
# Segurança do código

Cobre o que conferir e como fazer certo em cada tema, para quem escreve e para quem revisa. Não cobre dependência,
segredo no histórico, CI e contêiner, que são do `guia-seguranca-varredura`.

## Regras de sempre
- O dono entra na consulta. Buscar pelo id e comparar depois funciona, mas basta uma rota esquecer.
- A lista de campos aceitos e a de campos devolvidos são escritas à mão. Nunca o corpo inteiro nem a linha inteira.
- Valor de fora vai como parâmetro, nunca dentro de um texto montado: consulta, comando, caminho, HTML.
- Segredo só no servidor e sem valor reserva: se faltar a variável, o app não sobe.
- Erro nega o acesso. Um `catch` que segue adiante libera.
- O servidor confere de novo tudo o que a tela já conferiu.

## O que conferir por tema
| Tema | Passa quando | Como se erra |
|---|---|---|
| Dono do registro | leitura, mudança, exclusão, exportação e arquivo filtram pela conta da sessão | a rota de ver está certa, e a de baixar o PDF não |
| Papel | a função é conferida no servidor, na própria ação | a página `/admin` é protegida, e a chamada que ela faz não |
| Ação de servidor do Next.js | cada função exportada de um arquivo `"use server"` confere sessão, dono e entrada | achar que a página ou o middleware protege: ela atende a um POST direto |
| Dado que vai à tela | componente do navegador recebe só os campos que mostra | passar o usuário inteiro: `senhaHash` vai no HTML |
| Variável de ambiente | `NEXT_PUBLIC_` e `VITE_` só com valor público | pôr o prefixo para "fazer funcionar" |
| Supabase | RLS ligada em toda tabela do esquema exposto, com política por operação; view com `security_invoker = true`; regra própria no Storage | `service_role` ou `sb_secret_` no navegador; permissão lida de `user_metadata`, que o próprio usuário edita; função `security definer` sem conferir quem chama |
| Firebase | as regras exigem `request.auth.uid` igual ao dono | `allow read, write: if request.auth != null` abre tudo para qualquer conta |
| Sessão | aleatória, trocada no login, apagada no servidor ao sair; cookie `HttpOnly`, `Secure`, `SameSite` | sair só apaga o cookie, e o antigo continua valendo |
| JWT | assinatura conferida com algoritmo fixo, mais `exp`, `iss` e `aud` | `decode` no lugar de `verify` |
| Senha | Argon2id; 8 caracteres ou mais; recusa as muito comuns; resposta igual para conta que não existe | SHA-256; exigir símbolo e aceitar `Senha@123` |
| Link de senha ou convite | uso único, vence, preso à conta e guardado como resumo (hash) | convite que aceita trocar o e-mail ou o papel no pedido |
| Pedido vindo de outro site | ação com cookie confere a origem ou um token; GET não muda nada | sair, apagar ou confirmar por link GET |
| HTML e link | texto pela função normal do framework; HTML do usuário limpo; link com protocolo em lista: `z.url()` do Zod 4 aceita `javascript:`, então `z.url({ protocol: /^https?$/ })` | `dangerouslySetInnerHTML` com texto do usuário; `href` com `javascript:` |
| Consulta | parâmetro ou a forma do ORM; nome de coluna vem de lista | `$queryRawUnsafe`, `sql.raw`, `ORDER BY ${campo}` |
| Comando | `execFile` ou `spawn` com lista e sem `shell`; `--` antes do valor | nome de arquivo que começa com `-` vira opção |
| Arquivo | caminho resolvido e conferido dentro da pasta | `../` no nome; zip que escreve fora ou incha ao abrir |
| Upload | limite antes de ler tudo; tipo em lista, conferido no conteúdo; nome gerado; servido como anexo ou de outro domínio | confiar em `content-type`; aceitar SVG ou HTML e servir na mesma origem |
| Buscar URL do usuário | lista de destinos; se for livre, só IP público, conferido na conexão e em cada redirecionamento | conferir o texto da URL e deixar o nome resolver para `127.0.0.1` |
| Redirecionamento | só para dentro do site, pela origem | `startsWith("/")` aceita `//mal.test` |
| CORS | lista de origens | devolver a origem que chegou, com credencial |
| Dinheiro | preço, desconto e total calculados no servidor; quantidade maior que zero | aceitar o total que a tela mandou; liberar pela página de "obrigado" |
| Webhook | assinatura sobre os bytes recebidos; evento repetido não repete o efeito | assinar o JSON refeito; falta do segredo pula a conferência |
| Abuso | limite em login, recuperação, código por SMS, envio de e-mail e chamada paga | limite pelo `X-Forwarded-For`, que quem chama inventa |
| Erro e log | resposta genérica com um código; log sem senha, token nem corpo inteiro | erro do banco na tela |
| Cache | resposta com dado de alguém sai com `private, no-store` | página da conta guardada na CDN e servida a outro |

## Receitas
**Editar com dono e campos** (Prisma e zod; a ideia vale em qualquer banco)
```ts
const Editar = z.strictObject({ endereco: z.string().min(1).max(200), obs: z.string().max(500).optional() });

export async function editarPedido(id: string, entrada: unknown) {
  const sessao = await exigirSessao();
  const dados = Editar.parse(entrada);
  const { count } = await db.pedido.updateMany({ where: { id, contaId: sessao.contaId }, data: dados });
  if (count === 0) throw new NaoEncontrado(); // vira 404: não conta que o pedido existe
}
```

**Tabela do Supabase com dono**
```sql
alter table public.notas enable row level security;
create policy "ver as suas" on public.notas for select to authenticated
  using ((select auth.uid()) = dono_id);
create policy "criar em seu nome" on public.notas for insert to authenticated
  with check ((select auth.uid()) = dono_id);
create policy "mudar as suas" on public.notas for update to authenticated
  using ((select auth.uid()) = dono_id);
create policy "apagar as suas" on public.notas for delete to authenticated
  using ((select auth.uid()) = dono_id);
```
No `update` sem `with check`, o Postgres usa o `using` também para a linha nova: não é furo.

**Assinatura de webhook.** Se o provedor tem função pronta, use a dele. Sem ela:
```ts
import { createHmac, timingSafeEqual } from "node:crypto";
// corpo: os bytes recebidos, antes de qualquer JSON.parse
export function assinaturaVale(corpo: Buffer, recebida: string | undefined, segredo: string): boolean {
  const certa = createHmac("sha256", segredo).update(corpo).digest();
  const veio = Buffer.from(recebida ?? "", "hex");
  return veio.length === certa.length && timingSafeEqual(veio, certa);
}
```
Depois, grave o id do evento em coluna única, na mesma transação do efeito. Se ele já existe, responda 200 e pare.

**Voltar para onde a pessoa ia, sem sair do site**
```ts
export function destinoInterno(para: string, site: string): string {
  const casa = new URL(site);
  try {
    const u = new URL(para, casa);
    return u.origin === casa.origin ? u.href : casa.href;
  } catch { return casa.href; }
}
```
Devolva o endereço inteiro. Devolver só `pathname` reabre o furo: `/.//mal.test` passa na origem e vira `//mal.test`.

**Link escrito pelo usuário**
```ts
export function linkSeguro(texto: string): string | undefined {
  try {
    const u = new URL(texto);
    return ["https:", "http:", "mailto:"].includes(u.protocol) ? u.href : undefined;
  } catch { return undefined; }
}
```

**Arquivo dentro da pasta**
```ts
import { resolve, sep } from "node:path";
export function dentroDaPasta(pasta: string, nome: string): string {
  const raiz = resolve(pasta), alvo = resolve(raiz, nome);
  if (!alvo.startsWith(raiz + sep)) throw new Error("caminho fora da pasta");
  return alvo;
}
```
Se o usuário consegue criar atalho (link simbólico) ali, compare os dois lados depois de `realpath`.

## Bibliotecas
Use a que o projeto já tem para o caso. Estas são o padrão quando não há nenhuma.

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| validar entrada | `zod`, com `z.strictObject` (no 3, `.strict()`) | o projeto já valida com outra | MIT |
| limpar HTML do usuário | `dompurify`; no servidor, `isomorphic-dompurify` | mostrar como texto resolve | MPL-2.0 ou Apache-2.0; MIT |
| login em projeto novo | `better-auth` | o projeto já tem provedor (Supabase, Clerk, Auth.js) | MIT |
| guardar senha | `crypto.argon2` do Node 24.7 ou mais novo; antes dele, `argon2` | o login é de um provedor | MIT |
| JWT | `jose` | é só a sessão do site: cookie com sessão no servidor dá para cancelar | MIT |
| cabeçalhos no Express | `helmet` | o framework ou o proxy já define | MIT |
| buscar URL livre | `request-filtering-agent`, com `node:http`, axios ou got | com `fetch` nativo, que ignora o agente | MIT |
| limite de uso | `rate-limiter-flexible` com Redis ou banco | uma instância só e sem dano sério: a memória basta | ISC |
| tipo real do arquivo | `file-type`; imagem, refeita com `sharp` | como única defesa | MIT; Apache-2.0 |

Senha com o Argon2 do Node: `memory: 19456`, `passes: 2`, `parallelism: 1`, `tagLength: 32` e, em `nonce`, um sal de 16 bytes.
Guarde o sal e esses números junto do resultado, para poder subir depois.

## App com IA
- Numa mesma conversa, junte só dois destes três: ler conteúdo de fora, ver dado privado, agir ou mandar algo para fora.
  Com os três, a pessoa aprova a ação exata.
- Quem autoriza cada ferramenta é o servidor, com a conta da sessão. O id da conta não é parâmetro que o modelo
  preenche.
- Ferramenta estreita: `buscarPedidos({ status, desde })`, não `executarSql(sql)`. "Só leitura" é papel no banco, não
  frase no texto do modelo.
- O que o modelo escreve é entrada de fora: HTML, SQL, comando e endereço passam pelas mesmas regras. Imagem em Markdown
  com endereço livre manda dado para fora só de aparecer na tela.
- Teto de gasto e de passos fica no código. Servidor MCP entra com versão fixa e comando à vista.

## App Electron
`contextIsolation` e `sandbox` ligados, `nodeIntegration` desligado. Todo canal confere quem mandou
(`event.senderFrame`) e valida a entrada. `openExternal` só com protocolo em lista. Navegação e janela nova são barradas
por padrão. A ponte expõe funções com nome, nunca o `ipcRenderer`.

## Dado pessoal (LGPD, parte técnica)
Cada dado tem para que serve, até quando fica e como é apagado e exportado. Saúde, biometria, religião e dado de criança
pedem aviso no achado. Liste o que vai para provedor de IA, análise ou e-mail. Em vazamento com risco, o prazo de aviso
é de 3 dias úteis: o log permite dizer quem foi atingido?

## Parece falha e não é
| Aparece | Por que passa | Quando é falha |
|---|---|---|
| chave `sb_publishable_`, `anon`, `pk_` ou `apiKey` do Firebase no navegador | é pública | a tabela não tem RLS, ou a regra está aberta |
| consulta com etiqueta, como ``sql`... ${id}` `` | a etiqueta transforma em parâmetro | a mesma frase dentro de `unsafe`, `raw` ou `query(...)` |
| `dangerouslySetInnerHTML` com texto fixo ou limpo | ninguém de fora controla | JSON-LD com dado do usuário sem trocar `<` por `\u003c` |
| id em sequência | não é segredo | falta o filtro de dono |
| `Access-Control-Allow-Origin: *` | API pública, sem cookie | devolve dado por estar na rede interna |
| MD5, SHA-1, `Math.random()` | chave de cache, cor, id de tela | senha, token, convite, código |
| sem token contra outro site | a sessão vai em `Authorization`, não em cookie | há cookie com `SameSite=None` |
| `exec` com texto fixo, `eval` no build | nada de fora chega | nome de arquivo ou de branch entra no texto |
| chave de exemplo ou de teste | não abre nada | o mesmo valor é aceito em produção |
| admin faz coisa de admin | já podia | o admin de uma empresa mexe em outra |

## Como conferir
**Duas contas**, uma vez por recurso com dono. `A` e `B` são cookies de duas contas de teste, em banco de teste:
```ts
const { id } = await (await pedir(A, "POST", "/notas", { texto: "de A" })).json();
assert.equal((await pedir(A, "GET", `/notas/${id}`)).status, 200); // controle: o endereço existe
for (const metodo of ["GET", "PATCH", "DELETE"])
  for (const conta of [B, undefined]) {
    const r = await pedir(conta, metodo, `/notas/${id}`, metodo === "PATCH" ? { texto: "x" } : undefined);
    assert.ok([401, 403, 404].includes(r.status), `${metodo} de ${conta ?? "anônimo"}: ${r.status}`);
  }
assert.ok(!(await (await pedir(B, "GET", "/notas")).text()).includes("de A"));
assert.equal((await (await pedir(A, "GET", `/notas/${id}`)).json()).texto, "de A"); // B não mudou nada
```
- `pedir` chama `fetch` com `redirect: "manual"`: um 302 para o login, seguido, vira 200 e engana.
- Repita com a conta comum nas rotas de admin e com campo a mais no corpo (`papel`, `contaId`, `preco`).
- Política do Supabase, no banco local e dentro de `begin` e `rollback`: `set local role authenticated`, depois `select
  set_config('request.jwt.claims', '{"sub":"<id de B>"}', true)` e a consulta. O papel `postgres` ignora a RLS: teste
  com ele não prova nada.
- Chave no navegador: gere a versão de produção e procure `sb_secret_`, `service_role`, `sk_live` e `PRIVATE KEY` na
  pasta que vai ao ar.

Conferido em 25/12/2026.
