export function runPipeline(rules, order) {
  const ctx = { order };
  for (const rule of rules) rule.apply(ctx);
  return ctx;
}
