// Camada 1: ingestão. Ver TASK.md, seção 2.
export class IngestError extends Error {}
export function splitTarget(target) { throw new Error('não implementado'); }
export function parseDurationMs(v) { throw new Error('não implementado'); }
export function parseCLF(line) { throw new Error('não implementado'); }
export function parseJSONLine(line) { throw new Error('não implementado'); }
export function parseLogfmt(line) { throw new Error('não implementado'); }
export function detectFormat(line) { throw new Error('não implementado'); }
export function ingest(text, options = {}) { throw new Error('não implementado'); }
