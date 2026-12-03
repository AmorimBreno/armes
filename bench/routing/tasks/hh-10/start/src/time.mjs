export const MINUTE = 60000;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function parseIso(s) {
  if (typeof s !== "string" || !ISO.test(s)) return NaN;
  return Date.parse(s);
}

export const floorMinute = (ms) => Math.floor(ms / MINUTE) * MINUTE;
export const toIso = (ms) => new Date(ms).toISOString();
