import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decideTool, matchWritePath, policyForMode } from "../agent/permissions.js";
import { classificarComando } from "../core/loop/comando.js";
import { verificarIntegridadeDiff } from "../core/loop/integridade.js";
import { tocouSeguranca } from "../core/loop/seguranca.js";
import { detectarSlopNoDiff } from "../core/loop/slop.js";
import type { Nucleo } from "./cartoes.js";
import { jaVale, marcoQueVale, rodarProvas, semConferir } from "./contrato.js";
import { arquivosDoDiff, assinaturaDaFalha, compararTestes, nomesDosTestes, SEM_TESTES, type FalhaDeTeste } from "./sinais.js";
import { clip, type HostConversa, type MsgCtx, type ResultadoDeTeste, type TrabalhoSalvo } from "./tipos.js";

/** marca de "conferido sem foto" em MsgCtx.conferido */
const SEM_FOTO = "sem foto";

/** Só as partes do diff que estão nas áreas dadas (padrões de gravação). */
export function diffNasAreas(patch: string, areas: readonly string[]): string {
  if (!areas.length) return "";
  const blocos = patch.split(/(?=^diff --git )/m);
  return blocos
    .filter((b) => {
      const m = /^diff --git a\/(.+?) b\/(.+)$/m.exec(b);
      return m ? matchWritePath(m[2], areas) || matchWritePath(m[1], areas) : false;
    })
    .join("");
}

/**
 * Comando de bash que reconhecidamente só lê. Só importa sem a foto, quando não há diff para dizer o que mudou:
 * na dúvida, conta como gravação e as conferências rodam.
 */
