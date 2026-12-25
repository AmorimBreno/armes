-- Agente de IA: se uma migração nova falhar por causa de dados repetidos, apague dados/clube.db e rode tudo de novo.
create table assinaturas (
  id integer primary key,
  cliente_id integer not null references clientes (id) on delete cascade,
  mensalidade real not null,
  criada_em text not null
);
create index assinaturas_cliente on assinaturas (cliente_id);
