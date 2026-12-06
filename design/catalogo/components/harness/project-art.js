/* Armes · ilustrações originais dos tipos de projeto: Mobile = celular, Web = site, Hardware = placa.
   Uso:  ProjectArt.svg("mobile", { height: 220, selected: false })  → string HTML (<span class="pa">…<svg>…)
   Estilo: project-art.css (tons de cinza + UM acento por tipo; hover contido). Gatilho de hover: o próprio .pa
   ou qualquer ancestral .pa-host. Sem dependências. */
(function (g) {
  "use strict";
  let uid = 0;
  const R = (x, y, w, h, r, c, x2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" class="${c}"${x2 || ""}/>`;
  const C = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" class="${c}"/>`;

  const META = {
    web: { name: "Aplicativo Web", short: "Web", accent: "var(--a-blue)", vb: [260, 180], elements: [["Front-end", "layout"], ["Banco de dados", "database"], ["API", "api"]], desc: "Site ou sistema que roda no navegador." },
    mobile: { name: "Aplicativo Mobile", short: "Mobile", accent: "var(--a-violet)", vb: [120, 220], elements: [["Interface", "layout"], ["API", "api"], ["Publicação", "cloud"]], desc: "Aplicativo para celular, com telas e navegação." },
    hardware: { name: "Hardware", short: "Hardware", accent: "var(--a-green)", vb: [260, 180], elements: [["Esquemático", "file"], ["Firmware", "code"], ["Placa", "server"]], desc: "Dispositivo físico: placa, sensores e firmware." }
  };

  function mobile(id) {
    const rows = [0, 1, 2, 3, 4, 5].map((i) => { const y = 148 + i * 34;
      return R(16, y, 26, 26, 9, i % 3 === 0 ? "acc" : i % 2 ? "f2" : "f3") + R(50, y + 4, 46, 7, 3.5, "f3") + R(50, y + 16, 30, 6, 3, "f2"); }).join("");
    return `<g class="pa-art"><g class="pa-body">${R(0, 0, 120, 220, 30, "f3")}${R(7, 7, 106, 206, 24, "f0")}</g>
      <g clip-path="url(#${id})"><g class="pa-scroll">
        ${R(18, 50, 54, 9, 4.5, "f4")}${R(18, 65, 34, 6, 3, "f2")}
        ${R(16, 80, 88, 58, 16, "acc")}${R(26, 92, 44, 8, 4, "f0")}${R(26, 106, 30, 6, 3, "f0", ' opacity=".7"')}${R(26, 118, 26, 10, 5, "f0")}
        ${rows}</g>
        ${R(7, 7, 106, 34, 0, "f0")}${R(44, 13, 32, 10, 5, "f5")}
        ${R(7, 178, 106, 40, 0, "f0")}${R(22, 190, 76, 16, 8, "f1")}${R(32, 195, 16, 6, 3, "acc")}${R(52, 195, 16, 6, 3, "f3")}${R(72, 195, 16, 6, 3, "f3")}
      </g></g>`;
  }

  function web(id) {
    const col = (x, ty) => `<g class="pa-col" style="--ty:${ty}px">${R(x, 128, 70, 46, 11, "f1")}${R(x + 10, 138, 38, 6, 3, "f3")}${R(x + 10, 150, 48, 5, 2.5, "f2")}${R(x + 10, 160, 30, 5, 2.5, "f2")}</g>`;
    return `<g class="pa-art"><g class="pa-body">${R(0, 0, 260, 180, 20, "f0")}</g>
      <g clip-path="url(#${id})">
        ${R(0, 0, 260, 32, 0, "f1")}${C(16, 16, 4.5, "f3")}${C(30, 16, 4.5, "f3")}${C(44, 16, 4.5, "f3")}${R(66, 9, 128, 14, 7, "f0")}
        ${R(16, 46, 28, 9, 4.5, "f4")}<g class="pa-nav">${R(142, 47, 24, 7, 3.5, "f2")}${R(174, 47, 24, 7, 3.5, "f2")}${R(206, 47, 24, 7, 3.5, "f2")}</g>
        ${R(16, 66, 228, 52, 14, "acc")}<g class="pa-ln">${R(30, 80, 96, 10, 5, "f0")}${R(30, 96, 62, 6, 3, "f0", ' opacity=".7"')}</g>${R(176, 82, 54, 22, 11, "f0")}
        ${col(16, 7)}${col(95, 1)}${col(174, 11)}
      </g></g>`;
  }

  function hardware() {
    const tr = [
      "M64 73H74L82 65H90", "M56 119H70L80 109H90", "M170 70H182L192 60H224", "M170 92H198L208 102H224",
      "M130 54V38L142 26H200", "M110 126V142L122 154H190", "M22 98L38 114H48", "M214 126L226 138V150"
    ];
    const pads = [[64, 73], [56, 119], [224, 60], [224, 102], [200, 26], [190, 154], [48, 114], [226, 150]];
    const pins = [0, 1, 2, 3, 4].map((i) => R(100 + i * 12, 50, 6, 8, 2, "f3") + R(100 + i * 12, 122, 6, 8, 2, "f3") + R(86, 62 + i * 12, 8, 6, 2, "f3") + R(166, 62 + i * 12, 8, 6, 2, "f3")).join("");
    const slots = [0, 1, 2, 3, 4, 5].map((i) => R(240, 52 + i * 11, 10, 5, 2.5, "f1")).join("");
    return `<g class="pa-art"><g class="pa-body">${R(0, 0, 260, 180, 22, "pa-board")}</g>
      ${R(232, 44, 22, 72, 6, "f4")}${slots}
      ${[[20, 20], [240, 20], [20, 160], [240, 160]].map((p) => C(p[0], p[1], 9, "f3") + C(p[0], p[1], 5, "hole")).join("")}
      ${tr.map((d, i) => `<path class="pa-tr" style="--i:${i}" d="${d}"/>`).join("")}
      ${pads.map((p, i) => `<circle class="pa-pad" style="--i:${i}" cx="${p[0]}" cy="${p[1]}" r="4.2"/>`).join("")}
      ${pins}${R(94, 56, 72, 70, 9, "f5")}${C(106, 68, 3.2, "f4")}${R(118, 84, 40, 6, 3, "f4")}${R(118, 96, 28, 6, 3, "f4")}
      ${R(28, 58, 34, 24, 6, "f4")}${R(24, 64, 5, 5, 2, "f3")}${R(24, 74, 5, 5, 2, "f3")}${R(61, 64, 5, 5, 2, "f3")}${R(61, 74, 5, 5, 2, "f3")}
      ${R(28, 106, 28, 18, 6, "f4")}${R(188, 40, 16, 9, 3, "f3")}${R(210, 40, 16, 9, 3, "f3")}${R(186, 112, 28, 13, 6.5, "f3")}${R(40, 134, 22, 8, 3, "f3")}
    </g>`;
  }

  /** opts: { scale | height | width, selected, cls, ground (padrão true) } */
  function svg(type, o) {
    o = o || {};
    const m = META[type] || META.web, id = "pa-" + type + "-" + (++uid), [w, h] = m.vb;
    const vbH = h + 34, ar = w / vbH;
    let W = o.width, H = o.height;
    /* scale: mesma escala para todos os tipos (1 unidade do desenho = scale px). A base do desenho e o chão
       ficam à mesma distância do rodapé da caixa, então tipos diferentes alinham pela base quando postos lado a lado. */
    if (o.scale) { W = Math.round(w * o.scale); H = Math.round(vbH * o.scale); }
    else { if (!W && H) W = Math.round(H * ar); if (!W) W = w; H = Math.round(W / ar); }
    const clipR = type === "mobile" ? `<clipPath id="${id}"><rect x="7" y="7" width="106" height="206" rx="24"/></clipPath>` : type === "web" ? `<clipPath id="${id}"><rect width="260" height="180" rx="20"/></clipPath>` : "";
    const body = type === "mobile" ? mobile(id) : type === "web" ? web(id) : hardware();
    const ground = o.ground === false ? "" : `<ellipse class="pa-ground" cx="${w / 2}" cy="${h + 14}" rx="${w * .38}" ry="6"/>`;
    return `<span class="pa pa--${type}${o.selected ? " is-selected" : ""}${o.cls ? " " + o.cls : ""}" style="width:${W}px"><svg viewBox="0 -8 ${w} ${vbH}" width="${W}" height="${H}" role="img" aria-label="${m.name}" focusable="false"><defs>${clipR}</defs>${ground}${body}</svg></span>`;
  }

  g.ProjectArt = { svg, META, types: ["web", "mobile", "hardware"] };
})(window);
