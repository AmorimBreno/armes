# T1.1 modelos e preços

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.1 do plano (Modelos, preços e Configurações), inteira. Arquivos só seus: src/providers/pricing.yaml, src/providers/pi.ts, armes.config.yaml, src/core/types.ts (só o que você precisa; outro agente acrescenta "mes" a StopKind no mesmo arquivo com uma edição pontual, então use Edit pontual e não reescreva o arquivo), src/core/config.ts, src/ajustes/config.ts, src/ajustes/index.ts, test/modelos-niveis.test.ts, test/config-registro.test.ts. Assinaturas que outros vão usar: Ajustes.modeloDoChefe(): ModeloEEsforco | ModeloFaltando; Ajustes.segundoRevisor(): { ligado; modelo?; falta? }; Ajustes.precoDe(id): PrecoPorMilhao | undefined; Ajustes.veImagem(id): boolean; limites().mensalUsd sempre presente. Leia também as linhas 2082-2115 do plano (riscos no código de hoje).

## Mensagens do coordenador, em ordem

12-24T23:30
O limite de uso que interrompeu você foi liberado: continue a T1.1 de onde parou. Seus arquivos parciais estão na pasta (git diff nos seus arquivos e test/modelos-niveis.test.ts). Confira o que já está escrito, termine o que falta, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.1 de onde parou. Seus arquivos parciais estão na pasta (git diff nos seus arquivos e test/modelos-niveis.test.ts). Confira o que já está escrito, termine o que falta, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T1.1 pronta. `npm run typecheck` limpo. `test/modelos-niveis.test.ts`: 19 de 19, em 4 s. Testes antigos: 24 arquivos (providers, falhas, config-registro, bancadas, conversa, sessão, chefe-global e outros), todos verdes.

**Pronto**
- `pricing.yaml`: linha do Carbon (4 / 20 / 0,2 / 0,1875, com a nota de rever em 12/01/2027) e DeepSeek V4.1 Flash atualizado. Os valores são os do plano; não reli o catálogo na rede.
- `armes.config.yaml`, `config.ts` e `types.ts`: `providers.openrouter.conversa` com `chefe` e `segundo_revisor`, validado.
- `pi.ts`:
  - Id que não está no pi-ai nem na tabela lança `unavailable`, sem chamar a rede.
  - Teto de 65.536 só para o Carbon; o `maxTokens` do perfil vence.
  - Turno que falha leva `usage` nos dois caminhos.
- `Ajustes`: `modeloDoChefe()`, `segundoRevisor()`, `precoDe(id)`, `veImagem(id)` e `limites().mensalUsd` nas assinaturas pedidas. O segundo revisor vem ligado por padrão.

**Para quem faz rota e tela (T2.3, T2.4, T4.3)**
- `PUT /api/settings/models` aceita `limites.mensalUsd` (1 a 10.000; `null` volta a 30).
- Aceita também `conversa: { chefe?: { modelo, esforco? } | null, segundoRevisor?: { ligado?, modelo?, esforco? } | null }`. Só muda o campo enviado. Mudar só o esforço do Chefe sem ter escolhido modelo dá 400: envie o modelo junto.
- `GET /api/settings`: `limites.mensalUsd` e `modelos.conversa.{chefe, segundoRevisor}`, cada um com `{ padrao, escolhido, atual, falta }`; o segundo tem também `ligado`.

**O que os testes cobrem**
- Provedor: teto por modelo; id inventado; modelo só na tabela; servidor local; uso no erro do provedor, na queda da conexão e na exceção no meio; falha antes de cobrar fica sem uso.
- Config: preços e validação do bloco `conversa`.
- Chefe e revisor: padrão do perfil; perfil sem `conversa`; modelo fora do catálogo (perfil, API e arquivo); gravar, reler, `null` e lixo; preço e visão; Carbon em agente de bancada.
- Limite mensal: arquivo antigo, 0, negativo, texto, `null` e extremos.
- `config-registro.test.ts`: só o `mensalUsd: 30` previsto na 5.11.

**Não conferi:** chamada real ao Carbon ou ao o3; as rotas novas por HTTP (testei `setModelos` e `view` direto).

**Desvios do plano**
- Modelo escolhido que saiu do catálogo fica guardado no `config.json`, com aviso. Se fosse descartado, como nos níveis, o Chefe trocaria em silêncio.
- `generate` também leva o uso parcial quando o stream lança exceção ou é interrompido; o plano só pedia em `turn`.
- `PiProvider` sem `prices` usa a tabela padrão, não o preço do pi-ai.

**Fora da tarefa**
- `demoPricing.light` (0,05 / 0,2) ficou abaixo do novo preço do DeepSeek. Não mudei: vale no demo e como último recurso de custo.
- `precoDe` não representa o preço de contexto longo do Haiku (acima de 100 mil tokens), porque `PrecoPorMilhao` não tem esse campo.
- Conexão pela OpenRouter (formato OpenAI) que cai antes do último pedaço não traz contagem. O erro sai sem `usage`, e esse gasto fica fora da conta do mês, a menos que o `Llm` (T1.2) estime.
