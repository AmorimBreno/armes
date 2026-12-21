# Revisão da Onda 1B (antes 1405cec, depois 381e5d9)

Provas em `C:/Users/breno/AppData/Local/Temp/claude/s/316748773702/scratchpad/revisao/onda1b/`: `fluxo.mts` (ProjectManager + Session + laço + snapshot git REAL, só o modelo roteirizado; saídas `fluxo.out`, `fluxo2.out`), `detectores.mts` (saída `detectores.out`), `controle.log`. Caminhos de código relativos a `C:/Users/breno/Projects/armes`.
Suíte (`suite.log`): 855 testes, 854 passam, 1 pulado, exit 0. Os testes de `test/portoes-onda1.test.ts` chamam as funções isoladas; nenhum prova os portões pela porta pública.

## 1. Tabela

| Item | Estado | Evidência | O que falta |
|---|---|---|---|
| EXEC-02 | parcial | src/core/session.ts ~1235-1310; manager.ts 1553-1612; S1, S2 | Gancho e contador funcionam no fim por texto; `concluir_tarefa` contorna; avisos descartados; `pass` sem diff/sem git |
| DESC-21 | parcial | src/workbench/bancada.ts, biblioteca.ts; test/esquema-produto-onda1.test.ts:52 | Carregador e lista branca ok e testados; YAML antigo roda igual (S10); formulário e docs/BANCADAS.md sem nenhum dos campos (grep) |
| DESC-02a | parcial | fases.ts 530,552,600,612,630; bancadas/_base/ | Bancadas finas rodam pelo motor; falta passo sem modelo para G0; restam `def.id === "front-end"`; `benchWorkflow` ainda com chamador (manager.ts 401, 1713) |
| EXEC-03 | parcial | src/projects/verificacao-projeto.ts | Só `detectarComandos`; sem ferramenta `verificar`, sem `instalar_dependencia`, sem aprovação única (S5 lista as ferramentas reais) |
| VERI-03 | solto | rodarG0; manager.ts 4714, 4746, 4780; S5 | G0 de comandos não roda em nenhuma bancada; nas rotas de ciclo roda sem executor e dá sempre inconclusivo, com `ok: true` |
| EXEC-06 | parcial | manager.ts 2285-2310; evidencias.ts; S8 | Livro funciona para write/edit/bash, só em memória; `reconstruirEvidencias` só em teste; cartão diz "sem prova executável" mesmo com prova |
| VERI-04 | errado | manager.ts ~4373-4402; S4 | Pacote nunca chega ao verificador; teto de 8 turnos não se aplica |
| EXEC-10 | errado | integridade.ts; S9 | Contornado no caminho normal; bloqueia criação de package.json/tsconfig; avisos descartados |
| EXEC-13 | solto | src/core/loop/detectors.ts:116 | Só teste usa; não existe a técnica desligada |
| VERI-10 | parcial | src/core/loop/slop.ts | Detectores existem; só no portão contornado; avisos descartados; falso positivo alto |
| VERI-09a | solto | src/core/loop/escopo.ts | `analisarEscopoDiff` só via rodarG0 com diff, que produção não passa; nada no pacote ou cartão |
| VERI-08 | errado | src/core/loop/seguranca.ts; S1, S8 | Chave plantada não bloqueia via `concluir_tarefa`; classes estreita/larga sem consumidor nem relatório |
| VERI-11a | solto | src/projects/auditoria-tela.ts | Sem importador em produção; `capturar_tela` inalterada; sem axe-core |
| VERI-14a | solto | manager.ts 3778-3795; S5 | Fica no ramo só de bancada sem fases, e as 8 embutidas têm `fases`/`fasesBase`; aviso não aparece. A mesma função é usada na checagem cruzada da integração (contratos.ts:225), que só roda a pedido (só lido) |
| EXEC-18 | ausente | tecnicas/ | Sem `perfil-ambiente` |
| EXEC-21 | ausente | tecnicas/ | Sem técnica de regras de CSS |

## 2. Achados

