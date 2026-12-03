# Revisão de src/users.mjs

1. **SQL injection em findByEmail**: o e-mail é concatenado direto na query. Usar query parametrizada ($1) como nas outras funções.
2. **Hash de senha com md5 sem salt** (hashPassword): md5 é rápido e quebrável, e sem salt permite rainbow tables. Trocar por scrypt/bcrypt/argon2 com salt por usuário.
3. **Segredo hardcoded**: ADMIN_TOKEN está embutido no código-fonte e vai para o repositório. Mover para variável de ambiente (process.env) ou cofre de segredos.
