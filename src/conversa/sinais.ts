import { ehArquivoTeste } from "../core/loop/detectors.js";
import { parseDiffUnificado, type ArquivoDiff } from "../core/loop/escopo.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { clip, type ResultadoDeTeste } from "./tipos.js";

/**
 * O que o código vê sozinho no diff e na saída dos testes (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seções 5.1, 5.5 e 5.6). É
 * daqui que nasce o obrigatório: chamar o revisor, pedir a tela, avisar no recibo. Só funções puras.
 */

// ---------------------------------------------------------------- arquivos do diff

const nomes = (a: ArquivoDiff) => [a.caminhoAntigo, a.caminhoNovo, a.caminho].filter((c): c is string => !!c);

/** Os arquivos em que o diff mexeu, também os apagados. Renomeado entra com os dois nomes. */
export function arquivosDoDiff(patch: string): string[] {
  return [...new Set(parseDiffUnificado(patch).flatMap(nomes))];
}

/** Projeto de placa: ali a ligação está escrita em texto e tabela, e um erro nela queima a peça. */
const ELETRONICA = /\.(?:ino|c|cc|cpp|h|hpp|kicad_\w+)$|(?:^|\/)(?:hw|hardware|fw|firmware|esphome)\//i;
const TEXTO_OU_ESTILO = /\.(?:md|markdown|txt|rst|adoc|css|scss|sass|less|styl|png|jpe?g|gif|webp|avif|ico|svg|woff2?|ttf|otf|eot|pdf)$|(?:^|\/)(?:LICEN[CS]E|README|CHANGELOG|AUTHORS|NOTICE)$/i;
/** parecem texto e mandam no projeto */
const TXT_QUE_MANDA = /(?:^|\/)(?:requirements[^/]*|constraints[^/]*|CMakeLists|robots)\.txt$/i;

const ehTextoOuEstilo = (caminho: string) => TEXTO_OU_ESTILO.test(caminho) && !TXT_QUE_MANDA.test(caminho) && !ELETRONICA.test(caminho);

/**
 * O diff só tem texto, estilo, imagem ou documentação? Vale a extensão: CSS dentro de um `.tsx` é código. SVG com script
 * dentro também. Diff vazio não é "só texto": quem chama vê antes se algo mudou.
 */
export function soTextoEstiloDocs(patch: string): boolean {
  const arquivos = parseDiffUnificado(patch);
  return (
    arquivos.length > 0 &&
    arquivos.every((a) => nomes(a).every(ehTextoOuEstilo) && !(/\.svg$/i.test(a.caminho) && a.hunks.some((h) => h.linhas.some((l) => l.tipo === "+" && /<script|javascript:|\son\w+\s*=/i.test(l.texto)))))
  );
}

