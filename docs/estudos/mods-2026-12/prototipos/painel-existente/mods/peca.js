import { painel } from "/kit/armes.js";
painel("resumo", ({ original }) => ({ ...original, f: [...original.f, { t: "iframe", p: {}, f: [] }] }));
