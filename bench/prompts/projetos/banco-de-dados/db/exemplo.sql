-- Uma cópia pequena do banco em uso, com o tipo de sujeira que ele tem.
insert into clientes (id, nome, email) values
  (1, 'Ana Souza', 'ana@exemplo.com'),
  (2, 'Ana Souza', 'Ana@Exemplo.com'),
  (3, 'Bruno Melo', 'bruno@exemplo.com'),
  (4, 'Clara Dias', null),
  (5, 'Davi Rocha', ''),
  (6, 'Eva Lins', ' eva@exemplo.com '),
  (7, 'Eva Lins', 'eva@exemplo.com'),
  (8, 'Fábio Luz', '');
insert into assinaturas (id, cliente_id, mensalidade, criada_em) values
  (1, 1, 49.9, '2026-01-10T12:00:00Z'),
  (2, 2, 89.9, '2026-09-02T12:00:00Z'),
  (3, 3, 19.99, '2026-02-01T12:00:00Z'),
  (4, 4, 49.9, '2026-03-05T12:00:00Z'),
  (5, 6, 1.15, '2026-03-09T12:00:00Z'),
  (6, 7, 49.9, '2026-11-20T12:00:00Z');
