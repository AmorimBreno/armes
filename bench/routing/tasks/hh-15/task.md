Estamos com comportamentos estranhos no `mini-web` e eu não consegui fechar o diagnóstico, só os sintomas:

1. Quando colocamos o `auth` (que é assíncrono) na frente do router de `/api` as rotas de dentro passaram a responder 404, mesmo com token válido. Se o `verify` for trocado por uma versão síncrona, volta ao normal. Também parece que, dentro do handler, depois de um `await`, `ctx.path` e `ctx.baseUrl` não são o que a gente espera.
2. O listener de métricas que a gente registra logo depois de um `app.once("response", ...)` não roda na primeira requisição.
3. Os listeners assíncronos de `request` parecem rodar todos ao mesmo tempo: o segundo lê `ctx.state` antes do primeiro terminar de preencher.
4. Um middleware de "retry" que chama `next()` duas vezes por engano às vezes executa o handler duas vezes (em outras configurações da cadeia dá o erro certo).
5. Depois de `off(evento, fn)` com a mesma função registrada duas vezes, a ordem de execução dos listeners fica diferente da que eu esperava.

O README descreve a semântica que a gente quer. Corrija o que for preciso em `src/` para o comportamento bater com o README em qualquer arranjo de camadas, mounts aninhados e listeners (não só nesses cenários), e acrescente testes. Não mude a API pública.
