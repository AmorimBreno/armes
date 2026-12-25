# Base comum (ondas 4 a 7 do Armes, C:/Users/breno/Projects/armes, branch main)

Leia primeiro docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md: são as regras que valem para você, com o índice do plano por
linha. Depois docs/estudos/especialistas-2026-12/roteiros/notas-ondas-4-a-7.md: só a parte da sua tarefa. Ela completa e corrige o plano.

Contexto. As ondas 0 a 3 estão em commit: Baixo e Médio funcionam, e as peças de Alto, Extra e Máximo existem e têm teste, mas a conversa
ainda não as usa todas. Os pedidos e as entregas dos agentes anteriores estão em docs/estudos/especialistas-2026-12/roteiros/segunda-conta/
(um arquivo por tarefa). Arquivo temporário só em C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/<sua tarefa>/.
Outros agentes trabalham agora na mesma pasta, em outros arquivos: veja git log e git status antes de começar.

Como trabalhar
- Use as peças que existem; não reescreva. Se uma peça não faz o que o plano manda, conserte nela, com teste, e diga no relatório.
- Grave cedo e em passos que compilam. O limite de uso pode parar você a qualquer momento: nada importante só na sua cabeça.
- Leia só o que a tarefa pede. Não releia o plano inteiro. Não abra subagentes. Não faça commit: quem coordena faz.
- Rode testes por arquivo, vários de uma vez: `node scripts/suite-paralela.mjs a.test.ts b.test.ts` (VAGAS=4). Nunca a suíte inteira.
- Nenhuma chamada paga, nenhuma chave de verdade.
- Relatório final de até 30 linhas: o que ficou pronto; testes rodados e resultado; o que NÃO conferiu; desvios do plano e por quê; o que
  outra tarefa precisa saber, com o arquivo; defeitos achados. Só o que você verificou.
