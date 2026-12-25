Tarefa T2.2 (plano, linhas 1702-1731). Leia também: 2.3, 2.4, 2.6, 2.8 a 2.10 se citadas, 5.2, 5.3, 5.10 (só o que toca bash com rede e
a lista de ferramentas), 5.11. As opções `modelo`, `encerrarCom` e `reservaMes` de OpcoesDelegacao/SpecDriver já estão tipadas e ainda não
fazem nada: implemente. `rede` em OpcoesWorkspace também. A moldura do prompt dos especialistas (docs/estudos/especialistas-2026-12/
GUIA-DE-REDACAO.md, seção 1) é da T2.1c, em prompt.ts: deixe a delegação chamando uma função só, para ela trocar o texto num lugar.
Ferramentas web, tela, imagem e MCP entram em `montar` quando h.web, h.desktop, h.mcp existirem; sem eles, somem da lista. contrato,
propor_plano, lista_de_itens e responder_revisao são ligadas nas ondas 4 e 6: não as ofereça ainda.
Cuidados: Parar com gente na fila solta vaga, área e reserva; erro no meio também; nenhuma ferramenta nova passa por ws.execAsync.
Skills: `catalogoDeSkills({ pastas: [{ dir, origem }], externas, para })` (src/conversa/skills.ts). Passe a pasta do app como origem "armes" e a
do usuário como "usuario": o filtro de conteúdo importado só vale para quem não é do app. A descrição de `arquivo` em TOOL_USAR_SKILL
(descricoes.ts) ainda não diz que ele aceita pasta e `arquivo#2` para o segundo pedaço: acrescente. Os pedaços têm 45 mil caracteres, para
caber no teto de 50 mil.
Skills: `catalogoDeSkills({ pastas: [{ dir, origem }], externas, para })` (src/conversa/skills.ts). Passe a pasta do app como origem "armes" e a
do usuário como "usuario": o filtro de conteúdo importado só vale para quem não é do app. A descrição de `arquivo` em TOOL_USAR_SKILL
(descricoes.ts) ainda não diz que ele aceita pasta e `arquivo#2` para o segundo pedaço: acrescente. Os pedaços têm 45 mil caracteres, para
caber no teto de 50 mil.
Da T1.6 (cabeçalho e entrega, no commit):
- Preencha `feito.lidos` na CaixaDeFerramentas (caminho relativo à pasta, linhas a partir de 1): sem isso toda evidência por trecho é
  descartada. Conte também o que `grep` mostrou, se o plano permitir (seção 2.4).
- `grava_em` é validado, mas ainda não restringe a gravação nem a vez de escrever. Pasta sem curinga (`src/api`) precisa valer como
  `src/api/**` antes da restrição: normalize num lugar só e teste.
- `conferirEvidencias` devolve também `antigas` (comando que só rodou antes da última gravação).
Tela (T3.4): `if (h.desktop) ferramentasDaTela(h.desktop, { aoCapturar: (c) => feito.capturas.push(c) })`, de ferramentas/tela.ts.
Processos (T1.5, em commit): `HostConversa.bancoDeProcessos?` já existe no contrato e em REPASSADOS. A caixa cria um `Processos({ projeto,
db: h.bancoDeProcessos })` por conversa, liga `processo` e o `bash` com `segundo_plano` (rodarEmSegundoPlano), e `processos()` e `fechar()` passam a valer.
Arquivos e web (T1.3/T3.3, em commit): `ferramentasDeArquivo(aoLer, { prazoMs })`; `ferramentasDaWeb`, `liberarDominio`. `o.ctx.dominios` precisa
ser um só por trabalho: a T2.1a o cria no começo do trabalho; tire o `?? new Set()` de ferramentas.ts.
