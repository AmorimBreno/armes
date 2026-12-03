/** Estimativa de tokens: ~3,5 caracteres por token (texto misto código/português). É uma ESTIMATIVA, não contagem do provedor. */
export const CHARS_PER_TOKEN = 3.5;
export const est = (s: string): number => Math.ceil(s.length / CHARS_PER_TOKEN);
