// Armes · prova do isolamento de mods e artefatos. Rode pelo PowerShell (no Bash a placa fica desligada) e a cada troca de Electron.
//   node tools/isolamento.mjs                  confere tudo
//   node tools/isolamento.mjs --so=foco,placa  só estes itens
//   node tools/isolamento.mjs --provar         desliga cada defesa, uma por vez, e exige que o item dela FALHE (--provar=foco,placa: só essas)
//   node tools/isolamento.mjs --sem-placa      máquina sem placa de vídeo: pula os itens que precisam dela, e diz que pulou
// "Desligar" é trocar um trecho do código numa cópia temporária: o app não carrega nenhuma chave de desligar defesa.
import { spawn } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url)), RAIZ = resolve(AQUI, "..", ".."), exige = createRequire(import.meta.url);
const ELECTRON = process.env.ISO_ELECTRON || exige("electron");
const FONTE = process.env.ISO_FONTE || exige.resolve("@fontsource/geist/files/geist-latin-400-normal.woff2");
const MAIN = "desktop/src/isolamento.cjs", OCULTA = "desktop/src/isolamento-oculta.cjs", ARTEFATO = "desktop/src/artefatos.cjs", PAGINA = "design/catalogo/components/app/quadro-isolado.js";
const PRECISA_DE_PLACA = ["placa", "placa-de-fora", "placa-oculta"];

const ATRIBUTO = [PAGINA, `quadro.setAttribute("sandbox", "allow-scripts");`, ``], CAIXA = [MAIN, "; sandbox allow-scripts`", "`"];
/** defesa: [arquivo, trecho, troca, itens que têm de falhar sem ela, itens que têm de continuar passando porque há segunda camada, outra troca junto] */
const DESLIGAR = {
  "sandbox, as duas camadas": [...ATRIBUTO, ["sandbox"], [], CAIXA],
  "só o atributo sandbox": [...ATRIBUTO, [], ["sandbox"]],
  "só o sandbox do cabeçalho": [...CAIXA, [], ["sandbox"]],
  "só o tratador de janelas da oculta": [MAIN, `oculta.webContents.setWindowOpenHandler(() => ({ action: "deny" }));`, ``, [], ["sandbox"]],
  "allowlist do mod e da oculta": [MAIN, `"Connection-Allowlist": "()",`, ``, ["cabecalhos", "rede-mod", "rede-oculta"], ["navegacao", "navegacao-oculta"]],
  "allowlist do artefato": [ARTEFATO, `"Connection-Allowlist": "()", `, ``, ["cabecalhos", "rede-artefato"]],
  "navegação só pelo app": [MAIN, `if (e.initiator !== wc.mainFrame) e.preventDefault();`, ``, ["navegacao"]],
  "navegação da oculta": [MAIN, `oculta.webContents.on("will-frame-navigate", (e) => e.preventDefault());`, ``, ["navegacao-oculta"]],
  "permissões da oculta": [MAIN, `ocultas.setPermissionCheckHandler(() => false);`, ``, ["permissoes-oculta"]],
  "oculta sem canvas": [OCULTA, `delete globalThis.OffscreenCanvas;`, ``, ["placa-oculta"]],
  "oculta sem WebGPU": [OCULTA, `delete Navigator.prototype.gpu;`, ``, ["placa-oculta"]],
  "oculta: preload nos quadros de dentro": [MAIN, `nodeIntegrationInSubFrames: true`, `nodeIntegrationInSubFrames: false`, ["placa-oculta"]],
  "trava de foco": [MAIN, `app.commandLine.appendSwitch("enable-blink-features", "BlockingFocusWithoutUserActivation");`, ``, ["foco"]],
  "teto por segundo na porta": [PAGINA, `if (passou()) return parar("mandou mensagens demais");`, ``, ["porta-taxa"]],
  "teto de tamanho na porta": [PAGINA, `if (typeof texto !== "string" || texto.length > LIMITE.letras)`, `if (false)`, ["porta-tamanho"]],
  "teto por segundo na janela": [PAGINA, `if (m.contaJanela()) m.parar("mandou mensagens demais");`, ``, ["janela"]],
  "vigia da memória do app": [MAIN, `encerrar(suspeito.url, "encheu a memória do app");`, ``, ["memoria-pagina"]],
  "vigia da memória do mod": [MAIN, `if (u.mb > L.modMB)`, `if (false)`, ["memoria-mod"]],
  "vigia de quem trava": [MAIN, `if (++m.faltas >= L.faltas)`, `if (false)`, ["travado"]],
  "lista feita na hora de abrir": [MAIN, `wc.on("did-frame-navigate", descobrir);`, ``, ["navegacao"]],
  "lista feita na hora de abrir a oculta": [MAIN, `oculta.webContents.on("did-navigate", descobrir);`, ``, ["navegacao-oculta", "travado", "morte"]],
  "aviso de morte e de fuga": [MAIN, `if (onde === undefined || onde.split("#")[0] !== url)`, `if (false)`, ["morte", "navegacao", "navegacao-oculta"]],
  "âncora não é fuga": [MAIN, `onde.split("#")[0] !== url`, `onde !== url`, ["calmo"]],
  "fechar encerra o processo": [PAGINA, `PONTE.encerrar(url);`, ``, ["fechar"]],
  "oculta sai com a janela": [MAIN, `for (const o of ocultas) { if (!o.isDestroyed()) o.destroy(); }`, ``, ["janela-fechada"]],
  "encerrar o processo": [MAIN, `try { process.kill(m.pid, "SIGKILL"); } catch { /* já saiu */ }`, ``, ["travado", "fechar"]],
  "quadro fora de top": [PAGINA, `casa.attachShadow({ mode: "closed" })`, `casa`, ["vizinhos"]],
  "um endereço por mod": [PAGINA, `"armes-mod://" + id + "/"`, `"armes-mod://todos/" + id + "/"`, ["processo"]],
  "corsEnabled no esquema": [MAIN, `corsEnabled: true`, `corsEnabled: false`, ["fontes"]],
  "CSP só com o próprio endereço": [MAIN, "? `${ESQUEMA}://${id}` : \"\"", "? `${ESQUEMA}:` : \"\"", ["arquivos-do-vizinho"]],
  "vigia da placa": [PAGINA, `if (b && caiu(b))`, `if (false)`, ["placa"]],
  "encerrar, não só esconder": [PAGINA, `return m.parar("pesado demais para a placa de vídeo");`, `return;`, ["placa"]],
  "culpado é quem melhora a taxa": [PAGINA, `>= antes * LIMITE.melhora`, `>= 0`, ["placa", "placa-de-fora"]],
  "ritmo normal da tela": [PAGINA, `teto = (await amostra()).qps;`, ``, ["placa-de-fora"]],
  "limite de culpa pela memória": [MAIN, `culpado: 0.05`, `culpado: 0`, ["calmo"]],
  "lentidão do próprio app não conta": [PAGINA, `!a.doApp && `, ``, ["calmo"]],
};

