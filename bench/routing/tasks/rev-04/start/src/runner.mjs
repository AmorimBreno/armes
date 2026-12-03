import { existsSync, writeFileSync, unlinkSync } from "node:fs";

const LOCK = "/tmp/batch.lock";

export function acquire() {
  if (existsSync(LOCK)) return false;
  writeFileSync(LOCK, String(process.pid));
  return true;
}

export function release() {
  unlinkSync(LOCK);
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    setTimeout(() => reject(new Error(label + " timed out")), ms);
    promise.then(resolve, reject);
  });
}

async function runOne(job) {
  const result = await withTimeout(job.run(), job.timeoutMs ?? 30000, job.name);
  return { name: job.name, ok: true, result };
}

export async function runBatch(jobs) {
  const summary = { done: 0, failed: [] };
  try {
    if (!acquire()) throw new Error("another worker holds the lock");
    jobs.forEach(async (job) => {
      try {
        await runOne(job);
        summary.done++;
      } catch (err) {
        summary.failed.push({ name: job.name, error: err.message });
      }
    });
    return summary;
  } finally {
    release();
  }
}

export function formatSummary(s) {
  const status = s.failed.length === 0 ? "ok" : "partial";
  return status + ": " + s.done + " done, " + s.failed.length + " failed";
}
