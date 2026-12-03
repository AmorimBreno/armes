import { parseConfig, stringifyConfig } from "./config.mjs";
import { isEnabled } from "./evaluate.mjs";

export function run(argv, configText) {
  const config = parseConfig(configText);
  const [cmd, ...rest] = argv;
  if (cmd === "eval") {
    const ctx = { groups: [] };
    for (let i = 1; i < rest.length; i++) {
      if (rest[i] === "--user") ctx.userId = rest[++i];
      else if (rest[i] === "--group") ctx.groups.push(rest[++i]);
    }
    return String(isEnabled(config, rest[0], ctx));
  }
  if (cmd === "dump") return stringifyConfig(config);
  throw new Error(`unknown command: ${cmd}`);
}
