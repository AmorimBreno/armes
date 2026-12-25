# Onda 2, comum às três tarefas (T2.1a, T2.2, T2.3)

Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/REGRAS-CODIGO.md (índice do plano por linha e regras).
As peças da onda 1 já existem e foram conferidas: use-as, não reescreva. Se uma peça não fizer o que o plano manda, diga no relatório
e, só se a correção for pequena e for dela que você depende, corrija no arquivo dela e avise.

Quem tem cada arquivo agora (três agentes ao mesmo tempo na mesma pasta):
- T2.1a: src/conversa/{conversa,niveis,cartoes,equipe,eventos,demo}.ts
- T2.2: src/conversa/{delegacao,ferramentas,modelos,projeto}.ts (ferramentas.ts é o arquivo da CaixaDeFerramentas, não a pasta ferramentas/)
- T2.3: src/projects/{conversa-projeto,manager,store,global}.ts, src/server/{conversa-api,server}.ts
- Tela, bancada (core/session.ts, projects/cartoes.ts) e textos em agentes/ são de outros.
As assinaturas entre vocês são as de src/conversa/tipos.ts e as que já estão no código desde a onda 0 (commit 0df161a). Não mude a
assinatura de um método público usado por outro dono; se for indispensável, acrescente parâmetro opcional e diga no relatório.

Para achar o que mudou desde a onda 0: git diff 0df161a --stat e git diff 0df161a -- <arquivo>.
Teste antigo que cair por causa da SUA mudança e não estiver na seção 5.11 é regressão sua: conserte o código, não o teste.
Teste antigo que cair por arquivo de outro dono que está no meio de uma mudança: espere, rode de novo, e se continuar diga no relatório.
