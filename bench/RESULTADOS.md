# Diário de resultados (gerado)

Origem de cada número: **real** = tokens lidos de transcrições de modelos reais; **simulado** = tokens estimados em roteiro determinístico. Dados brutos: `bench/resultados.json` e `bench/runs/*.json`. Gráficos em `bench/charts/`.

## Linhas de base reais

| Tarefa | Modelo | n | Custo US$ média ± dp | IC95% custo | Nota média ± dp | % com 100% nos ocultos | Tempo médio (s) | Turnos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ambig | haiku | 5 | 0.004 ± 0.000 | [0.004; 0.005] | 100.0 ± 0.0 | 100% | 10 | 4.0 |
| ambig | sonnet | 3 | 0.055 ± 0.004 | [0.045; 0.065] | 100.0 ± 0.0 | 100% | 8 | 3.3 |
| ambig | opus | 1 | 0.133 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 13 | 4.0 |
| basic | haiku | 5 | 0.018 ± 0.001 | [0.017; 0.020] | 100.0 ± 0.0 | 100% | 84 | 7.6 |
| basic | sonnet | 5 | 0.189 ± 0.010 | [0.176; 0.201] | 100.0 ± 0.0 | 100% | 30 | 4.0 |
| basic | opus | 1 | 0.491 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 52 | 6.0 |
| hard | haiku | 5 | 0.017 ± 0.003 | [0.014; 0.020] | 99.5 ± 1.1 | 80% | 67 | 5.4 |
| hard | sonnet | 5 | 0.176 ± 0.005 | [0.169; 0.183] | 100.0 ± 0.0 | 100% | 29 | 4.0 |
| hard | opus | 1 | 0.402 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 47 | 4.0 |
| medium | haiku | 5 | 0.030 ± 0.005 | [0.024; 0.036] | 100.0 ± 0.0 | 100% | 133 | 11.8 |
| medium | sonnet | 5 | 0.248 ± 0.042 | [0.196; 0.300] | 100.0 ± 0.0 | 100% | 50 | 4.8 |
| medium | opus | 1 | 0.591 ± 0.000 | [–; –] | 100.0 ± 0.0 | 100% | 77 | 6.0 |
| orders | haiku | 5 | 0.017 ± 0.003 | [0.013; 0.020] | 100.0 ± 0.0 | 100% | 91 | 7.2 |
| orders | sonnet | 5 | 0.182 ± 0.002 | [0.179; 0.185] | 100.0 ± 0.0 | 100% | 27 | 4.0 |
| orders | opus | 3 | 0.317 ± 0.073 | [0.136; 0.497] | 100.0 ± 0.0 | 100% | 45 | 4.3 |
| queue | haiku | 5 | 0.012 ± 0.002 | [0.010; 0.015] | 100.0 ± 0.0 | 100% | 45 | 7.4 |
| queue | sonnet | 5 | 0.149 ± 0.001 | [0.147; 0.150] | 100.0 ± 0.0 | 100% | 14 | 4.0 |
| queue | opus | 3 | 0.231 ± 0.082 | [0.028; 0.434] | 100.0 ± 0.0 | 100% | 23 | 4.0 |
| rx | haiku | 5 | 0.032 ± 0.005 | [0.026; 0.038] | 100.0 ± 0.0 | 100% | 186 | 10.4 |
| rx | sonnet | 5 | 0.273 ± 0.022 | [0.246; 0.300] | 100.0 ± 0.0 | 100% | 78 | 6.0 |
| rx | opus | 2 | 0.873 ± 0.254 | [-1.412; 3.158] | 100.0 ± 0.0 | 100% | 307 | 11.0 |

| Tarefa | Opus / Haiku | Sonnet / Haiku | Opus / Sonnet |
| --- | --- | --- | --- |
| ambig | 30x | 13x | 2.4x |
| basic | 27x | 10x | 2.6x |
| hard | 24x | 10x | 2.3x |
| medium | 20x | 8x | 2.4x |
| orders | 19x | 11x | 1.7x |
| queue | 19x | 12x | 1.6x |
| rx | 28x | 9x | 3.2x |

