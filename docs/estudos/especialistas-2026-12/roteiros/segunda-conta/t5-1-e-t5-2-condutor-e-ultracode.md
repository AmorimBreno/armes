# T5.1 e T5.2 condutor e ultracode

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md e siga. Suas tarefas são a T5.1 (Condutor e plano) e a T5.2 (Ultracode de leitura) do plano, inteiras; elas são peças puras e podem ser feitas já, antes da onda 4. Arquivos só seus: src/conversa/condutor.ts, test/condutor.test.ts, src/conversa/ultracode.ts, test/ultracode.test.ts. Leia no plano 1277-1317 (Máximo e ultracode), 1187-1196 (terminar mais simples) e a T6.1 (linha 1968), que vai ligar as duas. Não precisam conhecer Delegacao nem Conversa: recebem o que precisam por parâmetro. Reaproveite areasSeCruzam (src/conversa/delegacao.ts), bashSoLe (src/conversa/conferencia.ts), matchWritePath (src/agent/permissions.ts) e estimarAgente (src/core/conta-mes.ts). Se o contrato já tiver um leitor em src/conversa/contrato.ts (outro agente está escrevendo `lerContrato(args): Contrato | { faltou: string[] }`), use-o; a ferramenta propor_plano é TOOL_PROPOR_PLANO e a do ultracode é TOOL_LISTA_DE_ITENS, em descricoes.ts. As mensagens de erro de validarPlano são lidas pelo modelo: liste tudo o que falta de uma vez, com nomes.

## Mensagens do coordenador, em ordem

12-24T23:31
O limite de uso que interrompeu você foi liberado: continue a T5.1 e a T5.2 (condutor e ultracode) de onde parou. O git status não mostra arquivo seu ainda. Faça as duas, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---


O limite de uso que interrompeu você foi liberado: continue a T5.1 e a T5.2 (condutor e ultracode) de onde parou. O git status não mostra arquivo seu ainda. Faça as duas, rode o typecheck e os seus testes, e entregue o relatório final pedido nas regras. As mesmas regras continuam valendo.

---

12-25T04:32
O limite de uso renovou: feche a T5.1 e a T5.2. test/condutor.test.ts (41 casos) e test/ultracode.test.ts (23) passam e o typecheck está limpo. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

---


O limite de uso renovou: feche a T5.1 e a T5.2. test/condutor.test.ts (41 casos) e test/ultracode.test.ts (23) passam e o typecheck está limpo. Compare com a lista de entrega e de testes das duas no plano, complete só o que faltar e entregue o relatório final curto.

---

12-25T04:35
Aviso de quem fez contrato.ts, para a sua T5.1: em src/conversa/condutor.ts, perto da linha 117, `lerContrato` é chamado sem o contrato anterior. Pela leitura, um plano refeito recomeça na versão 1 e pode perder um item que já falhou. Confira; se for assim, passe o anterior e ponha um teste.

---


Aviso de quem fez contrato.ts, para a sua T5.1: em src/conversa/condutor.ts, perto da linha 117, `lerContrato` é chamado sem o contrato anterior. Pela leitura, um plano refeito recomeça na versão 1 e pode perder um item que já falhou. Confira; se for assim, passe o anterior e ponha um teste.

## Entrega do agente

T5.1 e T5.2 prontas: `src/conversa/condutor.ts` e `src/conversa/ultracode.ts`, com 45 e 23 testes passando. O typecheck passou limpo depois da última mudança em `src`. Na última rodada acusou erro em `src/projects/manager.ts`, em edição por outro agente, e nenhum nos meus arquivos.

**Aviso sobre `lerContrato`:** procedia em parte.
- Depois do ok, `propor_plano` é recusado, então ali não se perde item.
- Perdia quando o trabalho sobe do Extra com um item que falhou, e depois de "Pedir mudança".
- Agora o anterior é o contrato do último cartão visto ou, sem ele, `t.contrato`. Rascunho que o usuário não viu não conta. Há 2 testes.

**Condutor, para a T6.1**
- Tem as funções do plano. A mais, `proporPlano` faz a chamada inteira da ferramenta; salve o trabalho devolvido também na recusa.
- Outras a mais: `areasPara`, `podeRodar`, `mudouForaDoPlano` (chamar antes de abrir o cartão), `quemFaz`, `esperaCritico`, `antesDoOk`.
- Testes:
  - toda combinação de etapa e evento, e reabrir em cada etapa;
  - crítico que cai, ciclos, ondas, equipe completada e aprovação;
  - nada gravado antes do ok.

**Ultracode**
- `rodar`, `aprovar`, `fechar`, `cartao`, `resposta`.
- Os testes cobrem todos os casos da lista da T5.2, mais disco cheio.
- As três falhas iguais contam por item, já com a segunda tentativa.

**Campos que faltam nos contratos** (os dois primeiros já vão no JSON, por tipos locais)
- `TrabalhoSalvo.andamento`: marco atual, partes prontas, falhas.
- `ItemUltracode.tentativas`: conta os 25 agentes por ok.
- `ItemContrato.marco`: sem ele, no marco 1 as provas do marco 2 falham.

**Defeito fora da tarefa:** `bashSoLe` (`conferencia.ts`) aceita como leitura `git diff --output=x`, `sort -o`, `tree -o`, `uniq a b`, `find -fls`, `find -ok rm` e `rg --pre`. É a porta do bash antes do ok; `mudouForaDoPlano` pega a gravação depois, pelo diff, menos em arquivo ignorado pelo git.

**Desvios**
- `podeDelegar` recebe o especialista, não o id. `aplicarAprovacao` recebe também os instalados e a hora.
- Autor que o Chefe não explicou continua no plano, com `semMotivo`.
- Quem planeja e é autor de uma parte trabalha só na parte.

**Atenção na T6.1**
- Duas falhas desligam o especialista, e isso barraria a tentativa no modelo pesado.
- Arquivo que o plano esqueceu fica bloqueado depois do ok.
- Decidir se `critico-plano` e `conferente` entram na lista que exige motivo.

**Não conferi:** a ligação com `Conversa` e `Delegacao`, nada com modelo real, e a estimativa de custo contra gasto real.