export function bashSoLe(comando: string): boolean {
  const c = comando.replace(/\d?>\s*&\d|\d?>\s*\/dev\/null/g, "");
  if (/[>`]|[$<]\(|-delete\b|-exec|\s-ok(?:dir)?\b|-fprint|-fls\b|--output|--pre\b|--hostname-bin|--compress-prog/.test(c)) return false;
  // leitura que grava no arquivo dado: `sort -o a`, `tree -o a` e o segundo nome de `uniq a b`
  if (/(?:^|[;|&\n])\s*(?:(?:sort|tree)\s[^;|&\n]*?(?<=\s)-[a-zA-Z]*o|uniq\s+(?:-\S+\s+)*[^\s;|&-][^\s;|&]*[ \t]+[^\s;|&])/.test(c)) return false;
  return c.split(/&&|\|\||[;|&\n]/).every((p) => !p.trim() || /^\s*(ls|dir|cat|head|tail|grep|rg|find|pwd|cd|wc|which|type|stat|file|du|tree|echo|sort|uniq|cut|true|git\s+(status|log|diff|show|ls-files|rev-parse|blame))(\s|$)/.test(p));
}

/** Lista do que não passou ou não foi conferido, para juntar à resposta. */
export const emAberto = (notas: string[]) => (notas.length ? `**Ficou em aberto:**\n${notas.map((n) => `- ${n}`).join("\n")}` : "");

/** Portões do diff (seção 3.6): segredo, integridade dos testes e slop duro. Devolve o motivo ou null. */
export function portoesDoDiff(patch: string): string | null {
  const seg = tocouSeguranca(patch);
  if (seg.bloqueia) return `Portão de segurança: segredo no que foi gravado (${seg.segredos.map((x) => x.arquivo).join(", ")}). Tire o segredo do arquivo e use uma variável de ambiente.`;
  const integ = verificarIntegridadeDiff(patch);
  if (integ.bloqueia) return `Portão de integridade dos testes: ${integ.duros.map((x) => x.mensagem).join("; ")}. Desfaça isso.`;
  const slop = detectarSlopNoDiff(patch).filter((a) => a.severidade === "duro");
  if (slop.length) return `Portão de qualidade: ${slop.slice(0, 5).map((a) => `${a.arquivo}:${a.linha} ${a.mensagem}`).join("; ")}. Corrija.`;
  return null;
}

/** O conteúdo de um arquivo do projeto em hash: vazio se ele não existe, "?" se não deu para ler. */
export function hashDoArquivo(dir: string, arquivo: string): string {
  try {
    return createHash("sha256").update(readFileSync(join(dir, arquivo))).digest("hex");
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? "" : "?";
  }
}

/** Gravados neste trabalho, ainda mudados, e que o diff não mostra: o projeto manda ignorar. Sem diff não se sabe, e o recibo já diz isso. */
export function foraDoDiff(dir: string, t: Pick<TrabalhoSalvo, "gravados" | "fezAntes"> | undefined, patch: string | undefined): string[] {
  if (patch === undefined || !t?.gravados) return [];
  // no Windows, `Src/a.ts` e `src/a.ts` são o mesmo arquivo
  const vistos = new Set([...arquivosDoDiff(patch), ...(t.fezAntes ?? [])].map((a) => a.toLowerCase()));
  return Object.entries(t.gravados)
    .filter(([a, antes]) => !vistos.has(a.toLowerCase()) && !/^\.(?:scratch|armes)\//i.test(a) && hashDoArquivo(dir, a) !== antes)
    .map(([a]) => a);
}

/** As partes do diff que são destes arquivos, pelo nome exato: um nome com `[` não é padrão. */
const diffDosArquivos = (patch: string, arquivos: readonly string[]) => patch.split(/^(?=diff --git )/m).filter((p) => arquivosDoDiff(p).some((a) => arquivos.includes(a))).join("");

/** O nível deste trabalho tem revisão? Vale o que foi fixado no começo dele, e não o do projeto agora. */
export const pedeRevisao = (ctx: MsgCtx) => (ctx.regras?.revisao ?? "nenhuma") !== "nenhuma";

// ---------------------------------------------------------------- comandos do projeto

/** `npm t` roda o script `test` */
const APELIDOS: Record<string, string> = { t: "test", tst: "test" };

/**
 * Os scripts do `package.json` que estes comandos chamam, com `pre`, `post` e os que um chama do outro. Qualquer palavra igual
 * ao nome de um script conta: errar para mais só faz perguntar de novo.
 */
export function scriptsDosComandos(dir: string, comandos: readonly string[]): [nome: string, texto: string][] {
  let texto: string;
  try {
    texto = readFileSync(join(dir, "package.json"), "utf8");
  } catch {
    return [];
  }
  let scripts: Record<string, unknown>;
  try {
    scripts = (JSON.parse(texto) as { scripts?: Record<string, unknown> } | null)?.scripts ?? {};
  } catch {
    // ilegível: vale o arquivo inteiro, para qualquer mudança nele contar
    return [["package.json", texto]];
  }
  const nomes = Object.keys(scripts);
  const achados = new Map<string, string>();
  const visitar = (comando: string) => {
    for (const palavra of comando.split(/[\s"'`;&|()<>=]+/)) {
      const curinga = palavra.indexOf("*");
      const chamados = curinga > 0 ? nomes.filter((n) => n.startsWith(palavra.slice(0, curinga))) : [APELIDOS[palavra] ?? palavra];
      for (const n of chamados.flatMap((c) => [`pre${c}`, c, `post${c}`])) {
        const script = Object.hasOwn(scripts, n) ? scripts[n] : undefined;
        if (typeof script !== "string" || achados.has(n)) continue;
        achados.set(n, script);
        visitar(script);
      }
    }
  };
  comandos.forEach(visitar);
  return [...achados].sort(([a], [b]) => (a < b ? -1 : 1));
}

/** Muda quando muda um dos comandos ou o texto de um script que eles chamam: é a ela que a liberação do usuário fica presa. */
export function impressaoDosComandos(dir: string, comandos: readonly string[]): string {
  return createHash("sha256").update(JSON.stringify([comandos, scriptsDosComandos(dir, comandos)])).digest("hex");
}

// ---------------------------------------------------------------- conferências

/** antes da primeira gravação o usuário está esperando o trabalho começar */
const PRAZO_ANTES_MS = 120_000;
const PRAZO_MS = 300_000;

/** O que a última conferência viu, para o recibo. */
export interface Conferido {
  /** um por comando; vazio = o projeto não tem comando de teste; ausente = não chegaram a rodar */
  testes?: ResultadoDeTeste[];
  portao?: string;
  /** o que foi feito antes de uma espera em que a pasta foi mexida, como está agora: o diff da foto nova não o mostra */
  patchDeAntes?: string;
}

