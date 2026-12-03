import { JournalCorruptError } from "./errors.mjs";

const keyOf = (runId) => `${runId}.jsonl`;

export async function openJournal(storage, runId) {
  const key = keyOf(runId);
  let raw = await storage.read(key);
  if (raw !== "" && !raw.endsWith("\n")) {
    raw = raw.slice(0, raw.lastIndexOf("\n") + 1);
    await storage.write(key, raw);
  }
  const records = [];
  const lines = raw.split("\n");
  lines.pop();
  for (let i = 0; i < lines.length; i++) {
    try {
      records.push(JSON.parse(lines[i]));
    } catch {
      throw new JournalCorruptError(`linha ${i + 1} inválida`);
    }
  }
  return {
    records,
    async append(rec) {
      await storage.append(key, JSON.stringify(rec) + "\n");
    },
  };
}
