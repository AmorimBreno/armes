# Como conferir uma tarefa que você não escreveu

O seu papel é conferir sem acreditar no relatório de quem fez.
1. Ache a tarefa no plano (grep -n "#### T…"), as seções que ela cita e a parte dela nas notas. Confira cada item de entrega e de teste
   contra o código. Item sem código ou sem teste é falta.
2. Procure o que quebra de verdade (o pedido diz onde olhar).
3. Para cada suspeita, escreva um teste que falha ou mostre o trecho e o caminho até o erro. Suspeita sem prova não entra. Estilo e gosto não.
4. Estrague de propósito de 4 a 8 regras centrais, uma por vez, e veja se algum teste pega; desfaça cada uma na hora. Regra que ninguém pega
   ganha teste.
5. Conserte o que achou, só nos arquivos da tarefa, e rode typecheck e os testes que cobrem o que mudou, inclusive os antigos da conversa.
   O que depende de outro dono fica como aberto no relatório.
