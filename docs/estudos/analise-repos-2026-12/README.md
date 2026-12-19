# Análise de cinco repositórios para o fluxo de desenvolvimento do Armes (dez/2026)

**Resultado:** o plano final está em [`docs/PLANO-FLUXO-DESENVOLVIMENTO.md`](../../PLANO-FLUXO-DESENVOLVIMENTO.md). Esta pasta guarda o material que o sustenta.

## Pedido e decisões

- **Pedido do Breno (16/12/2026):** analisar a fundo superpowers, ECC, claude-mem, andrej-karpathy-skills e graphify. Comparar com o Armes, achar as inconsistências dele e trazer um plano para o processo de desenvolvimento. O objetivo é um harness que guie o usuário até o app que ele quer, com menos correções, dúvidas tiradas e verificação contra AI slop, erros de continuidade e inconsistências.
- **Decisões do dono (16/12/2026):**
  1. Memória entre sessões e mapa do código são feitos em TypeScript, dentro do Armes.
  2. O agente pergunta o nível de verificação: forte, equilibrada ou econômica.
  3. Na descoberta, o agente só pergunta o que muda o produto, uma pergunta por vez, com opções e recomendação. O resto vira suposição visível.

## Base

- **Código do Armes:** commit `1405cec` (branch `main`). Nenhum código mudou durante a análise.
- **Repositórios:** clonados com profundidade 1, só para leitura. Nada deles foi executado.

| Repositório | Commit | Licença |
|---|---|---|
| superpowers | `522986d` (v7.1.0) | MIT |
| ECC | `bf100d5` | MIT |
| claude-mem | `780b749` | Apache-2.0 |
| andrej-karpathy-skills | `2c60614` | sem arquivo de licença |
| graphify | `27692dd` | Apache-2.0 |

## Como foi feito

1. **Leitura.** 19 relatórios: 5 sobre o Armes e 14 sobre os repositórios, cada um escrito por um agente com escopo próprio.
2. **Conferência.** As inconsistências apontadas no Armes foram reconferidas no código: são 64, com ids `INC-NN`.
3. **Comparação.** O Armes foi comparado com os repositórios em 6 dimensões:
   - descoberta e especificação
   - execução e depuração
   - verificação e anti-slop
   - continuidade, memória e mapa
   - economia, governança e medição
   - ciclo do projeto e chefe
4. **Síntese.** Um plano mestre em ondas.
5. **Verificação adversarial.** Quatro revisores leram o plano com lentes diferentes: viabilidade no código, economia e medição, objetivo do dono, fidelidade às fontes e completude.
6. **Revisão.** O plano final aplica os pareceres e termina com um "Registro da verificação".
7. **Conferência final.** Citações, contas e dependências do plano foram refeitas por script, e quatro defeitos da Onda 0 (INC-01, INC-04, INC-05 e INC-06) foram confirmados em execução.

O trabalho passou por duas contas do Claude entre 16 e 18/12/2026 e foi interrompido algumas vezes por limite de uso e queda de rede. Os arquivos abaixo estão completos.

## Arquivos

| Arquivo | O que tem |
|---|---|
| `00-indice-resumos.md` | Resumos estruturados dos 10 primeiros relatórios: objetivo, técnicas, ideias e riscos |
| `armes-docs.md` | O que as docs do Armes dizem e onde divergem do código |
| `armes-fluxo.md` | O fluxo de ponta a ponta como roda hoje no app (I-01 a I-27) |
| `armes-historia-testes.md` | Histórico das medições, testes e uma proposta de eval ponta a ponta (I1 a I16) |
| `armes-nucleo.md` | Laço de agente, perfil v17 e o que só existe no bench |
| `armes-prompts.md` | Prompts, descrições de ferramentas e contradições (P1 a P25) |
| `superpowers-skills.md`, `superpowers-evolucao.md` | Skills, fluxo e a evolução das versões do superpowers |
| `ecc-filosofia-agentes.md` | Filosofia e agentes do ECC |
| `ecc-skills-planejamento.md` | Skills de planejamento do ECC |
| `ecc-skills-verificacao.md` | Skills de verificação do ECC |
| `ecc-skills-contexto-economia.md` | Skills de contexto e economia do ECC |
| `ecc-skills-frontend-qualidade.md` | Skills de front-end e qualidade do ECC |
| `ecc-commands-hooks-rules.md` | Comandos, hooks e regras do ECC |
| `ecc-arquitetura-catalogo.md` | Arquitetura do ECC, as 328 skills classificadas e comparação com os 10 cartões importados no Armes |
| `claudemem-captura.md`, `claudemem-recuperacao.md` | claude-mem: como captura e guarda a memória, e como recupera e injeta contexto |
| `graphify-conceito.md`, `graphify-codigo.md` | graphify: conceito e uso pelo agente; desenho de um mapa do código nativo em TypeScript |
| `karpathy-skills.md` | Os quatro princípios do andrej-karpathy-skills e como verificá-los no Armes |
| `inconsistencias-armes.md` | As 64 inconsistências do Armes conferidas no código (`INC-NN`), com severidade e evidência |
| `dim-*.md` | As seis comparações por dimensão, com propostas (`DESC`, `EXEC`, `VERI`, `CONT`, `ECON`, `CHEF`) |
| `PLANO-MESTRE.md` | O plano antes da verificação adversarial, superado pelo plano final |
| `verif-viabilidade.md` | Parecer: cada item cabe no código real do Armes? |
| `verif-economia.md` | Parecer: custo, cache, medição e os três níveis |
| `verif-objetivo.md` | Parecer: o plano guia o usuário? Carga de perguntas e aprovações, coerência do fluxo |
| `verif-fontes-completude.md` | Parecer: as afirmações sobre os repositórios procedem? O que ficou de fora? Licenças |
| `repro-inc-01.test.ts` | Reprodução do INC-01: aprovar ou responder pelo chat se perde no repasse do chefe. Rodar com `npx tsx --test docs/estudos/analise-repos-2026-12/repro-inc-01.test.ts` |

## Cuidados

- As citações dos repositórios são paráfrases ou trechos curtos.
- Qualquer adaptação de texto ou código de terceiros precisa respeitar a licença de origem. O plano trata isso no item de licenças.
- Os números de custo nos relatórios são estimativas, salvo quando citam uma medição do bench. A última medição do app é de 08/12/2026.
