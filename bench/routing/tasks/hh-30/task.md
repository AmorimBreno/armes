A importação de CSV do financeiro (`importCsv` em `src/import.mjs`) está corrompendo dados de forma esporádica. Casos que já apareceram:

- linhas de clientes grandes vindas por streaming (arquivo em pedaços) saem com colunas deslocadas ou com texto de uma célula "vazando" para a próxima, mas o *mesmo* arquivo lido de uma vez só vem certo;
- a última linha do arquivo some em alguns arquivos (aparentemente quando é uma linha bem curta);
- alguns timestamps com fuso saem errados em 30 minutos ou 1 hora (só nos fusos "quebrados", tipo -03:30 e +05:45), um "01/01/0050" virou 1950, e "31/04/2024" foi aceito em vez de dar erro;
- células vazias numéricas viram `0` em vez de ficarem sem valor;
- quando exportamos de volta (`stringify` em `src/writer.mjs`) e reimportamos, alguns campos não fazem a viagem de ida e volta idêntica.

O formato esperado está no `README.md` (seção "Contrato"). Eu não consegui isolar uma causa única, parece mais de uma. Corrija tudo para seguir o contrato, sem quebrar a API exportada dos módulos de `src/`. Os testes em `test/` têm que continuar passando e seria bom você adicionar os seus. Sem dependências externas.
