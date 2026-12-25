/** Textos de quem planeja e das áreas do Extra (T3.8). Sem modelo. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { conferirEspecialista } from "./textos-comum.js";

const PLANEJAM = ["ux", "designer", "produto"];
const CONSTROEM = ["design-system", "motion", "3d", "hardware", "firmware", "infra"];

for (const id of PLANEJAM) {
  test(`${id}: texto completo, grava só plano, artefatos e referências`, () => {
    const e = conferirEspecialista(id);
    assert.deepEqual([e.grupo, e.aPartirDe], ["planejar", "extra"]);
    assert.ok(e.escrita.length > 0);
    for (const area of e.escrita) assert.match(area, /^(plano|artefatos|referencias)\//, `${id}: ${area}`);
  });
}

for (const id of CONSTROEM) {
  test(`${id}: texto completo, a partir do Extra`, () => {
    const e = conferirEspecialista(id);
    assert.deepEqual([e.grupo, e.aPartirDe], ["construir", "extra"]);
    assert.ok(e.ferramentas.includes("write_file") && e.escrita.length > 0);
  });
}

test("só hardware e firmware dependem do tipo de projeto", () => {
  for (const id of ["hardware", "firmware"]) assert.deepEqual(conferirEspecialista(id).tipos, ["hardware"], id);
  for (const id of [...PLANEJAM, "design-system", "motion", "3d", "infra"]) assert.equal(conferirEspecialista(id).tipos, undefined, id);
});
