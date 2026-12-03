// Gateway de pagamentos (lado servidor). Contrato: o cliente DEVE reenviar o mesmo
// Idempotency-Key em retentativas; o servidor deduplica por essa chave.
const seen = new Map();
let nextId = 1;

export function charge(req) {
  const key = req.headers["idempotency-key"];
  if (!key) return { status: 400, body: { error: "idempotency-key obrigatório" } };
  if (seen.has(key)) return seen.get(key);
  const result = { status: 201, body: { chargeId: nextId++, cents: req.body.cents } };
  seen.set(key, result);
  return result;
}

export function chargesCount() { return nextId - 1; }
