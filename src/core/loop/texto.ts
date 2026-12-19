import { parseDiffUnificado } from "./escopo.js";

/**
 * Anti-slop de texto (VERI-17) e checagem de termos a evitar do glossário (CONT-11).
 * Módulo 100% puro, sem LLM e sem rede (US$ 0).
 */

export interface AchadoTexto {
  tipo: "marketing_vazio" | "texto_exemplo" | "emoji_icone" | "hesitacao_decisao" | "enchimento" | "termo_evitar";
  duro: boolean;
  arquivo?: string;
  linha?: number;
  trecho: string;
  mensagem: string;
}

export interface RelatorioTexto {
  duros: AchadoTexto[];
  avisos: AchadoTexto[];
}

const MARKETING_VAZIO_RE = /\b(revolucion[áa]ri[oa]|game[- ]changer|pr[óo]ximo n[íi]vel|solu[çc][aã]o definitiva|turbinar sua produtividade|clique aqui|click here|saiba mais aqui)\b/i;
const TEXTO_EXEMPLO_RE = /\b(lorem ipsum|dolor sit amet|john doe|jane doe|foo bar|exemplo@exemplo\.com|example\.com\/fake|placeholder text|texto de exemplo)\b/i;
const EMOJI_ICONE_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const HESITACAO_RE = /\b(talvez|provavelmente|a ver|vamos ver depois|podemos decidir depois|quem sabe|ainda n[aã]o sei)\b/i;
const ENCHIMENTO_RE = /\b(com certeza!?|excelente pergunta!?|claro,\s*aqui est[aá]|espero que ajude|conforme solicitado acima)(?=$|[\s.,!?:;])/i;

const UI_EXT_RE = /\.(tsx|jsx|html|vue|svelte|js|ts)$/i;
const UI_ATTR_OR_TEXT_RE = /(aria-label|placeholder|title|alt)\s*=\s*["'`][^"'`]+["'`]|>[^<>{}]{2,}</;

export interface TermoGlossario {
  termo: string;
  evitar: string[];
}

/**
 * Analisa linhas adicionadas no diff procurando anti-slop de texto (VERI-17) e termos a evitar do glossário (CONT-11).
 * - Na fase `detalhes` (`faseDetalhes: true`), texto de exemplo visível (`lorem ipsum`, `John Doe`) é achado **duro**.
 */
export function analisarTextoNoDiff(
  patch: string,
  opts: { faseDetalhes?: boolean; glossario?: readonly TermoGlossario[] } = {},
): RelatorioTexto {
  const duros: AchadoTexto[] = [];
  const avisos: AchadoTexto[] = [];
  const arquivos = parseDiffUnificado(patch);
  const gloss = opts.glossario ?? [];

  for (const arq of arquivos) {
    const ehUi = UI_EXT_RE.test(arq.caminho) && !/\.(test|spec)\./i.test(arq.caminho);
    for (const h of arq.hunks) {
      for (const l of h.linhas) {
        if (l.tipo !== "+") continue;
        const texto = l.texto;
        const numLinha = l.linhaNova ?? h.inicioNovo;

        if (ehUi) {
          const exMatch = TEXTO_EXEMPLO_RE.exec(texto);
          if (exMatch) {
            const ach: AchadoTexto = {
              tipo: "texto_exemplo",
              duro: !!opts.faseDetalhes,
              arquivo: arq.caminho,
              linha: numLinha,
              trecho: exMatch[0],
              mensagem: `Texto de exemplo visível (“${exMatch[0]}”) em ${arq.caminho}:${numLinha}.`,
            };
            (ach.duro ? duros : avisos).push(ach);
          }

          const mkMatch = MARKETING_VAZIO_RE.exec(texto);
          if (mkMatch) {
            avisos.push({
              tipo: "marketing_vazio",
              duro: false,
              arquivo: arq.caminho,
              linha: numLinha,
              trecho: mkMatch[0],
              mensagem: `Texto genérico/marketing vazio (“${mkMatch[0]}”) em ${arq.caminho}:${numLinha}.`,
            });
          }

          if (UI_ATTR_OR_TEXT_RE.test(texto) && EMOJI_ICONE_RE.test(texto)) {
            avisos.push({
              tipo: "emoji_icone",
              duro: false,
              arquivo: arq.caminho,
              linha: numLinha,
              trecho: texto.trim().slice(0, 80),
              mensagem: `Emoji usado no lugar de ícone em ${arq.caminho}:${numLinha}.`,
            });
          }
        }

        // CONT-11: busca termos `evitar` do glossário nas linhas adicionadas
        for (const item of gloss) {
          for (const ev of item.evitar) {
            const limpo = ev.trim();
            if (!limpo) continue;
            const esc = limpo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            if (new RegExp(`\\b${esc}\\b`, "i").test(texto)) {
              avisos.push({
                tipo: "termo_evitar",
                duro: false,
                arquivo: arq.caminho,
                linha: numLinha,
                trecho: limpo,
                mensagem: `Termo a evitar “${limpo}” usado em ${arq.caminho}:${numLinha} (prefira “${item.termo}”).`,
              });
            }
          }
        }
      }
    }
  }

  return { duros, avisos };
}

/** Verifica hesitação em seções de decisão de um plano ou frase de enchimento em `resumo`/`perguntar` (VERI-17). */
export function analisarTextoAgente(texto: string, contexto: "decisao" | "resumo" | "pergunta"): AchadoTexto[] {
  const out: AchadoTexto[] = [];
  if (contexto === "decisao") {
    const m = HESITACAO_RE.exec(texto);
    if (m) {
      out.push({
        tipo: "hesitacao_decisao",
        duro: false,
        trecho: m[0],
        mensagem: `Hesitação (“${m[0]}”) em seção de decisão — transforme em pendência ou pergunta.`,
      });
    }
  } else {
    const m = ENCHIMENTO_RE.exec(texto);
    if (m) {
      out.push({
        tipo: "enchimento",
        duro: false,
        trecho: m[0],
        mensagem: `Frase de preenchimento (“${m[0]}”) em ${contexto}.`,
      });
    }
  }
  return out;
}
