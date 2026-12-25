# Textos: mobile, produto, crítico, conferente

## Pedido

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-TEXTO.md e siga. Seus especialistas: mobile (app de celular), produto (descobre com a pessoa o que construir; conversa_direta: true, grava plano), critico-plano (ataca o plano antes de construir) e conferente (decide quando o Chefe recusa um achado grave). Os dois últimos são a T5.3: só leem, não têm bash, a_partir_de: maximo. Guias: guia-mobile.md e guia-produto.md (mais de um se precisar, com o mesmo começo de nome; guia-publicacao-lojas.md já existe em agentes/skills: aproveite ou substitua, sem dois donos da mesma regra). Relatórios: mobile.md e produto-e-plano.md (falta a conferência dos dois: faça), orquestracao.md e revisao-de-fluxo.md no que toca crítico e conferente. Leia no plano de implementação as linhas 1277-1309 (Máximo) e, em src/conversa/tipos.ts, PlanoMaximo, AchadoRevisao e DecisaoDoConferente: o crítico recebe só o pedido e o plano; o conferente recebe o achado, a recusa e o código. Leia agentes/produto.md, o texto de hoje, e modelo-plano-produto.md (marcadores `armes:status` não mudam).

## Mensagens do coordenador, em ordem

12-24T23:42
O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos de mobile, produto, critico-plano e conferente) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho. src/conversa/ferramentas/descricoes.ts já existe: os nomes de ferramentas são os de lá. Os guias do Armes podem ter até 250 linhas e citar endereço e comando npx. As regras do roteiro continuam valendo, inclusive o relatório final curto.

---


O limite de uso que interrompeu você foi liberado: continue a sua tarefa (textos de mobile, produto, critico-plano e conferente) de onde parou. Nenhum texto seu foi gravado ainda. Grave cada arquivo assim que ele ficar pronto, para uma nova parada não perder trabalho. src/conversa/ferramentas/descricoes.ts já existe: os nomes de ferramentas são os de lá. Os guias do Armes podem ter até 250 linhas e citar endereço e comando npx. As regras do roteiro continuam valendo, inclusive o relatório final curto.

## Entrega do agente

Não entregou: parou pelo limite de uso.
