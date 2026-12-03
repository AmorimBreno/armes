import { json } from "./http-util.mjs";

const CURRENCIES = new Set(["BRL", "USD", "EUR"]);

export function validateChargeBody(body) {
  const errors = [];
  if (body === null || typeof body !== "object") return ["corpo inválido"];
  if (!Number.isInteger(body.cents) || body.cents <= 0) errors.push("cents deve ser inteiro positivo");
  if (body.cents > 5_000_000) errors.push("cents acima do máximo");
  if (!CURRENCIES.has(body.currency)) errors.push("moeda não suportada");
  if (typeof body.customerId !== "string" || body.customerId.length === 0) errors.push("customerId obrigatório");
  return errors;
}

export function rejectInvalid(body) {
  const errors = validateChargeBody(body);
  return errors.length ? json(422, { errors }) : null;
}
