import assert from "node:assert/strict";
import { existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { abrirOuRecuperarBanco, conferirBanco, lerWal, visaoVirtualizada } from "../src/core/banco.js";

const tmp = () => mkdtempSync(join(tmpdir(), "armes-banco-"));
const SEM_PACOTES = {} as NodeJS.ProcessEnv; // fora do %APPDATA%: a checagem de virtualização não toca no disco

/** Refaz os checksums de um WAL (depois de mexer nos dados de um quadro), como o SQLite os calcula. */
function reassinar(wal: Buffer): Buffer {
  const be = wal.readUInt32BE(0) === 0x377f0683;
  const ps = wal.readUInt32BE(8);
  const soma = (buf: Buffer, [s0, s1]: [number, number]): [number, number] => {
    for (let i = 0; i < buf.length; i += 8) {
      s0 = (s0 + (be ? buf.readUInt32BE(i) : buf.readUInt32LE(i)) + s1) >>> 0;
      s1 = (s1 + (be ? buf.readUInt32BE(i + 4) : buf.readUInt32LE(i + 4)) + s0) >>> 0;
    }
    return [s0, s1];
  };
  let s = soma(wal.subarray(0, 24), [0, 0]);
  for (let off = 32; off + 24 + ps <= wal.length; off += 24 + ps) {
    s = soma(wal.subarray(off, off + 8), s);
    s = soma(wal.subarray(off + 24, off + 24 + ps), s);
    wal.writeUInt32BE(s[0], off + 16);
    wal.writeUInt32BE(s[1], off + 20);
  }
  return wal;
}

/**
 * Banco com 'um' gravado no arquivo principal e duas transações só no WAL ('dois', depois 'tres'). `estragar` = quais
 * transações do WAL recebem uma página com tipo inválido (1 e/ou 2). Devolve os bytes do principal e do WAL como ficaram.
 */
function bancoComWal(dir: string, estragar: number[]) {
  const db = join(dir, "armes.db");
  const c = new DatabaseSync(db);
  c.exec("PRAGMA journal_mode = WAL; PRAGMA wal_autocheckpoint = 0; CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t (v) VALUES ('um');");
  c.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  c.exec("INSERT INTO t (v) VALUES ('dois')");
  c.exec("INSERT INTO t (v) VALUES ('tres')");
  const principal = readFileSync(db);
  const wal = Buffer.from(readFileSync(db + "-wal"));
  c.close(); // o close faz checkpoint e apaga o WAL: o estado de antes é regravado abaixo
  const ps = wal.readUInt32BE(8);
  let commits = 0;
  for (let off = 32; off + 24 + ps <= wal.length; off += 24 + ps) {
    if (estragar.includes(commits + 1) && wal.readUInt32BE(off) !== 1) wal[off + 24] = 0xff; // tipo de página b-tree inválido
    if (wal.readUInt32BE(off + 4)) commits++;
  }
  reassinar(wal);
  writeFileSync(db, principal);
  writeFileSync(db + "-wal", wal);
  return { db, principal, wal };
}

const valores = (db: string) => {
  const c = new DatabaseSync(db, { readOnly: true });
  try {
    return (c.prepare("SELECT v FROM t ORDER BY id").all() as { v: string }[]).map((r) => r.v);
  } finally {
    c.close();
  }
};

test("banco: WAL com a última transação estragada é recuperado até a anterior, e os originais ficam intactos", () => {
  const dir = tmp();
  const { db, principal, wal } = bancoComWal(dir, [2]);
  assert.equal(lerWal(wal)?.quadros.filter((q) => q.commit).length, 2);
  assert.notEqual(conferirBanco(db), "ok", "com o WAL junto o banco está ilegível");

  const msg = abrirOuRecuperarBanco(db, 123, SEM_PACOTES, "linux");
  assert.match(msg ?? "", /recuperado/);
  assert.match(msg ?? "", /1 de 2 transações do WAL/);
  assert.equal(conferirBanco(db, true), "ok");
  assert.deepEqual(valores(db), ["um", "dois"]);
  // a conferência não fez checkpoint: o principal e o WAL guardados são exatamente os de antes
  assert.deepEqual(readFileSync(`${db}.corrompido-123`), principal);
  assert.deepEqual(readFileSync(`${db}.corrompido-123-wal`), wal);
  assert.ok(!existsSync(`${db}.recuperando`));
  assert.equal(abrirOuRecuperarBanco(db, 124, SEM_PACOTES, "linux"), undefined, "o banco recuperado abre sem aviso");
});

test("banco: WAL todo estragado volta ao último estado do arquivo principal", () => {
  const dir = tmp();
  const { db } = bancoComWal(dir, [1, 2]);
  const msg = abrirOuRecuperarBanco(db, 7, SEM_PACOTES, "linux");
  assert.match(msg ?? "", /0 de 2 transações/);
  assert.deepEqual(valores(db), ["um"]);
  assert.ok(existsSync(`${db}.corrompido-7-wal`));
});

test("banco: arquivo que não é SQLite vai para .corrompido e um banco novo nasce", () => {
  const dir = tmp();
  const db = join(dir, "armes.db");
  writeFileSync(db, "isto não é um banco sqlite ".repeat(200));
  const msg = abrirOuRecuperarBanco(db, 9, SEM_PACOTES, "linux");
  assert.match(msg ?? "", /não deu para recuperar/);
  assert.ok(!existsSync(db), "o banco novo nasce quando o Store abre");
  assert.ok(existsSync(`${db}.corrompido-9`));
});

test("banco: processo vendo o %APPDATA% pela cópia privada de um app empacotado recusa o banco sem tocar nele", () => {
  const dir = tmp();
  const env = { APPDATA: join(dir, "Roaming"), LOCALAPPDATA: join(dir, "Local") } as NodeJS.ProcessEnv;
  const real = join(dir, "Roaming", "Armes", "armes.db");
  mkdirSync(join(dir, "Roaming", "Armes"), { recursive: true });
  const c = new DatabaseSync(real);
  c.exec("CREATE TABLE t (v TEXT)");
  c.close();
  const priv = join(dir, "Local", "Packages", "Claude_abc", "LocalCache", "Roaming", "Armes");
  mkdirSync(priv, { recursive: true });
  // cópia privada separada: é o processo de fora do pacote (o app de verdade) -> segue normal
  writeFileSync(join(priv, "armes.db"), readFileSync(real));
  assert.equal(visaoVirtualizada(real, env, "win32"), undefined);
  assert.deepEqual(readdirSync(join(dir, "Roaming", "Armes")), ["armes.db"], "a sonda é apagada");

  // o arquivo aberto É a cópia privada (como a mescla do Windows faz para quem está dentro do pacote) -> recusa
  const real2 = join(dir, "Roaming", "Armes", "outro.db");
  writeFileSync(real2, readFileSync(real));
  linkSync(real2, join(priv, "outro.db"));
  const v = visaoVirtualizada(real2, env, "win32");
  assert.equal(v?.por, "copia-privada");
  assert.match(v?.pacote ?? "", /Claude_abc$/);
  const antes = readFileSync(real2);
  assert.throws(() => abrirOuRecuperarBanco(real2, 1, env, "win32"), /virtualização do pacote Claude_abc/);
  assert.deepEqual(readFileSync(real2), antes);
  assert.ok(!existsSync(`${real2}.corrompido-1`));

  // fora do Windows ou fora do %APPDATA%: nada a checar
  assert.equal(visaoVirtualizada(real2, env, "linux"), undefined);
  assert.equal(visaoVirtualizada(join(dir, "fora.db"), env, "win32"), undefined);
});
