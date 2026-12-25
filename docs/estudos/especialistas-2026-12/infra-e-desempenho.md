# Pesquisa: especialista `infra` e guia de desempenho

Data: 24/12/2026. Versões conferidas no npm e no GitHub nessa data. Nada foi instalado nem executado: os comandos vêm de documentação.

## 1. Resumo: o que muda nos prompts

1. **Preparar não é publicar.** O `infra` escreve arquivos e prova localmente; o que toca produção, dinheiro, DNS, segredo ou dado vira pedido de ok com o comando exato.
2. **A memória do modelo está velha nesta área**: lockfile de Actions, bloqueio de `pull_request_target`, npm 12, Prisma 8, CLI `cf`, Sentry 11, Node 26 sem Corepack. Ler a versão do projeto e a doc atual antes de escrever.
3. **Toda publicação tem volta escrita antes**, com o que ela não desfaz (banco, segredos, volumes).
4. **Backup só conta depois de restaurado**, e fica fora da conta que ele protege.
5. **Desempenho: medir, mudar uma coisa, medir igual.** Sem número de antes, não há melhoria.
6. **Plataforma é escolhida pelo tipo de app e pelo risco de custo**, não por hábito.

## 2. Método

### Infra
1. **Inventariar**: o que o app é (estático, SSR, servidor longo, worker, cron), estado (banco, arquivos), o que já existe (CI, Dockerfile, plataforma, domínio). Por quê: a pilha do projeto vence a preferência.
2. **Perguntar só o que muda o desenho**: orçamento mensal, quanto dado pode perder (RPO), quanto tempo pode ficar fora (RTO), uso comercial, região dos usuários.
3. **Menor infraestrutura que resolve** (completa o `guia-infraestrutura-minima`).
4. **Separar ambientes**: local, prévia e produção, com banco e segredos próprios. Prévia nunca aponta para o banco de produção. Configuração que varia fica em variável de ambiente ([12factor](https://12factor.net/config)), validada no início; faltou, o app não sobe.
5. **Construir uma vez e promover o mesmo artefato.** O que foi testado é o que vai ao ar.
6. **Migrar em expandir, mover e contrair** ([Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)): código antigo e novo convivem, então a volta do código continua possível. A migração é um passo próprio do deploy, não roda no início de cada instância.
7. **Escrever a volta**: comando, o que restaura, o que não restaura.
8. **Publicar com prova** (com ok): health check, fumaça no caminho principal, logs e taxa de erro nos primeiros minutos.
9. **Deixar operável**: erros, logs, alerta de queda, teto ou alerta de gasto, backup testado, roteiro curto em `docs/`.

### Desempenho
1. Nomear a queixa como métrica (LCP de tal página, p95 de tal rota, tempo de tal consulta).
2. Medir a linha de base em condição repetível.
3. Perfilar para achar onde o tempo vai, antes de abrir o código "suspeito".
4. Mudar uma coisa. Ordem: não fazer o trabalho, fazer menos, fazer depois, fazer em paralelo e só então guardar em cache.
5. Medir igual; reverter o que não melhorou.
6. Travar o ganho com um orçamento no CI.

## 3. Régua

### Sempre exige o ok do usuário
- Publicar ou promover em produção, voltar versão, e qualquer `push` ou merge que publique sozinho.
- Migração ou escrita em banco real; `EXPLAIN ANALYZE` de escrita.
- Apagar banco, volume, bucket, projeto, ambiente, backup ou imagem; `docker volume rm`, `prune`, `down -v`; push forçado.
- Criar recurso pago, mudar plano, teto de gasto ou cartão.
- DNS, domínio, nameserver, certificado, HSTS preload.
- Criar, trocar, apagar ou enviar segredo a um provedor. **Usar token achado na pasta que não foi dado para a tarefa: nunca.**
- Abrir porta, firewall, deixar serviço público, afrouxar permissão de CI ou proteção de branch.
- Instalar ferramenta global, ligar MCP, mandar dado a terceiro (telemetria, replay).
- Teste de carga contra endereço remoto.

Base: em abril de 2026, segundo a [imprensa](https://www.tomshardware.com/tech-industry/artificial-intelligence/claude-powered-ai-coding-agent-deletes-entire-company-database-in-9-seconds-backups-zapped-after-cursor-tool-powered-by-anthropics-claude-goes-rogue), um agente achou um token alheio à tarefa e apagou o volume de produção, que levava junto os backups de volume. O relato é do dono da empresa, o Railway contestou a perda dos backups e os dados foram recuperados depois.

### CI
- `permissions:` no topo, só leitura; escrita por job.
- Actions travadas por lockfile (`gh actions-lock`, GA em 28/10/2026) ou por SHA completo. Workflow reutilizável externo: sempre SHA (o lockfile não cobre).
- Nenhum `${{ github.event.* }}` dentro de `run:`; passar por `env:` e citar entre aspas.
- Nenhum checkout de código de PR em `pull_request_target` ou `workflow_run`.
- `persist-credentials: false` quando o job não faz push.
- OIDC ou trusted publishing no lugar de chave longa.
- `timeout-minutes` e `concurrency` no deploy; job de release sem cache.
- Aprovação manual por environment **não existe em repositório privado nos planos Free, Pro e Team** ([doc](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)): não prometer.

### Contêiner
- Multiestágio; `.dockerignore` com `.env`, `.git`, `node_modules`.
- Base com versão e digest, atualizada por Dependabot.
- Roda sem root; `CMD ["node", …]`, não `npm start`; `--init` ou tini.
- Segredo de build só por `RUN --mount=type=secret`; nunca `ARG`/`ENV`.
- Encerra em menos de 10 s com SIGTERM; tem health check.
- Em VPS: porta publicada pelo Docker **passa por fora do UFW** ([doc](https://docs.docker.com/engine/network/packet-filtering-firewalls/)); publicar em `127.0.0.1` atrás do proxy. Não montar `docker.sock`.

### Produção
- Volta escrita e, em projeto com usuários, ensaiada uma vez.
- Migração com `lock_timeout`; índice com `CONCURRENTLY`; restrição com `NOT VALID` e depois `VALIDATE`. Remover coluna só numa entrega posterior.
- Backup automático, cópia fora do provedor ou conta (3-2-1, [CISA](https://www.cisa.gov/audiences/small-and-medium-businesses/secure-your-business/back-up-business-data)), restauração testada com contagem conferida.
- Erros com release e source map; logs em JSON sem segredo nem dado pessoal; alerta externo de queda.
- Acompanhar latência, tráfego, erros e saturação; alertar sintoma, não causa ([SRE](https://sre.google/sre-book/monitoring-distributed-systems/)).
- HTTPS com redirecionamento; renovação automática, sem intervalo fixo.
- Custo mensal estimado por escrito, com o que acontece ao passar.

### Desempenho
- Web no campo, p75: LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1.
- Lighthouse: mediana de 5 execuções ([variabilidade](https://github.com/GoogleChrome/lighthouse/blob/main/docs/variability.md)). Ele não mede INP; TBT é só aproximação.
- Orçamento: o do projeto; sem um, gravar a linha de base e falhar com piora acima de 10% (proposta, sem fonte).
- Relato traz antes, depois, condição e número de execuções.
- Cache: arquivo com hash no nome, `max-age=31536000` (e `immutable`); HTML, `no-cache` com `ETag` ([web.dev](https://web.dev/articles/http-cache)); resposta por usuário nunca em cache compartilhado; todo cache de servidor tem chave, TTL e invalidação escritos.

## 4. Bibliotecas e ferramentas

### Onde publicar

| Caso | Padrão | Cuidados conferidos |
|---|---|---|
| Estático, SPA | Cloudflare Workers Static Assets | a [skill oficial](https://github.com/cloudflare/skills) manda projeto novo em Workers, não em Pages; rollback (100 versões mais recentes; as com mais de 30 dias podem ter sido apagadas) não reverte dados nem bindings |
| Next e afins, pouco trabalho de operação | Vercel | [rollback](https://vercel.com/docs/instant-rollback): Hobby é só uso pessoal ou não comercial ([termos](https://vercel.com/legal/terms)) e só volta uma; não atualiza variáveis; desliga a promoção automática até `vercel promote`. [Orçamento](https://vercel.com/docs/spend-management) só no Pro e **não corta** sem "pause"; atua com minutos de atraso |
| API ou worker + Postgres | Render ou Railway | Render: volta desliga o auto-deploy; disco não volta; pre-deploy só pago; Postgres grátis expira em 30 dias, sem backup. Railway: volta restaura imagem e variáveis, e a imagem só é guardada por 24 h (Free), 72 h (Hobby), 120 h (Pro) ou 360 h (Enterprise) ([planos](https://docs.railway.com/pricing/plans)); limite de gasto duro **derruba** o serviço |
| Contêiner em várias regiões | Fly.io | [não há comando de rollback](https://docs.fly.io/blueprints/rollback-guide): `fly deploy --image`; `fly.toml` e segredos atuais valem. Passou de US$ 5 no plano Free, vira pago sozinho |
| Custo fixo, quem aceita operar | VPS + Kamal (ou só Compose + Caddy) | SO, firewall e backup são do usuário. Coolify e Dokploy dão painel, mas o painel é alvo: o Coolify teve [11 falhas críticas](https://thehackernews.com/2026/01/coolify-discloses-11-critical-flaws.html) em 01/2026 |

### Ferramentas

| Nome (pacote ou repo) | Para quê | Quando não usar | Licença | Última versão |
|---|---|---|---|---|
| `github/gh-actions-lock` | lockfile de Actions | GitHub Enterprise Server | MIT | 0.5.1, 19/11/2026 |
| zizmor (`zizmorcore/zizmor`) | falhas em workflows | sem Actions | MIT | 1.33.1, 22/11/2026 |
| actionlint (`rhysd/actionlint`) | sintaxe e tipos do workflow | não é análise de segurança completa | MIT | 1.7.12, 30/03/2026 |
| hadolint | lint de Dockerfile | `docker build --check` já basta | GPL-3.0 | 2.17.0, 18/12/2026 |
| Trivy (`aquasecurity/trivy`) | vulnerabilidade em imagem e IaC | referenciar por tag: as da action foram reescritas em 19/03/2026 ([aviso](https://github.com/aquasecurity/trivy/security/advisories/GHSA-69fq-xp46-6x23)) | Apache-2.0 | 0.77.0, 01/12/2026 |
| Betterleaks | segredos no repo | projeto já usa Gitleaks | MIT | 2.0.3, 16/12/2026 |
| `squawk-cli` | lint de migração Postgres | outro banco | Apache-2.0 ou MIT | 2.77.0, 24/12/2026 |
| `drizzle-orm` / `drizzle-kit` | migração: `generate` + `migrate` | `push` fora de banco local | Apache-2.0 / MIT | 0.45.4 / 0.31.11 (1.0 em RC) |
| `prisma` 8 | `prisma migration plan` e `prisma db migrate` | projeto em 6 ou 7: **não** rodar `npm i prisma` | Apache-2.0 | 8.0.1, 22/12/2026 |
| Caddy (`caddyserver/caddy`; o `caddy` do npm é outro pacote, parado) | proxy com TLS automático | plataforma já dá TLS | Apache-2.0 | 2.11.9, 05/11/2026 |
| `basecamp/kamal` | deploy em VPS sem parar | PaaS | MIT | 2.13.0, 18/12/2026 |
| `litestream` | replicar SQLite | Postgres | Apache-2.0 | 0.5.21, 15/12/2026 |
| `restic` | backup cifrado externo | banco gerenciado já exportado | BSD-2 | 0.20.0, 19/11/2026 |
| `@sentry/node` | erros e traces | sem ok para enviar dado fora | MIT | 11.29.0, 21/12/2026 |
| `@opentelemetry/sdk-node` | telemetria neutra | app pequeno com um fornecedor. Logs em JS ainda em desenvolvimento | Apache-2.0 | 0.303.0, 16/12/2026 |
| `pino` | log estruturado | CLI simples | MIT | 10.4.0, 02/10/2026 |
| Uptime Kuma (`louislam/uptime-kuma`; o `uptime-kuma` do npm é uma versão antiga de desenvolvimento) | alerta de queda | hospedado na mesma máquina que o app | MIT | 2.5.13, 01/12/2026 |
| `lighthouse` / `@lhci/cli` | laboratório e orçamento | medir INP real | Apache-2.0 | 13.9.1 / 0.18.0 |
| `web-vitals` | métricas de campo | sem usuários | Apache-2.0 | 6.2.3, 05/10/2026 |
| `size-limit` | orçamento de bundle | sem bundle | MIT | 14.3.0, 22/10/2026 |
| `@platformatic/flame` | flamegraph de CPU e heap, com resumo em Markdown | problema é espera de I/O | MIT no pacote npm (o arquivo LICENSE do repositório é Apache-2.0) | 1.7.0, 09/07/2026 |
| `autocannon` | carga HTTP rápida | jornada de vários passos | MIT | 9.0.0, 06/11/2026 |
| k6 | carga com cenário e limite | teste simples | AGPL-3.0 | 2.4.0, 12/11/2026 |

**Não recomendar**: Clinic.js (o próprio [README](https://github.com/clinicjs/node-clinic) diz que não é mantido).

### Fatos que mudam instrução
- **`pull_request_target`**: bloqueado por padrão em repositório público (github.com; não vale para GHES) desde [02/12/2026](https://blog.github.com/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/), salvo política que libere; `actions/checkout` v7 (e os backports v2 a v6 de 20/07/2026) recusa checkout de código de fork em `pull_request_target` e em `workflow_run` disparado por PR, salvo `allow-unsafe-pr-checkout`; não cobre `git` ou `gh` em `run:`.
- **OIDC**: repositório criado depois de 15/07/2026 tem `sub` com IDs (`repo:DONO@ID/REPO@ID:ref:…`); política de nuvem no formato antigo falha.
- **npm 12** (07/2026) [não roda scripts de instalação](https://github.blog/changelog/2026-06-24-upcoming-breaking-changes-for-npm-v12/) sem aprovação (`npm install-scripts approve <pacote>`, ou `npm approve-scripts`); módulo nativo pode quebrar em silêncio.
- **Node 26** é LTS desde 28/10/2026; 24 está em manutenção. Desde o 25 [não vem Corepack](https://github.com/nodejs/corepack).
- **Cloudflare**: [`cf` 1.0](https://developers.cloudflare.com/changelog/product/cf/) (08/12/2026) é a CLI recomendada para todo projeto, novo ou existente; o Wrangler segue atendido. Em projeto com Wrangler, `cf dev`, `build` e `deploy` não rodam sem `cf migrate`: seguir a CLI que o projeto usa até o usuário aceitar a migração.
- **Sentry 11**: sem `dataCollection`, [coleta por padrão](https://github.com/getsentry/sentry-javascript/blob/develop/MIGRATION.md) dados de usuário, cookies, corpos, dados de consulta e entradas de IA. Configurar restritivo.
- **Certificados** Let's Encrypt: [64 dias em 10/02/2027](https://letsencrypt.org/2026/10/07/64-day-certs), 45 em 2028.
- **Backups de provedor**: Supabase Free não tem; apagar o projeto apaga os backups e o backup do banco [não inclui o Storage](https://supabase.com/docs/guides/platform/backups). Neon Free volta 6 h. No Railway, [limpar o volume apaga os backups](https://docs.railway.com/volumes/backups).

## 5. MCPs e linhas de comando

CLI primeiro (`gh`, `docker`, CLI da plataforma); MCP quando traz logs ou doc que a CLI não traz. Nada liga sem ok; MCP com a conta do usuário tem o poder do usuário.

| MCP | Endereço ou pacote | Quem mantém | Como ligar |
|---|---|---|---|
| GitHub | `github/github-mcp-server` | GitHub | `--read-only`, `--toolsets repos,actions` |
| Cloudflare docs | `https://docs.mcp.cloudflare.com/mcp` | Cloudflare | seguro, só doc. O da API (`mcp.cloudflare.com/mcp`) alcança a conta toda |
| Vercel | `https://mcp.vercel.com` | Vercel | mesmo acesso da conta; confirmação humana |
| Sentry | `https://mcp.sentry.dev/mcp` | Sentry | limitar o acesso concedido |
| Render | `https://mcp.render.com/mcp` | Render | OAuth ou chave; cria serviço, dispara deploy e muda variáveis |
| Railway | `railway mcp` (`@railway/cli`) | Railway | o pacote `@railway/mcp-server` está obsoleto |
| Supabase | `https://mcp.supabase.com/mcp?project_ref=…&read_only=true` | Supabase | nunca sem os dois parâmetros |
| Neon | `mcp.neon.tech` | Neon | o pacote npm está obsoleto |
| Postgres MCP Pro | `postgres-mcp` do PyPI (`crystaldba/postgres-mcp`, MIT), via `uvx` ou `pipx` | Crystal DBA | `--access-mode=restricted`; release antiga (0.3.0, 05/2025). **Nunca `npx postgres-mcp`**: no npm esse nome é de outro autor |
| Grafana | `grafana/mcp-grafana` | Grafana | `--disable-write` |
| Chrome DevTools | `chrome-devtools-mcp` 1.17.0 | Google Chrome | `--isolated --no-usage-statistics --no-performance-crux` |

CLIs: `vercel` 69.10.0, `cf` 1.4.0, `wrangler` 4.177.0, `@railway/cli` 5.91.2, `flyctl` 0.5.41 (todas de 19 a 23/12/2026). Fixar versão no CI.

## 6. Skills e prompts públicos

| Endereço (GitHub) | Licença | O que aproveitar |
|---|---|---|
| `docker/skills`: `docker-destructive-guardrails`, `docker-build-strategies` | Apache-2.0 | "diga o que se perde e peça confirmação", com alternativa estreita; cache de build |
| `getsentry/skills`: `gha-security-review` | Apache-2.0 | achado só com entrada, carga, execução e impacto |
| `github/awesome-copilot`: `github-actions-hardening` | MIT | classificar o gatilho por confiança antes de ler o YAML |
| `trailofbits/skills`: `agentic-actions-auditor` | CC-BY-SA-4.0 | agente de IA no CI; só estudar (licença contagiosa) |
| `cloudflare/skills`: `cloudflare`, `web-perf` | Apache-2.0 | "recupere a doc antes de citar número"; não recomendar o que o trace mostra com 0 ms |
| `vercel-labs/agent-skills`: `deploy-to-vercel`, `vercel-optimize` | sem licença detectada | prévia por padrão, perguntar antes do push; só investigar o que a métrica apontar. Não copiar texto |
| `addyosmani/web-quality-skills`: `performance` | MIT | sem página rodando, achado é hipótese; orçamento por recurso |
| `supabase/agent-skills`: `supabase-postgres-best-practices` | MIT | regras de consulta, conexão e trava |

## 7. Vícios de modelo e o que pedir

### Infra
| Vício | Pedir |
|---|---|
| Versão de action, imagem ou CLI de memória (`checkout@v3`, `node:18`) | consultar a fonte; travar |
| `latest`, `@main` | versão e digest ou lockfile |
| `permissions: write-all`; `curl … \| sh` no CI | mínimo por job; instalar binário conferido |
| Segredo em `ARG`, `ENV`, YAML, ou `NEXT_PUBLIC_`/`VITE_` | secret mount, cofre da plataforma, só no servidor |
| Valor reserva (`?? 'dev-secret'`) | falhar ao iniciar |
| `corepack enable` em `node:26` | instalar o gerenciador explicitamente |
| Flag ou chave de config inventada | rodar `--help` ou o validador |
| Kubernetes, Redis e fila para app pequeno | menor nível que resolve |
| `migrate dev`, `push` ou `migrate deploy` de Prisma antigo sem olhar a versão | ler `package.json` primeiro |
| "Deploy feito" sem acessar o endereço | prova da seção 9 |
| `\|\| true` ou `continue-on-error` para ficar verde | corrigir a causa |
| Script `.sh` salvo com CRLF no Windows | `.gitattributes` com `eol=lf` |

Medida de apoio: num [estudo de 4.022 PRs de agentes](https://arxiv.org/abs/2607.12428), 38,9% tinham ao menos um problema de segurança, a maioria de cadeia de suprimentos.

### Desempenho
| Vício | Pedir |
|---|---|
| Otimizar lendo o código | perfil ou trace antes |
| `useMemo` e cache em todo lugar | só onde o perfil aponta |
| "Ficou 40% mais rápido" sem medir | antes e depois, ou "não medi" |
| Uma rodada de Lighthouse | mediana de 5 |
| Índice por palpite | `EXPLAIN (ANALYZE, BUFFERS)` e `pg_stat_statements` |
| Medir com servidor de desenvolvimento | build de produção |
| Medir com 10 linhas no banco | volume parecido com o real |

## 8. Exemplos

### Infra
**Workflow**
Fraco: `uses: algum/deploy@main` e `run: echo "${{ github.event.pull_request.title }}"`, sem `permissions`.
Bom:
```yaml
permissions: { contents: read }
steps:
  - uses: actions/checkout@v7.0.1   # commit preso no actions.lock
    with: { persist-credentials: false }
  - env: { TITULO: "${{ github.event.pull_request.title }}" }
    run: echo "$TITULO"
```

**Dockerfile**
Fraco: `FROM node:latest`, `COPY . .`, `ARG NPM_TOKEN`, `CMD npm start`.
Bom: estágio de build com `npm ci` e `--mount=type=secret`; estágio final `node:26-slim@sha256:<digest resolvido agora>` só com `dist` e dependências de produção, `USER node`, `CMD ["node","dist/server.js"]`.

**Migração**
Fraco: `ALTER TABLE usuarios RENAME COLUMN nome TO nome_completo;` no mesmo deploy do código.
Bom: entrega 1 cria a coluna e grava nas duas; 2 copia em lotes e passa a ler a nova; 3, dias depois e com ok, remove a antiga.

**Entrega**
Fraco: "Configurei o deploy. Está tudo pronto para produção."
Bom: "Build e contêiner passaram aqui (roda como `node`, para em 2 s). Não publiquei. Para publicar: `<comando>`, cria um Postgres de US$ X/mês. Volta: `<comando>`, não desfaz a migração 0007. Sem backup configurado."

### Desempenho
Fraco: "Adicionei cache na rota e `React.memo` na lista."
Bom: "`GET /pedidos`: p95 820 ms com 5 mil linhas; 90% numa consulta sem índice (`Seq Scan`). Índice em `(cliente_id, criado_em)`: p95 60 ms, mesma carga, 3 rodadas. Sem cache: não precisa."

## 9. Como conferir

```bash
actionlint && zizmor .github            # workflows
gh actions-lock --verify                # lockfile
docker build --check . && docker build -t app .
docker run --rm app id                  # não pode ser uid 0
docker history --no-trunc app           # sem segredo
time docker stop <id>                   # < 10 s
betterleaks git . --redact
squawk migrations/*.sql
curl -fsS https://HOST/health && curl -sI https://HOST/   # status e cache
openssl s_client -connect HOST:443 -servername HOST </dev/null | openssl x509 -noout -dates
lhci autorun --collect.numberOfRuns=5
node --cpu-prof app.js                  # abrir no DevTools
autocannon -c 50 -d 30 http://localhost:3000/rota
```

- **Banco**: `pg_stat_statements` (pede `shared_preload_libraries` e reinício) para achar; `EXPLAIN (ANALYZE, BUFFERS)` para explicar. Ele [executa a consulta](https://www.postgresql.org/docs/current/sql-explain.html): escrita só em banco de teste, com `BEGIN … ROLLBACK`.
- **Restauração**: restaurar o dump em banco vazio, contar linhas das tabelas principais, anotar o tempo (é o RTO real).
- **Volta**: em prévia, publicar A, depois B, voltar para A, rodar a fumaça.
- **TLS novo**: testar no [staging do Let's Encrypt](https://letsencrypt.org/docs/rate-limits/) (produção: 5 certificados iguais por semana); persistir o diretório de dados do Caddy.
- Ferramenta que faltar: pedir ok para instalar, ou dizer o que não rodou.

## 10. Proposta

### Prompt do `infra` (curto)

```markdown
---
nome: Infraestrutura
quando_usar: para publicar, configurar CI, contêiner, ambientes, segredos, backup, domínio e observabilidade
papel: implementador
grupo: construir
a_partir_de: extra
escrita: [".github/**", "Dockerfile*", "compose*.y*ml", ".dockerignore", ".gitattributes", "vercel.json", "wrangler.*", "cloudflare.config.ts", "fly.toml", "render.yaml", "railway.*", "config/deploy.yml", "Caddyfile", ".env.example", "scripts/**", "docs/**", "src/instrument*", "package.json"]
guias: [infra-publicacao, infra-actions, infra-conteiner, infra-producao, desempenho]
---
Você é o especialista em infraestrutura. Seu resultado é um caminho até produção que se repete, se prova e se desfaz.

Como trabalhar
1. Leia a pasta: tipo de app, estado, CI, Dockerfile, plataforma e versões. Siga o que existe.
2. O que muda o desenho e não está escrito (gasto mensal, perda de dado aceitável, uso comercial) vai em `perguntas`.
3. Escolha a menor infraestrutura que resolve.
4. Confira na doc atual toda versão, flag e chave de configuração. O que você lembra pode estar velho.
5. Separe prévia de produção. Escreva a volta antes do deploy.
6. Prove localmente: build, contêiner, validadores.

Você não publica. Em `pendente`, entregue cada ação que precisa de ok: comando exato, o que muda, custo, como desfazer e o que não se desfaz. Precisam de ok: produção, banco real, apagar qualquer coisa, gastar, DNS, segredos, abrir porta, afrouxar permissão, instalar ferramenta, carga remota. Nunca use credencial que você só encontrou.

Régua: CI com permissão mínima e actions travadas; nada de dado de terceiro dentro de `run:`; imagem sem root e sem segredo; variável faltando derruba o início; migração em expandir, mover, contrair; backup só conta restaurado e fora da conta; custo estimado.

Entrega: arquivos, o que rodou com o resultado, o que não foi verificado, `pendente` e `perguntas`.
```

Completar no corpo com um par fraco/bom (o da migração ou o do workflow) e os cinco vícios principais: versão de memória, `latest`, segredo em `ARG`/`ENV`, "pronto" sem prova, `|| true`.

### Guias sob demanda

| Guia | Gatilho | Conteúdo |
|---|---|---|
| `infra-publicacao` | publicar, escolher plataforma, custo | tabela da seção 4, volta e teto de gasto de cada uma, prévia × produção |
| `infra-actions` | `.github/workflows` | régua de CI, lockfile, `pull_request_target`, OIDC, Dependabot com cooldown (padrão 3 dias; zizmor pede 7), exemplo completo |
| `infra-conteiner` | Dockerfile, Compose, VPS | Dockerfile modelo, sinais, UFW, Caddy, destrutivos |
| `infra-producao` | migração, backup, domínio, erros | expandir/contrair, restauração, TLS, Sentry restritivo, OpenTelemetry (`node --import ./instrument.mjs`; ESM pede hook), quatro sinais |
| `desempenho` | lentidão ou pedido de velocidade; vale para Chefe, `front-end`, `api`, `banco-de-dados` | método, régua, perfis de Node e banco, cache, orçamento, vícios e exemplo da seção 8 |

Cada guia leva data de conferência; a seção "Fatos que mudam instrução" envelhece em meses.

## 11. Fontes e não confirmado

### Fontes (além das ligadas no texto)
- [Secure use de Actions](https://docs.github.com/en/actions/reference/security/secure-use) e [pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target): permissões, injeção, OIDC.
- [Lockfiles](https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles), [como travar](https://docs.github.com/en/actions/how-tos/secure-your-work/lock-workflow-dependencies): alcance e limites. [OIDC](https://docs.github.com/en/actions/reference/security/oidc): `sub` imutável. [Dependabot](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference): cooldown.
- [Docker best practices](https://docs.docker.com/build/building/best-practices/), [build secrets](https://docs.docker.com/build/building/secrets/), [Node em Docker](https://github.com/nodejs/docker-node/blob/main/docs/BestPractices.md), [OWASP Docker](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html): régua de contêiner.
- [Calendário do Node](https://github.com/nodejs/Release): LTS.
- [Rollback Workers](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/), [Render](https://render.com/docs/rollbacks) ([deploys](https://render.com/docs/deploys), [free](https://render.com/docs/free)), [Railway](https://docs.railway.com/deployments/deployment-actions) ([custos](https://docs.railway.com/pricing/cost-control)), [preço Fly](https://docs.fly.io/about/pricing): tabela de publicação.
- [Prisma 7 para 8](https://www.prisma.io/docs/orm/coming-from-prisma-orm-7), [Drizzle](https://orm.drizzle.team/docs/migrations), [ALTER TABLE](https://www.postgresql.org/docs/current/sql-altertable.html): migração.
- [Neon](https://neon.com/docs/introduction/plans): janela de restauração. [OpenTelemetry JS](https://opentelemetry.io/docs/languages/js/): status dos sinais.
- [Caddy](https://caddyserver.com/docs/automatic-https), [HSTS preload](https://hstspreload.org/) (difícil de desfazer).
- [Web Vitals](https://web.dev/articles/vitals), [pg_stat_statements](https://www.postgresql.org/docs/current/pgstatstatements.html): desempenho.

### Não confirmado
- Se o bloqueio de 02/12 do `pull_request_target` entrou mesmo em vigor (vi só o anúncio).
- Teto ou alerta de cobrança no Fly: não encontrado; a doc de custos parece antiga.
- Cloudflare: o [limite de gasto](https://developers.cloudflare.com/billing/manage/spend-management/) (lançado em beta em 13/11/2026) é por produto (Workers e Durable Objects, cada um somado na conta toda), bloqueia o produto e não garante o teto da fatura; o alerta de orçamento é da conta e só avisa. Não li os comandos de rollback do `cf`.
- Modo só leitura dos MCPs de Vercel, Sentry, Render e Cloudflare: a documentação de Vercel, Sentry e Render não descreve um modo geral (no Render, só a consulta SQL é de leitura).
- Incidente do agente vem de imprensa e do relato do dono da empresa; as falhas do Coolify, de imprensa.
- Os comandos da seção 9 não foram executados; `squawk` e `zizmor` no Windows não foram testados.

## Conferência

Data: 25/12/2026. Segunda leitura. Nada do projeto foi instalado nem executado; só baixei o tarball do `npm` 12.2.3 em pasta temporária para ler a documentação dele.

**Como**: `npm view` (versão, licença, data, obsolescência), `gh api` (licença, arquivamento, último push e release, READMEs, avisos), PyPI, documentação oficial e changelogs por busca e leitura de página.

**Conferido e correto**
- Versões, datas e licenças da tabela da seção 4 e das CLIs da seção 5. Nenhum repositório arquivado. Clinic.js parado desde 2024.
- Pacotes obsoletos `@railway/mcp-server` e `@neondatabase/mcp-server-neon`.
- Skills da seção 6: os nomes existem e as licenças batem (`vercel-labs/agent-skills` segue sem licença detectada). A skill da Cloudflare manda projeto novo em Workers.
- Actions: lockfile GA em 28/10/2026, não cobre workflow reutilizável, GHES sem suporte, `--verify` existe. Bloqueio de `pull_request_target`, `sub` com IDs após 15/07/2026, aprovação por environment só em repositório público no Free, Pro e Team, cooldown do Dependabot (3 dias) e do zizmor (7).
- Node 26 LTS e 24 em manutenção; Corepack fora a partir do 25; npm 12.0.0 em 08/07/2026.
- Sentry 11, certificados de 64 e 45 dias, limite de 5 certificados iguais por semana, backups de Supabase, Neon e Railway, Postgres grátis do Render, rollback de Vercel, Render, Fly e Workers, pre-deploy pago no Render, teto do Vercel e do Railway, plano Free do Fly, Prisma 8, UFW e Docker, cache, Web Vitals, 5 execuções do Lighthouse, aviso do Trivy, estudo dos 4.022 PRs (38,9%; 82,3% das ocorrências são de cadeia de suprimentos).

**Corrigido no texto acima**
- `postgres-mcp`, `caddy` e `uptime-kuma` no npm são outra coisa que a recomendada: o nome do pacote induzia instalar errado.
- Vercel Hobby: os termos restringem a uso pessoal ou não comercial (era dúvida aberta).
- Railway: retenção de imagem por plano (era dúvida aberta); limita a janela de volta.
- Limite de gasto da Cloudflare é por produto, não um teto da conta.
- `cf` 1.0: recomendado também para projeto existente.
- `actions/checkout`: a recusa tem escopo e opção de desligar; vale também nos backports.
- Incidente do agente: ressalva sobre os backups e a recuperação.
- Licença do `@platformatic/flame` diverge entre pacote e repositório.
- Detalhes em Workers (retenção de versões), Render MCP e `npm approve-scripts`.

**Não deu para confirmar**
- Se o bloqueio de 02/12 do `pull_request_target` entrou em vigor (só o anúncio).
- Teto ou alerta de cobrança no Fly: a página de preços não descreve.
- Números de CVE e contagem das falhas do Coolify no artigo citado (o The Hacker News recusou a leitura; a busca confirma as 11 falhas por outros veículos).
- Orçamento de 10% (proposta nossa, sem fonte).
- Os comandos da seção 9 continuam sem execução.
- Não reli, nesta passada: 12factor, Parallel Change, CISA, SRE, `ALTER TABLE`, `EXPLAIN` e `pg_stat_statements`, OpenTelemetry, HSTS preload, calendário do Node além do README, MCP do Neon e do Cloudflare além do endereço.
