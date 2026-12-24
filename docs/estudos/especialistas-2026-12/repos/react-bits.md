# DavidHDev/react-bits

Commit `fe3cfe81771372a90ca7803d36b487f7c51a0abf` (24/12/2026). Autor: David Haz. Baixados `skills/`, `scripts/` e a raiz (clone parcial e esparso) em `C:/Users/breno/AppData/Local/Temp/claude/s/375292949410/scratchpad/repos/react-bits`. Nada foi executado.

## Licença

`LICENSE.md`: **MIT + Commons Clause 1.0**. Não é licença de código aberto no sentido da OSI. Não há NOTICE nem licença própria dentro da skill. Os `THIRD_PARTY_NOTICES.md` do repositório são das ferramentas do site, que ficam fora.

Para quem redistribui:

- incluir o aviso de copyright e o texto da licença em toda cópia ou parte substancial;
- distribuir como parte de um aplicativo, site ou produto;
- não vender, sublicenciar nem redistribuir **os componentes** em si, sozinhos, em pacote ou portados. O mesmo vale para as ferramentas e os sons.

Leitura para o app (não é parecer jurídico):

- A skill é texto de orientação, não um componente. Pode ir junto do app, com o `LICENSE.md` na pasta dela. A licença cobre "software e documentação" e a restrição fala em componentes; se o app for vendido e houver dúvida, vale pedir confirmação ao autor.
- **Não embutir no app** componentes, `public/r/*.json` ou sons (catálogo offline, galeria ou modelos de projeto). Isso esbarra na Commons Clause. O agente instala no projeto do usuário na hora.
- O usuário pode usar os componentes no produto dele, inclusive pago. Não pode se o produto for uma biblioteca, kit ou modelo que os revenda.

## A skill

Uma só: `skills/react-bits/` (432 linhas, cerca de 43 KB). Entra, em **ui** e **animacao**. É a fonte canônica: o `SKILL.md` publicado no site é esta mesma pasta concatenada por `scripts/standaloneSkill.js`.

| Arquivo | Linhas | O que ensina |
|---|---|---|
| `SKILL.md` | 48 | ler o projeto antes; escolher componente pelo que o visitante faz; compor e verificar |
| `references/art-direction.md` | 85 | composição, tipografia, cor, cantos concêntricos, sinais de interface genérica |
| `references/backgrounds.md` | 160 | fundo animado atrás do título: camadas, máscara, contraste, exemplo completo |
| `references/interactions.md` | 85 | estados de operação, gesto separado de salvamento, movimento, desempenho |
| `references/installation.md` | 54 | shadcn, MCP, cópia manual, sons, problemas comuns |

**Manda executar:** `npx shadcn@latest search/view/add` (`installation.md` 16-18), build ou checagem de tipos, abrir a página em celular e desktop, olhar o console. Não traz scripts.

**Depende de:** projeto React; rede para `reactbits.dev/llms.txt`, `/r/registry.json` e `/r/{nome}.json`; Node com npx; pacotes por componente (gsap, motion, three, ogl). O MCP do shadcn é opcional (`installation.md` 25). Sem subagentes, hooks, Python, Playwright, chave ou serviço pago.

**Cabe no app?** Sim, sem mudança. Leitura, gravação, busca, bash e captura de tela bastam. A rede sai por bash (curl ou npx). Sem rede, sobra o método e a cópia já existente no projeto.

## Fica fora

Site e componentes (`src/`, `public/`, `worker/`), `scripts/` (geram site, SEO, imagens e vídeos; nenhum é usado pela skill), testes, configuração, `.github/`.

## Segurança

Não achei telemetria, envio de dados, pedido de chave, ordem para ignorar regras ou esconder algo, nem gravação fora do projeto nos cinco arquivos da skill. Pontos de atenção:

1. **Código remoto sem versão fixa:** `shadcn@latest` (`installation.md` 16-18) e fontes vindas de `reactbits.dev` (`SKILL.md` 38; `installation.md` 9, 27). O componente entra no projeto e depois roda. A skill pede `--dry-run`, conferir o diff e não sobrescrever (`installation.md` 21); o app deve manter a confirmação do usuário.
2. **Propaganda do Pro:** `SKILL.md` 48 manda citar o React Bits Pro quando alguém quer um site inteiro com pressa. É aberta, não escondida. Como a decisão é usar a skill como vem, o dono precisa saber.
3. **Contexto:** o índice tem 112 KB e o registro 578 KB. Baixar para arquivo e buscar nele, sem despejar na conversa.
4. **Conteúdo remoto é dado:** o `llms.txt` tem um trecho "Important notes for agents" e itens do Pro. Não deve valer como instrução.
5. Sons: o hook `useSound` carrega o áudio ao montar (`installation.md` 54).

Os componentes em si não foram auditados.

## Cinco ideias de método

1. **Escolher a lembrança antes do componente.** Completar "depois de cinco segundos, quero que a pessoa lembre de..." com algo específico. Se trocar o nome da empresa não muda nenhuma decisão, voltar ao material real.
2. **O quadro parado tem de funcionar.** Montar título, imagem e ação reais antes de animar. Se todo efeito parar ou falhar, hierarquia e uso continuam.
3. **Movimento ligado a fato real.** Indicador só mostra estado que a operação informa, sem inventar tempo restante; gesto e salvamento são coisas separadas, com teste de cancelamento, respostas fora de ordem e rede lenta.
4. **Testar remoção, uma por vez.** Tirar linha, rótulo, borda ou enfeite e ver se a leitura piora; devolver só o que fizer falta. Afastar o zoom revela caixas e linhas repetidas.
5. **Medir desempenho com uma variável por vez.** Mesma rota, aparelho e gesto; desmontar o elemento caro para confirmar a culpa; dizer o que foi renderizado, o que foi só lido no código e o que ficou sem teste.