interface Rodado extends ResultadoDeTeste {
  saida: string;
}

const chaveDoContrato = (t: TrabalhoSalvo) => `${t.id} v${t.contrato?.versao} m${marcoQueVale(t)}`;

const citar = (f: FalhaDeTeste) => {
  const n = nomesDosTestes(f);
  return n.length ? n.slice(0, 10).map((x) => `“${clip(x, 120)}”`).join(", ") : `\`${f.comando}\``;
};

/** O que o código confere sem chamar modelo, e as notas do que ficou em aberto. */
export class Conferencia {
  private h: HostConversa;
  private ultima: Conferido = {};
  /**
   * Trabalho → impressão dos comandos liberados para ele, e é só aqui que "Só desta vez" fica: depois de reabrir o app, pergunta de
   * novo. Impressão diferente da guardada = um comando mudou no meio do trabalho.
   */
  private liberadosNo = new Map<string, string>();
  /** o contrato cujas provas rodaram depois da última conferência; ausente = a pasta mudou, ou elas ainda não rodaram */
  private provado?: string;

  constructor(private n: Nucleo) {
    this.h = n.h;
  }

  /**
   * Os testes como estavam antes da primeira gravação do trabalho, para saber no fim o que já falhava. Uma vez por trabalho; quem
   * chama espera. O que não rodou fica anotado, e a falha do fim sai como "não sei se já falhava antes".
   */
  async testarAntes(ctx: MsgCtx, signal: AbortSignal): Promise<void> {
    const t = ctx.trabalho;
    // depois de gravar já é tarde: a falha poderia ser deste trabalho
    if (!this.h.compararTestes || !t || t.ctx.testesDeAntes || ctx.escreveu) return;
    const r = await this.rodar(ctx, signal, { antes: true });
    if (!signal.aborted) t.ctx.testesDeAntes = r.map(({ saida: _, ...x }) => x);
  }

  /** O diff do que este trabalho fez antes de a foto ser trocada. Vazio = não há, ou não dá para ver. */
  async feitoAntes(t: TrabalhoSalvo | undefined): Promise<string> {
    if (!t?.fotoDeAntes || !t.fezAntes?.length) return "";
    return diffDosArquivos((await this.h.diff(t.fotoDeAntes).catch(() => undefined)) ?? "", t.fezAntes);
  }

  /**
   * Conferências sobre o que mudou desde a foto: portões do diff e testes do projeto. Não chama modelo. O que ficou em
   * aberto fica em `ctx.pendencias`, para o usuário saber mesmo quando nada volta ao agente. `falha` é só a que apareceu neste
   * trabalho, ou a que não dá para saber: a que já existia vai para o recibo.
   */
  async conferir(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { semComandos?: boolean } = {}): Promise<{ patch?: string; portao?: string; testes?: ResultadoDeTeste[]; falha?: { texto: string; assinatura: string } }> {
    ctx.pendencias = [];
    ctx.conferido = undefined;
    this.ultima = {};
    this.provado = undefined;
    const patch = snapshot ? await this.h.diff(snapshot) : undefined;
    // o que saiu do diff, porque a foto foi trocada ou porque o projeto manda ignorar, também quebra um teste
    const semDiff = !!ctx.ficouSemRevisao || !!ctx.trabalho?.fezAntes?.length || foraDoDiff(this.h.dir(), ctx.trabalho, patch).length > 0;
    if ((patch === undefined ? !ctx.escreveu : !patch.trim()) && !semDiff) {
      ctx.conferido = patch ?? SEM_FOTO;
      return { patch };
    }
    if (patch === undefined) ctx.pendencias.push("Não conferido: sem a foto de antes, não deu para olhar o que mudou (segredo no código e testes adulterados).");
    const patchDeAntes = await this.feitoAntes(ctx.trabalho);
    if (patchDeAntes) this.ultima.patchDeAntes = patchDeAntes;
    const portao = portoesDoDiff(patch ?? "") ?? portoesDoDiff(patchDeAntes);
    if (portao) {
      this.ultima.portao = portao;
      ctx.pendencias.push(`Não concluído. ${portao}`);
    }
    const temTestes = this.h.comandosDeTeste().length > 0;
    let falha: { texto: string; assinatura: string } | undefined;
    if (!temTestes) this.ultima.testes = [];
    else if (!o.semComandos && !signal.aborted) {
      const r = await this.rodar(ctx, signal);
      if (!signal.aborted) {
        this.ultima.testes = r.map(({ saida: _, ...x }) => x);
        falha = this.falhaDe(r, ctx);
      }
      for (const { comando } of r) if (ctx.recusados.has(comando)) ctx.pendencias.push(`Testes não conferidos: \`${comando}\` não rodou (sem aprovação, ou bloqueado pelo modo de permissão).`);
    }
    if (temTestes && (o.semComandos || signal.aborted)) ctx.pendencias.push("Testes não conferidos: você parou antes de terminarem.");
    // os testes podem gravar arquivos: o que vale como conferido é o estado depois deles
    if (!o.semComandos && !signal.aborted) ctx.conferido = (snapshot ? await this.h.diff(snapshot) : undefined) ?? patch ?? SEM_FOTO;
    return { patch, ...(portao ? { portao } : {}), ...(this.ultima.testes ? { testes: this.ultima.testes } : {}), ...(falha ? { falha } : {}) };
  }