| Tarefa | Modelo | Escrita de cache | Leitura de cache | Saída | Entrada direta | Total médio (US$) |
| --- | --- | --- | --- | --- | --- | --- |
| ambig | haiku | 44% | 38% | 18% | 0% | 0.004 |
| ambig | opus | 55% | 25% | 20% | 0% | 0.133 |
| ambig | sonnet | 63% | 24% | 12% | 0% | 0.055 |
| basic | haiku | 43% | 20% | 37% | 0% | 0.018 |
| basic | opus | 63% | 11% | 26% | 0% | 0.491 |
| basic | sonnet | 70% | 7% | 22% | 0% | 0.189 |
| hard | haiku | 42% | 13% | 45% | 0% | 0.017 |
| hard | opus | 65% | 7% | 27% | 0% | 0.402 |
| hard | sonnet | 72% | 8% | 21% | 0% | 0.176 |
| medium | haiku | 33% | 23% | 44% | 0% | 0.030 |
| medium | opus | 56% | 10% | 34% | 0% | 0.591 |
| medium | sonnet | 59% | 8% | 34% | 0% | 0.248 |
| orders | haiku | 26% | 23% | 51% | 0% | 0.017 |
| orders | opus | 52% | 11% | 37% | 0% | 0.317 |
| orders | sonnet | 72% | 8% | 21% | 0% | 0.182 |
| queue | haiku | 30% | 29% | 41% | 0% | 0.012 |
| queue | opus | 64% | 14% | 22% | 0% | 0.231 |
| queue | sonnet | 83% | 9% | 8% | 0% | 0.149 |
| rx | haiku | 21% | 22% | 57% | 0% | 0.032 |
| rx | opus | 32% | 14% | 54% | 0% | 0.873 |
| rx | sonnet | 53% | 9% | 38% | 0% | 0.273 |

![](charts/baseline-basic.svg)
![](charts/baseline-medium.svg)
![](charts/baseline-hard.svg)

## Ablação simulada, cenário basic, prefixo escala 1

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 11 | 22.9k | 223.0k | 0 | 0 | 2.5k | 0.4709 | 0% | 358% | 0 | 0 | 0 | 0 | 2.9 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 11 | 22.9k | 0 | 177.2k | 45.8k | 2.5k | 0.1570 | -67% | 53% | 0 | 0 | 0 | 0 | 3.7 |
| V2 | (a) Prefixo estável + cache | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 4.2 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 2.9 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 12 | 21.7k | 464 | 204.0k | 33.3k | 2.5k | 0.1297 | -72% | 26% | 1 | 0 | 8 | 0 | 3.5 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 2.7 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 3.2 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 3.1 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 2.5 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 12 | 11.4k | 464 | 84.2k | 12.9k | 2.5k | 0.0667 | -86% | -35% | 0 | 0 | 0 | 0 | 1.4 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | -0% | 0 | 0 | 0 | 0 | 2.5 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | 0% | 0 | 0 | 0 | 0 | 2.9 |
| V11 | TODAS (a,b,c,d,f) | 12 | 11.4k | 464 | 84.2k | 12.9k | 2.5k | 0.0667 | -86% | -35% | 0 | 0 | 0 | 0 | 1.4 |
| L-a | Todas menos (a) | 12 | 11.4k | 97.5k | 0 | 0 | 2.5k | 0.2201 | -53% | 114% | 0 | 0 | 0 | 0 | 2.2 |
| L-b | Todas menos (b) truncar+podar | 12 | 11.4k | 464 | 84.2k | 12.9k | 2.5k | 0.0667 | -86% | -35% | 0 | 0 | 0 | 0 | 1.5 |
| L-c | Todas menos (c) compactar | 12 | 11.4k | 464 | 84.2k | 12.9k | 2.5k | 0.0667 | -86% | -35% | 0 | 0 | 0 | 0 | 1.8 |
| L-d | Todas menos (d) sob demanda | 11 | 22.9k | 425 | 199.7k | 22.8k | 2.5k | 0.1028 | -78% | -0% | 0 | 0 | 0 | 0 | 3.7 |
| L-f | Todas menos (f) subagente | 12 | 11.4k | 464 | 84.2k | 12.9k | 2.5k | 0.0667 | -86% | -35% | 0 | 0 | 0 | 0 | 2.2 |

![](charts/ablacao-basic.svg)

