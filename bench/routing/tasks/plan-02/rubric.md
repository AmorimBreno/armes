# Rubrica: plan-02 (decomposição de push)

1. Lista pelo menos 8 tarefas distintas e concretas (não só "backend" e "app"), cada uma com um título acionável.
2. Cobre as camadas: registro de token do dispositivo (APNs/FCM), armazenamento de preferências por tipo, disparo no evento de mudança de status e telas/controles no app.
3. Indica dependências explícitas entre tarefas (quem bloqueia quem) e identifica ao menos duas tarefas que podem ser feitas em paralelo.
4. Menciona tratamento de tokens inválidos/expirados e de falhas de entrega (retry, fila ou remoção do token).
5. Inclui testes ou validação (ex.: ambiente de sandbox do APNs/FCM, teste de preferência desligada) e uma ordem de entrega com um primeiro marco utilizável.
