import { fromArray } from "./source.mjs";
import { map, batch } from "./stages.mjs";
import { collect } from "./sink.mjs";

export function runJobs(jobs, { concurrency = 1, batchSize = 0 } = {}) {
  let s = map(fromArray(jobs.map((job) => ({ job }))), ({ job }) => job(), { concurrency });
  if (batchSize > 0) s = batch(s, batchSize);
  return collect(s);
}
