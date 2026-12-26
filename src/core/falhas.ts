/**
 * Falhas legíveis. O motivo de uma execução parar chega como texto técnico, por exemplo
 * `verificador-design falhou: openrouter: 402: {"error":{...}}` ou `limite de 8 iterações`. Aqui ele vira uma falha
 * com título, causa, o que fazer e, quando o provedor manda, um link para resolver. O texto original fica em `bruto`
 * (o chat mostra em "Detalhes técnicos").
 */

export type FalhaTipo =
  | "credito"
  | "chave"
  | "limite-taxa"
  | "modelo"
  | "rede"
  | "pedido"
  | "recusa"
  | "limite-chamadas"
  | "orcamento"
  | "tempo"
  | "repeticao"
  | "outro";

export interface Falha {
  tipo: FalhaTipo;
  /** uma linha: o que aconteceu */
  titulo: string;
  /** por que aconteceu, em português, sem JSON */
  causa: string;
  /** o que fazer para seguir */
  acao?: string;
  /** agente que falhou (id) */
  agente?: string;
  provedor?: string;
  status?: number;
  /** link para resolver (só https) */
  link?: { rotulo: string; url: string };
  /** motivo original, para os detalhes técnicos */
  bruto: string;
}

const NOME_PROVEDOR: Record<string, string> = {
  openrouter: "OpenRouter",
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  deepseek: "DeepSeek",
  ollama: "Ollama",
};

const fmt = (n: number) => n.toLocaleString("pt-BR");
const nomeDo = (p?: string) => (p ? (NOME_PROVEDOR[p.toLowerCase()] ?? p) : "o provedor");
const quem = (a?: string) => (a ? `O agente ${a}` : "O agente");

/** primeiro objeto JSON dentro do texto, se houver */
function jsonDe(s: string): Record<string, any> | undefined {
  const i = s.indexOf("{");
  if (i < 0) return undefined;
  try {
    const o = JSON.parse(s.slice(i));
    return o && typeof o === "object" ? o : undefined;
  } catch {
    return undefined;
  }
}

/** só deixa passar link https de um host conhecido do provedor (nada que o texto do erro invente) */
function linkSeguro(url: unknown, hosts: string[]): string | undefined {
  if (typeof url !== "string") return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && hosts.some((h) => u.hostname === h || u.hostname.endsWith("." + h)) ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

const HOSTS: Record<string, string[]> = {
  openrouter: ["openrouter.ai"],
  anthropic: ["anthropic.com", "claude.com"],
  openai: ["openai.com"],
  deepseek: ["deepseek.com"],
};

/** a mensagem do provedor num JSON cortado no meio (não abre mais como JSON) */
function mensagemCortada(s: string): string | undefined {
  const m = /"message"\s*:\s*("(?:[^"\\]|\\.)*)("?)/.exec(s);
  if (!m) return undefined;
  try {
    return JSON.parse(`${m[1].replace(/\\$/, "")}"`) as string;
  } catch {
    return undefined;
  }
}

const dolares = (s: string) => `US$ ${s.replace(/[.,]$/, "").replace(/,/g, "").replace(".", ",")}`;

