Chamado #4412 (prioridade alta) — serviço de usuários / perfil.

Três sintomas em produção, todos intermitentes, nenhum reproduz nos testes em `test/`:

1. Depois de salvar o perfil, a tela às vezes continua mostrando os dados antigos até o TTL do cache vencer (1 min). Acontece mais em horário de pico, e também com o `getProfile` (que junta usuário + configurações). Se a gente reinicia o serviço, some.
2. Raramente alguém perde uma alteração: duas abas salvam quase ao mesmo tempo, uma muda o `name`, a outra o `email`, e no fim só uma das mudanças ficou no banco, e o `version` subiu só 1.
3. Semana passada, depois de uma falha estranha no banco, um usuário ficou "travado": toda leitura dele devolvia o mesmo erro até reiniciarmos o processo, mesmo com o banco já saudável.

Já olhei o `invalidate` e ele parece certo. O contrato esperado está no README.md. Corrija a causa de verdade (não adianta baixar o TTL nem desligar o cache) e adicione testes de regressão em `test/` para o que você achar. Sem dependências novas; não mude as assinaturas públicas descritas no README.
