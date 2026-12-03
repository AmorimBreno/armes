# suporte-sla

Relatório de tickets de suporte.

```
node src/cli.mjs report  --config config.json --tickets tickets.json --now 2024-05-06T15:30:00Z
node src/cli.mjs summary --config config.json --tickets tickets.json --now 2024-05-06T15:30:00Z
```

## Configuração

```json
{
  "calendars": [
    { "id": "br", "utcOffsetMin": -180,
      "hours": { "mon": [["09:00", "18:00"]], "tue": [["09:00", "18:00"]] },
      "holidays": ["2024-05-01"] },
    { "id": "24x7", "utcOffsetMin": 0, "hours": { "sun": [["00:00","24:00"]], "mon": [["00:00","24:00"]] } }
  ],
  "policies": {
    "P1": { "calendar": "24x7", "firstResponse": 30,  "resolution": 240 },
    "P2": { "calendar": "br",   "firstResponse": 60,  "resolution": 480 },
    "P3": { "calendar": "br",   "firstResponse": 240, "resolution": 1440 },
    "P4": { "calendar": "br",   "firstResponse": 480, "resolution": 2400 }
  }
}
```

Dias sem entrada em `hours` ficam fechados (o exemplo acima abreviou os dias). `holidays` são datas locais do calendário (AAAA-MM-DD). Metas em minutos úteis.

## Tickets

```json
{ "id": "T-1", "events": [
  { "at": "2024-05-06T12:00:00Z", "type": "created", "priority": "P2" },
  { "at": "2024-05-06T13:00:00Z", "type": "reply", "by": "agent" },
  { "at": "2024-05-06T14:00:00Z", "type": "status", "status": "pending_customer" }
] }
```

Tipos de evento: `created` (primeiro e único), `reply` (`by`: `agent` ou `customer`), `status` (`open`, `pending_customer`, `resolved`) e `priority` (`priority`: P1 a P4).

## SLA

Cada ticket tem dois relógios, de primeira resposta e de resolução, contados em minutos de calendário aberto. O relógio da primeira resposta para quando um agente responde. O de resolução para quando o ticket é resolvido. Os relógios ficam pausados enquanto o ticket espera o cliente. A prioridade define o calendário e as metas; se a prioridade mudar, o que já foi contado vale e o resto passa a seguir a nova prioridade.

O relatório mostra o estado de cada relógio (correndo, pausado, cumprido, estourado), quanto falta e quando vence. Tickets mais urgentes aparecem primeiro. Tickets "em risco" são os que já consumiram boa parte do prazo (cerca de 75%).

O `summary` conta quantos relógios estão em cada estado e quantos tickets estão em risco.
