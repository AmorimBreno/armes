# Textos: os cinco revisores

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-TEXTO.md e siga. Seus especialistas, todos do grupo revisar, só leem: revisor-codigo, seguranca, revisor-ui (substitui verificador-design; exige capturar_tela), revisor-ux e revisor-fluxo (já escrito em textos/agentes/revisor-fluxo.md, sem crítica: revise com as lentes da etapa 3; falta o guia dele, guia-revisao-fluxo.md). Guias: guia-revisao.md, guia-revisao-fluxo.md, guia-revisao-visual.md se precisar, e guia-seguranca.md (mais de um se precisar, com o mesmo começo de nome; guia-design-verificacao.md já existe em agentes/skills e é usado hoje pelo verificador-design). Relatórios: testes-e-revisao.md (outro agente está conferindo este agora; leia, não edite), seguranca.md, revisao-de-fluxo.md, ux.md, ui.md e analise-visual.md, já conferidos. Leia no plano de implementação 1244-1276 (como a revisão roda no Alto e no Extra: recebe pedido, diff e testes, não vê o raciocínio do Chefe; dois focos no Extra; revisor de outro fabricante no Máximo) e o fecho de quem revisa na seção 1.2 do guia de redação, para não repetir. O que mais importa: achar defeito real com prova, não encher de miudeza, e saber dizer que não achou nada. revisor-codigo e seguranca olham coisas diferentes: diga a fronteira em cada `quando_usar`.

## Mensagens do coordenador, em ordem

12-24T23:33
O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos dos cinco revisores) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho. Os guias do Armes podem mesmo ter até 250 linhas e citar endereço e comando npx: o carregador já aceita. As regras do roteiro continuam valendo, inclusive o relatório final curto.

---


O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos dos cinco revisores) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho. Os guias do Armes podem mesmo ter até 250 linhas e citar endereço e comando npx: o carregador já aceita. As regras do roteiro continuam valendo, inclusive o relatório final curto.

---

12-25T04:36
O limite de uso renovou: feche a sua tarefa (cinco revisores). Já estão gravados revisor-codigo.md, seguranca.md, revisor-fluxo.md e skills/guia-revisao.md; confira que os dois primeiros ficaram inteiros (têm 96 linhas; o corpo vai de 40 a 90) e faça revisor-ui, revisor-ux e os guias que faltam. Grave cada arquivo assim que ficar pronto e entregue o relatório final curto. O cabeçalho válido é o de src/conversa/especialistas.ts e as ferramentas são as de src/conversa/ferramentas/descricoes.ts, os dois em commit.

---


O limite de uso renovou: feche a sua tarefa (cinco revisores). Já estão gravados revisor-codigo.md, seguranca.md, revisor-fluxo.md e skills/guia-revisao.md; confira que os dois primeiros ficaram inteiros (têm 96 linhas; o corpo vai de 40 a 90) e faça revisor-ui, revisor-ux e os guias que faltam. Grave cada arquivo assim que ficar pronto e entregue o relatório final curto. O cabeçalho válido é o de src/conversa/especialistas.ts e as ferramentas são as de src/conversa/ferramentas/descricoes.ts, os dois em commit.

## Entrega do agente

Não entregou: parou pelo limite de uso.
