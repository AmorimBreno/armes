# httpkit

Tiny fetch wrapper.

## Options

| option | default |
| --- | --- |
| `timeoutMs` | 5000 |
| `retries` | 5 |
| `backoffMs` | 250 |

```js
const client = createClient({ baseUrl: "https://api.example.com" });
```
