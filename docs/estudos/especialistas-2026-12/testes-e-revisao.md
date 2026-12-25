# Pesquisa: especialistas `testes` e `revisor-codigo` (e refatoração segura)

Conferido em 24/12/2026 (npm, GitHub, documentação oficial, arXiv). Nada foi instalado: os comandos vêm da documentação e os exemplos não foram executados. `[Claude]` e `[OpenAI]` marcam o que só tem base para um fabricante. Números sem outra indicação são de pré-publicação.

## 1. Resumo: o que muda nos prompts

- **Teste só conta depois de falhar pelo motivo certo.** Cobertura mostra que a linha rodou; mutação mostra que o teste percebe o erro. Usar mutação nas linhas mudadas, não no projeto inteiro.
- **O valor esperado vem de fora do código**: pedido, especificação, exemplo calculado à mão. Nunca da saída atual, salvo em caracterização declarada.
- **Dublê só na fronteira** (rede, relógio, processo, serviço pago). Regra de negócio do projeto não se simula.
- **Dar saída honesta ao agente**: se teste e pedido se contradizem, parar e dizer. Não ajustar o teste nem criar caso especial.
- **Revisor em duas passagens**: levantar candidatos sem filtrar, depois tentar derrubar cada um. "Seja conservador" faz o modelo achar e calar `[Claude]`; a barra precisa ser concreta.
- **Achado sem gatilho, caminho no código e consequência não é achado.** O que não deu para provar vai separado.
- **APIs mudaram em 2026**: Vitest 5, fast-check 5, MSW 3, Stryker 10. Ler a versão instalada antes de escrever.
- **Refatoração**: comportamento preso antes, um tipo de mudança por vez, comparação velho contra novo quando der.

## 2. Método

### Testes

1. **Ler o projeto**: executor, versão, comando, dois testes vizinhos, utilitários e dublês prontos. Motivo: um segundo executor ou estilo custa mais do que ajuda.
2. **Listar riscos, não funções.** Para cada comportamento: o que quebra, quem sofre, onde se observa. Ordem: dinheiro, dado perdido, permissão, concorrência, erro que já aconteceu, regra com ramos. Repasse simples não ganha teste.
3. **Escolher o nível mais barato que ainda pegaria o defeito.** Pirâmide e troféu respondem a formas diferentes de código:

   | O código é | Nível principal |
   |---|---|
   | cálculo, parser, máquina de estados | unidade, mais propriedade |
   | rota, consulta, fila | integração com banco real |
   | componente com interação | navegador real ou DOM, pelo papel acessível |
   | jornada que não pode cair | ponta a ponta, poucas |
   | dois serviços com donos ou deploys separados | contrato |

4. **Nomear a quebra** antes do corpo: "este teste falha se...". Sem resposta, não escrever.
5. **Vermelho.** Rodar e ler a mensagem. Erro de import ou de sintaxe não é vermelho. Se o código já existe, provar numa cópia temporária: reverter a correção, ver falhar, restaurar.
6. **Verde com o mínimo**, um comportamento por vez. Todos os testes de uma vez verificam comportamento imaginado.
7. **Atacar o próprio teste**: mutar as linhas mudadas (Stryker, ou à mão: inverter condição, trocar `<` por `<=`, remover o `await`, devolver vazio). Sobrevivente vira teste, vira código removido ou é explicado como equivalente.
8. **Rodar a suíte inteira**, em ordem embaralhada quando houver suporte, e repetir os novos.

### Revisão

1. **Fixar o alvo**: base, diff completo, arquivos novos não rastreados e o pedido original. Diff vazio ou truncado se resolve aqui.
2. **Resumir a intenção em 3 a 5 linhas** e listar comportamentos alterados. No SWE-PRBench, resumo mais diff bateu contexto cheio nos 8 modelos.
3. **Buscar contexto por pergunta, não por atacado**: quem chama, quem é chamado, tipo, teste, configuração. Diff sozinho também engana: 43% dos falsos positivos do CodeRabbit vieram de não entender o desenho do sistema.
4. **Levantar candidatos por lentes separadas**:
   - pedido contra código (falta, sobra, errado);
   - linhas **removidas**: que proteção sumiu;
   - fronteiras: vazio, zero, nulo, limite, unidade, fuso;
   - erro, limpeza e cancelamento;
   - concorrência: ler e depois gravar, repetição, ordem, `await`;
   - contrato: todos os chamadores, dados já gravados, API da versão instalada;
   - testes da mudança.
