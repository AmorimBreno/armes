# Handoff: do Antigravity para o Claude Code (2026-12-08)

> **Nota (histórico / regra de git atualizada — D1):** registro histórico de 2026-12-08 (os arquivos citados já foram integrados em `src/workbench/` e testados). **O branch ativo confirmado pelo dono é `main`** (a antiga regra de commit na `base-harness` não vale mais). O plano vigente está em [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](docs/PLANO-FLUXO-DESENVOLVIMENTO.md).

Este arquivo documenta o que o Antigravity deixou em 2026-12-08, o que faltava naquela data, a ordem sugerida e como rodar e medir. Leia junto com `README.md` e `docs/PLANO-FLUXO-DESENVOLVIMENTO.md`.

## 1. O que veio do Antigravity (e está neste commit)

Os arquivos estavam só numa cópia local do Antigravity. Foram trazidos sem alteração (apenas CRLF para LF). `tsc --noEmit` passa. **Nenhum deles é importado por código existente ainda**; são peças soltas, sem testes.

| Arquivo | O que é | Estado |
|---|---|---|
| `src/agent/profile.ts` | Perfil único da v17 (`AGENT_PROFILE_V17`: ferramentas ricas, paridade, truncar 30k, testar antes de parar, prefixo estável, raciocínio medium, 30 turnos), ferramentas (`TOOLS`, `RICH_TOOLS`, `PARITY_RICH_TOOLS`, `profileTools`), bloco `<ambiente>` (`buildAmbienteBlock`) e spill de saída grande em `.scratch/` (`createScratchSpill`). | Escrito. **Não ligado** a `live.ts`, `tool-events.ts` nem `session.ts`. Precisa conferir que reproduz exatamente a v17 do `bench/vs-claude-code/armes-config.ts` antes de trocar. |
| `src/workbench/project-context.ts` | `loadProjectContext`: lê o contexto do projeto (CLAUDE.md, AGENTS.md etc.) com lista de caminhos bloqueados (`isBlockedProjectContextPath`). | Escrito. Sem teste, sem manifesto. |
| `src/workbench/ecc-sanitizer.ts` | Lista de bloqueio do ECC (`ECC_BLOCKLIST`), `isBlockedEccArtifact`, `sanitizeEccMarkdown`, `verifyEccManifest`. Nunca executa nada do ECC. | Escrito. Sem teste. |
| `scripts/import-ecc.mjs` | Importador estático: `--sync-manifest`, `--verify`, `--import <pasta>`. Só `node:fs` e `node:crypto`; rejeita scripts, hooks, MCP e `architect.md`. A blocklist está duplicada aqui e em `ecc-sanitizer.ts` (manter as duas iguais ou fazer uma importar a outra). | Escrito. `node --check` ok; não foi rodado contra um clone do ECC. |
| `bancadas/ecc/LICENSE` + `bancadas/ecc/skills/01..10-*.md` | 10 cartões curtos (MIT, adaptação curada do ECC) para a bancada de back-end e arquitetura: API REST/OpenAPI, autorização por objeto (BOLA), Postgres/Drizzle, segurança OWASP, TDD por contrato, erros e observabilidade, migrações seguras, revisão anti-slop, MADR, limites de recurso. | Prontos. Falta o `manifest.json` com hashes e o carregador. |

## 2. Por subagente do Antigravity: o que fez e o que faltou

- **B1, perfil v17 (`profile.ts`).** Fez: o módulo acima. Faltou: ligar a `src/agent/live.ts` (bench) e ao app; `src/agent/permissions.ts`, `src/agent/tools.ts` e `src/agent/tool-events.ts` usando o perfil; teste de permissões cobrindo o perfil.
- **B4, `writePaths`.** Faltou tudo: lista de caminhos graváveis por passo/bancada, aplicada em `permissions.ts` e `Workspace`.
- **B6, contexto de projeto e ECC.** Fez: `project-context.ts`, `ecc-sanitizer.ts`, `import-ecc.mjs`, 10 skills. Faltou: `bancadas/ecc/manifest.json` (gerado por `--sync-manifest`), `src/workbench/loader.ts` (carregador de SKILL.md com índice pequeno e orçamento fixo), testes de `project-context` e do ECC (blocklist, manifesto adulterado, caminhos com `..`, links).
- **B7, snapshot git.** Faltou: `src/workbench/git-snapshot.ts` (snapshot antes de editar, para desfazer) e o teste.
- **Não começados:** `src/workbench/verificadores/registry.ts` e `types.ts` (verificadores por bancada), bancada de back-end, bancada de arquitetura e o Conduit.

