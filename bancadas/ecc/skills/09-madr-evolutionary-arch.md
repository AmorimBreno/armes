---
id: 09-madr-evolutionary-arch
title: Arquitetura Evolutiva Monólito-Modular-Primeiro e MADR 4.0
license: MIT
source: everything-claude-code (curated Armes adaptation)
---

# 09 — Arquitetura Evolutiva & Decisões MADR 4.0

## Regra Estrutural: Monólito Modular Primeiro
- Comece **sempre** por um **Monólito Modular** com fronteiras internas explícitas (módulos de domínio isolados, contratos públicos estreitos, transações ACID locais e schemas/tabelas sem acoplamento circular).
- Só extraia microsserviços ou mensageria distribuída externa quando houver evidência quantitativa de gargalo intransponível no monólito (escala assimétrica extrema, isolamento regulatório/hardware distinto ou autonomia de múltiplos times independentes).

## Requisitos de um ADR rigoroso (MADR 4.0 Enxuto)
1. **Contexto e Drivers Mensuráveis**: traduza NFRs vagos ("sistema rápido e escalável") em metas verificáveis (`p95 <= 120ms @ 200 RPS`, `RPO = 0`, `RTO <= 15min`, `custo <= $X/mês`, tamanho da equipe).
2. **Opções Viáveis (Proibido Opção-Espantalho)**: compare pelo menos 2–3 alternativas genuinamente defensáveis para o contexto real (ex.: *Monólito Modular Postgres+Outbox* vs. *Modular com Workers BullMQ/Redis* vs. *Serviços Separados*), nunca um espantalho absurdo criado só para perder.
3. **Aritmética Determinística**: pesos e notas de matrizes multicritério (`MCDA`) **jamais** são somados "de cabeça" no texto; delegue o cálculo a script determinístico verificável e cite os totais exatos.
4. **Consequências e Fitness Functions**: registre explicitamente os *trade-offs negativos* aceitos, os gatilhos quantitativos de revisão futura (*quando reavaliar*) e costuras de extração (interfaces de porta/adaptador ou tabela Outbox).

## Faça
- Desenhe costuras limpas entre módulos: módulo `billing` não faz `JOIN` nem `UPDATE` direto em tabelas internas de `identity`; comunica-se por fachada interna tipada ou eventos de domínio transacionais.
- Especifique invariantes arquiteturais testáveis (ex.: teste estático proibindo import cruzado `modules/a/internal/*` a partir de `modules/b/*`).

## Evite
- Propor Kafka, Kubernetes multi-cluster, Service Mesh e 6 microsserviços para um produto com 1 time e `< 500 RPS` ("distributed monolith" com latência de rede e perda de consistência ACID).
- ADRs prolixos sem decisão clara, sem trade-offs negativos honestos ou sem critério objetivo de reversão/evolução.

## Contraexemplo (Errado vs. Correto)
```markdown
[ERRADO]
Decisão: Usaremos 5 microsserviços com Kafka porque é mais moderno e escalável que um monólito legado.

[CORRETO - MADR 4.0]
Decisão: Monólito Modular (Fastify + Postgres único com schemas lógicos `identity`, `catalog`, `orders` + padrão Transactional Outbox).
Drivers: Equipe de 4 devs, meta p95 < 80ms, consistência atômica pedido+pagamento (RPO=0).
Trade-off aceito: Deploy acoplado único; gatilho de extração do módulo `media-processing` se CPU p95 > 70% por > 15min.
```