## Ablação simulada, cenário medium, prefixo escala 1

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 19 | 26.2k | 423.1k | 0 | 0 | 4.2k | 0.8883 | 0% | 498% | 0 | 0 | 0 | 0 | 6.4 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 19 | 26.2k | 0 | 319.0k | 104.1k | 4.2k | 0.3342 | -62% | 125% | 0 | 0 | 0 | 0 | 6.0 |
| V2 | (a) Prefixo estável + cache | 19 | 26.2k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | 0% | 0 | 0 | 0 | 0 | 5.0 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 19 | 26.2k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | 0% | 0 | 0 | 0 | 0 | 5.5 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 22 | 24.6k | 858 | 415.2k | 53.9k | 4.3k | 0.2208 | -75% | 49% | 3 | 0 | 18 | 0 | 6.7 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 19 | 25.3k | 740 | 385.9k | 32.1k | 4.2k | 0.1625 | -82% | 9% | 0 | 0 | 12 | 0 | 6.0 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 20 | 25.3k | 780 | 409.2k | 32.2k | 4.2k | 0.1653 | -81% | 11% | 1 | 0 | 13 | 0 | 6.9 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 19 | 26.2k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | 0% | 0 | 0 | 0 | 0 | 5.3 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 19 | 26.2k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | 0% | 0 | 0 | 0 | 0 | 4.8 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 21 | 16.6k | 819 | 210.7k | 24.6k | 4.3k | 0.1267 | -86% | -15% | 0 | 0 | 0 | 0 | 2.5 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 19 | 26.2k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | 0% | 0 | 0 | 0 | 0 | 5.1 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 19 | 26.1k | 740 | 396.2k | 26.1k | 4.2k | 0.1485 | -83% | -0% | 0 | 0 | 0 | 0 | 4.4 |
| V11 | TODAS (a,b,c,d,f) | 21 | 13.8k | 819 | 185.3k | 31.1k | 4.3k | 0.1404 | -84% | -5% | 0 | 0 | 14 | 0 | 2.6 |
| L-a | Todas menos (a) | 21 | 13.8k | 217.2k | 0 | 0 | 4.3k | 0.4769 | -46% | 221% | 0 | 0 | 14 | 0 | 3.2 |
| L-b | Todas menos (b) truncar+podar | 21 | 14.6k | 819 | 175.5k | 27.6k | 4.3k | 0.1315 | -85% | -11% | 0 | 1 | 0 | 0 | 2.4 |
| L-c | Todas menos (c) compactar | 21 | 13.8k | 819 | 185.3k | 31.1k | 4.3k | 0.1404 | -84% | -5% | 0 | 0 | 14 | 0 | 3.5 |
| L-d | Todas menos (d) sob demanda | 19 | 25.3k | 740 | 385.9k | 32.1k | 4.2k | 0.1625 | -82% | 9% | 0 | 0 | 12 | 0 | 5.7 |
| L-f | Todas menos (f) subagente | 21 | 13.8k | 819 | 185.3k | 31.1k | 4.3k | 0.1404 | -84% | -5% | 0 | 0 | 14 | 0 | 2.8 |

![](charts/ablacao-medium.svg)

