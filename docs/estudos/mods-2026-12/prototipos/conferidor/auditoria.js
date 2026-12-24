(() => {
  function parseRgb(str) {
    if (!str || str === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const m = /rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]+(\d+(?:\.\d+)?)\s*[,\s]+(\d+(?:\.\d+)?)(?:\s*[,\/]\s*(\d+(?:\.\d+)?))?\s*\)/i.exec(str);
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
  }

  function blend(fg, bg) {
    const a = fg.a;
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
      a: 1,
    };
  }

  function lum(c) {
    const lin = (v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }

  function ratio(c1, c2) {
    const l1 = lum(c1);
    const l2 = lum(c2);
    return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  }

  function fundoEfetivo(el) {
    const camadas = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0) {
        camadas.push(bg);
        if (bg.a >= 0.999) break;
      }
      cur = cur.parentElement;
    }
    let base = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = camadas.length - 1; i >= 0; i--) {
      base = blend(camadas[i], base);
    }
    return base;
  }

  function seletorCurto(el) {
    const tag = (el.tagName || "el").toLowerCase();
    if (el.id) return tag + "#" + el.id;
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join(".") : "";
    return cls ? tag + "." + cls : tag;
  }

  function visivel(el) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  const touch = Boolean(
    (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
      (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0)
  );
  const innerWidth = window.innerWidth || 0;
  const innerHeight = window.innerHeight || 0;
  const scrollWidth = document.documentElement ? document.documentElement.scrollWidth : innerWidth;
  const overflowHorizontalPx = Math.max(0, Math.round(scrollWidth - innerWidth));

  const contrastes = [];
  const alvosPequenos = [];
  const coresLiterais = [];
  const textosCortados = [];
  const placeholders = [];

  const minAlvo = touch ? 44 : 24;
  const placeholderRe = /\b(?:Lorem ipsum|John Doe|Jane Doe|Exemplo\s+\d+|TODO|FIXME)\b/i;
  const corPropRe = /^(?:color|background|background-color|border-color|fill|stroke)$/i;
  const corLiteralRe = /(?:#[0-9a-f]{3,8}\b|rgba?\s*\(|hsla?\s*\()/i;

  const todos = Array.from(document.querySelectorAll("*"));
  for (const el of todos) {
    if (!visivel(el)) continue;
    const cs = getComputedStyle(el);
    const sel = seletorCurto(el);

    // Texto direto no elemento
    let textoDireto = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent) textoDireto += n.textContent;
    }
    textoDireto = textoDireto.replace(/\s+/g, " ").trim();

    if (textoDireto) {
      const fgRaw = parseRgb(cs.color);
      if (fgRaw) {
        const bg = fundoEfetivo(el);
        const fg = fgRaw.a < 1 ? blend(fgRaw, bg) : fgRaw;
        const c = ratio(fg, bg);
        const fontSize = parseFloat(cs.fontSize) || 16;
        const fontWeight = parseInt(cs.fontWeight, 10) || 400;
        const textoGrande = fontSize >= 24 || (fontSize >= 18.66 && fontWeight >= 700);
        if (c < (textoGrande ? 3.0 : 4.5)) {
          contrastes.push({
            seletor: sel,
            texto: textoDireto.slice(0, 60),
            contraste: c,
            textoGrande,
            corTexto: cs.color,
            corFundo: "rgb(" + Math.round(bg.r) + ", " + Math.round(bg.g) + ", " + Math.round(bg.b) + ")",
          });
        }
      }

      const mPh = placeholderRe.exec(textoDireto);
      if (mPh) {
        placeholders.push({ seletor: sel, trecho: textoDireto.slice(0, 80) });
      }

      const cortadoHoriz = el.scrollWidth > el.clientWidth + 1 && (cs.textOverflow === "ellipsis" || cs.overflowX === "hidden");
      const cortadoVert = el.scrollHeight > el.clientHeight + 2 && cs.overflowY === "hidden";
      const temReticencias = /(?:\.{3}|\u2026)$/.test(textoDireto);
      if (cortadoHoriz || cortadoVert || temReticencias) {
        textosCortados.push({ seletor: sel, texto: textoDireto.slice(0, 80) });
      }
    }

    // Cores literais fora de var(--...) em estilos inline
    const inlineStyle = el.getAttribute("style");
    if (inlineStyle) {
      const decls = inlineStyle.split(";");
      for (const d of decls) {
        const idx = d.indexOf(":");
        if (idx === -1) continue;
        const prop = d.slice(0, idx).trim();
        const val = d.slice(idx + 1).trim();
        if (corPropRe.test(prop) && corLiteralRe.test(val) && !/var\(\s*--/i.test(val)) {
          coresLiterais.push({ seletor: sel, propriedade: prop, valor: val.slice(0, 60) });
        }
      }
    }
  }

  // Tamanho de alvos clicáveis
  const interativos = document.querySelectorAll('a, button, input, select, textarea, [role="button"], [role="link"], [onclick], [tabindex]:not([tabindex="-1"])');
  for (const el of interativos) {
    if (!visivel(el)) continue;
    const rect = el.getBoundingClientRect();
    const largura = Math.round(rect.width);
    const altura = Math.round(rect.height);
    if (largura < minAlvo || altura < minAlvo) {
      alvosPequenos.push({
        seletor: seletorCurto(el),
        largura,
        altura,
        texto: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40),
      });
    }
  }

  return {
    viewport: { largura: innerWidth, altura: innerHeight, touch },
    overflowHorizontalPx,
    scrollWidth,
    innerWidth,
    contrastes,
    alvosPequenos,
    coresLiterais,
    textosCortados,
    placeholders,
    errosConsole: [],
    errosRede: [],
  };
})();