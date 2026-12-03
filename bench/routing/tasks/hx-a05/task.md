Nosso rate limiter (token bucket + fila FIFO, em `src/bucket.mjs` e `src/limiter.mjs`) está se comportando de forma estranha em produção, mas só às vezes:

- em alguns períodos ele libera MENOS requisições do que `refillPerSec` promete (parece que "perde" um pouco de crédito quando é consultado com frequência);
- depois de um ajuste de relógio do servidor (NTP voltou uns segundos) o balde ficou esquisito, e depois que o relógio "alcançou" de novo, passou uma rajada maior do que a capacidade devia permitir;
- uma vez alguém chamou `acquire(100)` num limiter de capacidade 10 e a fila inteira travou pra sempre.

Os testes que temos passam (usam relógio fake injetado, veja test/). Não consegui reproduzir de forma confiável, então não adianta chutar: precisa entender o estado do balde ao longo de uma sequência de chamadas. Corrija os bugs sem mudar a API pública. O comportamento esperado está no README.md.