## Ablação simulada, cenário codebase, prefixo escala 1

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 18 | 40.2k | 534.0k | 0 | 0 | 505 | 1.0730 | 0% | 587% | 0 | 0 | 0 | 0 | 5.2 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 18 | 40.2k | 0 | 301.3k | 232.7k | 505 | 0.6168 | -43% | 295% | 0 | 0 | 0 | 0 | 4.9 |
| V2 | (a) Prefixo estável + cache | 18 | 40.2k | 700 | 493.1k | 40.2k | 505 | 0.1562 | -85% | 0% | 0 | 0 | 0 | 0 | 4.3 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 18 | 36.3k | 700 | 484.0k | 36.2k | 505 | 0.1454 | -86% | -7% | 0 | 0 | 0 | 2 | 5.7 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 20 | 27.4k | 780 | 345.5k | 91.1k | 565 | 0.2694 | -75% | 72% | 2 | 0 | 16 | 0 | 5.4 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 20 | 29.7k | 780 | 398.1k | 82.4k | 565 | 0.2531 | -76% | 62% | 2 | 0 | 15 | 0 | 5.5 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 20 | 27.4k | 780 | 386.7k | 71.2k | 565 | 0.2240 | -79% | 43% | 2 | 0 | 15 | 0 | 5.1 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 20 | 29.6k | 780 | 383.2k | 96.5k | 565 | 0.2906 | -73% | 86% | 2 | 8 | 0 | 0 | 5.3 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 19 | 34.2k | 740 | 456.1k | 50.8k | 535 | 0.1815 | -83% | 16% | 1 | 2 | 0 | 0 | 5.5 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 19 | 28.8k | 740 | 281.8k | 44.9k | 529 | 0.1472 | -86% | -6% | 0 | 0 | 0 | 0 | 3.5 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 9 | 26.9k | 347 | 173.8k | 26.9k | 366 | 0.0929 | -91% | -41% | 1 | 0 | 0 | 0 | 2.5 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 9 | 26.9k | 347 | 173.8k | 26.9k | 366 | 0.1562 | -85% | 0% | 1 | 0 | 0 | 0 | 3.0 |
| V11 | TODAS (a,b,c,d,f) | 10 | 11.5k | 386 | 77.4k | 11.8k | 390 | 0.0458 | -96% | -71% | 1 | 0 | 0 | 2 | 2.4 |
| L-a | Todas menos (a) | 10 | 11.5k | 89.5k | 0 | 0 | 390 | 0.1870 | -83% | 20% | 1 | 0 | 0 | 2 | 1.3 |
| L-b | Todas menos (b) truncar+podar | 11 | 13.1k | 425 | 86.7k | 19.4k | 420 | 0.0667 | -94% | -57% | 2 | 1 | 0 | 0 | 1.2 |
| L-c | Todas menos (c) compactar | 10 | 11.5k | 386 | 77.4k | 11.8k | 390 | 0.0458 | -96% | -71% | 1 | 0 | 0 | 2 | 1.6 |
| L-d | Todas menos (d) sob demanda | 9 | 23.0k | 347 | 164.7k | 22.9k | 366 | 0.0821 | -92% | -47% | 1 | 0 | 0 | 2 | 2.4 |
| L-f | Todas menos (f) subagente | 20 | 16.2k | 780 | 157.5k | 56.1k | 559 | 0.1634 | -85% | 5% | 1 | 1 | 10 | 2 | 2.8 |

![](charts/ablacao-codebase.svg)

## Ablação simulada, cenário basic, prefixo escala 4

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 11 | 48.6k | 506.2k | 0 | 0 | 2.5k | 1.0373 | 0% | 438% | 0 | 0 | 0 | 0 | 10.2 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 11 | 48.6k | 0 | 434.7k | 71.5k | 2.5k | 0.2471 | -76% | 28% | 0 | 0 | 0 | 0 | 8.6 |
| V2 | (a) Prefixo estável + cache | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 8.8 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 9.1 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 12 | 47.4k | 464 | 487.2k | 59.0k | 2.5k | 0.2224 | -79% | 15% | 1 | 0 | 8 | 0 | 8.8 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 8.7 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 8.7 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 7.8 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 8.3 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 12 | 22.2k | 464 | 202.9k | 23.7k | 2.5k | 0.1055 | -90% | -45% | 0 | 0 | 0 | 0 | 3.8 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | -0% | 0 | 0 | 0 | 0 | 8.3 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | -0% | 0 | 0 | 0 | 0 | 8.4 |
| V11 | TODAS (a,b,c,d,f) | 12 | 22.2k | 464 | 202.9k | 23.7k | 2.5k | 0.1055 | -90% | -45% | 0 | 0 | 0 | 0 | 3.7 |
| L-a | Todas menos (a) | 12 | 22.2k | 227.0k | 0 | 0 | 2.5k | 0.4791 | -54% | 148% | 0 | 0 | 0 | 0 | 4.0 |
| L-b | Todas menos (b) truncar+podar | 12 | 22.2k | 464 | 202.9k | 23.7k | 2.5k | 0.1055 | -90% | -45% | 0 | 0 | 0 | 0 | 4.8 |
| L-c | Todas menos (c) compactar | 12 | 22.2k | 464 | 202.9k | 23.7k | 2.5k | 0.1055 | -90% | -45% | 0 | 0 | 0 | 0 | 4.4 |
| L-d | Todas menos (d) sob demanda | 11 | 48.6k | 425 | 457.2k | 48.6k | 2.5k | 0.1929 | -81% | 0% | 0 | 0 | 0 | 0 | 11.7 |
| L-f | Todas menos (f) subagente | 12 | 22.2k | 464 | 202.9k | 23.7k | 2.5k | 0.1055 | -90% | -45% | 0 | 0 | 0 | 0 | 5.0 |