  /**
   * As provas por comando do contrato, sempre depois de `conferir`: o teste que acabou de rodar não roda de novo. A situação de cada
   * item fica no contrato; volta só o que falhou neste trabalho.
   */
  async provas(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal): Promise<{ texto: string; assinatura: string } | undefined> {
    const t = ctx.trabalho;
    if (!t?.contrato || signal.aborted) return undefined;
    const { contrato } = t;
    const marco = marcoQueVale(t);
    const jaRodados = this.ultima.testes ?? [];
    const comandos = [...new Set(contrato.itens.flatMap((i) => (i.prova.tipo === "comando" && jaVale(i, marco) ? [i.prova.comando] : [])))].filter((c) => !jaRodados.some((r) => r.comando === c && r.situacao !== "nao-rodou"));
    if (comandos.some((c) => !ctx.recusados.has(c))) this.h.evento({ type: "narration", text: "Rodo os comandos que provam o que foi combinado." });
    const liberados = await this.liberar(comandos, ctx, signal, { provas: true });
    const ws = this.n.workspace(signal, { nome: "Armes (conferência)" }, { liberados });
    const r = await rodarProvas(contrato, ws, signal, { recusados: ctx.recusados, jaRodados, marco, limiteMs: PRAZO_MS, ...(t.ctx.testesDeAntes ? { antes: t.ctx.testesDeAntes } : {}) });
    // parado no meio: o que já estava conferido fica por conta de `fecharConferencias`
    if (signal.aborted) return undefined;
    t.contrato = r.contrato;
    this.provado = chaveDoContrato(t);
    // uma prova pode gravar arquivo, como um teste
    if (comandos.length && ctx.conferido !== undefined) ctx.conferido = (snapshot ? await this.h.diff(snapshot) : undefined) ?? ctx.conferido;
    if (!r.falhas.length) return undefined;
    const porComando = [...new Map(r.falhas.map((f) => [f.comando, f])).values()];
    for (const f of porComando) ctx.pendencias.push(`Prova do contrato falhando: \`${f.comando}\`.`);
    const itens = r.falhas.map((f) => `- ${f.id}: ${contrato.itens.find((i) => i.id === f.id)!.comportamento}`);
    const saidas = porComando.slice(0, 3).map((f) => `\`${f.comando}\`:\n${f.saida.slice(-1500)}`);
    return {
      texto: [`O que foi combinado ainda não funciona. Itens do contrato que falharam:\n${itens.join("\n")}`, ...saidas, "Corrija a causa. Trocar a prova por outra mais fraca não resolve: o recibo diz ao usuário que ela mudou."].join("\n\n"),
      assinatura: JSON.stringify(porComando.map((f) => [f.comando, f.assinatura])),
    };
  }

