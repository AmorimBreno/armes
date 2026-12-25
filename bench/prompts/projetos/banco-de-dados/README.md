# Clube de assinatura

SQLite, pelo `node:sqlite`. O banco em uso é `dados/clube.db`, e o servidor lê e grava nele o dia todo.

`npm run migrar` aplica as migrações novas de `db/migrations/` em ordem, cada uma numa transação, e anota em `migracoes`. Sem a variável `BANCO`, ele usa o banco em uso.

As migrações 001 e 002 já foram aplicadas.