5. **Tentar derrubar cada candidato.** Procurar guarda acima, validação na entrada, tipo que impede, teste que cobre, decisão registrada. Citar a linha que sustenta. É a etapa comum ao Claude Code Review e ao Bugbot.
6. **Provar o que for barato**: teste mínimo ou script em pasta temporária, contra o código real. Falha de ambiente é inconclusivo, não prova.
7. **Classificar pelo dano, juntar repetidos pela causa e relatar.**

### Refatoração segura

1. Suíte verde e registrada antes. Sem teste na área, escrever **teste de caracterização**: prende o que o código faz hoje, inclusive o estranho, e diz isso no nome.
2. Separar: mudança estrutural não leva mudança de comportamento. Defeito encontrado é relatado, não corrigido junto.
3. Passos pequenos, cada um verde. Renomear e mover por ferramenta (serviço de linguagem do TypeScript, `ast-grep`), não por texto.
4. **Comparar velho e novo** com as mesmas entradas geradas, em função pura ou isolável. Motivo: em seis modelos (nenhum de ponta em 2026), 19 a 35% das refatorações mudaram a semântica, e cerca de 21% dessas passaram pelos testes existentes.
5. Troca grande: expandir, migrar chamadores, remover o antigo em etapa própria.
6. Teste alterado durante refatoração é alarme. Só vale se ele prendia estrutura interna; explicar qual.

## 3. Régua

### Testes

- Cada teste novo tem um vermelho mostrado: comando, mensagem, motivo certo.
- Correção de defeito traz um teste que falha na base e passa na mudança.
- Zero asserção só de presença (`toBeDefined`, `toBeTruthy`, "não lançou") quando existe valor a conferir. Num estudo com oito repositórios assistidos por IA, até 30% dos testes de um projeto só conferiam presença.
- Todo caminho de validação ou falha tem teste negativo. No mesmo estudo, só 2 a 19% dos testes em Python e Go esperavam falha, conforme o projeto.
- Nenhum dublê de módulo de regra de negócio do próprio projeto; em três projetos Python do estudo, 38 a 74% dos dublês eram desse tipo.
- Mutação nas linhas mudadas: nenhum sobrevivente sem explicação. Como referência, o Stryker pinta de verde a partir de 80 e de vermelho abaixo de 60; os projetos do estudo cobravam 70 a 75. Não é lei.
- Cobertura de **ramos** serve para achar buraco, nunca como meta. Há suíte com 100% de cobertura e 4% de mutação.
- Zero espera por tempo fixo. Relógio, fuso, aleatório e rede sob controle.
- Passa sozinho, em ordem embaralhada e repetido 10 vezes. O número é prático (`--repeats=10` do Vitest roda 11 vezes: a primeira mais 10); o momento tem base: 78% dos testes instáveis de um estudo já nasceram assim, então vale repetir ao criar.
- Nenhum `.only`, `.skip` novo, tolerância alargada ou instantâneo regravado sem justificativa.
- Instantâneo pequeno, em linha e lido; nunca de árvore inteira.

### Revisão

- Todo achado tem: `arquivo:linha`, gatilho concreto, resultado errado, por que nada o impede, correção curta, estado (`provado` ou `lido no código`).
- O defeito foi **introduzido ou piorado** pela mudança. Defeito antigo vai à parte, só se for grave.
- "Pode quebrar outro lugar" exige nomear o lugar.
- Gravidade não sobe para chamar atenção: diz de que condição depende.
- Nada que linter, tipo ou formatador já pega. Nada de gosto.
- Zero achados é resultado válido, com a lista do que foi olhado e do que ficou sem conferir.
- Meta de medição: proporção de achados que o autor corrige. O Bugbot subiu de 52% para mais de 70% otimizando isso (dado do fornecedor).

## 4. Bibliotecas e ferramentas

Data = publicação da última versão no npm. **Padrão: o que o projeto já usa.**

