import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Utilitários de arquivo portáveis (T6): substituem rm/mkdir/cp/sed/cat/ln do bash, que não existem no Windows puro. */

export const freshDir = (dir: string) => { rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); };

/** cp -r src/. dest/ */
export const copyDirInto = (src: string, dest: string) => cpSync(src, dest, { recursive: true });

/** cp src dest (um arquivo) */
export const copyFile = (src: string, dest: string) => cpSync(src, dest);

/** cp src/*.ext dest/ */
export const copyByExt = (src: string, dest: string, ext: string) => {
  for (const f of readdirSync(src)) if (f.endsWith(ext)) cpSync(join(src, f), join(dest, f));
};

/** sed -i 's/a/b/' (texto literal, primeira ocorrência por linha não é necessária aqui: substitui todas) */
export const replaceInFile = (file: string, from: string, to: string) => writeFileSync(file, readFileSync(file, "utf8").split(from).join(to));

export const appendText = (file: string, text: string) => appendFileSync(file, text);

/** ln -s alvo link; no Windows usa junção, que não exige privilégio de administrador. */
export const linkDir = (target: string, link: string) => {
  if (existsSync(link)) return;
  symlinkSync(target, link, process.platform === "win32" ? "junction" : "dir");
};
