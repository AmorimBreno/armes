# Revisão final dos níveis do Armes (você só lê e prova; não conserta)

Projeto: C:/Users/breno/Projects/armes. O que mudou: `git diff 0df161a..HEAD`. O que devia ser feito: docs/PLANO-IMPLEMENTACAO-NIVEIS.md (índice por
linha em docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md) e as decisões do dono em docs/CONTINUIDADE.md.
Cada tarefa já foi conferida sozinha por um segundo agente. Os relatórios estão em
C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/resultados.md: não repita o que eles já acharam. Procure o que só aparece com
tudo junto: caminho que passa por duas peças, estado que uma grava e outra não lê, regra que vale numa porta e não na outra.

- Só defeito que muda o resultado para quem usa, com prova: um teste ou roteiro seu que falha, ou o caminho exato no código até o erro. Suspeita
  sem prova não entra. Estilo e gosto não entram.
- Grave só em C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/<sua tarefa>/. Não mude nada no projeto, não faça commit, não abra
  subagentes. Outros agentes estão mudando desktop/, src/projects/bancada-config.ts e docs/ agora.
- Nenhuma chamada paga, nenhuma chave de verdade. Testes: por arquivo, vários de uma vez, VAGAS=3. Nunca a suíte inteira.
- Feche o que abrir (processo, aba).

Relatório: lista do mais grave ao menos grave. Para cada um: gravidade (grave, importante, menor), arquivo:linha, o que acontece com quem usa, como
reproduzir, e o conserto que você faria em uma ou duas frases. No fim, o que você olhou e está certo, e o que não conferiu.