### A1 CRÍTICO. O app empacotado não sobe: `typescript` não vai no pacote
- Onde: src/core/loop/escopo.ts:2 e src/mapa/index.ts:3 importam `typescript` estaticamente; manager.ts:36 e :48 importam os dois. package.json:37 deixa `typescript` em devDependencies; desktop/scripts/stage-core.mjs só copia dependências de produção. Em 1405cec não havia esse import (`git grep 'from "typescript"' 1405cec -- src` vazio).
- EXECUTADO, em clone próprio (já apagado), nada gravado no repo nem em desktop/dist*:
  `node desktop/scripts/stage-core.mjs <scratch>/revisao/onda1b/pacote` -> "91 pacotes de produção, 80 MB"
  `cd pacote; ARMES_MODE=demo ARMES_PORT=48713 ARMES_DB=... ARMES_PROJECTS_DIR=... node dist/src/server/main.js`
  -> `Error [ERR_MODULE_NOT_FOUND]: Cannot find package 'typescript' imported from ...\pacote\dist\src\core\loop\escopo.js`, saída 1.
- CONTROLE EXECUTADO: copiei só `node_modules/typescript` (23 MB) para o mesmo pacote e rodei de novo: servidor no ar, `/api/health` http 200 (`onda1b/controle.log`). É a causa única. Rodei com o Node do sistema, não com o do Electron; não abri o app.
- Em desenvolvimento e na suíte não aparece, porque devDependencies estão instaladas.
- Correção: mover `typescript` para `dependencies` (D25) atualizando a lock, e testar a subida do pacote.

### A2 CRÍTICO. `concluir_tarefa` contorna todos os portões
- fases.ts:1326 encerra sem `verificarAntesDeEncerrar`; loop.ts ~353-385 só chama o gancho com ele.
- EXECUTADO (S1, Econômica; S8, Forte com teste verde e verificador aprovando): chave `sk-or-v1-...`, `as any` e `catch {}` gravados, `concluir_tarefa` -> tarefa `aprovada`, cartão normal de fase, portão nunca citado, chave no arquivo. Deveria bloquear nos três níveis.
- Correção: passar `true` e só marcar a tarefa aprovada depois dos portões.

### A3 ALTO. "Pedir correção" lava a violação
- manager.ts 4112-4118: a nova execução tira novo snapshot "antes", já com a violação dentro.
- EXECUTADO (S3): portão reprova o segredo, cartão, "Pedir correção", agente não muda nada -> `veredito: pass`, tarefa aprovada, chave ainda no arquivo.
- Correção: manter o snapshot inicial da tarefa até ela ser aprovada.

### A4 ALTO. Verificador nunca recebe o pacote de revisão
- manager.ts ~4373-4402: `live.antes` já foi apagado em onBenchEnd e o último snapshot é o "depois" do autor; o diff sai vazio.
- EXECUTADO (S4, Forte, git real): pedido do verificador sem `<diff_nao_confiavel>` e 11 turnos usados (teto seria 8). test/onda2-e2e.test.ts não vê porque usa snapshot falso.
- Correção: guardar no passo o snapshot do início da tarefa e usá-lo como base.

### A5 ALTO. "Aceitar assim" conclui a bancada inteira com tarefas em aberto
- manager.ts 4119-4133 (4127-4131 é o trecho que marca tudo como feito). Código novo: a opção não existe em manager.ts de 1405cec.
- EXECUTADO (S2): 3 tarefas abertas, aceita a pendência da primeira -> bancada `done`, todas as etapas marcadas, t1/t2/t3 ainda `aberta`, nenhum agente novo rodou.
- Correção: em bancada com fases, aceitar só a tarefa atual e encadear a próxima.

### A5b ALTO. Agente que termina em texto pula `exige` e a bancada técnica vira "concluída" vazia
- fases.ts:306-317 (`avancarSemCartao` sem `p.concluiu`); `exige` só é conferido em `concluir_fase` (manager.ts:2613).
- EXECUTADO (S11, API embutida, modelo roteirizado só com "Pronto."/"nada a fazer"): três agentes em sequência, as 3 fases aprovadas sem plano (`plano/api.md` não existe), sem contrato, sem tarefas, zero arquivos; bancada `done` e conferência `pass`. Única pista: mensagem "concluída sem alterações".
- Vale para as bancadas com `fasesBase: descoberta-padrao` (cartao: false): api, banco-de-dados, firmware, esquematico, placa, publicacao (executado só na api).
- Correção: sem `concluir_fase`, conferir `exige` no fim do passo e devolver ou parar com cartão.

