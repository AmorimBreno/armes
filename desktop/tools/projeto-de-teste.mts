/**
 * Projeto "Armes" do perfil de TESTE (id `p-armes`): alguns arquivos, uma conversa curta e um quadro pequeno.
 * Só o harness usa (tools/harness.mjs), sempre numa pasta de dados descartável; o app de verdade nasce vazio.
 *   node --import tsx desktop/tools/projeto-de-teste.mts <pasta de dados>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { boardShapeError } from "../../src/projects/manager.js";
import { ProjectStore, type ProjectMessage } from "../../src/projects/store.js";

const ID = "p-armes", SLUG = "armes";
const dados = process.argv[2];
if (!dados) throw new Error("informe a pasta de dados do perfil de teste");

const store = new ProjectStore(join(dados, "armes.db"));
try {
  if (!store.getProject(ID)) {
    const agora = Date.now();
    const arquivos: Record<string, string> = {
      "README.md": "# Armes\n\nProjeto de teste das ferramentas do desktop.\n",
      "docs/plano.md": "# Plano\n\n1. Servidor\n2. Laço do agente\n",
      "src/server/server.ts": Array.from({ length: 120 }, (_, i) => `export const rota${i} = "/api/${i}";`).join("\n") + "\n",
      "src/core/laco.ts": "export function laco(n: number) {\n  return n + 1;\n}\n",
      "src/agent/agente.ts": "export const agente = { nome: \"chefe\" };\n",
    };
    for (const [caminho, texto] of Object.entries(arquivos)) {
      const abs = join(dados, "projetos", SLUG, caminho);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, texto);
    }
    store.insertProject({ id: ID, slug: SLUG, name: "Armes", kind: "web", status: "running", summary: "Projeto de teste do app de desktop.", createdAt: agora, updatedAt: agora, archived: false, permissionMode: "acceptEdits", nivel: "medio" });
    const mensagens: ProjectMessage[] = [
      { id: "t-1", from: "ai", t: "Oi! Sou o chefe do projeto Armes. Me diga o que você quer fazer.", ts: agora - 3000 },
      { id: "t-2", from: "me", t: "Por onde começamos?", ts: agora - 2000 },
      { id: "t-3", from: "ai", t: "Pelo **servidor**: ele está em `src/server/server.ts`.", ts: agora - 1000 },
    ];
    for (const m of mensagens) store.saveMessage(ID, m);

    let n = 0;
    const item = (kind: string, spec: object, x: number, y: number, w: number) => ({ id: `t${++n}`, kind, spec, x, y, w, rot: 0 });
    const nota = (title: string) => ({ color: "yellow", title, lines: [{ t: "Primeira linha" }, { t: "Já feita", done: true }] });
    const quadro = {
      v: 1, n: { idN: 20, folderN: 1, objN: 0, cnt: { doc: 1, note: 3, photo: 0, text: 0, copy: 0 } }, pan: { x: 0, y: 0 }, z: 1,
      items: [
        item("note", nota("Em aberto"), 560, 60, 230),
        item("note", nota("Já decidido"), 560, 340, 230),
        item("page", { title: "Anotação", doc: { blocks: [{ id: "b1", type: "h1", html: "Anotação" }, { id: "b2", type: "p", html: "Texto de teste." }] } }, 840, 60, 240),
      ],
      folders: [{ id: "pst-01", codigo: "PST-01", titulo: "Pasta de teste", sw: 176, bx: 1140, by: 60, ox: 0, oy: 0, capa: 0, tint: "blue", items: [item("note", nota("Guardada"), 0, 0, 170)] }],
      objs: [],
    };
    const erro = boardShapeError(quadro);
    if (erro) throw new Error(`quadro de teste inválido: ${erro}`);
    store.saveBoard(ID, JSON.stringify(quadro), agora);
  }
} finally {
  store.close();
}
