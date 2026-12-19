import type { ResumoEvidencias } from "../../projects/evidencias.js";
import { ehArquivoTeste } from "./detectors.js";

/**
 * Primeiro movimento por tipo de tarefa (EXEC-08a).
 * Roda no `concluir_tarefa` sobre o livro de evidências e os arquivos do diff (US$ 0):
 * - `correcao`: exige teste novo ou alterado, falha registrada após editar o teste e antes da última edição de produção, e verde no fim.
 * - `alteracao`: exige verificação/teste cobrindo os arquivos alterados e verde no fim.
 * - `refatoracao`: exige base verde antes e testes intocados (sem editar arquivos de teste) + verde no fim.
 * - `nova`: exige teste novo (salvo `visual` e `documento`) + verde no fim.
 * - Na `economica`: só registra aviso, nunca bloqueia.
 */

export type TipoTarefa = "nova" | "correcao" | "alteracao" | "refatoracao" | "visual" | "documento";

export interface ResultadoPrimeiroMovimento {
  ok: boolean;
  bloqueante: boolean;
  dividaAnterior?: boolean;
  motivos: string[];
}

export function verificarPrimeiroMovimento(o: {
  tipo: TipoTarefa;
  arquivosAlterados: readonly string[];
  evidencias: ResumoEvidencias;
  nivel?: "economica" | "equilibrada" | "forte";
}): ResultadoPrimeiroMovimento {
  const nivel = o.nivel ?? "equilibrada";
  if (o.tipo === "visual" || o.tipo === "documento") {
    return { ok: true, bloqueante: false, motivos: [] };
  }

  const dividaAnterior = o.evidencias.estadoAntesPrimeiraEdicao?.resultado === "fail";
  const motivos: string[] = [];
  const arqsTeste = o.arquivosAlterados.filter((f) => ehArquivoTeste(f));
  const arqsProd = o.arquivosAlterados.filter((f) => !ehArquivoTeste(f));
  const temVerdeFinal = !!o.evidencias.ultimoVerdeAposUltimaEdicao;

  if (o.tipo === "correcao") {
    if (arqsTeste.length === 0) {
      motivos.push("Tarefa de correção exige ao menos um teste novo ou alterado reproduzindo o defeito.");
    }
    if (!o.evidencias.primeiroVermelhoAposTeste) {
      motivos.push("Tarefa de correção exige evidência do teste falhando (ciclo vermelho) antes da correção.");
    }
    if (!temVerdeFinal) {
      motivos.push("Falta verificação passando (verde) depois da última edição.");
    }
  } else if (o.tipo === "refatoracao") {
    if (arqsTeste.length > 0) {
      motivos.push(`Refatoração não deve alterar arquivos de teste (${arqsTeste.join(", ")}).`);
    }
    if (!temVerdeFinal) {
      motivos.push("Refatoração exige suíte verde após a última edição.");
    }
  } else if (o.tipo === "alteracao") {
    if (!temVerdeFinal) {
      motivos.push("Tarefa de alteração exige verificação passando após a última edição.");
    }
  } else if (o.tipo === "nova") {
    if (arqsProd.length > 0 && arqsTeste.length === 0) {
      motivos.push("Funcionalidade nova em código exige ao menos um arquivo de teste novo ou atualizado.");
    }
    if (!temVerdeFinal) {
      motivos.push("Funcionalidade nova exige verificação passando após a última edição.");
    }
  }

  const ok = motivos.length === 0;
  return {
    ok,
    bloqueante: !ok && nivel !== "economica",
    ...(dividaAnterior ? { dividaAnterior: true } : {}),
    motivos,
  };
}
