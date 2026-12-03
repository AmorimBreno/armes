Em `report/exporters.py` as três funções `export_csv`, `export_tsv` e `export_markdown` repetem a mesma lógica de filtrar e ordenar as linhas. Quero essa duplicação fora.

Crie `report/rows.py` com uma função `prepare_rows` que concentre a seleção e a ordenação das linhas, e faça os três exportadores usarem ela: depois da mudança, nenhum dos três pode chamar `sorted(`, `.sort(` ou `reversed(` diretamente, e `exporters.py` deve ficar só com formatação.

Atenção: o comportamento de cada exportador precisa continuar EXATAMENTE igual ao de hoje, byte a byte, para qualquer entrada. Os testes atuais não cobrem tudo, e os três não são idênticos entre si em todos os detalhes (empates, valores ausentes, maiúsculas...). Leia com cuidado antes de unificar.
