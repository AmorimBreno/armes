/* Armes · ícones por tipo de arquivo (árvore, lista de arquivos da bancada e abas de arquivo).
   Cada tipo é uma folha preenchida com a cantoneira dobrada, na cor da família e com a sigla do tipo.
   Só usa os tokens de cor do design (--a-*, --on-accent); a sigla fica em --on-accent, que o design já garante legível sobre elas.
   API:
     FileIcons.html(caminho, tamanho = 18) → string SVG (aria-hidden; o nome do arquivo continua ao lado)
     FileIcons.kind(caminho)              → { id, rotulo, sigla, cor } (rotulo em português, para dicas e testes)
   Para um tipo novo: acrescente uma linha em TIPOS (extensões) ou em NOMES (nomes exatos, minúsculos). */
(function (g) {
  "use strict";

  const COR = { azul: "--a-blue", verde: "--a-green", laranja: "--a-orange", vermelho: "--a-red", violeta: "--a-violet", amarelo: "--a-yellow" };

  /* id → [rótulo, sigla, cor ("neutro" usa o cinza dos botões de ícone), extensões] */
  const TIPOS = {
    markdown: ["Markdown", "MD", "azul", ["md", "markdown", "mdx"]],
    javascript: ["JavaScript", "JS", "amarelo", ["js", "mjs", "cjs", "jsx"]],
    typescript: ["TypeScript", "TS", "azul", ["ts", "tsx", "mts", "cts"]],
    python: ["Python", "PY", "verde", ["py", "pyw", "pyi", "ipynb"]],
    json: ["JSON", "{}", "laranja", ["json", "jsonc", "json5", "geojson"]],
    html: ["HTML", "HTML", "laranja", ["html", "htm"]],
    css: ["CSS", "CSS", "violeta", ["css", "scss", "sass", "less"]],
    yaml: ["YAML", "YML", "vermelho", ["yml", "yaml"]],
    config: ["Configuração", "CFG", "neutro", ["toml", "ini", "cfg", "conf", "env", "properties", "editorconfig"]],
    shell: ["Script de shell", "SH", "neutro", ["sh", "bash", "zsh", "ps1", "bat", "cmd", "fish"]],
    sql: ["SQL", "SQL", "violeta", ["sql", "psql"]],
    banco: ["Banco de dados", "DB", "violeta", ["db", "sqlite", "sqlite3", "mdb"]],
    go: ["Go", "GO", "azul", ["go", "mod", "sum"]],
    rust: ["Rust", "RS", "laranja", ["rs"]],
    java: ["Java", "JV", "vermelho", ["java", "kt", "kts", "gradle"]],
    c: ["C e C++", "C", "azul", ["c", "h", "cpp", "hpp", "cc", "cxx", "ino"]],
    csharp: ["C#", "C#", "violeta", ["cs", "csproj", "sln"]],
    php: ["PHP", "PHP", "violeta", ["php"]],
    ruby: ["Ruby", "RB", "vermelho", ["rb", "gemspec", "rake"]],
    swift: ["Swift", "SW", "laranja", ["swift"]],
    texto: ["Texto", "TXT", "neutro", ["txt", "text", "rtf"]],
    log: ["Registro", "LOG", "neutro", ["log"]],
    csv: ["Planilha", "CSV", "verde", ["csv", "tsv", "xlsx", "xls", "ods"]],
    pdf: ["PDF", "PDF", "vermelho", ["pdf"]],
    imagem: ["Imagem", "IMG", "verde", ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "ico", "svg"]],
    dados: ["Dados", "XML", "laranja", ["xml", "xsd", "plist", "csproj"]],
    hardware: ["Projeto de placa", "PCB", "verde", ["kicad_pro", "kicad_sch", "kicad_pcb", "sch", "brd", "gbr", "bom"]],
    compactado: ["Arquivo compactado", "ZIP", "neutro", ["zip", "tar", "gz", "tgz", "7z", "rar"]],
    trava: ["Trava de dependências", "LOCK", "neutro", ["lock"]]
  };
  /* nomes exatos (minúsculos) que valem mais que a extensão */
  const NOMES = {
    "package.json": ["Dependências do Node", "NPM", "vermelho"],
    "package-lock.json": ["Trava de dependências", "LOCK", "neutro"],
    "tsconfig.json": ["Configuração do TypeScript", "TS", "azul"],
    "dockerfile": ["Docker", "DK", "azul"],
    "docker-compose.yml": ["Docker", "DK", "azul"],
    "docker-compose.yaml": ["Docker", "DK", "azul"],
    ".gitignore": ["Git", "GIT", "laranja"],
    ".gitattributes": ["Git", "GIT", "laranja"],
    "readme.md": ["Leia-me", "MD", "azul"],
    "license": ["Licença", "LIC", "neutro"],
    "licence": ["Licença", "LIC", "neutro"],
    "makefile": ["Makefile", "MK", "neutro"],
    ".env": ["Variáveis de ambiente", "ENV", "neutro"]
  };
  const PADRAO = ["Arquivo", "", "neutro"];
  const PASTA_PADRAO = ["Pasta", "", "neutro"];

  const porExt = {};
  Object.keys(TIPOS).forEach((id) => TIPOS[id][3].forEach((e) => { if (!porExt[e]) porExt[e] = id; }));

  function kind(caminho) {
    const nome = String(caminho || "").split(/[\\/]/).pop().toLowerCase();
    if (NOMES[nome]) { const n = NOMES[nome]; return { id: "nome:" + nome, rotulo: n[0], sigla: n[1], cor: n[2] }; }
    const partes = nome.split(".");
    // ".env.local" e "algo.test.ts": vale a última extensão; arquivos só com ponto no início (".env") caem em NOMES ou na extensão
    const ext = partes.length > 1 ? partes[partes.length - 1] : (nome.startsWith(".") ? nome.slice(1) : "");
    const id = porExt[ext];
    if (id) { const t = TIPOS[id]; return { id, rotulo: t[0], sigla: t[1], cor: t[2] }; }
    return { id: "arquivo", rotulo: PADRAO[0], sigla: PADRAO[1], cor: PADRAO[2] };
  }

  const corCss = (c) => (c === "neutro" ? "var(--icon-btn-fg)" : "var(--a-" + { azul: "blue", verde: "green", laranja: "orange", vermelho: "red", violeta: "violet", amarelo: "yellow" }[c] + ")");
  const escAttr = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  /* Folha 24×24: corpo arredondado com a quina superior direita cortada e a cantoneira dobrada em tom mais escuro. */
  function html(caminho, tamanho) {
    const k = kind(caminho), s = tamanho || 18, cor = corCss(k.cor);
    const neutro = k.cor === "neutro";
    const texto = neutro ? "var(--ink-inverse)" : "var(--on-accent)";
    const sig = k.sigla;
    const fs = sig.length <= 2 ? 8.6 : sig.length === 3 ? 6.9 : 5.6;
    return '<svg class="fi fi--' + escAttr(k.id.replace(/[^a-z0-9-]/g, "-")) + '" width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">'
      + '<path d="M6 2.5h8.2c.4 0 .8.16 1.06.44l4.8 4.8c.28.28.44.66.44 1.06V19.5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2z" fill="' + cor + '"/>'
      + '<path d="M14.2 2.5v4.3a2 2 0 0 0 2 2h4.3" fill="#000" fill-opacity=".22"/>'
      + (sig ? '<text x="12" y="17.2" text-anchor="middle" font-family="var(--font-mono, ui-monospace, monospace)" font-size="' + fs + '" font-weight="800" fill="' + texto + '">' + escAttr(sig) + '</text>' : "")
      + "</svg>";
  }

  g.FileIcons = { html, kind, tipos: Object.keys(TIPOS) };
})(window);
