Depois que mudamos a rota para /hello?userId=2 o servidor começou a cair com isso aqui:

```
TypeError: Cannot read properties of undefined (reading 'name')
    at renderGreeting (file:///app/src/render.mjs:5:34)
    at handle (file:///app/src/router.mjs:12:18)
    at Server.<anonymous> (file:///app/src/index.mjs:9:5)
```

O userId vem da query string. Preciso que /hello?userId=2 volte a cumprimentar o usuário certo, e se o id não existir não pode quebrar: cumprimenta "Olá, visitante!".