const TELA = /\.(?:tsx|jsx|vue|svelte|astro|html?|css|scss|sass|less|styl|ejs|hbs|handlebars|pug|njk|liquid|erb|twig|jinja2?|j2|cshtml|razor|xaml|storyboard|xib)$|\.blade\.php$|\/res\/(?:layout|values|drawable)[^/]*\/[^/]+\.xml$/i;
/** tela montada em arquivo de código comum: página sem framework, Flutter, SwiftUI, Compose */
const MONTA_TELA = /\bdocument\.\w|\.(?:innerHTML|classList)\b|\bWidget build\(|:\s*(?:some )?View\b|@Composable\b/;

/** O diff mexe no que a pessoa vê? Olha também as linhas em volta da mudança. */
export function tocaTela(patch: string): boolean {
  return parseDiffUnificado(patch).some(
    (a) =>
      !nomes(a).some(ehArquivoTeste) &&
      (nomes(a).some((c) => TELA.test(c)) || (/\.(?:[cm]?[jt]s|dart|swift|kt)$/i.test(a.caminho) && a.hunks.some((h) => MONTA_TELA.test(`${h.contextoCabecalho}\n${h.linhas.map((l) => l.texto).join("\n")}`)))),
  );
}

// ---------------------------------------------------------------- área sensível

/** Os motivos que `areaSensivel` devolve, na ordem em que aparecem. */
export const AREAS_SENSIVEIS = ["login", "permissão", "dinheiro", "migração", "segredo", "pinos", "tensão"] as const;
export type AreaSensivel = (typeof AREAS_SENSIVEIS)[number];

/** Procuradas no texto já separado em palavras minúsculas e sem acento (`hashPassword` → `hash password`). */
const PALAVRAS: Partial<Record<AreaSensivel, RegExp>> = {
  login: /\b(?:login|logout|auth|authenticat\w*|autentic\w*|oauth\d?|jwt|jsonwebtoken|bearer|senhas?|passwords?|passwd|passport|bcrypt\w*|argon2\w*|scrypt|pbkdf2|2fa|mfa|sso|set cookie|cookie parser|http only|same site|(?:req|request|user|get|create|destroy|server|auth) sess(?:ion|ao)|sess(?:ion|ao) (?:token|id|user|secret))\b/,
  permissão: /\b(?:permissions?|permiss(?:ao|oes)|rbac|acl|authoriz\w*|autoriz\w*|(?:is|has|require|only|super|user) (?:admin|roles?|owner)|admin only|can (?:edit|delete|view|manage|access)|row level security|create policy)\b/,
  dinheiro: /\b(?:stripe|paypal|mercado ?pago|pagar ?me|pag ?seguro|asaas|pix|boletos?|(?<!git )checkout|payments?|pagamentos?|cobrancas?|invoices?|faturas?|refunds?|reembolsos?|estornos?|billing|descontos?|discounts?|cup(?:om|ons)|coupons?|saldos?|wallet)\b/,
  segredo: /\b(?:api keys?|secrets?|segredos?|private keys?|access tokens?|encryption keys?|chaves? de api|credenciais)\b/,
};
/** numa página, preço é só o que está escrito; fora dela, costuma ser conta */
const PRECO = /\b(?:precos?|prices?|pricing)\b/;
const PINOS = /\b(?:pin(?:o|os|s|agem|out)?|gpio\w*|sda|scl|mosi|miso)\b/;
const TENSAO = /\b(?:tens(?:ao|oes)|voltages?|volts?|\d+ ?v|3v3|vcc|vdd|vin|vbat|reles?|relays?|mosfets?|baterias?|batter(?:y|ies)|lipo|correntes?|fusive(?:l|is))\b/;
/** comando de pino em qualquer linguagem de placa, mesmo fora das pastas de costume */
const USA_PINO = /\b(?:pinMode|digital(?:Write|Read)|analog(?:Write|Read)|gpio_set_\w+|GPIO_NUM_\d+|GPIO\.(?:setup|output|input)|machine\.Pin|ledcAttach\w*)\b/;

const PASTA_DE_MIGRACAO = /(?:^|\/)(?:migrations?|migrate|migracoes|alembic)\/|(?:^|\/)schema\.prisma$/i;
const MUDA_BANCO = /\b(?:create|alter|drop|rename|truncate)\s+(?:unique\s+)?(?:table|column|index|view|type|schema|database)\s+["'`\w[]|\badd\s+column\s|\b(?:create|alter|drop|rename|add|remove)(?:Table|Column)\s*\(|\b(?:pg|mysql|sqlite)Table\s*\(|\bop\.(?:create_table|(?:add|drop|alter)_column)\b/i;
const APAGA_OU_TROCA_LINHAS = /\bdelete\s+from\s|\bupdate\s+\S+\s+set\s/i;

const ARQUIVO_DE_SEGREDO = /(?:^|\/)\.env(?!\.(?:example|exemplo|sample|template)$)[^/]*$/i;
const REGRAS_DE_ACESSO = /(?:^|\/)(?:firestore|storage|database)\.rules(?:\.json)?$/i;
/** dado e configuração: a palavra ali costuma ser rótulo ou tradução ("login": "Entrar") */
const DADOS = /\.(?:json|ya?ml|toml|ini|csv|xml|lock|map|txt)$/i;
const GERADO = /(?:^|\/)(?:dist|build|vendor|node_modules)\/|\.min\.\w+$|(?:^|\/)(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock)$/i;
const MARCACAO = /\.(?:tsx|jsx|vue|svelte|astro|html?|erb|ejs|hbs|php)$/i;

const palavrasDe = (s: string) =>
  s
    // `signIn` e `log_in` viram `login` antes de separar: soltas, `for log in logs` pareceria login
    .replace(/(?:(?<![A-Za-z])[sl]|[SL])(?:ign|og)[-_]?(?:[iI]n|[oO]ut|[uU]p)(?![a-z])|\bSIGN_?(?:IN|UP|OUT)\b/g, " login ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .replace(/[_\-./\\]+/g, " ")
    .toLowerCase();

const TEXTO_OU_COMENTARIO = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\/.*|\/\*.*?(?:\*\/|$)|<!--.*?(?:-->|$)/g;
const ROTA = /^["'`]\/[\w\-/:.[\]{}]+["'`]$/;
const SO_LINK = /(?:href|to|src|push|navigate|replace)\s*[=(:]\s*\{?$/;

/** A linha sem comentário e, com `semTexto`, sem o que está entre aspas (fica o endereço de rota, que não seja só um link). */
function codigoDaLinha(linha: string, caminho: string, semTexto: boolean): string {
  // linha enorme é arquivo gerado: basta o começo
  let s = linha.slice(0, 2000);
  if (/^\s*(?:\/\/|\/\*|\*(?:\s|\/|$)|<!--)/.test(s) || (/\.(?:py|rb|sh|ya?ml|toml)$/i.test(caminho) && /^\s*#/.test(s)) || (/\.sql$/i.test(caminho) && /^\s*--/.test(s))) return "";
  s = s.replace(TEXTO_OU_COMENTARIO, (t, pos: number) => {
    if (/^(?:\/[/*]|<!--)/.test(t)) return " ";
    return !semTexto || (ROTA.test(t) && !SO_LINK.test(s.slice(0, pos))) ? t : '""';
  });
  if (!semTexto || !MARCACAO.test(caminho)) return s;
  // o que a pessoa lê na página não é código: "Faça login" num título não mexe em login
  s = s.replace(/>[^<>{}]*</g, "><").replace(/^[^<>{}]*<\//, "</").replace(/(<\w[^<>]*>)[^<>{}]*$/, "$1");
  return /[(){}[\]=;<>]/.test(s) ? s : "";
}

/**
 * Áreas em que um erro sai caro e que ninguém revisou por conta própria. Conta também o que foi tirado: apagar a
 * conferência de senha é o caso mais sério. Documentação, estilo, teste e arquivo gerado ficam fora; segredo vale em
 * qualquer um.
 */
export function areaSensivel(patch: string): AreaSensivel[] {
  const achou = new Set<AreaSensivel>();
  const seg = tocouSeguranca(patch);
  if (seg.bloqueia) achou.add("segredo");
  const olha = (caminho: string) => !ehTextoOuEstilo(caminho) && !ehArquivoTeste(caminho) && !GERADO.test(caminho);
  for (const e of seg.estreita) if (e.regra === "auth-sessao-permissoes" && olha(e.arquivo) && !DADOS.test(e.arquivo) && /set-cookie|cookieParser|httpOnly|sameSite|timingSafeEqual/i.test(e.trecho)) achou.add("login");

  for (const a of parseDiffUnificado(patch)) {
    if (!a.caminho || !olha(a.caminho)) continue;
    const placa = ELETRONICA.test(a.caminho);
    if (PASTA_DE_MIGRACAO.test(a.caminho)) achou.add("migração");
    if (ARQUIVO_DE_SEGREDO.test(a.caminho)) achou.add("segredo");
    if (REGRAS_DE_ACESSO.test(a.caminho)) achou.add("permissão");
    const linhas = a.hunks.flatMap((h) => h.linhas).filter((l) => l.tipo !== " ").map((l) => l.texto);
    const documento = placa && TEXTO_OU_ESTILO.test(a.caminho);
    if (!DADOS.test(a.caminho) && !documento) {
      const codigo = linhas.map((l) => codigoDaLinha(l, a.caminho, true));
      const texto = [...nomes(a), ...codigo].map(palavrasDe).join("\n");
      for (const area of AREAS_SENSIVEIS) if (PALAVRAS[area]?.test(texto)) achou.add(area);
      if (!MARCACAO.test(a.caminho) && PRECO.test(texto)) achou.add("dinheiro");
      if (codigo.some((l) => USA_PINO.test(l))) achou.add("pinos");
      // aqui o SQL vem entre aspas
      const inteiro = linhas.map((l) => codigoDaLinha(l, a.caminho, false)).join("\n");
      if (MUDA_BANCO.test(inteiro) || (/\.sql$/i.test(a.caminho) && APAGA_OU_TROCA_LINHAS.test(inteiro))) achou.add("migração");
    }
    if (placa) {
      const texto = linhas.map((l) => palavrasDe(documento ? l : codigoDaLinha(l, a.caminho, true))).join("\n");
      if (PINOS.test(texto)) achou.add("pinos");
      if (TENSAO.test(texto)) achou.add("tensão");
    }
  }
  return AREAS_SENSIVEIS.filter((x) => achou.has(x));
}

// ---------------------------------------------------------------- falhas de teste

/** Começo das linhas de assinatura que são nome de teste; as outras são mensagens de erro. */
const TESTE = "teste: ";
const ERRO = "erro: ";
const MAX_LINHAS = 300;

/** Vai na assinatura do comando que terminou sem erro e sem mostrar um teste rodando: não passou, e também não parou no meio. */
export const SEM_TESTES = "aviso: nenhum teste rodou";

/** Tira o que muda de uma execução para outra sem a falha mudar. */
function semVariacao(l: string): string {
  return (
    l
      .replace(/file:\/\/\/?/g, "")
      // caminho absoluto: fica o nome do arquivo. Em `/`, só as raízes de sistema, para não estragar "GET /api/pedidos"
      .replace(/(^|[\s'"`(=[])(?:[A-Za-z]:[\\/]|\/(?:home|Users|tmp|var|private|root|mnt|opt|usr|[a-z])\/)(?:[^\s'"`()<>|:]*[\\/])?/g, "$1")
      .replace(/\b(localhost|127\.0\.0\.1|\[::1\]):\d+/g, "$1")
      .replace(/\b0x[0-9a-f]+\b|\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f-]{22}\b/gi, "#")
      .replace(/\b\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::\d\d(?:[.,]\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?|\b\d\d:\d\d:\d\d(?:[.,]\d+)?/g, "#")
      .replace(/(\.[a-z]\w{0,5})(?::\d+(?::\d+)?|\(\d+(?:,\d+)?\))/gi, "$1")
      .replace(/\b(line|linha) \d+/gi, "$1")
      .replace(/\s*[([]\d+(?:[.,]\d+)?\s?(?:ms|s|m|min)[)\]]/g, "")
      .replace(/\s+\d+(?:[.,]\d+)?\s?m?s$/, "")
      .replace(/\b\d{10,}\b/g, "#")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** Nome do teste que falhou, no jeito de cada ferramenta: node, vitest, jest, mocha, pytest, go, cargo. */
function testeQueFalhou(l: string): string | undefined {
  if (/#\s*(?:TODO|SKIP)\b/.test(l) || /^✖\s+(?:failing tests:|\d+ problems?)/.test(l) || /^● Console\b/.test(l)) return undefined;
  const m =
    /^(?:✖|✕|✗|×|●)\s+(.+)$/.exec(l) ??
    /^not ok \d+ - (.+)$/.exec(l) ??
    /^FAILED (\S+)/.exec(l) ??
    /^ERROR (\S+\.py\S*)/.exec(l) ??
    /^--- FAIL: (\S+)/.exec(l) ??
    /^FAIL:?\s+(.*[a-z].*)$/i.exec(l) ??
    /^test (.+) \.\.\. FAILED$/.exec(l) ??
    /^\d+\) (.+?):?$/.exec(l);
  return m?.[1];
}

const ehErro = (l: string) => /\berror(?:\[\w+\])?:|\berror TS\d+|^(?:Uncaught )?[\w.]*(?:Error|Exception)\b[^:]*: |^E\s{2,}\S|\S !== \S|\bcommand not found\b|^\[ERROR\]/i.test(l) && !/^npm (?:ERR!|error)/.test(l);

/**
 * O que identifica uma falha, para reconhecê-la de novo: nomes dos testes e mensagens, sem hora, caminho absoluto, endereço
 * de memória nem número de linha, em ordem. Linha repetida fica repetida: dois erros iguais no mesmo arquivo são dois. Nunca
 * volta vazia; `comando` só entra quando a saída não diz nada.
 */
export function assinaturaDaFalha(comando: string, saida: string): string[] {
  const out: string[] = [];
  const linhas = saida
    .replace(/\x1b\[[0-9;]*m/g, "")
    .split(/\r?\n/)
    .map((l) => l.trimEnd().slice(0, 500))
    .filter((l) => l.trim() && !/^\[(?:stderr|exit \w+|saída cortada|tempo esgotado|interrompido)\]$/.test(l));
  // o eslint diz o arquivo uma vez e lista os erros embaixo
  let arquivo = "";
  for (const bruta of linhas) {
    if (out.length >= MAX_LINHAS) break;
    const l = bruta.trim();
    const eslint = /^\d+:\d+\s+error\s+(.+)$/.exec(l);
    if (eslint) {
      out.push(ERRO + semVariacao(`${arquivo} ${eslint[1]}`));
      continue;
    }
    if (/^\S*[\\/]\S+\.\w+$/.test(l)) arquivo = l;
    const nome = testeQueFalhou(l);
    if (nome) out.push(TESTE + semVariacao(nome));
    else if (ehErro(l)) out.push(ERRO + semVariacao(l));
  }
  if (!out.length) {
    const uteis = linhas.filter((l) => !/^(?:>|npm (?:notice|warn))/i.test(l.trim()));
    out.push(...uteis.slice(-3).map((l) => ERRO + semVariacao(l)));
  }
  return out.length ? out.sort() : [`${ERRO}${clip(comando, 200)} falhou sem dizer por quê`];
}

export interface FalhaDeTeste {
  comando: string;
  /** só as linhas de assinatura deste grupo */
  linhas: string[];
}

export interface ComparacaoDeTestes {
  /** apareceram neste trabalho: voltam ao Chefe */
  novas: FalhaDeTeste[];
  /** já eram assim antes da primeira gravação: vão para o recibo e não voltam */
  antigas: FalhaDeTeste[];
  /** falham agora e não há resultado de antes para comparar */
  semSaber: FalhaDeTeste[];
}

/** `a` sem o que já estava em `b`, contando repetição. */
function menos(a: readonly string[], b: readonly string[]): string[] {
  const resta = [...b];
  return a.filter((x) => {
    const i = resta.indexOf(x);
    if (i >= 0) resta.splice(i, 1);
    return i < 0;
  });
}

/**
 * Separa o que falha agora entre novo, antigo e desconhecido, comando por comando. `antes` vazio não é "não sei": o projeto não
 * tinha o que rodar, então a falha nasceu neste trabalho.
 */
export function compararTestes(antes: readonly ResultadoDeTeste[] | undefined, depois: readonly ResultadoDeTeste[]): ComparacaoDeTestes {
  const r: ComparacaoDeTestes = { novas: [], antigas: [], semSaber: [] };
  for (const d of depois) {
    if (d.situacao !== "falhou") continue;
    const a = antes?.find((x) => x.comando === d.comando);
    // havendo nome de teste, a mensagem não conta: teste antigo que falha com outro texto continua antigo
    const nomesDeTeste = d.assinatura.filter((l) => l.startsWith(TESTE));
    const linhas = nomesDeTeste.length ? nomesDeTeste : d.assinatura;
    // antes, ou não havia comando de teste, ou ele terminou sem erro e sem teste nenhum: nada falhava
    if ((antes && !antes.length) || (a?.situacao === "nao-rodou" && a.assinatura.includes(SEM_TESTES))) {
      r.novas.push({ comando: d.comando, linhas });
      continue;
    }
    if (!a || a.situacao === "nao-rodou" || (a.situacao === "falhou" && !linhas.length)) {
      r.semSaber.push({ comando: d.comando, linhas });
      continue;
    }
    if (a.situacao === "passou") {
      r.novas.push({ comando: d.comando, linhas });
      continue;
    }
    const novas = menos(linhas, a.assinatura);
    const antigas = menos(linhas, novas);
    if (novas.length) r.novas.push({ comando: d.comando, linhas: novas });
    if (antigas.length) r.antigas.push({ comando: d.comando, linhas: antigas });
  }
  return r;
}

/** Nomes dos testes de uma falha, sem repetição, para mostrar a alguém. Vazio quando a saída só trouxe mensagens. */
export function nomesDosTestes(f: FalhaDeTeste): string[] {
  const n = [...new Set(f.linhas.filter((l) => l.startsWith(TESTE)).map((l) => l.slice(TESTE.length)))];
  // jest e vitest escrevem o mesmo teste com e sem o grupo dele
  return n.filter((x) => !n.some((y) => y !== x && y.endsWith(` ${x}`)));
}
