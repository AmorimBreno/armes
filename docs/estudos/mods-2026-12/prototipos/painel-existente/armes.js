const paineis = new Map(), estados = new Map(); let porta, dados = {}, original = null, guardados = {}, acoes = [], aberto = null, relogios = [];
const limpar = (p) => { const r = {}; for (const [n, v] of Object.entries(p || {})) if (n !== "chave" && v !== undefined && v !== null) r[n] = typeof v === "function" ? { acao: acoes.push(v) - 1 } : v; return r; };
const no = (t, p, f) => ({ t, k: p && p.chave !== undefined ? String(p.chave) : undefined, p: limpar(p), f: (f === undefined ? [] : [f]).flat(9).filter((x) => x !== null && x !== undefined && x !== false && x !== true).map((x) => (typeof x === "object" ? x : no("texto", { texto: String(x) }))) });
export const secao = (titulo, f, p) => no("secao", { ...p, titulo: titulo || undefined }, f);
export const coluna = (f, p) => no("coluna", p, f), linha = (f, p) => no("linha", p, f), cartao = (f, p) => no("cartao", p, f), separador = () => no("separador");
export const titulo = (texto, p) => no("titulo", { ...p, texto }), texto = (t, p) => no("texto", { ...p, texto: String(t) }), numero = (valor, p) => no("numero", { ...p, valor }), etiqueta = (t, p) => no("etiqueta", { ...p, texto: String(t) });
export const barra = (parte, p) => no("barra", { ...p, parte }), grafico = (itens, p) => no("grafico", { ...p, itens }), vazio = (t, p) => no("vazio", { ...p, texto: t });
export const botao = (t, aoClicar, p) => no("botao", { ...p, texto: t, aoClicar }), campo = (valor, aoMudar, p) => no("campo", { ...p, valor, aoMudar }), escolha = (opcoes, valor, aoMudar, p) => no("escolha", { ...p, opcoes, valor, aoMudar });
export const marcar = (t, marcado, aoMudar, p) => no("marcar", { ...p, texto: t, marcado, aoMudar }), lista = (itens, fn, p) => no("lista", p, itens.map(fn));
export const painel = (id, desenhar) => paineis.set(id, desenhar);
function desenhar(id) {
  acoes = []; relogios = []; const estado = estados.get(id) || {}; const mudar = (m) => { estados.set(id, { ...estados.get(id), ...m }); desenhar(id); };
  avisos = []; const arvore = paineis.get(id)({ original, dados, estado, mudar, acao: (nome, arg) => porta.postMessage({ acao: nome, arg }), guardado: (k, padrao) => (k in guardados ? guardados[k] : padrao), guardar: (k, v) => { guardados[k] = v; porta.postMessage({ guardar: k, valor: v }); desenhar(id); }, aCada: (ms, fn) => relogios.push([ms, fn]) });
  porta.postMessage({ arvore: original && arvore && arvore.t ? arvore : no("coluna", {}, arvore), avisos, aCada: relogios.map((r) => r[0]) });
}
const tentar = (fn) => { try { fn(); } catch (e) { porta.postMessage({ erro: String((e && e.stack) || e).split("\n").slice(0, 3).join(" | ") }); } };
addEventListener("error", (e) => porta ? porta.postMessage({ erro: e.message + " (linha " + e.lineno + ")" }) : (self.erroCedo = e.message + " (linha " + e.lineno + ")"));
addEventListener("message", (e) => { if (!e.ports[0] || porta) return; porta = e.ports[0]; if (self.erroCedo) porta.postMessage({ erro: self.erroCedo }); porta.onmessage = ({ data: m }) => { if (m.guardados) guardados = m.guardados; if (m.dados) dados = m.dados; if (m.original) original = m.original; if (m.dados && !m.abrir && aberto) tentar(() => desenhar(aberto)); if (m.abrir) { aberto = paineis.has(m.abrir) ? m.abrir : [...paineis.keys()][0]; if (!aberto) return porta.postMessage({ erro: "o mod não registrou nenhum painel (chame painel(id, função))" }); tentar(() => desenhar(aberto)); } if (m.clique !== undefined) tentar(() => acoes[m.clique] && acoes[m.clique](m.valor)); if (m.tique !== undefined) tentar(() => relogios[m.tique] && relogios[m.tique][1]()); }; porta.postMessage({ pronto: 1 }); });

let avisos = [];
const anda = (n, k, fn) => { let achou = false; const v = (x) => ({ ...x, f: (x.f || []).flatMap((c) => (c.k === k ? ((achou = true), fn(c)) : [v(c)])) }); const r = v(n); if (!achou) avisos.push('o painel do app não tem mais o bloco "' + k + '"'); return r; };
export const trocar = (arv, chave, novo) => anda(arv, chave, () => [{ ...novo, k: chave }]);
export const esconder = (arv, chave) => anda(arv, chave, () => []);
export const depois = (arv, chave, novo) => anda(arv, chave, (c) => [c, novo]);
export const mover = (arv, chave, lugar) => { let p; const sem = anda(arv, chave, (c) => ((p = c), [])); if (!p) return arv; return { ...sem, f: lugar === "inicio" ? [p, ...sem.f] : [...sem.f, p] }; };
