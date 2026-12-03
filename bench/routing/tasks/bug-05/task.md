O parseDuration (src/duration.mjs) só lê o primeiro pedaço da string. parseDuration("1h30m") devolve 3600000 e devia ser 5400000.

O que eu preciso que funcione:
- unidades h, m, s e ms, combináveis: "2h15m10s", "250ms"
- espaços entre os pedaços são aceitos: "1h 30m"
- números decimais: "1.5h" = 5400000
- retorna milissegundos
- string vazia, texto solto ou unidade desconhecida ("10x", "abc", "1h lixo") deve lançar Error

Tem teste em test/duration.test.mjs. Não mude a assinatura.
