O financeiro está reclamando de cobranças erradas no `billing-core` (pasta `src/`, regras no README) e eu não consegui achar um padrão. Alguns relatos, sem ordem:

- cliente de Sydney, âncora dia 1, recebeu pró-rata como se o ciclo tivesse um dia a menos em outubro e de novo em abril;
- uma assinatura com âncora no dia 31 está gerando pró-rata **negativa** no fim de março;
- troca de plano em que o crédito e a cobrança são do mesmo valor (ex.: 2.5 centavos de cada lado) não zera: sobra 1 centavo;
- fatura com desconto de 10% em três linhas de R$ 3,33 / 3,33 / 3,34: o desconto somado das linhas não bate com o desconto que o financeiro calcula em cima do subtotal, e o total da fatura difere em centavos.

Os testes que existem passam. Preciso que o comportamento fique exatamente como descrito no README para qualquer fuso IANA, qualquer âncora de 1 a 31 e qualquer valor, inclusive fusos com horário de verão de 30 minutos (Lord Howe) ou em que a meia-noite não existe no dia da virada. Não mude as assinaturas das funções exportadas; pode acrescentar testes.
