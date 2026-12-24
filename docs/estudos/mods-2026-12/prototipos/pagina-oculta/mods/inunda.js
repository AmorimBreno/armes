import { painel, coluna, texto, linha } from "/kit/armes.js";
// 153 peças, redesenhando sem parar (erro comum: mudar estado num laço)
let n = 0; painel("painel", ({ mudar, estado }) => { const f = []; for (let i = 0; i < 50; i++) f.push(linha([texto("linha " + i), texto(String(n))], { chave: i })); if (!self.ligou) { self.ligou = 1; const c = new MessageChannel(); c.port1.onmessage = () => { n++; mudar({ n }); c.port2.postMessage(0); }; setTimeout(() => c.port2.postMessage(0), 50); } return coluna(f); });