## Ablação simulada, cenário medium, prefixo escala 4

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 19 | 51.9k | 912.2k | 0 | 0 | 4.2k | 1.8666 | 0% | 620% | 0 | 0 | 0 | 0 | 18.9 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 19 | 51.9k | 0 | 782.4k | 129.8k | 4.2k | 0.4449 | -76% | 72% | 0 | 0 | 0 | 0 | 21.0 |
| V2 | (a) Prefixo estável + cache | 19 | 51.9k | 740 | 859.6k | 51.9k | 4.2k | 0.2592 | -86% | 0% | 0 | 0 | 0 | 0 | 17.3 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 19 | 51.9k | 740 | 859.6k | 51.9k | 4.2k | 0.2592 | -86% | 0% | 0 | 0 | 0 | 0 | 16.1 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 22 | 50.4k | 858 | 955.8k | 79.6k | 4.3k | 0.3392 | -82% | 31% | 3 | 0 | 18 | 0 | 19.3 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 19 | 51.0k | 740 | 849.3k | 57.9k | 4.2k | 0.2732 | -85% | 5% | 0 | 0 | 12 | 0 | 19.6 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 20 | 51.0k | 780 | 898.4k | 57.9k | 4.2k | 0.2786 | -85% | 7% | 1 | 0 | 13 | 0 | 22.8 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 19 | 51.9k | 740 | 859.6k | 51.9k | 4.2k | 0.2592 | -86% | -0% | 0 | 0 | 0 | 0 | 15.5 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 19 | 51.9k | 740 | 859.6k | 51.9k | 4.2k | 0.2592 | -86% | 0% | 0 | 0 | 0 | 0 | 16.3 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 21 | 27.4k | 819 | 426.5k | 35.4k | 4.3k | 0.1753 | -91% | -32% | 0 | 0 | 0 | 0 | 7.6 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 19 | 51.9k | 740 | 859.7k | 51.9k | 4.2k | 0.2592 | -86% | 0% | 0 | 0 | 0 | 0 | 19.5 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 19 | 51.9k | 740 | 859.7k | 51.9k | 4.2k | 0.2592 | -86% | 0% | 0 | 0 | 0 | 0 | 15.7 |
| V11 | TODAS (a,b,c,d,f) | 21 | 24.6k | 819 | 401.1k | 41.9k | 4.3k | 0.1890 | -90% | -27% | 0 | 0 | 14 | 0 | 7.6 |
| L-a | Todas menos (a) | 21 | 24.6k | 443.8k | 0 | 0 | 4.3k | 0.9301 | -50% | 259% | 0 | 0 | 14 | 0 | 7.8 |
| L-b | Todas menos (b) truncar+podar | 21 | 25.4k | 819 | 391.4k | 38.4k | 4.3k | 0.1801 | -90% | -31% | 0 | 1 | 0 | 0 | 7.6 |
| L-c | Todas menos (c) compactar | 21 | 24.6k | 819 | 401.1k | 41.9k | 4.3k | 0.1890 | -90% | -27% | 0 | 0 | 14 | 0 | 7.0 |
| L-d | Todas menos (d) sob demanda | 19 | 51.0k | 740 | 849.3k | 57.9k | 4.2k | 0.2732 | -85% | 5% | 0 | 0 | 12 | 0 | 16.1 |
| L-f | Todas menos (f) subagente | 21 | 24.6k | 819 | 401.1k | 41.9k | 4.3k | 0.1890 | -90% | -27% | 0 | 0 | 14 | 0 | 7.9 |

## Ablação simulada, cenário codebase, prefixo escala 4

