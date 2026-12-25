# T1.3 e T3.3 ferramentas e web

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Suas tarefas são a T1.3 (Ferramentas de arquivo e descrições) e, depois dela, a T3.3 (Web) do plano, inteiras. Arquivos só seus: src/conversa/ferramentas/descricoes.ts, src/conversa/ferramentas/arquivos.ts, test/ferramentas-arquivos.test.ts, src/providers/busca-openrouter.ts, src/conversa/ferramentas/web.ts, test/web.test.ts.
COMECE por descricoes.ts e grave-o o quanto antes: outros cinco agentes importam dele. Use exatamente os nomes de const da lista combinada nas regras. Textos de partida: docs/PLANO-AMBIENTE-AGENTICO-PROMPTS.md, linhas 89-200 (seções 3, 4 e 5), com o que o plano muda (delegar com grava_em e fora_do_escopo; usar_skill com arquivo; capturar_tela com tamanho, pagina_inteira e passos; entregar com nao_conferido e evidência por arquivo/linhas/mostra). Para as que o anexo não tem (contrato, responder_revisao, propor_plano, lista_de_itens, relatar_revisao, decidir_achado, analisar_imagem, analisar_site, pedir_mcp), escreva a partir dos tipos em src/conversa/tipos.ts e das seções 5.6 a 5.10 do plano (linhas 1244-1337) e da seção 3 do estudo docs/estudos/especialistas-2026-12/prompts-gemini.md no que ele diz sobre descrição de ferramenta. As descrições são lidas pelo modelo: curtas, com quando usar e quando não, sem repetir o parâmetro. Esquema JSON sem $ref, sem anyOf no topo, com enum onde houver lista fechada (Gemini e Claude aceitam).
arquivos.ts exporta `ferramentasDeArquivo(): FerramentaDaConversa[]` (read_file, grep, glob). read_file também precisa informar ao app quais linhas foram lidas: aceite um segundo parâmetro opcional `aoLer?: (x: { path: string; de: number; ate: number }) => void` na fábrica. web.ts exporta `ferramentasDaWeb(web: CapacidadesWeb): FerramentaDaConversa[]` (web_ler sempre; web_buscar só se web.buscar existir) e `lerPagina(url, o)` com fetch e resolução de nome injetáveis. A regra de domínio e a permissão estão na seção 5.10 (linha 1318). Ao terminar cada tarefa, confira os testes dela antes de seguir.

## Mensagens do coordenador, em ordem

12-24T23:30
O limite de uso que interrompeu você foi liberado: continue a T1.3 e a T3.3 de onde parou. Já estão na pasta src/conversa/ferramentas/arquivos.ts e descricoes.ts; ainda não há testes seus nem a parte de web. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T1.3 e a T3.3 de onde parou. Já estão na pasta src/conversa/ferramentas/arquivos.ts e descricoes.ts; ainda não há testes seus nem a parte de web. Confira o que está escrito, termine, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T1.3 e a T3.3, com prioridade alta. test/ferramentas-arquivos.test.ts (15 casos) e test/web.test.ts (18) passam e o typecheck está limpo. descricoes.ts já entrou num commit; acrescente lá, na descrição de `arquivo` de TOOL_USAR_SKILL, que ele aceita também uma pasta da lista e `arquivo#2` para o segundo pedaço. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

---


O limite de uso renovou: feche a T1.3 e a T3.3, com prioridade alta. test/ferramentas-arquivos.test.ts (15 casos) e test/web.test.ts (18) passam e o typecheck está limpo. descricoes.ts já entrou num commit; acrescente lá, na descrição de `arquivo` de TOOL_USAR_SKILL, que ele aceita também uma pasta da lista e `arquivo#2` para o segundo pedaço. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

## Entrega do agente

T1.3 e T3.3 prontas, sem commit. Typecheck limpo; 34 testes meus passam (15 + 19). `conversa`, `skills-conversa`, `especialistas-cabecalho` e `ferramentas-tela` também passam (76).

**Pronto**
- `src/conversa/ferramentas/descricoes.ts`: as 25 ferramentas com os nomes combinados. `usar_skill` agora diz que `arquivo` aceita pasta da lista e `caminho#2`. Falta commitar esta mudança.
- `src/conversa/ferramentas/arquivos.ts`: `read_file`, `grep` e `glob`. A regex do `grep` roda numa thread, encerrada no prazo ou no Parar; exporta também `resolverLeitura`, que `tela.ts` usa.
- `src/providers/busca-openrouter.ts` e `src/conversa/ferramentas/web.ts`: busca com reserva e registro no mês; `lerPagina`, `ferramentasDaWeb`, `liberarDominio` e `dominioDe`.

**Testes:** cobrem todos os casos que o plano lista para as duas tarefas. A mais:
- Arquivos: nome curto do Windows (`ENV~1`), UTF-16, `.gitignore` feito para travar, Parar, formato dos esquemas.
- Web: conta do mês real (`LimiteMensal`), DNS que muda entre saltos, gzip, HTML hostil, permissão por domínio.

Fora dos testes, li três páginas https reais, e uma thread com regex travada foi encerrada no Node do Electron 45.

**Não conferi:** a busca com chamada paga. O formato das citações e o preço estimado (US$ 0,004 por resultado) vêm de documentação. O estudo `prompts-gemini.md` diz que o plugin `web` está obsoleto; segui o plano.

**Desvios**
- `aoLer` é o primeiro parâmetro de `ferramentasDeArquivo`, porque a fábrica não tinha outro; o segundo é `{ prazoMs }`.
- Redirecionamento para outro domínio não é seguido: volta como erro com o destino, e o novo pedido passa pela permissão.
- `web_ler` conecta direto no IP já conferido, sem o `fetch` do Node, que resolveria o nome de novo.
- `grep` e `glob` olham dentro de pasta ignorada se `path` a pedir pelo nome.
- `decidir_achado`: na dúvida, `vale: true`. `responder_revisao` serve também à crítica do plano. O contrato dentro de `propor_plano` não tem `equipe`.

**Para outros donos**
- `src/conversa/ferramentas.ts:93`: `o.ctx.dominios ?? new Set()` cria um conjunto novo a cada chamada; a permissão e os domínios da busca se perdem. Crie `ctx.dominios` no começo do trabalho e ponha nele os domínios que o usuário escreveu, com `dominioDe`.
- T4.2: `ler: (u, s) => lerPagina(u, { signal: s })`; `buscar` fecha sobre `buscarNaWeb(chave, consulta, { ...o, modelo, preco, mes, projeto })`.
- `src/agent/tools.ts`: `edit_file` compara o texto exato, então trecho de várias linhas com `\n` falha em arquivo CRLF. O `read_file` avisa; o melhor é o `edit_file` aceitar.

**Limite conhecido:** uma página hostil de 2 MB pode ocupar o núcleo por até uns 3 s ao virar texto.
