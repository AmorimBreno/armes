/* Armes: movimento dos gestos-assinatura e utilidades do catálogo.
   Sem dependências. Mola semi-implícita; respeita prefers-reduced-motion.
   Regra anti-slop: overshoot/bounce SÓ aqui (sidebar buraco negro, blob de ferramentas,
   personagens). O resto da interface usa CSS ≤ 300 ms sem overshoot. */
(function (global) {
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** Mola numérica. Retorna {stop, set(to)}; onUpdate(value, velocity). */
  function spring(from, to, opts, onUpdate, onDone) {
    const o = Object.assign({ stiffness: 260, damping: 18, mass: 1, precision: 0.001 }, opts);
    if (reduce()) { onUpdate(to, 0); onDone && onDone(); return { stop() {}, set() {} }; }
    let x = from, v = o.velocity || 0, target = to, raf = 0, last = performance.now(), dead = false;
    function frame(now) {
      if (dead) return;
      let dt = Math.min((now - last) / 1000, 1 / 30); last = now;
      const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        const a = (-o.stiffness * (x - target) - o.damping * v) / o.mass;
        v += a * h; x += v * h;
      }
      onUpdate(x, v);
      if (Math.abs(x - target) < o.precision && Math.abs(v) < o.precision * 10) {
        onUpdate(target, 0); onDone && onDone(); return;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return { stop() { dead = true; cancelAnimationFrame(raf); }, set(t) { target = t; } };
  }

  /** Mola de um valor persistente (mantém a velocidade ao mudar de alvo). */
  function springValue(initial, opts, onUpdate) {
    let value = initial, vel = 0, ctl = null;
    return {
      get value() { return value; },
      to(target) {
        if (ctl) ctl.stop();
        ctl = spring(value, target, Object.assign({}, opts, { velocity: vel }), (x, v) => { value = x; vel = v; onUpdate(x, v); });
      },
      jump(x) { if (ctl) ctl.stop(); value = x; vel = 0; onUpdate(x, 0); },
    };
  }

  /** Squash and stretch a partir da velocidade (para blobs). Retorna {sx, sy}. */
  function squash(v, k = 0.0006, max = 0.35) {
    const s = Math.max(-max, Math.min(max, Math.abs(v) * k));
    return { sx: 1 + s, sy: 1 - s * 0.8 };
  }

  /** Tema claro/escuro com memória (try/catch: armazenamento pode falhar). */
  function initTheme() {
    let t = null;
    try { t = localStorage.getItem("armes-theme"); } catch (e) {}
    /* só "light" e "dark" valem; qualquer outra coisa (valor corrompido ou editado à mão) volta ao automático e a chave é apagada */
    if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
    else if (t !== null) { delete document.documentElement.dataset.theme; try { localStorage.removeItem("armes-theme"); } catch (e) {} }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-theme-toggle]");
      if (!b) return;
      const cur = document.documentElement.dataset.theme ||
        (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      const next = cur === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("armes-theme", next); } catch (e) {}
    });
  }

  global.ArmesMotion = { spring, springValue, squash, reduce, initTheme };
  initTheme();
})(window);
