# Abrir as páginas do designer pelo chat

## Pedido

Você programa no Armes (C:/Users/breno/Projects/armes, branch main). Leia primeiro C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/base.md (regras comuns) e docs/estudos/especialistas-2026-12/roteiros/regras-codigo.md; não precisa das notas das ondas.

Tarefa: a pessoa precisa abrir pelo chat as páginas HTML que o especialista `designer` grava em `artefatos/` do projeto dela. A tela já está pronta (design/catalogo/components/app/core-link.js, por volta da linha 799: usa o recurso "artefato-arquivo" de /api/versao e a rota abaixo; veja test/tela-maximo.test.ts). Falta o núcleo. Leia docs/ARTEFATOS.md, src/projects/artefatos.ts, src/server/artefatos-api.ts e agentes/skills/guia-direcao-visual-telas.md (seções "Que arquivos", "Página para comparar" e fontes).

O que fazer:
1. `POST /api/projects/:id/artefatos` com `{ caminho }`: registra o arquivo da pasta do projeto e devolve o Artefato na forma que a tela espera. Conteúdo igual ao da versão atual não cria versão nova. Título: o `<title>` da página, ou o nome do arquivo. Só `artefatos/<pasta>/<arquivo>.html`, com as mesmas checagens de caminho que já existem. Só no escopo de projeto, não no global.
2. `artefatos/direcoes/index.html` tem três `<iframe src="a.html">`. A CSP tem `frame-src 'none'` e NÃO pode ser afrouxada: o empacotador passa a embutir iframe de arquivo .html local, da mesma pasta, como `srcdoc`, empacotando a página de dentro do mesmo jeito (CSS, JS, imagens), com um nível só de profundidade e sem ciclo. Confirme no Electron de verdade que `srcdoc` abre com essa CSP e com o sandbox do quadro, e que de dentro dele a rede e o armazenamento seguem barrados (veja desktop/tools/smoke.mjs e como os testes de captura usam janela oculta). Se o Chromium barrar, não mexa na CSP: volte com outra saída que mantenha o isolamento e explique.
3. `a.html`, `b.html` e `c.html` da mesma pasta não podem virar versões do mesmo artefato: `index.html` fica com o id da pasta; outro arquivo ganha id próprio (`direcoes-a`), dentro da regra de id que existe, sem bater com o de outra pasta. O que as bancadas já fazem com `apresentar_artefato` não muda.
4. Os links `<a href="a.html">` da página de comparar não podem deixar um quadro em branco dentro do app. Escolha o jeito mais simples que funcione, e se o guia do designer precisar mudar uma linha por isso, mude em agentes/skills/guia-direcao-visual-telas.md.
5. Fonte local em CSS (`@font-face` com url relativa, woff2) entra embutida, dentro do limite de 2 MB.
6. Inclua `"artefato-arquivo"` em `recursos` de /api/versao (src/server/server.ts). Atualize docs/ARTEFATOS.md e a parte de artefatos de docs/API.md.

Seus arquivos: src/projects/artefatos.ts, src/server/artefatos-api.ts, src/server/server.ts (só a linha dos recursos), desktop/tools/smoke.mjs se precisar, test/artefatos.test.ts, os dois docs e o guia citado. Outros agentes mexem em src/conversa/ e src/projects/manager.ts: não toque lá.

Entregue com typecheck e testes verdes (artefatos, tela-maximo, instalador-conteudo) e diga o que viu no Electron de verdade, o que não conferiu e os arquivos mudados. Feche todo processo que abrir.

## Entrega do agente

Não entregou: a conversa parou antes.