/** Motivo técnico → falha legível. Sempre devolve algo (cai em "outro" quando não reconhece). */
export function explicarFalha(motivo: string): Falha {
  const bruto = motivo.trim();
  let resto = bruto;
  // "ramo X falhou: " (ramos em paralelo) e "<agente> falhou: "
  let agente: string | undefined;
  for (;;) {
    const r = /^ramo \S+ falhou: ([\s\S]*)$/.exec(resto);
    if (r) { resto = r[1]; continue; }
    const a = /^([\w.-][\w .-]{0,60}?) falhou: ([\s\S]*)$/.exec(resto);
    if (a && !agente) { agente = a[1].trim(); resto = a[2]; continue; }
    break;
  }

  const base = { bruto, ...(agente ? { agente } : {}) };

  // conta do mês: os textos de src/tecnicas/limite-mensal.ts começam assim
  if (/^(o )?limite do mês/i.test(resto)) {
    const causa = resto.replace(/^o limite do mês acabou\. /i, "");
    return { ...base, tipo: "orcamento", titulo: "Chegou ao limite do mês", causa, acao: "Aumente o limite mensal em Configurações." };
  }

  // regras de parada do próprio Armes (limites do agente)
  let m = /^limite de (\d+) iterações$/.exec(resto);
  if (m) return { ...base, tipo: "limite-chamadas", titulo: "Chegou ao limite de chamadas ao modelo", causa: `Esta execução já usou as ${m[1]} chamadas ao modelo permitidas e parou para não gastar além do combinado.`, acao: "Peça de novo para continuar de onde parou. O limite fica no bloco stop do armes.config.yaml." };
  m = /^orçamento de US\$ ([\d.,]+) esgotado$/.exec(resto);
  if (m) return { ...base, tipo: "orcamento", titulo: "Chegou ao teto de gasto da execução", causa: `Esta execução já gastou os US$ ${m[1].replace(".", ",")} permitidos.`, acao: "Peça de novo para continuar, ou suba o teto por execução em Configurações." };
  m = /^limite de (\d+)s de tempo ativo$/.exec(resto);
  if (m) {
    const s = Number(m[1]);
    const t = s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`;
    return { ...base, tipo: "tempo", titulo: "Chegou ao limite de tempo", causa: `Esta execução trabalhou ${t} seguidos, o máximo permitido.`, acao: "Peça de novo para continuar de onde parou." };
  }
  m = /^(\d+) saídas idênticas seguidas/.exec(resto);
  if (m) return { ...base, tipo: "repeticao", titulo: "O modelo entrou em repetição", causa: `${quem(agente)} deu a mesma resposta ${m[1]} vezes seguidas, sem avançar.`, acao: "Reformule o pedido ou troque o modelo deste agente." };

  // erro do provedor: "<provedor>: [<status>: ]<mensagem>"
  const p = /^([a-z][\w-]{1,30}): (?:(\d{3}):?\s*)?([\s\S]*)$/i.exec(resto);
  const provedor = p?.[1];
  let status = p?.[2] ? Number(p[2]) : undefined;
  const msg = p ? p[3] : resto;
  const j = jsonDe(msg);
  const err = (j?.error && typeof j.error === "object" ? j.error : j) as Record<string, any> | undefined;
  const texto = String(err?.message ?? mensagemCortada(msg) ?? msg).trim();
  const meta = (err?.metadata ?? {}) as Record<string, any>;
  if (status === undefined && typeof err?.code === "number") status = err.code;
  const prov = nomeDo(provedor);
  const hosts = provedor ? HOSTS[provedor.toLowerCase()] ?? [] : [];
  const ctx = { ...base, ...(provedor ? { provedor } : {}), ...(status ? { status } : {}) };
  const s = status ?? 0;

  // orçamento que a pessoa (ou a organização) pôs na conta: vem como 403, e não é a chave que está errada
  if (/\bbudget\b[^.]*(?:\.\d+)?[^.]*\bexceeded\b/i.test(texto)) {
    const teto = /budget of \$([\d.,]+)/i.exec(texto)?.[1];
    const usado = /\$([\d.,]+) of \$[\d.,]+ used/i.exec(texto)?.[1];
    const volta = /resets (\d{4})-(\d{2})-(\d{2})/i.exec(texto);
    const gerir = linkSeguro(meta.manage_url, hosts) ?? linkSeguro(/https:\/\/[^\s"']+/.exec(texto)?.[0].replace(/[.,)]+$/, ""), hosts);
    const quanto = teto ? `O orçamento de ${dolares(teto)}${/monthly/i.test(texto) ? " por mês" : ""} já foi usado${usado ? ` (${dolares(usado)})` : ""}.` : "O orçamento da conta já foi usado.";
    return {
      ...ctx,
      tipo: "credito",
      titulo: `O orçamento no ${prov} acabou`,
      causa: `${quanto}${volta ? ` Ele renova em ${volta[3]}/${volta[2]}/${volta[1]}.` : ""}`,
      acao: `Aumente o orçamento no ${prov} e continue daqui${volta ? ", ou espere a renovação" : ""}.`,
      ...(gerir ? { link: { rotulo: "Abrir o orçamento", url: gerir } } : {}),
    };
  }
  if (s === 402 || /requires more credits|insufficient credits|can only afford|insufficient_quota|credit balance/i.test(texto)) {
    const pede = /requested up to (\d+) tokens, but can only afford (\d+)/i.exec(texto);
    const daChave = meta.limit_source === "openrouter_key_limit" || meta.scope === "key_limit" || /key'?s? (monthly )?limit|key_limit/i.test(texto);
    const gerir = linkSeguro(meta.manage_url, hosts);
    const causa = pede
      ? `${quem(agente)} pediu uma resposta de até ${fmt(Number(pede[1]))} tokens, e ${daChave ? "o limite da chave" : "o crédito da conta"} só cobre ${fmt(Number(pede[2]))}.`
      : `${prov} recusou a chamada por falta de crédito${daChave ? " no limite da chave" : ""}.`;
    if (daChave)
      return { ...ctx, tipo: "credito", titulo: `A chave do ${prov} chegou ao limite de gasto`, causa, acao: `Aumente ou remova o limite mensal da chave no ${prov}, ou troque o modelo deste agente por um mais barato.`, ...(gerir ? { link: { rotulo: "Abrir a chave", url: gerir } } : {}) };
    const recarga = provedor?.toLowerCase() === "openrouter" ? "https://openrouter.ai/settings/credits" : undefined;
    return { ...ctx, tipo: "credito", titulo: `Acabou o crédito no ${prov}`, causa, acao: `Adicione crédito na conta do ${prov} ou troque o modelo deste agente.`, ...(gerir ? { link: { rotulo: "Abrir a chave", url: gerir } } : recarga ? { link: { rotulo: "Adicionar crédito", url: recarga } } : {}) };
  }
  if (s === 401 || s === 403 || /no api key|não definida no ambiente|unauthori[sz]ed|invalid.*api.?key|authentication/i.test(texto))
    return { ...ctx, tipo: "chave", titulo: `O ${prov} recusou a chave`, causa: /não definida/.test(texto) ? `A chave do ${prov} não está configurada.` : `A chave do ${prov} está ausente, errada ou foi revogada.`, acao: "Confira a chave em Configurações → Modelos." };
  if (s === 429 || /rate.?limit|too many requests/i.test(texto))
    return { ...ctx, tipo: "limite-taxa", titulo: `O ${prov} pediu para esperar`, causa: `Muitas chamadas em pouco tempo: o ${prov} limitou a taxa.`, acao: "Espere um minuto e peça de novo." };
  if (s === 404 || /not found|does not exist|unknown model|no such model|não existe no provedor|no endpoints found/i.test(texto))
    return { ...ctx, tipo: "modelo", titulo: "Modelo indisponível", causa: `O ${prov} não encontrou o modelo pedido${agente ? ` para o agente ${agente}` : ""}.`, acao: "Troque o modelo deste agente." };
  if (s >= 500 || /overloaded|temporarily unavailable|timed? ?out|timeout|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|socket hang up|fetch failed|network/i.test(texto))
    return { ...ctx, tipo: "rede", titulo: `O ${prov} não respondeu`, causa: s >= 500 ? `O ${prov} está com problema agora (erro ${s}).` : `A conexão com o ${prov} falhou ou demorou demais.`, acao: "Peça de novo em instantes." };
  if (/refus|content_filter|sensitive|safety/i.test(texto))
    return { ...ctx, tipo: "recusa", titulo: "O modelo recusou o pedido", causa: `${quem(agente)} teve a resposta bloqueada pelo filtro de segurança do ${prov}.`, acao: "Reformule o pedido." };
  if (s === 400 || s === 413 || s === 422)
    return { ...ctx, tipo: "pedido", titulo: `O ${prov} recusou o pedido`, causa: limpa(texto), acao: "Se o contexto estiver muito longo, comece uma conversa nova ou troque o modelo." };

  return { ...ctx, tipo: "outro", titulo: agente ? `O agente ${agente} parou com erro` : "A execução parou com erro", causa: limpa(texto) };
}

/** mensagem do provedor sem JSON e sem ficar enorme */
function limpa(t: string): string {
  const s = t.replace(/\s+/g, " ").trim();
  return s.length > 280 ? s.slice(0, 279) + "…" : s || "Erro sem detalhes.";
}

/** Erro cru numa mensagem do app: a frase para quem só lê texto, e a falha que a tela mostra num cartão. */
export function mensagemDeFalha(verbo: "terminar" | "responder", erro: string): { t: string; falha: Falha } {
  const f = explicarFalha(erro);
  return { t: `Não consegui ${verbo}: ${f.tipo === "outro" ? f.causa : textoDaFalha(f)}`, falha: { ...f, bruto: f.bruto.slice(0, 4000) } };
}

/** Mensagem gravada antes de a falha ir junto (o texto trazia o erro cru): a tela a mostra no mesmo cartão. */
export function comFalha<M extends { t: string; system?: boolean; falha?: Falha }>(m: M): M {
  const cru = m.system && !m.falha ? /^Não consegui (?:terminar|responder): ([\s\S]+)$/.exec(m.t)?.[1] : undefined;
  return cru ? { ...m, falha: explicarFalha(cru) } : m;
}

/** Uma linha de texto da falha (para o chat em texto, a memória do chefe e a CLI). */
export function textoDaFalha(f: Falha): string {
  return [f.titulo + ".", f.causa, f.acao].filter(Boolean).join(" ");
}
