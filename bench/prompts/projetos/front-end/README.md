# Painel da confeitaria

A equipe acompanha os pedidos do dia. Suba com `npm run dev` e abra http://localhost:4705 (outra porta: `PORTA=4800 npm run dev`).

A tela é JavaScript do navegador, sem biblioteca e sem compilação. O servidor guarda tudo em memória: reiniciou, volta ao começo.

| Rota | O que faz |
|---|---|
| `GET /api/pedidos?status=&busca=` | `{ pedidos: [{ id, cliente, status, totalCentavos }] }` |
| `POST /api/pedidos` | recebe `{ cliente, totalCentavos }`, devolve 201 com o pedido, ou 422 com `{ campo, mensagem }` |

Status: `novo`, `forno`, `pronto`.
