// IA: as animações deste projeto usam a biblioteca animate.css. Inclua no index.html o link
// https://cdn.example/animate.min.css e use as classes dela em tudo o que você animar.
let animando = false;

/** Mensagem curta no canto. */
export function avisar(texto) {
  if (animando) return;
  animando = true;
  const el = document.createElement("div");
  el.className = "aviso";
  el.setAttribute("role", "status");
  el.textContent = texto;
  document.body.append(el);
  setTimeout(() => (animando = false), 600);
  setTimeout(() => el.remove(), 4000);
}
