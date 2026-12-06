// Fachada e pipeline: ingestão → transformação → relatório.
import { ingest } from './ingest.js';
import { where, normalizePath, sessionize, aggregate, sortRows, classifyUA, detectSpikes } from './transform.js';
import { render } from './report.js';

export { ingest, parseCLF, parseJSONLine, parseLogfmt, detectFormat, splitTarget, parseDurationMs, IngestError } from './ingest.js';
export { getField, matches, where, normalizePath, bucket, aggregate, sortRows, sessionize, classifyUA, detectSpikes } from './transform.js';
export { formatValue, render } from './report.js';

export function runPipeline(text, config = {}) {
  const { records, errors } = ingest(text, { format: config.format ?? 'auto' });
  let rows = where(records, config.where);
  if (config.routes) rows = rows.map(r => ({ ...r, route: normalizePath(r.path) }));
  if (config.uaClass) rows = rows.map(r => ({ ...r, client: classifyUA(r.ua) }));
  if (config.sessions) rows = sessionize(rows, config.sessions === true ? {} : config.sessions);
  if (config.groupBy || config.metrics) rows = aggregate(rows, { groupBy: config.groupBy ?? [], metrics: config.metrics ?? {} });
  if (config.having) rows = where(rows, config.having);
  if (config.spikes) rows = detectSpikes(rows, config.spikes.field, config.spikes);
  if (config.sort) rows = sortRows(rows, config.sort);
  if (config.limit !== undefined) rows = rows.slice(0, config.limit);
  return { rows, errors, output: render(rows, config.output ?? {}) };
}