const arg = (n) => { const a = process.argv.find((x) => x === "--" + n || x.startsWith("--" + n + "=")); return a === undefined ? null : a.includes("=") ? a.slice(a.indexOf("=") + 1) : ""; };
const semPlaca = arg("sem-placa") !== null;

async function rodar(raiz, itens) {
  const r = await umaVez(raiz, itens); if (!r.dormiu) return r;
  console.log("       o computador dormiu no meio; repetindo"); return umaVez(raiz, itens);
}
function umaVez(raiz, itens) {
  return new Promise((ok) => {
    const r = { itens: [], maquina: null, fim: null, erro: "" }; let resto = "";
    const env = { ...process.env, ISO_RAIZ: raiz, ISO_SO: (itens || []).join(","), ISO_FONTE: FONTE }; delete env.ELECTRON_RUN_AS_NODE;
    const p = spawn(ELECTRON, [join(AQUI, "isolamento-app.cjs")], { env, stdio: ["ignore", "pipe", "pipe"], windowsHide: false });
    p.stdout.on("data", (d) => {
      resto += d; const linhas = resto.split("\n"); resto = linhas.pop();
      for (const l of linhas) { const m = /^(ITEM|MAQUINA|FIM|ERRO) (.*)$/.exec(l.trim()); if (!m) continue; const v = JSON.parse(m[2]); if (m[1] === "ITEM") { r.itens.push(v); r.dormiu ||= v.dormiu; } else if (m[1] === "ERRO") r.erro ||= v; else r[{ MAQUINA: "maquina", FIM: "fim" }[m[1]]] = v; }
    });
    p.stderr.on("data", (d) => { r.err = ((r.err || "") + d).slice(-2000); });
    p.on("exit", (codigo) => { if (codigo && !r.erro) r.erro = `o Electron saiu com código ${codigo}. ${r.err || ""}`; ok(r); });
  });
}
const linha = (estado, nome, texto, ms) => console.log(`${{ passou: "ok    ", falhou: "FALHOU", inconclusivo: "SEM PROVA", pulado: "pulado" }[estado] || estado}  ${nome.padEnd(20)} ${texto}${ms ? `  [${(ms / 1000).toFixed(1)} s]` : ""}`);

