import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";

/** A aba Arquivos (chat-view.js): o que esta conversa criou, separado do resto da pasta. */

interface No { name: string; type: "dir" | "file"; children?: No[]; truncated?: boolean }
interface Projeto { artefatos?: { id: string; titulo: string; atualizadoEm: number; fonte?: string }[]; tree?: No[]; treeTruncated?: boolean; _chat?: { ev: object[] } }
interface Tela { ChatView: { criadosNoChat(p: Projeto, d?: { id: string; title: string }[]): { itens: { id: string; nome: string; tipo: string }[]; resto: boolean }; paginaMudou(p: Projeto, a: object): number } }

const janela: Record<string, unknown> = { AppData: {}, Hz: {} };
janela.window = janela;
runInContext(readFileSync("design/catalogo/components/app/chat-view.js", "utf8"), createContext(janela));
const { criadosNoChat, paginaMudou } = (janela as unknown as Tela).ChatView;
/* o que sai do contexto do vm tem outro Array: compara os dados */
const criados = (p: Projeto, d?: { id: string; title: string }[]) => JSON.parse(JSON.stringify(criadosNoChat(p, d))) as ReturnType<typeof criadosNoChat>;

const f = (name: string): No => ({ name, type: "file" });
const dir = (name: string, ...children: No[]): No => ({ name, type: "dir", children });
const grava = (path: string, mais: object = {}) => ({ kind: "tool", name: "write_file", status: "ok", path, ...mais });

test("aba Arquivos: artefatos, diagramas e arquivos gravados, o mais recente antes; o resto da pasta fica à parte", () => {
  const p: Projeto = {
    artefatos: [{ id: "velho", titulo: "Velho", atualizadoEm: 1 }, { id: "painel", titulo: "Painel de vendas", atualizadoEm: 9 }],
    tree: [dir("artefatos", dir("painel", f("index.html"), f("estilo.css"), f("b.html"))), dir("src", f("a.ts"), f("b.ts"))],
    _chat: { ev: [grava("src/a.ts"), grava("artefatos/painel/index.html"), grava("artefatos/painel/estilo.css"), grava("artefatos/painel/b.html"), grava(".\\src\\b.ts"), grava("src/a.ts")] },
  };
  const r = criados(p, [{ id: "d1", title: "Fluxo" }]);
  assert.deepEqual(r.itens.map((x) => x.id), ["a:painel", "a:velho", "d:d1", "f:src/a.ts", "f:src/b.ts", "f:artefatos/painel/b.html"], "a página e o estilo do artefato são ele; a outra página, não");
  assert.deepEqual(r.itens[3], { id: "f:src/a.ts", nome: "a.ts", tipo: "src" });
  assert.equal(r.resto, false, "não há nada na pasta além do que o chat criou");
  p.tree!.push(f("LEIA.md"));
  assert.equal(criados(p).resto, true);
});

test("aba Arquivos: gravação recusada, edição, leitura e arquivo já apagado não contam como criados", () => {
  const ev = [grava("nao.md", { status: "error" }), grava("lido.md", { name: "read_file" }), grava("mudado.md", { name: "edit_file" }), grava("apagado.md"), { kind: "say", text: "oi" }];
  assert.deepEqual(criados({ tree: [f("lido.md"), f("mudado.md"), f("nao.md")], _chat: { ev } }), { itens: [], resto: true });
  assert.deepEqual(criados({ tree: [], treeTruncated: true, _chat: { ev } }).itens.map((x) => x.id), ["f:apagado.md"], "árvore cortada pelo limite: não dá para dizer que ele sumiu");
  assert.deepEqual(criados({}), { itens: [], resto: false });
});

test("aba Arquivos: a página solta aberta como artefato não aparece duas vezes, e só é relida se foi gravada depois da versão guardada", () => {
  const a = { id: "animacoes-ui", titulo: "Caderno", atualizadoEm: 10, origem: "arquivo", fonte: "artefatos/animacoes-ui.html" };
  const p = (...ev: object[]): Projeto => ({ artefatos: [a], tree: [dir("artefatos", f("animacoes-ui.html"))], _chat: { ev } });
  assert.deepEqual(criados(p(grava(a.fonte))), { itens: [{ id: "a:animacoes-ui", nome: "Caderno", tipo: "Artefato" }], resto: false });
  assert.equal(paginaMudou(p(grava(a.fonte, { ts: 9 })), a), 0, "a versão guardada (ou restaurada) é mais nova");
  assert.equal(paginaMudou(p(grava(a.fonte, { ts: 12, name: "edit_file" }), grava("artefatos/outra.html", { ts: 20 })), a), 12);
  const b = { ...a, fonte: "artefatos/painel/index.html" };
  assert.equal(paginaMudou(p(grava("artefatos/painel/estilo.css", { ts: 15 })), b), 15, "o que está na pasta dela também conta");
  assert.equal(paginaMudou(p(grava("artefatos/painel/estilo.css", { ts: 15, status: "error" })), b), 0);
  assert.equal(paginaMudou(p(grava(b.fonte, { ts: 15 })), { ...b, origem: "chefe" }), 0);
});
