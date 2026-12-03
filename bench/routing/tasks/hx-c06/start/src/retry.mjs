import { randomUUID } from "node:crypto";

const MAX_ATTEMPTS = 3;

// Cobra com retentativa em caso de erro transitório (5xx ou exceção de rede).
export async function chargeWithRetry(client, payload) {
  let last;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const key = randomUUID();
    try {
      const res = await client.post("/charge", payload, { "idempotency-key": key });
      if (res.status < 500) return res;
      last = res;
    } catch (err) {
      last = { status: 599, body: { error: err.message } };
    }
  }
  return last;
}
