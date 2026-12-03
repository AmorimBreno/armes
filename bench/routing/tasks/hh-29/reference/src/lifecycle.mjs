import { resetConfig } from "./config.mjs";
import { resetState } from "./state.mjs";

export function resetAll() {
  resetState();
  resetConfig();
}
