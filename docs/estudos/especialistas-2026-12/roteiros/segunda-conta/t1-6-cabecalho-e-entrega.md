# T1.6 cabeçalho e entrega

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Sua tarefa é a T1.6 do plano (Cabeçalho do especialista, pedido e entrega), inteira. Arquivos só seus: src/conversa/especialistas.ts, src/conversa/entrega.ts, src/conversa/demo.ts, src/conversa/delegacao.ts, test/especialistas-cabecalho.test.ts. Contratos nas linhas 264-389 do plano. FeitoPeloAgente já é montado pela CaixaDeFerramentas (src/conversa/ferramentas.ts) e já chega em delegacao.ts como `feito`; ajuste delegacao.ts só no que a tarefa pede (tetoUsd → sem teto, conferirEvidencias com `feito`, textoDaEntrega com nao_conferido e a saída real do comando). TOOL_ENTREGAR e TOOL_DELEGAR de hoje moram em entrega.ts; a versão nova dos textos está sendo escrita em src/conversa/ferramentas/descricoes.ts por outro agente: quando o arquivo existir, faça entrega.ts reexportar TOOL_ENTREGAR e TOOL_DELEGAR de lá, se os parâmetros baterem com o seu leitor (senão mantenha as suas e relate). Já há textos novos de especialistas em docs/estudos/especialistas-2026-12/textos/agentes/ (revisor-fluxo.md é um): o leitor novo precisa aceitá-los, inclusive os campos exige, guias, mcp, esforco e as ferramentas novas. Testes antigos a rodar: test/conversa.test.ts, test/conversa-falhas.test.ts, test/conversa-medicao.test.ts e os que importam de src/conversa/entrega ou especialistas.

## Mensagens do coordenador, em ordem

12-24T23:30
O limite de uso que interrompeu você foi liberado: continue a T1.6 de onde parou. Seus arquivos parciais estão na pasta (especialistas.ts, entrega.ts, demo.ts, delegacao.ts); ainda não há teste seu. Confira o que está escrito, termine, rode o typecheck, os seus testes e os antigos da conversa, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.6 de onde parou. Seus arquivos parciais estão na pasta (especialistas.ts, entrega.ts, demo.ts, delegacao.ts); ainda não há teste seu. Confira o que está escrito, termine, rode o typecheck, os seus testes e os antigos da conversa, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

## Entrega do agente

T1.6 pronta. Typecheck limpo. Passaram os 14 testes novos e os 55 antigos (`conversa`, `conversa-falhas`, `conversa-medicao`, `niveis`), sem mudar nenhum antigo.

**O que ficou pronto**
- `especialistas.ts`: campos novos, 14 ferramentas, `grupoPadrao(e)` (devolve o grupo declarado ou o deduzido), `aPartirDePadrao(grupo)`, `dentroDasAreas` e `saiDaPasta`. `teto_usd` é ignorado. Valor desconhecido em `grupo`, `a_partir_de`, `esforco` ou `exige` recusa só aquele arquivo. O `revisor-fluxo.md` novo carrega sem erro, com todos os campos.
- `entrega.ts`: `grava_em`, `fora_do_escopo`, `nao_conferido`, evidência por trecho e saída real (últimos 800 caracteres). Reexporta `TOOL_ENTREGAR` e `TOOL_DELEGAR` de `descricoes.ts`; os parâmetros batem com o leitor.
- `delegacao.ts`: sem teto em dólar; confere contra `feito`.
- `demo.ts`: sem `bash`, quem lê cita um trecho; quem grava entrega `parcial`.

**Testes** (`test/especialistas-cabecalho.test.ts`)
- Cabeçalho: completo, antigo, valor desconhecido e os arquivos de `agentes/`.
- Pedido: área dentro de área; `grava_em` fora das áreas, com `..`, absoluto ou para quem só lê.
- Evidência: linhas não lidas, comando de antes da última gravação, resultado inventado, argumentos malformados.
- Delegação de ponta a ponta e demo sem `bash`.
- Onze defeitos postos de propósito numa cópia: todos foram pegos.

**Não conferi:** modelo real, nem `npm test` inteiro.

**Desvios do plano**
- `conferirEvidencias` devolve também `antigas` (comando que só rodou antes da última gravação), gravada no registro como `evidenciasAntigas`.
- `fora_do_escopo` já entra no pedido ao especialista; sem isso, o texto do Chefe sumiria.

**Falta em arquivos de outros donos (T2.2)**
- `ferramentas.ts` não preenche `feito.lidos`. Até lá, **toda evidência por trecho é descartada**, embora a ferramenta já a ofereça. Precisa de caminho relativo à pasta e linhas a partir de 1.
- `grava_em` é validado, mas **ainda não restringe a gravação nem a vez de escrever**: valem as áreas inteiras.
- `prompt.ts` (`systemEspecialista`) ainda só fala de comando como evidência e cita `entregar` fixo.
- `TOOL_DELEGAR` já menciona "o estado do Armes", que o Chefe só recebe na onda 2.

**Atenção:** `grava_em` com pasta sem curinga (`src/api`) é aceito, mas só casa com um arquivo desse nome. Quando a T2.2 aplicar a restrição, as gravações dentro da pasta serão recusadas.

Nenhum defeito achado fora da tarefa.
