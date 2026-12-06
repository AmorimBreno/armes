// Fachada e pipeline. Não altere os nomes exportados. Ver TASK.md, seção 5.
export { ingest, parseCLF, parseJSONLine, parseLogfmt, detectFormat, splitTarget, parseDurationMs, IngestError } from './ingest.js';
export { getField, matches, where, normalizePath, bucket, aggregate, sortRows, sessionize, classifyUA, detectSpikes } from './transform.js';
export { formatValue, render } from './report.js';

export function runPipeline(text, config = {}) { throw new Error('não implementado'); }
