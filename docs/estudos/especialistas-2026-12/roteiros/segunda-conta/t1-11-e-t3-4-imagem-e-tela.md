# T1.11 e T3.4 imagem e tela

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Suas tarefas são a T1.11 (Medidas de imagem) e, depois, a T3.4 (Tela, imagem e site, como ferramentas do agente) do plano, inteiras. Arquivos só seus: src/conversa/ferramentas/imagem.ts, test/medidas-imagem.test.ts, src/conversa/ferramentas/tela.ts, test/ferramentas-tela.test.ts. Contratos: CapacidadesDesktop, PixelsImagem, CtxFerramenta e FerramentaDaConversa em src/conversa/tipos.ts; MedidasImagem nas linhas 793-805 do plano. Leia também a seção 5 de docs/PLANO-ESPECIALISTAS.md, docs/estudos/especialistas-2026-12/analise-visual.md (o que vale medir e o que engana) e a regra de domínio na linha 1323 do plano. tela.ts exporta `ferramentasDaTela(desktop: CapacidadesDesktop, o: { aoCapturar(c: { id: string; url: string; tamanho: string }): void }): FerramentaDaConversa[]`. O texto que volta ao modelo é parte do produto: curto, com números úteis para refazer uma tela, sem despejar a lista inteira.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T1.11 e a T3.4 de onde parou. Já está na pasta src/conversa/ferramentas/imagem.ts; faltam os testes e tela.ts. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.11 e a T3.4 de onde parou. Já está na pasta src/conversa/ferramentas/imagem.ts; faltam os testes e tela.ts. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T1.11 e a T3.4. test/medidas-imagem.test.ts e test/ferramentas-tela.test.ts (25 casos) passam e o typecheck está limpo. Você ia conferir se os formatos de src/conversa/ferramentas/desktop.ts combinam com tela.ts: faça isso, complete só o que faltar da lista do plano e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.11 e a T3.4. test/medidas-imagem.test.ts e test/ferramentas-tela.test.ts (25 casos) passam e o typecheck está limpo. Você ia conferir se os formatos de src/conversa/ferramentas/desktop.ts combinam com tela.ts: faça isso, complete só o que faltar da lista do plano e entregue o relatório final curto.

## Entrega do agente

T1.11 e T3.4 estão prontas: 39 testes passam (14 de medidas, 25 de tela) e o `npm run typecheck` está limpo. Nada foi commitado.

**O que ficou pronto**
- `src/conversa/ferramentas/imagem.ts`: `medirImagem`, `textoDasMedidas` e `pngDe`. As faixas são achadas cortando a imagem em blocos, então aparece também o vão entre cartões embaixo de um título.
- `src/conversa/ferramentas/tela.ts`: `ferramentasDaTela(desktop, { aoCapturar })`, com `capturar_tela`, `analisar_imagem` e `analisar_site`. Site de fora usa `liberarDominio`, de `web.ts`.
- **Formatos de `desktop.ts`:** combinam. Rodei `desktopDoAmbiente` com `fetch` falso ligado às três ferramentas: captura, passo que falha, pixels, site que responde 403 e servidor fora do ar.

**Testes**
- `test/medidas-imagem.test.ts`: os casos do plano, mais cartões com vão e recuo, contraste sem arredondar, foto, ruído de JPEG e faixa de 7 e de 8 px.
- `test/ferramentas-tela.test.ts`: os casos do plano, mais regra de domínio nos três modos testados (`default`, `autonomous`, `plan`), URL inválida, segredo e `../`, link que sai da pasta, extração enorme e Parar no meio.

**Não conferi**
- Nada rodou no Electron de verdade; o desktop dos testes é falso.
- As medidas foram olhadas em prints do Armes e numa página minha no Edge, em 1×, 1,25× e 2×. Em 1×, vão 24, recuo 24, margem 120 e as cores de fundo e botão bateram com o CSS. A cor do texto secundário miúdo (`#6B7280`) não apareceu, e o texto da ferramenta avisa que isso pode acontecer. JPEG real não testei.
- Imagem cheia de ruído em 1600 × 1600 leva cerca de 1 s; print comum, até uns 0,35 s.

**Desvios do plano**
- `MedidasImagem` ganhou dois campos opcionais: `degrade` na cor e `trecho` na faixa (onde ela existe no outro eixo).
- O contraste é cortado na segunda casa, com `luminanciaRelativa`. `contrasteWcag` arredonda, e 4,499 viraria 4,5. Há também pares dos 2 maiores fundos com o resto da paleta.
- Captura com passo que falhou **não** entra em `feito.capturas`, para não servir de prova de "conferido na tela".
- `analisar_imagem` entre 5 e 8 MB mede e manda uma cópia reduzida; acima de 8 MB, recusa.
- `analisar_site` fotografa só a primeira tela de cada tamanho. Se o site responde com erro, para na primeira.

**Falta em arquivo de outro dono**
- `src/conversa/ferramentas.ts`: ligar com `if (h.desktop) ferramentasDaTela(h.desktop, { aoCapturar: (c) => feito.capturas.push(c) })`.
- O estudo visual também pede recorte ampliado (`regiao`) e comparação de duas telas. Não estão no plano nem em `descricoes.ts`; não fiz.

Nenhum defeito achado fora da tarefa.

