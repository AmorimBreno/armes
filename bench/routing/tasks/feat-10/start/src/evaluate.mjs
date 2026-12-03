export function isEnabled(config, flagName, ctx = {}) {
  const flag = config.flags[flagName];
  if (!flag) return false;
  return flag.enabled;
}
