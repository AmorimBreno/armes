// Fachada e pipeline. Não altere os nomes exportados. Ver TASK.md, seção 5.
import { ingest } from './ingest.js';
import { where, normalizePath, aggregate, sortRows, sessionize, classifyUA, detectSpikes } from './transform.js';
import { render } from './report.js';

export { ingest, parseCLF, parseJSONLine, parseLogfmt, detectFormat, splitTarget, parseDurationMs, IngestError } from './ingest.js';
export { getField, matches, where, normalizePath, bucket, aggregate, sortRows, sessionize, classifyUA, detectSpikes } from './transform.js';
export { formatValue, render } from './report.js';

export function runPipeline(text, config = {}) {
  const { records, errors } = ingest(text, { format: config.format ?? 'auto' });

  let recs = records;
  if (config.where !== undefined) recs = where(recs, config.where);
  if (config.routes) recs = recs.map((r) => ({ ...r, route: normalizePath(r.path) }));
  if (config.uaClass) recs = recs.map((r) => ({ ...r, client: classifyUA(r.ua) }));

  let rows = recs;
  if (config.sessions) {
    rows = sessionize(recs, config.sessions === true ? {} : config.sessions);
  }
  if (config.groupBy || config.metrics) {
    rows = aggregate(rows, { groupBy: config.groupBy ?? [], metrics: config.metrics ?? {} });
  }
  if (config.having !== undefined) rows = where(rows, config.having);
  if (config.spikes) {
    const { field, window, factor } = config.spikes;
    rows = detectSpikes(rows, field, { window, factor });
  }
  if (config.sort) rows = sortRows(rows, Array.isArray(config.sort) ? config.sort : [config.sort]);
  if (config.limit !== undefined) rows = rows.slice(0, config.limit);

  const output = render(rows, config.output ?? {});
  return { rows, errors, output };
}