async function conferir() {
  const so = arg("so"), r = await rodar(RAIZ, so ? so.split(",") : null);
  if (r.maquina) console.log(`Electron ${r.maquina.electron}, Chrome ${r.maquina.chrome}, WebGL: ${r.maquina.placa}, janela em x=${r.maquina.janela.x}`);
  let ruins = 0;
  for (const i of r.itens) { if (semPlaca && PRECISA_DE_PLACA.includes(i.nome)) { linha("pulado", i.nome, "precisa de placa de vídeo"); continue; } if (i.estado !== "passou") ruins++; linha(i.estado, i.nome, i.visto, i.ms); }
  if (r.erro) { console.log("ERRO: " + r.erro); ruins++; }
  if (r.fim && r.fim.tomouFoco) { console.log("FALHOU  a janela do teste tomou o foco"); ruins++; }
  console.log(ruins ? `\n${ruins} problema(s).` : "\nTudo isolado."); return ruins;
}

/** Copia só os quatro arquivos, troca um trecho e roda os itens que dependem dele. */
async function provar(quais) {
  const alvo = Object.entries(DESLIGAR).filter(([n, d]) => (!quais || quais.split(",").some((q) => n.includes(q) || d[3].includes(q))) && !(semPlaca && d[3].every((i) => PRECISA_DE_PLACA.includes(i))));
  let ruins = 0; const cobertos = new Set();
  for (const [nome, [arquivo, trecho, troca, itens, firmes = [], junto]] of alvo) {
    const copia = mkdtempSync(join(tmpdir(), "armes-iso-prova-"));
    try {
      for (const f of [MAIN, OCULTA, ARTEFATO, PAGINA]) { mkdirSync(dirname(join(copia, f)), { recursive: true }); cpSync(join(RAIZ, f), join(copia, f)); }
      let pronto = true;
      for (const [f, de, para] of [[arquivo, trecho, troca], ...(junto ? [junto] : [])]) {
        const codigo = readFileSync(join(copia, f), "utf8"), vezes = codigo.split(de).length - 1;
        if (vezes !== 1) { pronto = false; ruins++; console.log(`FALHOU  ${nome}: o trecho aparece ${vezes} vezes em ${f}; atualize DESLIGAR`); break; }
        writeFileSync(join(copia, f), codigo.replace(de, () => para));
      }
      if (!pronto) continue;
      const r = await rodar(copia, [...itens, ...firmes]);
      for (const i of [...itens, ...firmes]) {
        const x = r.itens.find((y) => y.nome === i), firme = firmes.includes(i), certo = x && x.estado === (firme ? "passou" : "falhou");
        if (!certo) ruins++; if (!firme) cobertos.add(i);
        console.log(`${certo ? "ok    " : "FALHOU"}  sem "${nome}", o item ${i} ${certo ? (firme ? "continua de pé (segunda camada)" : "falha, como deve") : x ? "deu " + x.estado : "não rodou: " + r.erro}: ${x ? x.visto : ""}`);
      }
    } finally { rmSync(copia, { recursive: true, force: true }); }
  }
  if (!quais) { const r = await rodar(RAIZ, ["cabecalhos"]); for (const i of (r.fim && r.fim.itens) || []) if (!cobertos.has(i) && !(semPlaca && PRECISA_DE_PLACA.includes(i))) { ruins++; console.log(`FALHOU  o item ${i} não é derrubado por nenhuma defesa desligada: ele não prova nada`); } }
  console.log(ruins ? `\n${ruins} problema(s) na prova.` : `\nProva completa: ${alvo.length} defesas desligadas, uma por vez, e o teste acusou todas.`); return ruins;
}

process.exit((arg("provar") !== null ? await provar(arg("provar")) : await conferir()) ? 1 : 0);
