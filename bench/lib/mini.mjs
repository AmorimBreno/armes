// Mini executor de casos de verificação (sem dependências). Cada caso: [feature, nome, fn async].
import assert from "node:assert/strict";
export { assert };
export async function runCases(cases) {
  const features = {};
  const failures = [];
  for (const [feature, name, fn] of cases) {
    const f = (features[feature] ??= { passed: 0, total: 0 });
    f.total++;
    try {
      await Promise.race([fn(), new Promise((_, r) => setTimeout(() => r(new Error("timeout 5s")), 5000))]);
      f.passed++;
    } catch (e) {
      failures.push(`${feature}/${name}: ${String(e.message).split("\n")[0].slice(0, 160)}`);
    }
  }
  const passed = Object.values(features).reduce((s, f) => s + f.passed, 0);
  const total = Object.values(features).reduce((s, f) => s + f.total, 0);
  const featuresWorking = Object.values(features).filter((f) => f.passed === f.total).length;
  return { passed, total, score: total ? +(100 * passed / total).toFixed(1) : 0, features, featuresWorking, featuresTotal: Object.keys(features).length, failures };
}
