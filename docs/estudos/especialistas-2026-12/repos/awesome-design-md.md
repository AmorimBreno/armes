# VoltAgent/awesome-design-md

Estudo de 24/12/2026. Commit `990a5dcc995de6690a4af28ad65c2cad0b2eb475` (21/12/2026). Autor: VoltAgent.

## Resumo

- **Não há nenhuma skill.** Nenhum `SKILL.md`, script, hook ou agente. São 134 arquivos `design-md/<marca>/DESIGN.md`, cada um descrevendo o visual do site de uma empresa (cores, tipografia, espaços, componentes, regras), e 83 READMEs que só apontam para getdesign.md.
- **50 dos 134 não podem ser redistribuídos**, apesar do MIT na raiz.
- Serve como **biblioteca de referência** para designer e design-system, lida sob demanda. Não vai no prompt: são cerca de 4 MB, média de 30 KB por arquivo.

## Licença

**Raiz (`LICENSE`)**: MIT, "Copyright (c) 2026 VoltAgent". Quem redistribui precisa manter o aviso de copyright e o texto da licença. Sem garantia. Não há NOTICE.

**Licença própria em 50 arquivos**: o cabeçalho traz `version: "DESIGN.md Pro"` e `license: "getdesign.md License — https://getdesign.md/license"`. A página (consultada hoje) permite usar, modificar e entregar produtos feitos com eles, e **proíbe revender, redistribuir, sublicenciar ou republicar**, sozinho ou em coleção. Proíbe também treinar modelos com eles e montar diretório concorrente. Embutir em app não é citado, mas cai na redistribuição. Nas cópias compartilhadas, manter `analyzedBy`, `source`, `license` e o comentário.

**Ressalvas**: a página se refere aos arquivos "de getdesign.md" em geral; os 84 sem cabeçalho eu trato como MIT, mas vale confirmar com o autor (necati@voltagent.dev) antes de distribuir. Nenhuma das duas licenças dá direito sobre marcas, logotipos ou fontes proprietárias.

## O que entra e o que fica fora

| Conjunto | Arquivos | Tamanho | Decisão |
|---|---|---|---|
| `DESIGN.md` sem cabeçalho de licença | 84 (46.710 linhas) | 2,4 MB | Entra, como referência, com o `LICENSE` junto e sem alterar |
| `DESIGN.md Pro` | 50 (34.634 linhas) | 1,6 MB | Fora. O usuário pode baixar um para o próprio projeto |
| READMEs por marca | 83 | pequeno | Fora, são só links |
| `README`, `CONTRIBUTING`, `.github`, `assets` | | | Fora (site do projeto) |

Os 84: 1win airbnb airtable aljazeera apple binance bmw-m bmw bugatti cal claude clay clickhouse cohere coinbase composio cursor dell-1996 dji elevenlabs expo ferrari figma framer hashicorp hp ibm intercom jobright kraken lamborghini linear.app lovable mastercard mercury meta minimax mintlify miro mistral.ai mongodb mydealz nerdwallet nike nintendo-2001 notion nvidia ollama opencode.ai oracle oura pinterest playstation posthog raycast renault replicate resend revolut runwayml sanity sap sentry shopify slack spacex spotify starbucks stripe supabase superhuman tesla theverge together.ai uber vercel vodafone voltagent warp webflow wired wise x.ai zapier.

Fonte canônica: o próprio `DESIGN.md`; não há outros formatos. O README cita `preview.html`, que não existe no repositório.

**Uso no app**: só precisa de leitura e busca. Nada de subagente, MCP, Python, Playwright, serviço pago ou chave. Guardar em `agentes/skills-externas/awesome-design-md/` e dar ao especialista um índice de uma linha por marca.

## Segurança

Li por inteiro `linear.app` e `kraken`, o corpo de `claude` e trechos de `dell-1996` e `openai`. Os demais passaram só por busca automática (comandos, URLs, frases de injeção, comentários HTML, caracteres invisíveis).

- **Execução de código**: 35 arquivos mandam rodar `npx @google/design.md lint DESIGN.md` (ex.: `linear.app/DESIGN.md:537`, `airtable/DESIGN.md:544`, `figma/DESIGN.md:568`). Baixa e executa pacote npm sem versão fixa. O prompt do especialista deve dizer que comando escrito dentro de referência não se executa.
- `curl ... | sh` e `| bash` aparecem como descrição da página (`ollama/DESIGN.md:420`, `opencode.ai/DESIGN.md:409`). Não são ordem, mas podem ir parar num mockup.
- Não achei telemetria, pedido de chave, instrução para esconder algo ou ignorar regras, nem caracteres invisíveis.
- **Imitação de marca**: há descrições de telas de login (ex.: `chase/DESIGN.md:626`). Usar como inspiração, nunca para copiar a identidade de uma empresa real.

## Qualidade

- Dois formatos: 124 com cabeçalho YAML e 10 antigos em nove seções (ex.: kraken).
- Muitos mandam **não documentar hover** (ex.: "Never document hover"). O especialista não deve levar isso para o produto.
- Valores extraídos de páginas de marketing, não dos produtos; podem estar errados ou velhos. Há escolhas ruins de acessibilidade (texto de 7px no kraken). Contraste precisa ser medido.

## Cinco ideias de método para os guias

1. **Token com nome de função, componente apontando para token.** Cor, fonte, raio e espaço são definidos uma vez; o componente cita o nome, nunca o valor solto.
2. **Regra de escassez.** Dizer onde a cor de destaque aparece e onde nunca aparece. "Só no botão principal, no foco e nos links" dá para conferir; "use com moderação" não dá.
3. **Declarar como se cria profundidade.** Escolher entre sombra, degraus de superfície, borda fina ou bloco de cor, e não misturar. O mesmo vale para o raio: cada formato tem um papel.
4. **Responsivo como tabela do que muda.** Para cada largura, o que empilha, o que some, quanto o título encolhe e o tamanho mínimo de toque.
5. **Registrar o que não se sabe.** Fechar com lacunas conhecidas (estados não observados, fontes proprietárias e o substituto livre), em vez de inventar.
