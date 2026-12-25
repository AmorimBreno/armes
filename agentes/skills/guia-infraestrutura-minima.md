---
name: guia-infraestrutura-minima
description: Como escolher o menor nível de infraestrutura que resolve a primeira versão. Carregue antes de decidir se o produto precisa de servidor, contas ou banco.
---
# A menor infraestrutura que resolve

Cobre a escolha entre app local, servidor simples e serviço para muita gente. Não cobre como publicar nem como operar,
que é do `guia-infra`.

Escolha o menor nível que atende a primeira versão. Subir depois é possível. Descer custa caro: já há contas, dados e
gente dependendo.

## Qual caminho
Pare na primeira linha que servir.

| Pergunta | Se sim |
|---|---|
| Só uma pessoa usa, e os dados podem ficar no aparelho dela? | nível 1 |
| Um grupo conhecido precisa ver os mesmos dados ou ter conta? | nível 2 |
| Qualquer pessoa entra, ou várias mexem na mesma coisa ao mesmo tempo? | nível 3 |

Pergunte ao usuário só o que muda a linha: quem mais vai usar, se precisa abrir em mais de um aparelho e o que acontece
se os dados se perderem. O nível, você recomenda, em uma frase que ele entenda.

## Receitas

### Nível 1: local
**Para:** ferramenta pessoal, utilitário, leitor ou editor de arquivos.
- Sem servidor e sem conta. Navegador, computador ou celular da pessoa.
- Dados no aparelho: IndexedDB no navegador; SQLite ou arquivo no computador.
- Exportar e importar entram na primeira versão, porque são a única cópia de segurança. Navegador pode apagar os dados
  de um site quando falta espaço.
- Quem costuma entrar: `front-end` e `ui`; `mobile` se for app de celular; `hardware` e `firmware` se houver placa.

### Nível 2: grupo conhecido
**Para:** ferramenta interna, equipe pequena, clientes de um negócio.
- Contas com dois papéis, no máximo: quem administra e quem usa. Login de um serviço ou biblioteca pronta, não feito à
  mão.
- Um servidor, um banco e, se houver anexo, armazenamento de arquivos. Tudo num lugar só.
- Cópia de segurança automática do banco, com uma restauração feita de teste.
- Quem costuma entrar: os do nível 1, mais `api` e `banco-de-dados`. `infra` na hora de publicar.

### Nível 3: público ou ao mesmo tempo
**Para:** produto aberto, edição em conjunto, muito acesso simultâneo.
- Permissão conferida em cada objeto e em cada operação, registro de quem fez o quê, limite de uso por conta.
- Tempo real, fila e cache só onde um requisito pede. Cada um é mais uma peça que cai.
- Aviso quando o serviço para e quando o gasto passa do previsto.
- Quem costuma entrar: os do nível 2, mais `seguranca`, e `infra` desde o começo.

## Segurança por tipo de app

| Tem | Precisa de |
|---|---|
| qualquer app na web | texto do usuário nunca vira HTML; segredo só no servidor; política de conteúdo (CSP) restrita |
| conta | senha guardada com hash próprio para senha; cookie `HttpOnly`, `Secure` e `SameSite`; limite de tentativas |
| envio de arquivo | tipo conferido pelo conteúdo, tamanho limitado, arquivo servido sem executar |
| mais de uma pessoa nos dados | consulta que filtra pelo dono, em toda rota |

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| servidor e banco para um app de uma pessoa | nível 1, com exportar | ninguém mais entra e nada precisa ser compartilhado |
| "vai crescer", então nível 3 já | nível 2, com o caminho de subida escrito | não há data nem número para o crescimento |
| vários serviços pequenos | um servidor só até doer | mais de um lugar para publicar uma mudança simples |
| guardar no navegador o que não pode sumir | cópia fora do aparelho | a pessoa troca de celular e perde tudo |
| plano gratuito como se não tivesse fim | ler o limite e o que acontece ao passar dele | fatura, ou serviço pausado sem aviso |

## O que registrar
No plano (`plano/produto.md`): o nível, o motivo em uma frase, onde os dados ficam, como voltam se algo se perder, o que
faria subir de nível e que especialistas entram na primeira versão. Custo mensal previsto, se houver, com a fonte e a
data do preço.

## Como conferir
- Nível 1: com a rede desligada, o app abre, grava e exporta. Importar num navegador limpo traz tudo de volta.
- Nível 2: com a conta de uma pessoa, trocar o id no endereço não mostra o dado de outra.
- Nível 3: o mesmo, em cada operação, e duas pessoas gravando juntas não se apagam.

Conferido em 25/12/2026.
