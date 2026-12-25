---
name: guia-seguranca-varredura
description: Dependência vulnerável, segredo no histórico, CI, contêiner e pacote novo, com o comando, o que cada código de saída quer dizer e a triagem. Carregue antes de rodar npm audit ou outra ferramenta de segurança.
---
# Varredura de segurança

Cobre o que se acha com ferramenta e como separar o que importa. Não cobre falha no código do projeto, que é do
`guia-seguranca`.

## Antes de rodar
- Rode o que já está instalado. Instalar pede o ok da pessoa: sem ele, a linha vai para o que não foi conferido.
- Relatório de ferramenta vai para `.scratch/`, nunca para o projeto: ele pode conter o segredo que achou.
- Pasta de terceiro que você não conhece: `git status` e `git diff` podem rodar programa escrito no `.git/config`. Leia
  antes esse arquivo com `read_file`. Tem `fsmonitor`, `external`, `textconv` ou `filter`? Não rode o Git ali, e diga. Sem
  eles: `git --no-pager diff --no-ext-diff --no-textconv`.
- Saída 0 só quer dizer limpo quando a ferramenta leu alguma coisa. Confira na saída quantos pacotes ou arquivos ela
  leu.

| Quero | Comando | Leitura | O que sai da máquina |
|---|---|---|---|
| dependência npm | `npm audit --omit=dev --json` | 0 nada; 1 tem aviso **ou não rodou** (sem lockfile a saída traz `ENOLOCK`) | nomes e versões dos pacotes |
| dependência de outra linguagem | `osv-scanner scan source -r . --format json` | 0 nada; 1 achou; 127 erro; 128 não havia o que ler | nomes e versões |
| segredo no histórico | `betterleaks git . --redact --validate=false --analyze=false` | 0 nada; 1 achou; 2 erro ou leitura incompleta | nada, com essas opções. Sem elas, pode mandar a chave ao provedor para testar |
| segredo, se o projeto usa `gitleaks` | `gitleaks git --redact .` | 0 nada; 1 achou ou erro: leia a saída | nada |
| código | `semgrep scan --config p/default --metrics=off --error` | 0 nada; 1 achou; 2 ou mais, erro | baixa as regras; o código fica |
| contêiner e infra | `trivy config .` e `trivy image <nome>` | sai 0 mesmo com achado, salvo `--exit-code 1` | baixa a base |
| GitHub Actions | `zizmor .` | qualquer saída diferente de 0 pede leitura | nada, sem token |

O pacote `osv-scanner` do npm não é a ferramenta do Google, que é um programa baixado de `google/osv-scanner`. O Trivy
teve versões adulteradas em março de 2026 (0.69.4 a 0.69.6): use 0.72.0 ou mais nova. O CodeQL só pode ser usado em
código aberto.

## Dependência: do aviso ao achado
Quatro perguntas, nesta ordem. A primeira resposta "não" encerra o caso.
1. A versão instalada está na faixa do aviso? `npm ls <pacote>` mostra a versão e quem a trouxe.
2. O pacote roda em produção? Ferramenta de build e de teste quase nunca recebe dado de fora.
3. O projeto chama a função do aviso? Abra o aviso, veja o nome dela e procure no código.
4. Quem está de fora controla o que entra nela?

Com quatro "sim", é achado, com a gravidade do dano aqui, não a do aviso. Os outros cabem numa linha só: "13 avisos em
ferramentas de build, nenhum recebe dado de fora".

Conserto, do mais barato ao mais caro: subir a versão de correção; subir quem trouxe o pacote; `overrides` no
`package.json`; trocar a biblioteca. `npm audit fix --force` pode trocar a versão maior e quebrar o app: não sugira sem
dizer o que muda.

## Segredo
Sem ferramenta instalada, o Git acha o grosso. Os dois primeiros não mostram o valor:
```sh
R='[sr]k_live_|sb_secret_|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36}|github_pat_|xox[baprs]-|BEGIN [A-Z ]*PRIVATE KEY'
git log --all --format='%h %as %s' --name-only -G "$R"   # commit que pôs e commit que tirou
git grep -lIE "$R"                                       # no que está versionado agora; saída 1 é nada
git log --all --diff-filter=A --format= --name-only | sort -u | grep -iE '[.](pem|key|env)'
```
- Achou? Trocar a chave no provedor vem primeiro. Apagar a linha ou reescrever o histórico não desfaz: quem já copiou
  tem.
- No achado vão o tipo, o arquivo, a linha e o commit. O valor não aparece, nem em pedaço grande.
- Não use a chave para ver se funciona.
- Veja se o `.gitignore` cobre `.env*` com exceção de `.env.example`, e se o `.dockerignore` cobre `.env` e `.git`.
- Chave no pacote que vai ao navegador conta como publicada, mesmo com o repositório fechado.

## Pacote novo ou atualizado
- O nome está certo e é o que a documentação oficial manda instalar? Nome parecido e nome inventado são o golpe comum.
- `npm view <pacote> name version time.created repository.url license maintainers` antes de instalar. Pacote com dias de
  vida, sem repositório ou com dono recém-trocado pede outra escolha.
- O lockfile mudou só naquilo que o pedido explica? Endereço em `resolved` fora do registro de sempre é achado.
- Script de instalação: o npm 12 não roda nenhum sem aprovação; nas versões antes dele, todos rodam. Aprovar tudo de uma
  vez devolve o problema.
- Carência: `min-release-age=7` no `.npmrc` segura versão com menos de 7 dias. As adulteradas costumam cair nas
  primeiras horas. O efeito ruim é atrasar uma correção urgente, que entra pela lista de exceção.
- No CI, `npm ci`, não `npm install`.

## CI no GitHub
| Passa quando | Como se erra |
|---|---|
| ação de terceiro presa pelo código do commit (SHA) | `@v3` ou `@main` muda sem aviso |
| `permissions` no topo, só com leitura; cada job pede o que precisa | token com escrita em tudo |
| título, branch e comentário entram por `env:` e saem entre aspas, `"$TITULO"` | `run: echo ${{ github.event.pull_request.title }}` roda o que a pessoa escreveu |
| gatilho com segredo não executa código de quem abriu o PR | `pull_request_target` com checkout do fork |
| job que publica não usa cache que um PR consegue gravar | pacote adulterado sai com assinatura válida |
| nuvem por OIDC, preso ao repositório e à branch | chave fixa guardada como segredo |
| agente de IA no CI não junta texto de fora com token de escrita | issue com ordem escondida vira commit |

## Contêiner e servidor
- `USER` que não é root, imagem de base com versão, e nenhum segredo em `ARG`, `ENV` ou `COPY`: tudo isso fica nas
  camadas.
- Porta de banco, Redis e painel só na rede interna. No Compose, `"127.0.0.1:5432:5432"`, porque `"5432:5432"` abre para
  fora e passa por cima do firewall do servidor.
- Modo de depuração, mapa do código (`.map`) e página de diagnóstico fora do ar em produção.

## O que engana
- Varredura limpa: ferramenta não vê falta de dono, papel nem regra do negócio.
- Contagem: "14 vulnerabilidades" não diz se alguma alcança este projeto.
- Achado repetido em teste, exemplo ou arquivo gerado. Olhe o caminho antes de contar.
- Ignorar para calar. Cada exceção leva o item, o motivo e a validade; regra inteira não se desliga.

Conferido em 25/12/2026.