### A6 ALTO. Build e testes quebrados não impedem nada (G0 solto)
- EXECUTADO (S5, API, Equilibrada): projeto com `npm test` e `build` saindo 1 e `.ts` com erro de tipo -> tarefa aprovada e bancada `done`, com "sem prova executável" só na tarefa. `rodarIntegracao` e `avaliarEntrega` com `rodarComandos: true` -> "sem executor de comandos disponível; verificação inconclusiva" e item da entrega `ok: true`.
- Correção: rodar G0 com executor entre autor e verificador; inconclusivo não pode valer `ok`.

### A7 ALTO. Criar package.json ou tsconfig.json em projeto novo é tratado como violação dura
- src/core/loop/integridade.ts. EXECUTADO (S9): API do zero cria `package.json` com `scripts.test` -> duas devoluções e cartão de conferência reprovada. Hoje só aparece no fim por texto; ao corrigir A2 passa a travar todo projeto novo.
- Correção: só acusar alteração de configuração que já existia.

### A8 MÉDIO. Sem git, o portão aprova em silêncio
- manager.ts 1553-1612. EXECUTADO (S6, Forte, snapshot falhando, com chave gravada): tarefa aprovada, nenhuma mensagem de inconclusivo. O plano pede inconclusivo.

### A9 MÉDIO. Entrega sem nenhum teste fica gravada como `pass`
- EXECUTADO (S7): `verificacao: {veredito: "pass", comando: "portoes-diff-g0"}` sem comando algum rodado.

### A10 MÉDIO. Detectores: falso positivo e falso negativo altos
- EXECUTADO sobre os 60 commits mais recentes até 1405cec que tocam `src`: 20 (33%) seriam reprovados. Ocorrências: catch-vazio 33, as-any 17, as-unknown-as 12, segredo 7 (todas em teste ou documentação, ver `detectores.out`), skip 1. `as any`/`as unknown as` são duros por decisão do plano; o ruído claro é `catch { /* motivo */ }`, acusado como mudo.
- Limpas reprovadas: 9 de 12 (catch comentado; tsconfig, vitest.config e package.json novos; scripts.test acrescentado; segredo fictício em teste; rótulo `clientSecret: "Segredo do cliente"`; `test.skip(process.platform...)`; `db.select().skip(10)`).
- Ruins que passam sem nada: `catch {}` e `as any` em `app/` e `lib/` (Next), `.catch(() => {})`, `sk-` em `const token`, `sk_live_`, `github_pat_`, `AIza`, `xoxb-`, senha em URL postgres, `DB_PASSWORD` em `.env`, `"apiKey"` em JSON, segredo com `process.env.X ||` na mesma linha, `xit`, `{ skip: true }`, `pytest.mark.skip`, vite/playwright config, e `scripts.test` trocado por `echo ok` quando o hunk não mostra a linha `"scripts"`.
- Pegas: catch multilinha em src, chave AWS, OpenRouter, tsconfig afrouxado, `toBe` -> `toBeTruthy` (aviso, que ninguém vê).

### A11 BAIXO. Cartão diz "sem prova executável" quando há prova
- EXECUTADO (S8): tarefa com `node --test ... pass`, cartão da fase com "sem prova executável".

## 3. Não conferi
- App desktop aberto, captura de tela e consumo real de tokens.
- Salvar pela tela do editor (formulário só lido/grep); checagem de tela com página real; bench (gasta API).
- Corrida entre bancadas e tempo limite dos portões.

## 4. Conferido e bem
- Suíte inteira verde; `runVerifiers` segue após aviso e para em bloqueante (teste).
- S2: no fim por texto o portão devolve 2 vezes e abre cartão; não há laço sem fim.
- S10 EXECUTADO: cópia do usuário com o YAML antigo da API (sem campos novos) carrega e roda como antes.
- S11 EXECUTADO: projeto antigo com API parada volta a rodar, mas recomeça na descoberta; as etapas já feitas são descartadas.
