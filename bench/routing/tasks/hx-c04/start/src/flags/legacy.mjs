export function isEnabled(flag, ctx) {
  return Boolean(ctx.legacyFlags?.[flag]);
}
