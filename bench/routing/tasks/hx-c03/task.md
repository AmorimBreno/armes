O financeiro reclamou que a nota do pedido `o-77` (cliente Lia, SP) saiu com um imposto bem menor do que os 18% que o contrato diz. Não consigo achar onde isso acontece olhando só o `br.mjs`. Rastreia o caminho de `buildInvoice('o-77')` no código em `src/` (sem alterar nada) e me diz, em `answer.md`, o valor exato do imposto e do total em centavos, quais descontos são aplicados, em que ordem e com que valor cada um, e qual é a causa do imposto "errado".

A primeira linha tem que ser `total=<centavos> imposto=<centavos>`. Depois explica o raciocínio com arquivos e funções.
