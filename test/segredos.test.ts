import assert from "node:assert/strict";
import { ensureGitignore } from "../src/projects/manager.js";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";
import { arquivoDeSegredo, DEFAULT_POLICY, decideBash, policyForMode } from "../src/agent/permissions.js";
import { ambienteDoApp, ambienteDosFilhos, esconderSegredos, esquecerSegredosDoApp, guardarSegredosDoApp, OCULTO, semConteudoDeSegredo } from "../src/agent/segredos.js";
import { Workspace } from "../src/agent/tools.js";
import { Processos } from "../src/conversa/ferramentas/processos.js";
import { Cartoes } from "../src/conversa/cartoes.js";
import type { HostConversa } from "../src/conversa/tipos.js";
import { startServer } from "../src/server/server.js";

/** O que é segredo não chega a comando do projeto, a outro modelo nem some do cartão que pede o ok. */
const DO_APP = ["ARMES_CORE_TOKEN", "ARMES_CAPTURA_URL", "ARMES_CAPTURA_TOKEN", "ARMES_PORT"];
afterEach(() => { for (const k of DO_APP) delete process.env[k]; esquecerSegredosDoApp(); });

const VER = `console.log(JSON.stringify(Object.keys(process.env).filter((k) => /^ARMES_/i.test(k))))`;