## 3. Ordem sugerida

1. **Porte da v17 para o app** (o mais importante, de `README.md`): `toolTask` em `src/core/session.ts` ainda usa truncamento 12.000, sem teste antes de encerrar, descrições simples e ambiente antigo. Ligar `profile.ts` a `live.ts`, `tool-events.ts` e `session.ts`; garantir que o bench com a v17 continua dando o mesmo resultado; depois medir o app (h2, h6, h9).
2. Teste de permissões + `writePaths` (B1/B4) e teste automático após edição.
3. Carregador de skills (`loader.ts`), manifesto ECC, testes de `project-context` e do sanitizador (B6). Rodar `import-ecc.mjs --verify`.
4. `git-snapshot.ts` e teste (B7).
5. Contratos, `gate` e verificadores (`registry.ts`, `types.ts`), conforme a estrutura de bancadas.
6. Bancadas de arquitetura e back-end, depois front-end, design, mobile, hardware. Conduit por último. As bancadas ficam para depois da base (decisão do Breno).
7. Rever a v17 como padrão do app só depois de medir: a medição anterior foi v17 21/30 contra v12 7/30 em h2/h6/h9, a US$ 0,066 por execução.

## 4. Como rodar e medir

- Instalar: `npm ci`. Tipos: `npm run typecheck`. Testes: `npm test` (`tsx --test test/*.test.ts`).
- Chave do OpenRouter: `ARMES_OPENROUTER_KEY` no `.env` da pasta `armes` (nunca a `OPENROUTER_API_KEY` do `studies`). Nuvem não tem a chave e o proxy bloqueia o OpenRouter: medições só no PC.
- Agente do bench: `tsx bench/vs-claude-code/armes-agent.ts --cwd DIR --model haiku --prompt-file PROMPT.md --provider openrouter` (variante `--variant v12`; v17 é o padrão só no bench, `DEFAULT_VARIANT` em `bench/vs-claude-code/armes-config.ts`). Dados e relatórios: `bench/vs-claude-code/` (`RODADAS.md`, `data/*.jsonl`), `bench/hard/RESULTADOS.md`.
- Meta do Breno: Armes a 90% nas 9 tarefas difíceis com Haiku; referência Claude Code 100% (n=9), Pi 76%. Comparação justa: mesmo modelo, raciocínio, prompt, contexto e máquina.
- No Windows, a ferramenta `bash` do agente precisa do bash do Git for Windows.

## 5. Dinheiro (OpenRouter)

Saldo por volta de **US$ 22 em 2026-12-07**. O teto autorizado antes (US$ 12 para v17/v18/v19) foi quase todo usado (gasto US$ 9,18). **Pergunte ao Breno antes de gastar mais.** Custos de referência: v17 ≈ US$ 0,066 por execução, v19 ≈ US$ 0,117. O lote já para sozinho no erro 402 (resiliência P0); falta a P1 (timeouts, checkpoint/retomada), em `docs/RESILIENCIA.md`.

## 6. Relatórios

- Estrutura de bancadas (projeto, bancada, orquestrador, subagente): https://claude.ai/artifact/EHKLTKJyz51NYt5599gebJ
- Porte do ecossistema Claude Code (skills, agentes, hooks, MCP): https://claude.ai/artifact/B66v5AmNGN4YWwLWwCGYFG
- ECC workflows, agentes e hooks: https://claude.ai/artifact/Lq5QGNMM6txKd4WWX9nT9m
- ECC skills (328, segredos, importador): https://claude.ai/artifact/P5TLLAwmxqTeorHZkfa364
- ECC tools, MCPs e scripts: https://claude.ai/artifact/6VToUQN4DUFaHFaKw91a4q
- Detalhes: pasta do projeto `/armes/bancada-design`, `/armes/bancadas`, `/armes/ecc` (nos arquivos compartilhados do projeto, não no repositório) e a memória do projeto.

## 7. Cuidados

- A pasta do Antigravity é um clone separado (`.gemini/antigravity/brain/.../scratch/armes-base-harness`); modificações lá são só CRLF. Não precisa mais dela depois deste commit.
- ECC: vendorizar num commit fixo (v2.2.3, 4adeee6), nunca rodar `install-apply`, não ligar GateGuard por padrão (+40% de custo sem ganho confirmado).
- Interface é da outra conta (Electron + React); aqui não mexer.