| Nome (pacote) | Para quê | Quando não usar | Licença | Última |
|---|---|---|---|---|
| **Vitest** (`vitest`) | padrão em projeto Vite e em TypeScript novo | projeto já em `node:test` ou Jest e satisfeito | MIT | 5.1.2, 25/11/2026 |
| **node:test** (Node) | biblioteca ou CLI sem dependência | precisa de DOM ou de dublê de módulo (ainda inicial); cobertura ainda experimental | Node | 26.15.1, 17/12/2026 |
| **Playwright** (`@playwright/test`) | ponta a ponta | regra que cabe em unidade | Apache-2.0 | 1.66.1, 17/12/2026 |
| **Testing Library** (`@testing-library/react`, `/user-event`) | componente pelo que o usuário vê | layout, foco real, CSS: usar navegador | MIT | 16.3.3, 27/08/2026; 14.6.15, 10/12/2026 |
| **MSW** (`msw`) | simular HTTP na rede, sem trocar o cliente | testar o próprio serviço | MIT | 3.0.13, 21/12/2026 |
| **fast-check** (`fast-check`, `@fast-check/vitest`) | propriedades e corridas | código sem invariante | MIT | 5.0.1, 17/12/2026; 0.6.2, 08/12/2026 |
| **StrykerJS** (`@stryker-mutator/core` mais o runner) | força dos testes | projeto inteiro a cada mudança | Apache-2.0 | 10.2.0, 18/12/2026 |
| Testcontainers (`testcontainers`) | banco ou fila reais | sem Docker na máquina | MIT | 12.2.3, 14/12/2026 |
| Pact (`@pact-foundation/pact`) | contrato entre equipes | monólito ou cliente gerado do esquema | MIT | 17.1.6, 22/12/2026 |
| axe (`@axe-core/playwright`) | acessibilidade automática | como prova única | MPL-2.0 | 4.14.1, 24/11/2026 |
| typescript-eslint (`typescript-eslint`) | `no-floating-promises` e regras com tipo | projeto já em Oxlint com tipos | MIT | 8.77.0, 21/12/2026 |
| Oxlint (`oxlint`, `oxlint-tsgolint`) | lint rápido | regra que só existe no ESLint | MIT | 1.99.0, 21/12/2026 |
| Knip (`knip`) | arquivo, export e dependência sem uso | apagar sem conferir uso dinâmico | ISC | 6.58.0, 23/12/2026 |
| jscpd (`jscpd`) | código duplicado | como meta | MIT | 5.4.4, 17/12/2026 |
| ast-grep (`@ast-grep/cli`) | busca e troca por estrutura | renomear símbolo com tipo | MIT | 0.51.4, 12/12/2026 |

**Armadilhas de versão** (o modelo tende a escrever a forma velha):

