import { parseConfig, stringifyConfig } from "./config.mjs";
import { isEnabled } from "./evaluate.mjs";

export function run(argv, configText) {
  const config = parseConfig(configText);
  const [cmd, ...rest] = argv;
  if (cmd === "eval") {
    return String(isEnabled(config, rest[0], {}));
  }
  if (cmd === "dump") return stringifyConfig(config);
  throw new Error(`unknown command: ${cmd}`);
}