  /**
   * O laço pode sair sem passar pelas conferências (teto, pergunta, erro, Parar): confere o que faltou e devolve o que
   * ficou em aberto. Parado pelo usuário, não roda comandos nem chama modelo.
   */
  async fecharConferencias(snapshot: string | undefined, ctx: MsgCtx, signal: AbortSignal, o: { parado?: boolean; perguntou?: boolean; antesDoFim?: boolean }): Promise<Conferido & { notas: string[] }> {
    const atual = snapshot ? await this.h.diff(snapshot) : undefined;
    if (ctx.conferido !== (atual ?? SEM_FOTO)) await this.conferir(snapshot, ctx, signal, { semComandos: !!o.parado });
    const t = ctx.trabalho;
    // com uma pergunta aberta o trabalho ainda vai mudar: as provas ficam para o fim dele
    if (t?.contrato && !o.perguntou && this.provado !== chaveDoContrato(t)) {
      if (!o.parado) await this.provas(snapshot, ctx, signal);
      if (this.provado !== chaveDoContrato(t)) t.contrato = semConferir(t.contrato, "comando", (i) => (jaVale(i, marcoQueVale(t)) && i.situacao ? "Algo mudou depois da conferência, e o comando não rodou de novo." : undefined));
    }
    const mudou = atual === undefined ? ctx.escreveu : !!atual.trim();
    return { ...this.ultima, notas: [...ctx.pendencias, ...(pedeRevisao(ctx) ? this.notasDaRevisao(ctx, signal, mudou, o) : [])] };
  }

  private notasDaRevisao(ctx: MsgCtx, signal: AbortSignal, mudou: boolean, o: { perguntou?: boolean; antesDoFim?: boolean }): string[] {
    const notas: string[] = [];
    if (ctx.ficouSemRevisao) notas.push("Não revisado: o que foi feito antes da pergunta ficou fora, porque a pasta mudou enquanto ela esperava.");
    if (!mudou) return notas;
    if (ctx.semRevisao) notas.push(`Não revisado: ${ctx.semRevisao}.`);
    else if (!ctx.houveRevisao)
      notas.push(o.perguntou ? "Ainda não revisado: a revisão vem quando o trabalho terminar, depois da sua resposta." : `Não revisado: ${signal.aborted ? "você parou antes" : "parei antes de chamar o Revisor"}.`);
    else if ((o.antesDoFim || signal.aborted) && !o.perguntou && !ctx.revisado) notas.push("O que mudou depois da revisão não foi revisado.");
    else if (ctx.revisaoParcial) notas.push("Revisão incompleta: o Revisor parou antes de terminar.");
    return notas;
  }

  /** A falha que volta ao Chefe, com o texto dele; e as notas do que falha, novo ou antigo. */
  private falhaDe(r: readonly Rodado[], ctx: MsgCtx): { texto: string; assinatura: string } | undefined {
    const { novas, antigas, semSaber } = compararTestes(ctx.trabalho?.ctx.testesDeAntes, r);
    for (const f of antigas) ctx.pendencias.push(`Já falhava antes deste trabalho: \`${f.comando}\`.`);
    const f = novas[0] ?? semSaber[0];
    if (!f) return undefined;
    ctx.pendencias.push(`Testes falhando: \`${f.comando}\`.`);
    const { saida, assinatura } = r.find((x) => x.comando === f.comando)!;
    const velha = antigas.find((x) => x.comando === f.comando);
    const texto = [
      `Os testes do projeto falharam (\`${f.comando}\`). Corrija a causa e confira de novo.`,
      velha ? `Falhas novas: ${citar(f)}. Já falhavam antes deste trabalho, e não são para consertar agora: ${citar(velha)}.` : "",
      this.h.compararTestes && semSaber.includes(f) ? "Não sei se isto já falhava antes deste trabalho. Se a causa não for a sua mudança, não conserte: diga ao usuário." : "",
      saida.slice(-3000),
    ];
    return { texto: texto.filter(Boolean).join("\n\n"), assinatura: JSON.stringify([f.comando, assinatura]) };
  }

