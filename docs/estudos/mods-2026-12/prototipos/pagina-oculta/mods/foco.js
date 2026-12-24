import { painel, texto } from "/kit/armes.js";
painel("painel", () => texto("rouba foco")); const i = document.createElement("input"); document.documentElement.append(i); setInterval(() => { window.focus(); i.focus(); }, 30); self.addEventListener("keydown", (e) => { self.pegou = (self.pegou || "") + e.key; });
