# authz

```js
import { createAuthz } from "./src/index.mjs";
const authz = createAuthz({ roles, assignments, resources });
authz.can("u1", "doc:read", "org/acme/doc1");      // boolean
authz.explain("u1", "doc:read", "org/acme/doc1");  // { allowed, decision, matched }
authz.filter("u1", "doc:read", [paths...]);        // subset of paths, same order
```

## Autorização

### Caminhos e padrões
- Um caminho de recurso é uma sequência de segmentos separados por `/` (`org/acme/doc1`). Nenhum segmento pode ser vazio (sem `/` inicial/final, sem `//`, e a string vazia é inválida). Caminho inválido em `can`/`explain`/`filter`, em padrões de regra ou em `scope` levanta `PolicyError` com `code: "BAD_PATH"`.
- Em padrões de recurso (`rule.resources`): o segmento `*` casa exatamente UM segmento; o segmento `**` casa ZERO ou mais segmentos, em qualquer posição (`a/**` casa `a`, `a/b` e `a/b/c`; `a/**/c` casa `a/c` e `a/x/y/c`); qualquer outro segmento é literal (`a*` é literal). O padrão é absoluto (a partir da raiz) e precisa casar o caminho inteiro. `matchPath(pattern, path)` é exportado.
- Padrões de ação (`rule.actions`): `*` casa qualquer ação; `ns:*` casa qualquer ação que comece com `ns:` e tenha pelo menos mais um caractere depois; qualquer outro valor casa só a ação idêntica. A ação passada a `can` deve ser string não vazia, senão `PolicyError` com `code: "BAD_ACTION"`.

### Papéis
`roles` é `{ nome: { extends?: [nomes], rules?: [regra, ...] } }`.
- Uma regra é `{ effect: "allow" | "deny", actions: [...], resources: [...], when?: {...} }` (listas não vazias de strings). Regra malformada: `PolicyError` `BAD_RULE`.
- Um papel herda, transitivamente, todas as regras dos papéis em `extends`. Herança múltipla e em diamante é permitida: cada regra conta uma única vez.
- Cada regra tem o id `"<papel que a DEFINE>#<índice em rules>"` (ex.: `"viewer#0"`), independentemente de qual papel herdeiro a trouxe.
- Ciclo na herança (inclusive um papel que estende a si mesmo), mesmo entre papéis que ninguém usa: `PolicyError` `ROLE_CYCLE`. Papel pai inexistente: `UNKNOWN_ROLE`. Tudo isso é detectado em `createAuthz`.

### Atribuições
`assignments` é `{ userId: [item, ...] }` onde `item` é o nome do papel (string) ou `{ role, scope? }`. `scope` é um caminho de recurso (sem curingas); o papel só vale para o recurso `r` quando `r === scope` ou `r` começa com `scope + "/"`. Sem `scope` o papel vale em qualquer recurso. O mesmo papel pode ser atribuído várias vezes com escopos diferentes. Papel inexistente: `UNKNOWN_ROLE`; item malformado: `BAD_ASSIGNMENT`. Usuário sem atribuições não é erro (tudo negado).

### Atributos de recurso
`resources` é `{ caminho: { chave: valor } }`. Os atributos efetivos de um recurso são os de todos os seus ancestrais registrados e dele mesmo, da raiz para baixo; para a mesma chave, o mais profundo vence. Caminhos intermediários não precisam estar registrados. Um valor `null` remove a chave herdada (como se não existisse, a partir daquele nível).

### Condições (`when`)
Todas as chaves presentes precisam valer (E lógico); chaves desconhecidas: `BAD_RULE`.
- `owner: true`: o atributo efetivo `owner` do recurso é igual ao id do usuário. `owner: false`: NÃO é igual (inclusive quando o recurso não tem `owner`).
- `attr: { k: v, ... }`: para cada par, o atributo efetivo `k` existe e é estritamente igual a `v`. Atributo ausente faz a condição falhar.

### Decisão
Uma regra é aplicável a `(userId, action, resource)` se vem de uma atribuição do usuário cujo escopo cobre `resource`, alguma de suas `actions` casa, algum de seus `resources` casa e `when` vale. Entre as regras aplicáveis (cada id uma vez só):
1. se existe alguma `deny`, o resultado é negado (`decision: "deny"`);
2. senão, se existe alguma `allow`, é permitido (`"allow"`);
3. senão negado (`"default-deny"`).

`explain` devolve `{ allowed, decision, matched }`, onde `matched` é a lista, ordenada alfabeticamente e sem repetição, dos ids das regras aplicáveis cujo efeito é o da decisão (`[]` em `default-deny`). `can` devolve `explain(...).allowed`. `filter` devolve os recursos permitidos preservando a ordem (e repetições).