| Id | Configuração | Turnos | Pico de contexto | Entrada base | Cache lido | Cache escrito | Saída | Custo (US$, Sonnet) | vs V0 | vs V2 | Falhas de recall | Compact. | Podados | Truncados | Overhead (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| V0 | Baseline ingênuo (sem cache, bloco dinâmico no início) | 18 | 66.0k | 997.4k | 0 | 0 | 505 | 1.9998 | 0% | 657% | 0 | 0 | 0 | 0 | 14.4 |
| V1 | Cache ligado, mas bloco dinâmico no início (prefixo instável) | 18 | 66.0k | 0 | 739.0k | 258.4k | 505 | 0.7250 | -64% | 174% | 0 | 0 | 0 | 0 | 15.4 |
| V2 | (a) Prefixo estável + cache | 18 | 66.0k | 700 | 930.7k | 65.9k | 505 | 0.2643 | -87% | 0% | 0 | 0 | 0 | 0 | 15.5 |
| V3 | (a)+(b1) truncamento inteligente de saídas | 18 | 62.0k | 700 | 921.6k | 62.0k | 505 | 0.2535 | -87% | -4% | 0 | 0 | 0 | 2 | 15.1 |
| V4 | (a)+(b2) poda por turno (keep=4), sem fixar spec | 20 | 53.2k | 780 | 834.6k | 116.8k | 565 | 0.3827 | -81% | 45% | 2 | 0 | 16 | 0 | 21.2 |
| V5 | (a)+(b2) poda em lote (>8k) + fixar spec | 20 | 55.4k | 780 | 887.2k | 108.2k | 565 | 0.3664 | -82% | 39% | 2 | 0 | 15 | 0 | 18.0 |
| V6 | (a)+(b2) poda em lote SEM fixar spec | 20 | 53.2k | 780 | 875.8k | 97.0k | 565 | 0.3373 | -83% | 28% | 2 | 0 | 15 | 0 | 17.3 |
| V7 | (a)+(c) compactação (gatilho 9k, sem histerese) | 20 | 55.3k | 780 | 872.3k | 122.2k | 565 | 0.4039 | -80% | 53% | 2 | 8 | 0 | 0 | 16.2 |
| V7b | (a)+(c) compactação (gatilho 9k, intervalo mínimo de 8 turnos) | 19 | 60.0k | 740 | 919.5k | 76.6k | 535 | 0.2922 | -85% | 11% | 1 | 2 | 0 | 0 | 15.5 |
| V8 | (a)+(d) ferramentas e skills sob demanda | 19 | 39.5k | 740 | 476.0k | 55.7k | 529 | 0.1936 | -90% | -27% | 0 | 0 | 0 | 0 | 6.9 |
| V9 | (a)+(f) subagente de exploração (modelo leve) | 9 | 52.7k | 347 | 379.7k | 52.6k | 366 | 0.1804 | -91% | -32% | 1 | 0 | 0 | 0 | 7.5 |
| V10 | (a)+(f) subagente de exploração (mesmo modelo) | 9 | 52.7k | 347 | 379.7k | 52.6k | 366 | 0.2800 | -86% | 6% | 1 | 0 | 0 | 0 | 7.5 |
| V11 | TODAS (a,b,c,d,f) | 10 | 22.3k | 386 | 174.5k | 22.5k | 390 | 0.0850 | -96% | -68% | 1 | 0 | 0 | 2 | 4.0 |
| L-a | Todas menos (a) | 10 | 22.3k | 197.4k | 0 | 0 | 390 | 0.4053 | -80% | 53% | 1 | 0 | 0 | 2 | 3.7 |
| L-b | Todas menos (b) truncar+podar | 11 | 23.8k | 425 | 194.6k | 30.2k | 420 | 0.1070 | -95% | -60% | 2 | 1 | 0 | 0 | 4.8 |
| L-c | Todas menos (c) compactar | 10 | 22.3k | 386 | 174.5k | 22.5k | 390 | 0.0850 | -96% | -68% | 1 | 0 | 0 | 2 | 3.9 |
| L-d | Todas menos (d) sob demanda | 9 | 48.7k | 347 | 370.6k | 48.7k | 366 | 0.1696 | -92% | -36% | 1 | 0 | 0 | 2 | 8.0 |
| L-f | Todas menos (f) subagente | 20 | 27.0k | 780 | 362.5k | 66.9k | 559 | 0.2108 | -89% | -20% | 1 | 1 | 10 | 2 | 7.4 |

## Parada

| Cenário | Config | Turnos | Parou por | Custo (US$) |
| --- | --- | --- | --- | --- |
| medium | G1 só limite de turnos (12) | 12 | maxTurns | 0.0940 |
| medium | G2 só orçamento (US$ 0,05) | 9 | orçamento | 0.0542 |
| medium | G3 detector de repetição (3 falhas idênticas) | 21 | concluiu | 0.1267 |
| medium | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 21 | concluiu | 0.1267 |
| basic | G1 só limite de turnos (12) | 12 | concluiu | 0.0667 |
| basic | G2 só orçamento (US$ 0,05) | 9 | orçamento | 0.0575 |
| basic | G3 detector de repetição (3 falhas idênticas) | 12 | concluiu | 0.0667 |
| basic | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 12 | concluiu | 0.0667 |
| codebase | G1 só limite de turnos (12) | 13 | maxTurns | 0.1138 |
| codebase | G2 só orçamento (US$ 0,05) | 8 | orçamento | 0.0503 |
| codebase | G3 detector de repetição (3 falhas idênticas) | 19 | concluiu | 0.1472 |
| codebase | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 19 | concluiu | 0.1472 |
| stuck | G0 sem regras de parada | 30 | concluiu | 0.0703 |
| stuck | G1 só limite de turnos (12) | 12 | maxTurns | 0.0324 |
| stuck | G2 só orçamento (US$ 0,05) | 22 | orçamento | 0.0525 |
| stuck | G3 detector de repetição (3 falhas idênticas) | 7 | sem progresso (mesma falha repetida) | 0.0227 |
| stuck | G4 combinadas (turnos 40, US$ 0,30, repetição 3) | 7 | sem progresso (mesma falha repetida) | 0.0227 |

![](charts/parada-preso.svg)

## Roteamento

| Classificador | Conjunto | N | Acurácia | Sub-roteados (risco) | Super-roteados (custo) |
| --- | --- | --- | --- | --- | --- |
| Regras (Commander v1) | dev | 36 | 97.2% | 0 | 1 |
| Regras (Commander v1) | test | 20 | 100.0% | 0 | 0 |
| Regras (Commander v1) | heldout | 45 | 68.9% | 11 | 3 |
| LLM pequeno (Haiku, real) | dev | 36 | 100.0% | 0 | 0 |
| LLM pequeno (Haiku, real) | test | 20 | 100.0% | 0 | 0 |
| LLM pequeno (Haiku, real) | heldout | 45 | 95.6% | 1 | 1 |
| Sempre medium | dev | 36 | 33.3% | 12 | 12 |
| Sempre medium | test | 20 | 35.0% | 7 | 6 |
| Sempre medium | heldout | 45 | 33.3% | 15 | 15 |

## Cascata (sobre baselines reais)

| Tarefa | Sempre Opus | Sempre Sonnet | Sempre Haiku | Cascata, verificador oculto | Economia vs Opus | Cascata, verificador visível | Economia vs Opus | Nota entregue (visível) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ambig | 0.133 | 0.055 | 0.004 | 0.0044 | 97% | 0.0044 | 97% | 100.0 |
| basic | 0.491 | 0.189 | 0.018 | 0.0184 | 96% | 0.0184 | 96% | 100.0 |
| hard | 0.402 | 0.176 | 0.017 | 0.0521 | 87% | 0.0170 | 96% | 99.5 |
| medium | 0.591 | 0.248 | 0.030 | 0.0300 | 95% | 0.0300 | 95% | 100.0 |
| orders | 0.317 | 0.182 | 0.017 | 0.0166 | 95% | 0.0166 | 95% | 100.0 |
| queue | 0.231 | 0.149 | 0.012 | 0.0124 | 95% | 0.0124 | 95% | 100.0 |
| rx | 0.873 | 0.273 | 0.032 | 0.0317 | 96% | 0.0317 | 96% | 100.0 |

## Estatística das execuções reais (n repetido)

Ver `bench/runs/stats.md` (gerado por `node bench/stats.mjs`). Sonnet/Opus com n pequeno têm IC95% largo.

## Pendente

- Pi básico e Armes com modelo real: a nuvem não tem a chave. Runner de um comando, testado com `--faux`: `export OPENROUTER_API_KEY=...; node bench/run-all.mjs --budget-usd 3`.
