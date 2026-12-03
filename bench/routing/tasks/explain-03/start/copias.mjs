const original = {
  nome: "Ana",
  criado: new Date("2024-01-02T03:04:05Z"),
  tags: ["a", "b"],
  extra: undefined,
  cfg: { tema: "dark" },
};

const a = { ...original };
const b = JSON.parse(JSON.stringify(original));
const c = structuredClone(original);

original.tags.push("c");
original.cfg.tema = "light";

console.log(a.tags, b.tags, c.tags);
console.log(a.cfg.tema, b.cfg.tema, c.cfg.tema);
console.log(typeof b.criado, c.criado instanceof Date, "extra" in b, "extra" in c);
