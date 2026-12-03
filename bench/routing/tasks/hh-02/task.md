Bom dia. O financeiro mandou uma planilha comparando as faturas que o nosso módulo `billing/` gera com o que eles calculam na mão, e tem divergência em vários casos. Resumo do que eles apontaram:

- assinaturas que começaram no dia 29, 30 ou 31: as cobranças vão "escorregando" para o dia 28 depois de fevereiro e nunca voltam; no plano anual de quem começou em 29/02 acontece parecido;
- algumas faturas trazem datas de período absurdas, anos à frente;
- quando um cliente cancela no meio do período o crédito às vezes sai com 1 centavo a menos/mais, e em outros casos o número de dias do crédito não bate com o que está no contrato;
- o imposto da fatura bate com a planilha numas e noutras fica 1 ou 2 centavos diferente, principalmente em faturas com crédito.

A especificação do que é "certo" está no README.md. Eu não consegui ver um único erro que explique tudo, então acho que são mais de um. Corrija o módulo (sem mudar as assinaturas públicas que o README descreve) e acrescente testes em `tests/` cobrindo o que você achar. Só biblioteca padrão; os testes rodam com `python -m unittest`.
