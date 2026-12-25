# Telas do financeiro da escola

Quem usa: a secretária, no computador, o dia inteiro. No fim do dia, a diretora olha no celular.

## Tela Cobranças em atraso (`cobrancas.html`)

Serve para decidir para quem ligar hoje. Ordem: mais dias de atraso primeiro.

Cada cobrança mostra: responsável, aluno, dias de atraso, valor. Ação da linha: **Registrar contato**.
Ação da tela: **Exportar lista**.

| Estado | Frase |
|---|---|
| Vazio | Ninguém em atraso hoje. |
| Busca sem resultado | Nenhum responsável com “{busca}”. |
| Erro | Não deu para carregar as cobranças. Os dados continuam salvos. |
| Botão do erro | Tentar de novo |
| Registrando | Registrando… |

Mais de 30 dias de atraso precisa se destacar sem depender só de cor.
O que acontece depois de Registrar contato: a definir com a diretora.