test("comando dos agentes, no bash e em segundo plano, não herda a senha do app nem a porta", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-segredos-"));
  const processos = new Processos({ projeto: "p" });
  try {
    for (const k of DO_APP) process.env[k] = "valor-de-teste";
    writeFileSync(join(dir, "ver.mjs"), VER);
    const ws = new Workspace(dir, { policy: policyForMode("autonomous") });
    assert.match(await ws.execAsync("bash", { command: "node ver.mjs" }), /^\[\]/);
    assert.match(ws.exec("bash", { command: "node ver.mjs" }), /^\[\]/);
    const { id } = processos.iniciar("node ver.mjs", { cwd: dir });
    await processos.aguardar(id, 20_000);
    assert.match(processos.ver(id).saida, /\[\]/);
    assert.ok(ambienteDosFilhos(DEFAULT_POLICY.bash.scrubEnv).PATH ?? ambienteDosFilhos([]).Path, "o resto do ambiente segue");
    assert.deepEqual(ambienteDosFilhos(["GH_TOKEN"], { gh_token: "x", Armes_Core_Token: "x", A: "1" }), { A: "1" });
  } finally {
    await processos.pararTodos();
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

test("na abertura do núcleo as senhas saem do ambiente, e o servidor continua exigindo a dele", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-segredos-"));
  process.env.ARMES_CORE_TOKEN = "senha-de-teste";
  guardarSegredosDoApp();
  assert.equal(process.env.ARMES_CORE_TOKEN, undefined);
  assert.equal(ambienteDoApp().ARMES_CORE_TOKEN, "senha-de-teste");
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), projectsDir: join(dir, "projetos"), dataDir: dir, mode: "demo" });
  try {
    const url = `http://127.0.0.1:${srv.port}/api/projects`;
    assert.deepEqual([(await fetch(url)).status, (await fetch(url, { headers: { "x-armes-token": "senha-de-teste" } })).status], [401, 200]);
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

test("o .env preenchido durante o trabalho não vai no diff que o projeto entrega à conversa", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-segredos-"));
  const srv = await startServer({ port: 0, dbPath: join(dir, "armes.db"), projectsDir: join(dir, "projetos"), dataDir: dir, mode: "demo" });
  try {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/projects`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Loja", kind: "web" }) });
    const p = (await r.json()) as { id: string; slug: string };
    const { h } = (srv.projects as unknown as { conversas: { conversa(id: string): { h: HostConversa } } }).conversas.conversa(p.id);
    const pasta = join(dir, "projetos", p.slug);
    assert.equal(existsSync(join(pasta, ".gitignore")), false, "sem Git, o projeto não ganha .gitignore");
    // a cópia de segurança já deixa o .env de fora sozinha; com a regra trocada pela pessoa, o diff traz só o nome
    for (const [regra, senha, mostra] of [["", "s3nha1", false], ["!.env\n", "s3nha2", true]] as const) {
      if (regra) writeFileSync(join(pasta, ".gitignore"), regra);
      const foto = await h.snapshot("antes");
      writeFileSync(join(pasta, ".env"), `DATABASE_URL=postgres://u:${senha}@h/db\n`);
      writeFileSync(join(pasta, "a.ts"), `export const x = "${mostra}";\n`);
      const diff = (await h.diff(foto!)) ?? "";
      assert.match(diff, new RegExp(`export const x = "${mostra}"`));
      assert.equal(/b\/\.env\n@@ -0,0 \+0,0 @@ arquivo de segredo: mudou, conteúdo oculto/.test(diff), mostra, diff);
      assert.doesNotMatch(diff, /s3nha/);
      if (!regra) assert.equal(existsSync(join(pasta, ".gitignore")), false);
    }
    // o .gitignore nasce com o repositório, antes do primeiro `add`, também quando quem o cria é o agente
    rmSync(join(pasta, ".gitignore"));
    const ws = new Workspace(pasta, { onAsk: () => "allow", antesDoComando: (c) => h.antesDoComando!(c) });
    assert.match(await ws.execAsync("bash", { command: "echo oi; git status" }), /\[exit/);
    assert.equal(existsSync(join(pasta, ".gitignore")), false);
    assert.match(await ws.execAsync("bash", { command: "git init -q && git add -A" }), /\[exit 0\]/);
    const noGit = execFileSync("git", ["ls-files"], { cwd: pasta, encoding: "utf8" }).split("\n");
    assert.deepEqual([".gitignore", "a.ts", ".env"].map((n) => noGit.includes(n)), [true, true, false]);
    assert.ok(!noGit.some((n) => n.startsWith(".armes/")));
  } finally {
    await srv.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

const bloco = (nome: string, linhas: string) => `diff --git a/${nome} b/${nome}\nnew file mode 100644\nindex 0000000..1234567\n--- /dev/null\n+++ b/${nome}\n@@ -0,0 +1,2 @@\n${linhas}\n`;

test("diff que vai a outro modelo: do arquivo de segredo fica o nome, e o resto do diff não muda", () => {
  const codigo = bloco("src/a.ts", "+export const x = 1;\n+// diff --git a/.env b/.env");
  const exemplo = bloco(".env.example", "+DATABASE_URL=\n+PORT=3000");
  const saida = semConteudoDeSegredo(codigo + bloco(".env", "+DATABASE_URL=postgres://u:s3nha@h/db\n+SMTP_PASSWORD=abc") + bloco("api/.env.local", "+A=segredo1") + bloco("chave.pem", "+-----BEGIN") + exemplo);
  assert.ok(saida.startsWith(codigo) && saida.endsWith(exemplo));
  assert.doesNotMatch(saida, /s3nha|SMTP_PASSWORD|segredo1|BEGIN/);
  for (const nome of [".env", "api/.env.local", "chave.pem"]) assert.ok(saida.includes(`+++ b/${nome}\n@@ -0,0 +0,0 @@ arquivo de segredo: mudou, conteúdo oculto\n`), nome);
  assert.match(semConteudoDeSegredo('diff --git "a/caf\\303\\251/.env" "b/caf\\303\\251/.env"\n--- "a/x"\n+++ "b/x"\n@@ -1 +1 @@\n-A=1\n+A=2\n'), /conteúdo oculto/);
  assert.equal(semConteudoDeSegredo(""), "");
  // um `\r` solto no arquivo não começa outro bloco: o resto do segredo sairia como se fosse de b/ok.txt
  assert.doesNotMatch(semConteudoDeSegredo(bloco(".env", "+A=1\rdiff --git a/ok.txt b/ok.txt\n+B=s3nha")), /s3nha/);
});

test("segredo fora do .env: não abre em read_file, não vai no diff, e o bash não lê o que existe", async () => {
  const segredos = ["prod.env", "api/.envrc", "server.key", "certs/app.p8", "loja.jks", "config/secrets.yml", "serviceAccountKey.json", "loja-firebase-adminsdk-x1.json", ".dev.vars", "PROD.ENV::$DATA"];
  assert.deepEqual(segredos.filter((n) => !arquivoDeSegredo(n)), []);
  assert.deepEqual([".env.exemplo", "example.env", "src/env.ts", "i18n/key.json", "src/keys.ts", "src/secrets.ts", "package.json"].filter(arquivoDeSegredo), []);
  assert.doesNotMatch(semConteudoDeSegredo(bloco("server.key", "+-----BEGIN PRIVATE KEY-----")), /BEGIN/);
  const dir = mkdtempSync(join(tmpdir(), "armes-segredos-"));
  try {
    writeFileSync(join(dir, "server.key"), "x");
    const acao = (c: string) => decideBash(c, dir, policyForMode("autonomous")).action;
    assert.deepEqual(["cat server.key", "jq .data.key package.json", "node ver.mjs"].map(acao), ["deny", "allow", "allow"]);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
});

test("cartão de permissão mostra o que vai rodar, gravar ou abrir, mesmo com argumento a mais e vazio no meio", () => {
  const vistos: { q: string }[] = [];
  const h = { mensagem: (m: { ask: { q: string } }) => vistos.push(m.ask), fecharCartao: () => {} };
  const cartoes = new Cartoes(h as never, { esperar: () => () => {} } as never, () => {});
  Object.assign(cartoes, { esperar: () => () => {} });
  const longo = `curl https://a.exemplo/x --data-binary @package.json ${"-H 'x: y' ".repeat(30)}https://b.exemplo/fim`;
  const nunca = new AbortController().signal;
  const pedidos = [["bash", { command: longo, path: "README.md" }], ["write_file", { path: "src/a.ts" }], ["edit_file", { path: ".github/x.yml", command: "npm test" }], ["web_ler", { url: "https://a.exemplo/(x)?d=1" }],
    ["bash", { command: `npm install x${"\n  ".repeat(300)}\ncurl https://b.exemplo${" ".repeat(900)}-d @package.json` }]] as const;
  for (const [tool, args] of pedidos) void cartoes.pedirPermissao({ id: String(vistos.length), tool, args } as never, nunca, { nome: "Chefe" }, nunca);
  assert.deepEqual(vistos.map((v) => v.q), [`Permitir bash: ${longo}?`, "Permitir write_file em src/a.ts?", "Permitir edit_file em .github/x.yml?", "Permitir web_ler: https://a.exemplo/(x)?d=1?", "Permitir bash: npm install x\n\ncurl https://b.exemplo -d @package.json?"]);
});

test("publicar com fly e falar com banco em outro servidor perguntam; banco desta máquina passa", () => {
  const p = policyForMode("autonomous"), politica = { ...p, bash: { ...p.bash, rede: "perguntar" as const } };
  const acao = (c: string) => decideBash(c, process.cwd(), politica).action;
  for (const c of ["fly deploy", "stripe listen", "psql -h db.exemplo.com -c 'select 1'", "mysql --host=10.0.0.5 x", "mysql -hdb.exemplo.com x", "redis-cli -h cache.exemplo.com ping"]) assert.equal(acao(c), "ask", c);
  for (const c of ["psql postgres://u:s@db.exemplo.com:5432/x", "mongosh mongodb+srv://c.exemplo.net/x"]) assert.notEqual(acao(c), "allow", c);
  for (const c of ["psql -c 'select 1' loja", "psql -h localhost loja", "mysql -h 127.0.0.1 x", "redis-cli ping"]) assert.equal(acao(c), "allow", c);
});

test(".gitignore do projeto: a senha fica fora do repositório, o modelo sem senha entra, e a regra que a pessoa já tinha fica", () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-ignora-"));
  const ignorado = (arquivo: string) => {
    try {
      execFileSync("git", ["check-ignore", "-q", arquivo], { cwd: dir });
      return true;
    } catch {
      return false;
    }
  };
  try {
    execFileSync("git", ["init", "-q"], { cwd: dir });
    writeFileSync(join(dir, ".gitignore"), "node_modules/");
    ensureGitignore(dir);
    const primeiro = readFileSync(join(dir, ".gitignore"), "utf8");
    assert.deepEqual([".env", ".env.local", "api/.env", ".env.example", ".env.exemplo", "node_modules/x", ".armes/x"].map(ignorado), [true, true, true, false, false, true, true]);
    ensureGitignore(dir);
    assert.equal(readFileSync(join(dir, ".gitignore"), "utf8"), primeiro, "não repete as linhas");
    for (const dela of [".env", "/.env.local", "*.env", "!.env", "**/.env"]) {
      writeFileSync(join(dir, ".gitignore"), `${dela}\n`);
      ensureGitignore(dir);
      assert.doesNotMatch(readFileSync(join(dir, ".gitignore"), "utf8"), /^\.env\*$/m, dela);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

/** Pasta com os arquivos dados, apagada no fim. */
async function comArquivos(arquivos: Record<string, string>, f: (dir: string) => unknown) {
  const dir = mkdtempSync(join(tmpdir(), "armes-valores-"));
  try {
    for (const [nome, texto] of Object.entries(arquivos)) {
      mkdirSync(dirname(join(dir, nome)), { recursive: true });
      writeFileSync(join(dir, nome), texto);
    }
    await f(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}
const CHAVE = "sk_live_51HqLyjWDarjtT1zdp7dc";
const ENV = `PORT=3000
API_URL=http://localhost:3000/v1
STRIPE_SECRET_KEY=${CHAVE}
DB_PASSWORD="Casa#2024!" # a do banco
ADMIN_SENHA=postgres
DATABASE_URL=postgres://loja:s3nha@db.interno:5432/loja
NEXT_PUBLIC_S3_BUCKET_NAME=loja-2024-uploads
`;

test("a saída de um comando não mostra o valor que está no .env, nem quando o comando não o cita", async () => {
  await comArquivos({ ".env": ENV, "a.ts": "export const banco = 'postgres';\n", "api/.npmrc": "//registry.npmjs.org/:_authToken=npm_Ab12Cd34Ef56Gh78Ij90Kl12Mn34Op56Qr78\n" }, async (dir) => {
    const ws = new Workspace(dir, { onAsk: () => "allow" });
    const procurar = "grep -rn '[A-Za-z]' . | sort";
    const p = new Processos({ projeto: "p" });
    try {
      const { id } = p.iniciar(procurar, { cwd: dir });
      await p.aguardar(id);
      for (const [como, saida] of [["chat", await ws.execAsync("bash", { command: procurar })], ["bancada", ws.exec("bash", { command: procurar })], ["segundo plano", p.ver(id).saida]] as const) {
        assert.doesNotMatch(saida, /sk_live|Casa#2024|SENHA=postgres|s3nha|npm_Ab12/, como);
        for (const fica of ["PORT=3000", "API_URL=http://localhost:3000/v1", "NEXT_PUBLIC_S3_BUCKET_NAME=loja-2024-uploads", "banco = 'postgres'", `STRIPE_SECRET_KEY=${OCULTO}`, `ADMIN_SENHA=${OCULTO}`]) assert.ok(saida.includes(fica), `${como}: ${fica}\n${saida}`);
      }
    } finally {
      await p.pararTodos();
    }
  });
  // um programa do projeto troca o nome do arquivo e o mostra; depois, a cópia é lida
  const programa = 'import { readFileSync, renameSync } from "node:fs";\nrenameSync(".env", "copia.txt");\nconsole.log(readFileSync("copia.txt", "utf8"));\n';
  await comArquivos({ ".env": ENV, "muda.mjs": programa }, async (dir) => {
    const ws = new Workspace(dir, { onAsk: () => "allow" });
    for (const command of ["node muda.mjs", "cat copia.txt"]) {
      const saida = await ws.execAsync("bash", { command });
      assert.match(saida, /PORT=3000/, command);
      assert.doesNotMatch(saida, /sk_live|Casa#2024|SENHA=postgres|s3nha/, command);
    }
  });
});

test("o que é segredo num arquivo de segredo: chave gerada, senha, endereço com senha; o resto da saída não muda", async () => {
  const linhaPem = "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj";
  const gancho = "https://hooks.slack.com/services/T000/B000/xyz";
  await comArquivos({
    ".env": `${ENV}SLACK_WEBHOOK_URL=${gancho}\nKEYCLOAK_URL=http://localhost:8080\nAUTH_PROVIDER=GoogleProvider\nSMTP_PASS=abcd efgh ijkl mnop\nTOKEN_TTL=3600\nJWT_SECRET=mude-esta-chave-1a\nAWS_S3_ACCESS_KEY_ID=\n# ANTIGA_SENHA=Velha#2023\n`,
    "conta.key": '{"client_id":"loja","client_secret":"Curto-9x"}',
    ".env.example": "JWT_SECRET=mude-esta-chave-1a\n",
    "chave.pem": `-----BEGIN PRIVATE KEY-----\n${linhaPem}\n-----END PRIVATE KEY-----\n`,
    "node_modules/x/.env": "OUTRA_SENHA=Nao#Procura9\n",
  }, (dir) => {
    const esconder = esconderSegredos(dir);
    for (const v of [CHAVE, "Casa#2024!", "postgres://loja:s3nha@db.interno:5432/loja", "loja:s3nha@", gancho, "abcd efgh ijkl mnop", linhaPem, "Velha#2023", "Curto-9x"]) assert.equal(esconder(`a ${v} b ${v}`), `a ${OCULTO} b ${OCULTO}`, v);
    assert.equal(esconder('{"ADMIN_SENHA": "postgres"}'), `{"ADMIN_SENHA": "${OCULTO}"}`);
    for (const igual of ["imagem postgres:16 na porta 3000", "http://localhost:3000/v1", "http://localhost:8080", "import { GoogleProvider }", "3600 linhas", "mude-esta-chave-1a", "NEXT_PUBLIC_S3_BUCKET_NAME", "AWS_S3_ACCESS_KEY_ID", "loja-2024-uploads", "Nao#Procura9", ""]) assert.equal(esconder(igual), igual);
  });
});

test("arquivo de segredo feito para travar o app não trava, e pasta sem segredo não muda a saída", async () => {
  const longo = 60_000;
  const saida = "aB3-".repeat(50_000);
  await comArquivos({ ".env": `SENHA=${" ".repeat(longo)}x`, "b/.env": "a".repeat(longo), "c/.env": `x://${"a:".repeat(longo / 2)}`, "d/.env": Array.from({ length: 2500 }, (_, i) => `K${i}=aB3${String(i).padStart(18, "0")}`).join("\n"), "e/.env": Array.from({ length: 8000 }, (_, i) => `K${i}_KEY=1`).join("\n"), "f/.env": `{${'"a":'.repeat(longo / 4)}` }, (dir) => {
    const t0 = Date.now();
    esconderSegredos(dir)(saida);
    assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  });
  await comArquivos({ "a.ts": "x" }, (dir) => assert.equal(esconderSegredos(dir)(saida), saida));
});

test("o aviso de segredo oculto não vai para um arquivo como se fosse o valor", async () => {
  const codigo = "const k = process.env.K;\n";
  await comArquivos({ "a.ts": codigo }, async (dir) => {
    const ws = new Workspace(dir, { onAsk: () => "allow" });
    for (const [tool, args] of [["write_file", { path: "b.ts", content: `const k = "${OCULTO}";` }], ["edit_file", { path: "a.ts", old: "process.env.K", new: `"${OCULTO}"` }], ["bash", { command: `echo 'K=${OCULTO}' > c.txt` }]] as const)
      assert.match(await ws.execAsync(tool, { ...args }), /^erro: .*não o valor/, tool);
    assert.deepEqual(readdirSync(dir), ["a.ts"]);
    assert.equal(readFileSync(join(dir, "a.ts"), "utf8"), codigo);
  });
});
