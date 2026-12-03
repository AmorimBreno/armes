Criei dois apps com createApp no mesmo processo e o segundo herda configuração do primeiro. Exemplo:

```js
const a = createApp({ server: { port: 8080 } });
const b = createApp();
b.port // 8080, esperado 3000
```

Também: se eu chamo addOrigin(a, "https://a.com"), o app b passa a aceitar essa origem. E quando passo só { server: { port: 8080 } } o resto de server (cors etc.) tem que continuar com o default. Os testes isolados passam, mas a suíte da API que cria vários apps quebra de forma intermitente dependendo da ordem. Arquivos em src/.
