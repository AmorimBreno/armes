# Importador opcional do projeto "Armes"

O app não tem projetos de exemplo (nem o instalador). Este importador grava o projeto **Armes** (o próprio harness) num banco do app, para o dono do repositório ver e começar a usar. Ele **não roda na abertura** do app e não entra no executável, no instalador nem no `stage-core`.

## Como usar

Feche o Armes antes (o núcleo usa o mesmo arquivo). Na raiz do repositório:

```powershell
npm run seed:armes -- --dry-run      # mostra o que faria, sem criar nem gravar nada
npm run seed:armes                   # importa no banco padrão: %APPDATA%\Armes\armes.db
npm run seed:armes -- --force        # apaga o projeto importado (id p-armes) e importa de novo
npm run seed:armes -- --db C:\outro\armes.db --projects C:\outro\projetos
```

- `--db`: banco do app (padrão `%APPDATA%\Armes\armes.db`, o `userData` do Electron).
- `--projects`: pasta das pastas dos projetos (padrão `<pasta do banco>\projetos`, a mesma que o núcleo usa).
- `--dados`: pasta de dados do app onde ficam as definições de bancada do usuário (padrão: a pasta do banco). As bancadas do seed sem definição na biblioteca ganham `<dados>\bancadas\<id>\bancada.yaml` (só se o arquivo não existe; as embutidas nunca são tocadas).
- `--json`: imprime o resultado em uma linha JSON (os testes usam).
- Idempotente: se o projeto `p-armes` já existe, não faz nada. `--force` apaga só as linhas desse projeto (projeto, bancadas, mensagens, eventos, quadro) e grava de novo, reaproveitando a mesma pasta (os arquivos do seed são reescritos; outros arquivos que você criou nela ficam).
- Nunca ocupa a pasta de outro projeto: se `projetos\armes` já existe e não é dele, usa `armes-2`, `armes-3`...

## O que é gravado

Pelas classes do núcleo (`src/projects/store.ts`; `slugify`, `ensureGitignore` e `boardShapeError` de `src/projects/manager.ts`):

- projeto web `Armes` (id fixo `p-armes`), com o resumo do seed;
- as 7 bancadas do seed (estado, etapas, decisões, arquivos e diagramas com os dados). Bancadas que no seed estavam "rodando" ou "esperando" entram paradas (`idle`), sem agentes: o núcleo não tem execução aberta para elas;
- a **definição** de cada bancada do seed que não existe na biblioteca (`<dados>/bancadas/<id>/bancada.yaml`: tipo `web`, etapas dos passos do seed, um agente principal implementador que grava na pasta da bancada e em `.scratch/**`), e a bancada fica `definida`. Também roda quando o projeto já existe (completa o que faltar). O resultado lista os ids em `definicoes`;
- as mensagens da conversa (perguntas viram `kind: "question"`; a da rodada final fica aberta);
- o quadro (whiteboard) montado como antes (notas, diagramas, páginas dos estudos e relatórios, fotos soltas e a pasta "Referências visuais");
- na pasta do projeto: os arquivos de texto do seed (`seed/armes-arquivos.js`, campo `content`), as 22 imagens de `assets/referencias/` em `referencias/` e um `.gitignore` com `.armes/`;
- **custo zero**: nenhum gasto é inventado (o custo vem das sessões reais do núcleo).

## Imagens do quadro

As fotos do quadro apontam para `armes-asset:p-armes/referencias/<arquivo>`. O app troca esse endereço pela rota do núcleo `GET /api/projects/p-armes/asset?path=referencias/<arquivo>&token=…`, que só serve imagens rasterizadas de dentro da pasta do projeto (mesmas recusas de caminho de `/file`), e volta ao formato estável ao gravar. Ver `docs/API.md`.

## Arquivos

- `importar.ts`: o importador (também exporta `importArmes`, `loadSeed`, `defaultDb`, `ARMES_ID` para os testes).
- `seed/`: os dados (scripts de navegador que antes ficavam em `design/catalogo/components/app/seed/`). `seed-armes.js` monta o projeto e o quadro; o importador roda os cinco numa caixa isolada (`node:vm`).
- `assets/referencias/`: as imagens de referência (antes em `design/catalogo/assets/armes/referencias/`).

Testes: `test/projetos-board.test.ts` (banco temporário). Os testes do app de desktop (`desktop/tools/harness.mjs`) importam o Armes no perfil temporário de cada execução.
