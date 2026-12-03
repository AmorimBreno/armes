# Pesquisa de stack da interface (2026-12-03): PROPOSTA, ainda não aprovada pelo Breno

Resumo da pesquisa "Interface desktop moderna do harness" (documento completo, só para o Breno: https://claude.ai/artifact/G8ryGMv6VoVqc4rGbok4TK). Tratar tudo abaixo como **proposta** até a entrevista (T19) e a aprovação das telas (T20). Itens não verificados na pesquisa: licenças do Pierre Diffs e do dockview, números de tamanho de bundle, página nova do AI Elements no shadcn/ui.

| Peça | Recomendação da pesquisa | Hoje no código |
|---|---|---|
| Casca | Electron + React + TypeScript (Tauri perdeu: sidecar Node, webviews diferentes; fork do VS Code e GPUI descartados para dev solo) | Electron 45.3.1 fixo + React 19 + Vite (`ui/`) |
| Núcleo → UI | Núcleo TS local com **log de eventos por sessão**, entregue por **HTTP + SSE**; comandos por POST | Já é assim (`src/server/server.ts`), com um único log global |
| Vocabulário de eventos | Modelo próprio no vocabulário do **ACP**; ACP/stdio só nas bordas para agentes de terceiros; AG-UI e AI SDK só como saídas opcionais | Eventos próprios simples (`ArmesEvent`) |
| Chat | assistant-ui | chat próprio em `ui/src/App.tsx` |
| Layout | dockview (painéis) | duas colunas fixas |
| Diff | Pierre Diffs | não existe |
| Terminal | xterm.js | não existe |
| Artefatos / preview | iframe sandbox (`srcdoc`, sem `allow-same-origin`) | não existe |
| Grafo | React Flow | faixa simples do workflow |

Decisão do Breno que vale sempre: **não será TUI**; o app deve ser moderno e bonito, nível Claude Code desktop / Cursor / Antigravity, e exatamente como ele quer (ver `HANDOFF.md` seção 5, T19 a T21).