  /**
   * Um resultado por comando do projeto. `antes`: todos rodam, com prazo curto, e estourar o prazo não diz nada. No fim, a
   * primeira falha que não é antiga encerra a rodada: dos que vêm depois não se sabe.
   */
  private async rodar(ctx: MsgCtx, signal: AbortSignal, o: { antes?: boolean } = {}): Promise<Rodado[]> {
    const comandos = this.h.comandosDeTeste();
    if (!comandos.length) return [];
    const liberados = await this.liberar(comandos, ctx, signal);
    if (o.antes && comandos.some((c) => !ctx.recusados.has(c) && this.decisao(c) !== "deny")) this.h.evento({ type: "narration", text: "Antes de mudar, vejo se os testes do projeto passam." });
    // sem `rede`: comando de rede escondido aqui é negado na hora. Quem chama vê `signal.aborted`
    const ws = this.n.workspace(signal, { nome: "Armes (conferência)" }, { liberados });
    const r: Rodado[] = [];
    let chega = false;
    for (const comando of comandos) {
      let x: Rodado = { comando, situacao: "nao-rodou", assinatura: [], saida: "" };
      if (!chega && !signal.aborted && !ctx.recusados.has(comando)) {
        const saida = await ws.execAsync("bash", { command: comando, timeout_ms: o.antes ? PRAZO_ANTES_MS : PRAZO_MS }, { signal });
        const { resultado } = classificarComando("bash", { command: comando }, saida, { forcarVerificacao: true });
        if (signal.aborted) chega = true;
        else if (resultado === "recusado") ctx.recusados.add(comando);
        else if (resultado === "passou") x = { ...x, situacao: "passou", saida };
        else if (resultado === "falhou") x = { ...x, situacao: "falhou", assinatura: assinaturaDaFalha(comando, saida), saida };
        else if (resultado === "incerto") x = { ...x, assinatura: [SEM_TESTES], saida };
        // a saída cortada muda a cada vez: a assinatura é o próprio estouro
        else if (resultado === "tempo" && !o.antes) x = { ...x, situacao: "falhou", assinatura: [`erro: ${clip(comando, 200)} não terminou a tempo`], saida };
        if (!o.antes && x.situacao === "falhou") {
          const c = compararTestes(ctx.trabalho?.ctx.testesDeAntes, [x]);
          chega = c.novas.length + c.semSaber.length > 0;
        }
      }
      r.push(x);
    }
    return r;
  }

  /** o que a política do modo de permissão diz do comando; rede é sempre negada aqui */
  private decisao(comando: string) {
    return decideTool("bash", { command: comando }, this.h.dir(), policyForMode(this.h.modoPermissao())).action;
  }

  /**
   * Os comandos que a política manda perguntar e o usuário liberou, com um cartão só para todos. Os que ele não quis entram em
   * `ctx.recusados`: neste trabalho não se pergunta de novo. Sem `compararTestes`, cada comando pede a permissão dele ao rodar.
   * As provas do contrato (`provas`) têm o ok delas, que só vale neste trabalho: o "sempre" é dos comandos do projeto.
   */
  private async liberar(comandos: readonly string[], ctx: MsgCtx, signal: AbortSignal, o: { provas?: boolean } = {}): Promise<string[]> {
    if (!this.h.compararTestes) return [];
    const dir = this.h.dir();
    const pedem = comandos.filter((c) => !ctx.recusados.has(c) && this.decisao(c) === "ask");
    if (!pedem.length) return [];
    const impressao = impressaoDosComandos(dir, pedem);
    const trabalho = `${ctx.trabalho?.id ?? ctx.id}${o.provas ? " provas" : ""}`;
    const antes = this.liberadosNo.get(trabalho);
    if (antes !== impressao && !this.h.conferenciaLiberada?.(impressao)) {
      const r = await this.n.cartoes.pedirConferencia(pedem, scriptsDosComandos(dir, pedem), { mudou: antes !== undefined, sempre: !o.provas && !!this.h.liberarConferencia, ...(o.provas ? { provas: true } : {}) }, signal);
      if (r === "nao") for (const c of pedem) ctx.recusados.add(c);
      if (r === "nao" || r === "parado") return [];
      if (r === "sempre") this.h.liberarConferencia?.(impressao);
    }
    this.liberadosNo.set(trabalho, impressao);
    return pedem;
  }
}