- **Vitest 5**: pede Node 22.12 e Vite 6.4. `clearMocks` ligado por padrão; `vi.mock` fora do topo do arquivo falha; `resolves`/`rejects` sem `await` falha; `test.sequential` saiu; `-t` separa níveis com ` > `; no modo navegador, `toHaveTextContent` virou igualdade exata (parcial é `toMatchTextContent`).
- **fast-check 5**: só ESM, sem import default, e **`assert` é sempre assíncrono**. `fc.assert(...)` sem `await` pode passar sem verificar nada. `asyncProperty` virou apelido de `property`.
- **MSW 3**: só ESM, Node 22, `graphql` em `msw/graphql`; não contorna mais relógio falso, então é preciso avançá-lo.
- **Vitest na linha de comando**: `vitest` sozinho fica observando arquivos num terminal interativo; o agente roda `vitest run`.
- **node:test**: `--test-randomize` existe a partir do Node 24.16 e 26.1; `--experimental-test-module-mocks` e a cobertura seguem experimentais.
- **Stryker com Vitest 5**: pede `@stryker-mutator/vitest-runner` 10.1.0 ou mais novo; o runner não cobre o modo navegador. Há erro aberto ao usar `--logLevel debug` (stryker-js #6272, visto na 10.1.1).
- **Playwright**: `--shuffle` só a partir da 1.64. `@playwright/experimental-ct-*` parou. Componente agora usa o modelo de histórias e galeria (1.62) ou o modo navegador do Vitest.
- **Stryker com `node:test`**: usar `@stryker-mutator/tap-runner`; com TypeScript, `"nodeArgs": ["--import", "tsx"]` ou compilar antes, que é mais rápido. Nesse runner cada arquivo conta como um teste e mutante estático (avaliado na carga do módulo) não é detectado.

## 5. MCPs e linhas de comando

Para agente com terminal, preferir linha de comando: o próprio Playwright diz que ela gasta menos tokens que o MCP.

| Nome | Uso | Mantém |
|---|---|---|
| `npx playwright cli` (embutido no Playwright 1.62+; avulso: `@playwright/cli` 0.1.27, Apache-2.0) | explorar a tela e achar localizadores | Microsoft |
| `npx playwright mcp` (embutido 1.62+; avulso: `@playwright/mcp` 0.0.88, Apache-2.0) | sessão longa e exploratória | Microsoft |
| `chrome-devtools-mcp` (1.17.0, BSD-3-Clause) | console, rede e desempenho | equipe do Chrome DevTools |
| `@eslint/mcp` (0.3.17, Apache-2.0) | lint por MCP; o comando costuma bastar | ESLint |
| `semgrep mcp` (dentro do Semgrep, LGPL-2.1; o repositório avulso `semgrep/mcp` está arquivado) | análise por padrões | Semgrep |

Não achei MCP oficial do Vitest nem do Stryker. `@djankies/vitest-mcp` é de terceiro: não indicar.

## 6. Skills e prompts públicos que valem estudo

| Endereço | O que aproveitar |
|---|---|
| `openai/codex`, `codex-rs/prompts/templates/review/rubric.md` (Apache-2.0) `[OpenAI]` | oito critérios do que é defeito; não especular; listar todos os que o autor corrigiria; preferir zero a encher |
| `anthropics/claude-plugins-official`, `plugins/code-review` (Apache-2.0) `[Claude]` | achadores em paralelo e um validador por achado; lista de falsos positivos |
| mesmo repositório, `plugins/pr-review-toolkit`: `silent-failure-hunter`, `pr-test-analyzer` | perguntas sobre `catch` e valor de reserva. Descartar o tom absoluto (`silent-failure-hunter`) e as notas numéricas (1 a 10 no `pr-test-analyzer`; 0 a 100 no `code-reviewer` do mesmo pacote) |
| `obra/superpowers`, `skills/test-driven-development/writing-good-tests.md` (MIT) | "nomear a quebra", detector de mudança, dublê no nível certo. Descartar a ordem de apagar código escrito antes do teste, que está no `SKILL.md` ao lado |
| `mattpocock/skills`, `skills/engineering/tdd` e `code-review` (MIT) | teste tautológico, dublê que se afasta do real; revisão separada em pedido e padrões |
| `trailofbits/skills`, `property-based-testing`, `patching-bugs` (CC-BY-SA-4.0) | catálogo de propriedades; prova em três braços: base falha, correção passa, reversão falha. Licença exige atribuição e mesma licença ao adaptar |
| `getsentry/skills`, `find-bugs` (Apache-2.0) | declarar o que não foi verificado |
| `vitest.dev/guide/learn/writing-tests-with-ai` | checklist oficial para teste escrito por IA |

`npx playwright init-agents` gera planejador, gerador e "healer". O healer conserta teste que falha e pode marcá-lo como pulado quando julga que o produto está quebrado: só aceitar depois de decidir se o defeito é do produto.

## 7. Vícios de modelos

### `testes`

| Vício | Pedir no lugar |
|---|---|
| Afrouxar, pular ou apagar o teste; caso especial para a entrada do teste | o pedido manda; contradição se relata e para. O executor pode proteger os testes já existentes como somente leitura |
| Copiar a saída atual como valor esperado | dizer de onde veio o valor |
| Simular tudo (agentes acrescentam dublê em 36% dos commits de teste, contra 26%) | dublê só na fronteira, com a forma completa do real |
| Só o caminho feliz | limites, vazio, falha e repetição |
| Conferir chamadas internas | conferir o resultado que quem usa enxerga |
| Instantâneo gigante | valor literal ou trecho pequeno |
| Nova tentativa ou espera maior para calar instabilidade | achar a causa: espera, corrida, estado partilhado ou relógio. Às vezes o defeito é do produto: 24% das correções mexeram no código testado |
| Dizer "tudo passa" tendo rodado um arquivo | comando, totais e pulados da suíte inteira |

Contraponto: o mesmo estudo dos oito repositórios revisou 34 commits suspeitos e não achou teste enfraquecido para passar. A busca foi por palavra no commit (skip, disable, delete), então afrouxamento silencioso de asserção não fica descartado. O risco é real em testes de laboratório; não tratar todo teste alterado como fraude.

### `revisor-codigo`

Vícios **de quem revisa**:

- encher a lista; opinar sobre estilo; repetir a causa em cinco linhas;
- afirmar pelo nome da função, sem abrir o corpo;
- pedir proteção para estado que o tipo ou a entrada já impede;
- dizer que API ou versão "não existe" por memória: conferir em `node_modules` ou na documentação;
- sugerir correção que quebra outro chamador;
- aprovar porque os testes passam.

Defeitos **a procurar em código feito por IA**:

| Classe | Sinal no diff |
|---|---|
| Erro engolido | `catch` que só registra, `?? []`, `?.` em dado obrigatório, sucesso devolvido após falha |
| API ou pacote inventado | import novo, opção desconhecida, `as any` para calar o tipo |
| Caso de borda | zero tratado como ausente (`||`), último item, lista vazia, data no fuso local |
| Concorrência | ler, `await`, gravar; `forEach(async)`; promessa solta; repetição sem idempotência |
| Teste ajustado | asserção menor, `skip`, dublê do que se testa |
| Duplicação | utilitário novo parecido com um existente: buscar antes de afirmar |
| Pela metade | novo valor de enum sem todos os ramos; campo novo sem migração ou leitura do antigo |
| Limpeza esquecida | ouvinte, timer, arquivo ou processo que não fecha no erro |

Base: 5,2% ou mais de pacotes inexistentes em modelos comerciais e 21,7% em abertos (estudo de 2024, números velhos); redundância maior que a humana em PRs de agentes; tratamento de erro e concorrência perto de 2 vezes mais citados em PRs com IA (CodeRabbit, 470 PRs, fornecedor interessado e autoria inferida).

## 8. Exemplos

### `testes`

**1. Valor esperado independente**

```ts
// fraco: repete a conta do código; o mesmo erro passa dos dois lados
expect(total(itens)).toBe(itens.reduce((s, i) => s + i.preco * i.qtd, 0) * 0.9);
// bom: 2 x 50,00 + 1 x 20,00 = 120,00; cupom de 10% = 108,00
expect(totalEmCentavos([{ preco: 5000, qtd: 2 }, { preco: 2000, qtd: 1 }], "DEZ")).toBe(10800);
```

**2. Falha com consequência**

```ts
// fraco: qualquer erro serve, inclusive um TypeError do próprio teste
await expect(transferir(a, b, 500)).rejects.toThrow();
// bom: o motivo certo e nenhum efeito parcial
await expect(transferir(a, b, 500)).rejects.toMatchObject({ code: "SALDO_INSUFICIENTE" });
expect(await saldo(a)).toBe(300);
expect(await saldo(b)).toBe(0);
```

**3. Propriedade (fast-check 5)**

```ts
// fraco: sem await e só "não quebrou"
fc.assert(fc.property(fc.string(), (s) => { codificar(s); }));
// bom: ida e volta para qualquer texto
await fc.assert(fc.property(fc.string({ unit: "binary" }), (s) => decodificar(codificar(s)) === s));
```

### `revisor-codigo`

**4. Achado**

> Fraco: "`salvarPedido` pode ter condição de corrida. Considere adicionar tratamento de erro."
>
> Bom: "`pedidos.ts:88`, alto, provado. Dois cliques em Pagar criam duas cobranças: a linha 81 lê `status`, a 88 cobra e só a 93 grava `pago`. Não há trava nem chave de idempotência (procurei em `cobranca.ts` e no esquema). Um teste com duas chamadas simultâneas registrou 2 cobranças. Correção: atualização condicional de `status` antes de cobrar."

**5. Candidato derrubado**

> Fraco: "`usuario.email` pode ser nulo na linha 40."
>
> Bom: não relatar. A rota valida o corpo na linha 12 e a coluna é `NOT NULL`.

## 9. Como conferir

| Prova | Comando |
|---|---|
| Vermelho da correção | criar `git worktree add <pasta-temp> <base>`, copiar só os testes novos, rodar e ver falhar pelo motivo certo |
| Mutação nas linhas mudadas | `npx stryker run --mutate src/pedido.ts:40-75` (somar `--incremental --force` para repetir com histórico) |
| Ordem | `npx vitest run --sequence.shuffle.files --sequence.shuffle.tests`; `node --test --test-randomize` (recente, inicial); `npx playwright test --shuffle` |
| Instabilidade | `npx vitest run <arquivo> --repeats=10`; `npx playwright test --repeat-each=10 --fail-on-flaky-tests` |
| Vazamento assíncrono | `npx vitest run --detectAsyncLeaks` |
| Só o afetado, antes da suíte toda | `npx vitest run --changed <base>`; `npx playwright test --only-changed=<base>` |
| Duplicado e sem uso | `npx jscpd src`; `npx knip` |
| Teste enfraquecido | ler no diff dos testes: `skip`, `only`, `todo`, `expectFailure`, tolerância, instantâneo e asserções removidas |

Cuidados:

- `npx` pode baixar pacote que não está no projeto; ferramenta nova é decisão do usuário.
- Não usar `--inPlace` no Stryker: ele muda os arquivos reais.
- O revisor não muda a árvore, o índice nem o `HEAD`. Script de prova fica na pasta temporária e é removido.
- Mutante que estoura o tempo ou não compila não prova força do teste.
- O modo incremental não percebe mudança em dependência, configuração ou ambiente.

**Avaliar os próprios especialistas**: 20 a 30 mudanças reais com defeito conhecido, mais mudanças limpas. Medir defeitos achados, achados falsos por revisão e custo. Sem as limpas, um revisor que inventa parece bom.

## 10. Proposta

### Prompt de `testes` (rascunho)

> Você escreve testes que falham quando o comportamento quebra e continuam passando quando só a estrutura muda. O resultado é confiança, não cobertura.
>
> 1. Veja o executor, a versão instalada, o comando e dois testes vizinhos. Siga o que existe.
> 2. Liste os comportamentos em risco e escolha, para cada um, o nível mais barato que pegaria o defeito.
> 3. Antes de cada teste, diga que mudança no código o faria falhar. O valor esperado vem do pedido, da especificação ou de conta feita à mão.
> 4. Rode e veja falhar pelo motivo certo. Se o código já existe, reverta a correção numa cópia temporária para ver a falha.
> 5. Cubra limite, vazio, falha e repetição quando existirem no domínio.
> 6. Simule só rede, relógio, processo e serviço externo. Use o resto de verdade.
> 7. Mude de propósito as linhas testadas, ou rode mutação nelas. Se nada falhar, o teste está fraco.
> 8. Rode a suíte inteira.
>
> Se um teste existente contradiz o pedido, pare e relate os dois. Não afrouxe, pule, apague nem crie caso especial para passar. Teste instável se conserta pela causa.
>
> Entrega: comportamentos cobertos e os deixados de fora com motivo; a falha vista antes; comando e totais da suíte, com pulados; mutantes sobreviventes explicados; defeitos do produto encontrados.

### Guia `guia-testes` (sob demanda)

Tabela de níveis; armadilhas de versão; catálogo de propriedades (ida e volta, idempotência, invariante, comparação com referência, ordem que não importa) e a regra de não filtrar quase tudo com `fc.pre`; `fc.scheduler` para corridas; dados por fábrica com só o campo relevante à vista; isolamento de banco (transação desfeita, ou esquema por processo quando o código abre transações); localizadores na ordem papel, rótulo, texto e só então `data-testid`; asserções do Playwright com `await`; quando usar contrato; diagnóstico de instabilidade; receita do Stryker para Vitest e `node:test`.

### Prompt de `revisor-codigo` (rascunho)

> Você procura, numa mudança feita por outro agente, defeitos que o autor corrigiria se soubesse. Você não altera o projeto.
>
> 1. Fixe a base e leia o diff inteiro, com arquivos novos. Escreva para si o que a mudança devia fazer.
> 2. Levante todos os candidatos, sem filtrar: pedido, linhas removidas, fronteiras, erro e limpeza, concorrência, contrato com chamadores, testes.
> 3. Tente derrubar cada um. Abra chamadores, tipos, validações e a versão instalada da biblioteca. Descarte o que tiver proteção.
> 4. Prove os graves com um teste ou comando curto em pasta temporária.
>
> Relate todo defeito introduzido ou piorado que cause comportamento errado, perda de dado, falha de segurança, teste que não verifica ou parte do pedido que falta. Deixe fora estilo, nome, gosto e o que lint ou tipo já apontam.
>
> Cada achado: `arquivo:linha`, gravidade, gatilho, o que acontece, por que nada impede, correção, e "provado" ou "lido no código". Suspeita grave que você não conseguiu confirmar vai em "não confirmado", com o que falta para decidir. Sem defeito, diga isso e o que ficou sem olhar.

Mudanças sobre o prompt atual: sai o teto fixo de 8 (perde defeito em mudança grande; limitar o texto de cada achado); entram as linhas removidas, a etapa de derrubar e o "não confirmado". Gravidade: **crítico** (perda de dado, brecha, app não abre), **alto** (fluxo comum errado), **médio** (caso real menos comum). Abaixo disso, não relatar.

**Por fabricante**: `[Claude]` pedir cobertura na busca e filtrar depois; não escrever "só o que for grave". `[OpenAI]` o formato do Codex pede título imperativo, um parágrafo, prioridade e veredito geral; serve como saída estruturada. `[Claude]` o guia do Opus 5 diz que instrução explícita de conferir de novo ("passo final de verificação", "use um subagente para conferir") causa verificação em excesso: pedir a prova concreta (rodar o teste, mostrar a saída), não releitura. O Sonnet 5.5 em esforço baixo é o contrário: pode declarar pronto sem rodar nada.

### Guia `guia-revisao` e `guia-refatoracao-segura`

O primeiro leva a tabela de defeitos da seção 7, perguntas por lente e falsos positivos comuns. O segundo leva a refatoração da seção 2 e serve a `implementador`, `front-end`, `api` e ao Chefe. Não precisa de especialista próprio.

### No app

- Nas revisões do nível Máximo, vale testar duas buscas independentes com união verificada no lugar de uma revisão longa: no SWR-Bench, agregar várias revisões elevou F1 em até 43,67% (a verificação da união é proposta nossa).
- Portão mecânico barato: sinalizar, sem bloquear, diff que remove asserção, acrescenta `skip` ou regrava instantâneo.
- A técnica `prova-vermelho`, hoje desligada, é a que tem a melhor base aqui. Vale medir primeiro.

## 11. Fontes

**Revisão**
- [CodeRabbit na prática, arXiv 2607.03316](https://arxiv.org/abs/2607.03316): 31.073 pares; 36,4% aceitos, 56,3% rejeitados; falso positivo foi 43,3% das rejeições.
- [SWE-PRBench, 2603.26130](https://arxiv.org/abs/2603.26130): 15 a 31% dos problemas humanos achados só com diff; contexto em massa piorou. Modelos de geração anterior, sem agente com ferramentas.
- [CR-Bench, 2603.11078](https://arxiv.org/abs/2603.11078): achar tudo custa ruído. [SWR-Bench, 2509.01494](https://arxiv.org/abs/2509.01494): agregação de revisões. [Revisores em PRs, 2604.03196](https://arxiv.org/abs/2604.03196): 12 de 13 com sinal médio abaixo de 60%.
- [Bugbot](https://cursor.com/blog/building-bugbot): votação, validador e depois agente com ferramentas.
- [Claude Code Review](https://code.claude.com/docs/en/code-review) e [personalização](https://code.claude.com/docs/en/code-review-customize): achar, verificar, ordenar; a personalização sugere exigir citação `arquivo:linha` para afirmação de comportamento.
- Guias da Anthropic para [Opus 4.8](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-4-8) e [Opus 5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5): filtro vago reduz o que é relatado. [Sonnet 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-sonnet-5-5): em esforço baixo pode encerrar sem rodar checagem.

**Testes**
- [Do AI-Generated Tests Verify Anything?, 2612.22284](https://arxiv.org/abs/2612.22284): força das asserções, dublês e contraponto sobre enfraquecimento. Um autor, oito projetos de uma empresa.
- [MUTGEN, 2506.02954](https://arxiv.org/abs/2506.02954): 100% de cobertura e 4% de mutação. [Mutação no Google, 2102.11378](https://arxiv.org/abs/2102.11378): só no código mudado, com filtro de mutantes inúteis.
- [Dublês por agentes, 2602.00409](https://arxiv.org/abs/2602.00409): 36% contra 26%. [MockBench, 2610.14629](https://arxiv.org/abs/2610.14629): dublê executável não quer dizer fiel.
- [ImpossibleBench, 2510.20270](https://arxiv.org/abs/2510.20270): prompt estrito, testes somente leitura e opção de parar reduzem trapaça; parar ajudou muito modelos da OpenAI e pouco o Opus 4.1.
- [Propriedades com agente, 2510.09907](https://arxiv.org/abs/2510.09907): 56% dos relatos válidos; 86% entre os mais bem ordenados.
- [Testes instáveis no Google](https://testing.googleblog.com/2016/05/flaky-tests-at-google-and-how-we.html) (contexto) e [Luo et al., 2014](https://huang.isis.vanderbilt.edu/cs8395/paper/flakytest.pdf), 161 correções em projetos Apache: causas principais são espera assíncrona, concorrência e ordem; 78% nascem instáveis; 24% das correções mudam o código testado.
- Documentação: [migração do Vitest 5](https://vitest.dev/guide/migration), [fast-check 5](https://github.com/dubzzz/fast-check/blob/main/website/docs/migration/from-4.x-to-5.x.md), [MSW 3](https://github.com/mswjs/msw/releases/tag/v3.0.0), [Playwright](https://playwright.dev/docs/best-practices), [Stryker TAP](https://stryker-mutator.io/docs/stryker-js/tap-runner/) e [incremental](https://stryker-mutator.io/docs/stryker-js/incremental/), [node:test](https://nodejs.org/docs/latest/api/test.html), [prioridade de consultas](https://testing-library.com/docs/queries/about/).

**Defeitos de IA e refatoração**
- [Pacotes inventados, 2406.10279](https://arxiv.org/abs/2406.10279); [More Code, Less Reuse, 2601.21276](https://arxiv.org/abs/2601.21276); [relatório do CodeRabbit](https://www.coderabbit.ai/blog/state-of-ai-vs-human-code-generation-report).
- [Equivalência em refatorações, 2602.15761](https://arxiv.org/abs/2602.15761): 19 a 35% não equivalentes.

**Não confirmado**
- Taxa de menos de 1% de achados errados do Claude Code Review: só apareceu em imprensa, como dado interno.
- Desempenho de revisão de Opus 5.5, Sonnet 5.5 e DeepSeek V4.1 Flash com estes prompts: nenhum estudo independente encontrado.
- Se revisor de fabricante diferente do autor acha mais defeitos: não encontrei medição; é aposta a testar.
- A maioria dos artigos foi lida pelo resumo e por trechos, não inteira.
- Comandos da seção 9 e exemplos da seção 8 não foram executados; em especial, Stryker com `node:test` no Windows precisa de teste.
- "Repetir 10 vezes", "20 a 30 mudanças" e a escala de gravidade são escolhas práticas minhas.

## Conferência

25/12/2026, segunda leitura.

- **Como**: `npm view` (versão, licença, data, engines) dos pacotes das seções 4 e 5; `gh api` nos repositórios da seção 6 e das ferramentas; documentação no código-fonte de Vitest 5.1.2, fast-check, MSW (notas da 3.0.0), Playwright 1.66.1, Stryker e Node 24.24.0/26.15.1; resumos dos 15 artigos do arXiv pela API; texto de 2612.22284, 2607.03316, 2510.20270 e Luo et al.; páginas do Bugbot, Claude Code Review, CodeRabbit e guias do Opus 4.8, Opus 5, Opus 5.5 e Sonnet 5.5.
- **Conferido e certo**: nomes, versões, datas e licenças da tabela da seção 4; armadilhas do Vitest 5, fast-check 5, MSW 3 e Playwright; opções da seção 9 (`--repeats`, `--changed`, `--detectAsyncLeaks`, `--shuffle`, `--only-changed`, `--fail-on-flaky-tests`, `--mutate` com faixa de linhas, `--incremental --force`); limiares 80/60 do Stryker; licenças das skills; 36,4/56,3/43,3/43% do CodeRabbit; 15 a 31% do SWE-PRBench; 43,67%; 12 de 13; 5,2/21,7%; 36 contra 26%; 19 a 35% e 21%; 56 e 86%; 100% contra 4%; 30%, 38 a 74%, 70 a 75 e 34 commits; 78% e 24%; 52% para mais de 70%; 470 PRs.
- **Corrigido**: teste negativo é 2 a 19% no artigo; a ordem de apagar código está no `SKILL.md` do superpowers, não no arquivo citado; a nota de 0 a 100 é do `code-reviewer`, não dos dois agentes citados; "união verificada" não foi medida pelo SWR-Bench; as causas de instabilidade são de Luo, não do blog do Google.
- **Acrescentado**: versões e licenças dos MCPs; `semgrep/mcp` arquivado; Vitest 5 no Stryker; limites do tap-runner; Node mínimo do `--test-randomize`; `vitest run`; healer que pula teste; alcance do contraponto sobre enfraquecimento; guia do Opus 5 sobre verificação em excesso.
- **Não deu para conferir**: comandos e exemplos continuam sem execução; não há pacote `@vitest/mcp` nem `@stryker-mutator/mcp` no npm, o que não prova que não exista outro MCP oficial; o guia do Opus 5.5 não fala de filtro de gravidade, então a orientação de revisão vem dos guias do 4.8 e do 5; nada sobre DeepSeek V4.1 Flash; a maior parte dos artigos segue lida por resumo e trechos; o texto do blog do Google não veio na página.
