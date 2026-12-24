# Rattle, mods e um Armes moldável pela IA (dez/2026)

**Resultado:** o plano está em [`docs/PLANO-MODS.md`](../../PLANO-MODS.md), e o passo a passo para programar, em [`docs/PLANO-MODS-EXECUCAO.md`](../../PLANO-MODS-EXECUCAO.md). Esta pasta guarda o material que os sustenta.

## Pedido

Em 21/12/2026 o dono perguntou se vale trocar a linguagem do Armes pela Rattle, porque quer um app veloz e moldável: que a própria IA consiga mudar painéis, prompts, skills, "quase tudo", como os mods do Claude Code. Pediu pesquisa sobre a linguagem e sobre o método para agentes criarem e editarem interface, e um plano que mantenha as animações, o design e o app de desktop moderno.

## Base

- **Código do Armes:** commit `4ccad7e` (branch `main`) mais o chat simples, que ainda não estava no git. Nenhum código do app mudou durante o estudo.
- **Rattle:** repositório oficial lido em 21 e 22/12/2026, no único commit publicado (17/12/2026). Nada dele foi executado.
- **Computador:** Windows 11, i5-1335U, 15,7 GB, Smart App Control ligado, Electron 45.3.1.

## Como foi feito

1. **Leitura.** Sete relatórios, cada um de um agente com escopo próprio: a Rattle, os mods do Claude Code, extensões em outros apps, IA que cria interface, e a casca, a tela e o núcleo do Armes.
2. **Crítica.** Um agente procurou buracos e contradições nos sete e repetiu as medições mais importantes.
3. **Protótipos.** A lógica do mod em página escondida, o app desenhando a árvore de peças, a mudança de um painel que já existe, a abertura da janela antes do núcleo, o selo e o fechamento das portas (com um ataque para cada defesa).
4. **Prova com IA.** Um modelo pequeno fez os mesmos três painéis em dois jeitos, em três rodadas, com um conferidor que abre, clica e digita. Outros agentes, às cegas, deram nota às imagens.
5. **Desenhos.** Quatro propostas independentes de sistema de mods, julgadas por três lentes: dono, engenharia e segurança.
6. **Revisão do plano.** Quatro revisores com lentes separadas (código, fontes, execução e leitura do dono) procuraram erros, e outros três tentaram derrubar os 47 achados de código, fontes e execução; os 22 de leitura foram tratados um a um. Depois dos consertos, três revisores novos leram os dois documentos inteiros, cada um com um conferente. O que ficou de pé foi corrigido; o resumo está nas seções 30 e 32 de [MEDICOES.md](MEDICOES.md).

## O que há aqui

| Arquivo ou pasta | Para quê |
|---|---|
| [MEDICOES.md](MEDICOES.md) | cada número do plano, como foi medido e o que é só leitura ou inferência |
| [pesquisa/](pesquisa/) | os sete relatórios, com as fontes de cada afirmação |
| [prototipos/](prototipos/) | seis protótipos pequenos que rodam com o que o projeto já tem instalado |
| [imagens/](imagens/) | os painéis feitos pela IA e o antes e depois do Resumo |

| Relatório | Assunto |
|---|---|
| [1-mods-do-claude-code](pesquisa/1-mods-do-claude-code.md) | eventos, lugares na tela, isolamento, recarga e segurança |
| [2-armes-nucleo](pesquisa/2-armes-nucleo.md) | o que o núcleo já deixa mudar e onde o tempo vai |
| [3-armes-casca](pesquisa/3-armes-casca.md) | Electron, protocolos, empacotamento e atualização |
| [4-armes-tela](pesquisa/4-armes-tela.md) | listas fixas de abas, rotas e cartões; tokens e movimento |
| [5-rattle](pesquisa/5-rattle.md) | o que a linguagem é, o que não faz e quando reabrir a pergunta |
| [6-extensoes-em-outros-apps](pesquisa/6-extensoes-em-outros-apps.md) | VS Code, Figma, Raycast, Obsidian, OpenClaw e outros |
| [7-ia-que-cria-interface](pesquisa/7-ia-que-cria-interface.md) | o método: escada, modelos prontos, conferidor, captura e prévia |

## Como repetir

Na raiz do repositório, com as dependências de `desktop/` já instaladas:

```powershell
node docs/estudos/mods-2026-12/prototipos/rodar.mjs pagina-oculta
```
```powershell
node docs/estudos/mods-2026-12/prototipos/rodar.mjs painel-existente
```
```powershell
node docs/estudos/mods-2026-12/prototipos/rodar.mjs conferidor --jeito=arvore --cena=custo --pasta=exemplo
```

Os três de segurança. O último abre janelas fora da tela, e o PowerShell é melhor que o Bash para ele, porque no Bash a placa de vídeo fica desligada:

```powershell
npx tsx docs/estudos/mods-2026-12/prototipos/selo/provar.ts
```
```powershell
node docs/estudos/mods-2026-12/prototipos/portas/provar.mjs
```
```powershell
node docs/estudos/mods-2026-12/prototipos/isolamento/rodar.mjs
```

- `pagina-oculta` mede abertura, clique, rede, mod travado e mod que manda mensagem sem parar.
- `painel-existente` liga um mod que muda um painel do app e depois o faz falhar de três jeitos.
- `conferidor` confere um painel como a IA faria: abre, clica, digita, reabre, testa sem dados e fotografa. As cenas são `custo`, `tarefas` e `foco`; o guia que a IA recebeu está em [prototipos/conferidor/GUIA.md](prototipos/conferidor/GUIA.md).

- `selo` ataca a lista de aprovados: arquivo plantado, arquivo trocado, lista adulterada e lista antiga.
- `portas` manda os segredos pela entrada do processo ao núcleo real, em modo demo. Na mesma pasta ficam dois patches do terminal, nenhum aplicado: `entrega-ao-bash.patch`, pronto e testado numa cópia, e `leitor-do-terminal.patch`, um rascunho que não deve entrar como está. O `formas-do-terminal.json` lista 154 formas de esconder um comando ou um arquivo do filtro: feche as falhas antes de publicar o repositório (seção 33 de [MEDICOES.md](MEDICOES.md)).
- `isolamento` faz cada ataque numa página sem defesa, onde tem de dar certo, e na protegida, onde tem de falhar. Os dois itens que sobrecarregam a placa de vídeo só rodam com `--com-placa`: essa carga já fez o Windows reiniciar o driver de vídeo deste computador.

São código de teste, escritos para medir e não para entrar no app. Eles leem as cores, o movimento e as fontes do app, e o `portas` sobe o núcleo de verdade em modo demo, com pasta descartável. Nenhum muda o app nem lê os dados da pessoa.

## Fontes principais

**Rattle:** [repositório oficial](https://github.com/anthropics/rattle), [limites, memória e tempo de montagem](https://github.com/anthropics/rattle/blob/main/rattle/README.md), [biblioteca padrão](https://github.com/anthropics/rattle/blob/main/rattle/library/std/README.md), portes de terceiros para [Windows](https://github.com/anthropics/rattle/pull/1704) e [navegador](https://github.com/mikamika06/rattle-wasm), [Analytics India Magazine](https://analyticsindiamag.com/anthropic-launches-rattle-a-new-programming-language-to-verify-ai-generated-code), [guia de instalação da MindStudio](https://www.mindstudio.ai/blog/how-to-install-rattle-anthropic).

**Mods do Claude Code:** [visão geral](https://code.claude.com/docs/en/plugins/mods/overview.md), [interface](https://code.claude.com/docs/en/plugins/mods/interface.md), [criar](https://code.claude.com/docs/en/plugins/mods/create.md), [problemas](https://code.claude.com/docs/en/plugins/mods/troubleshoot.md), [segurança](https://code.claude.com/docs/en/plugins/security.md).

**Outros apps moldáveis:** [Raycast](https://www.raycast.com/blog/how-raycast-api-extensions-work) (a extensão descreve, o app desenha), [Figma](https://help.figma.com/hc/en-us/articles/44065274285207-Guide-to-generative-plugins-and-shaders) (a IA parte de um modelo que já roda, tenta um conserto e depois mostra o erro), [VS Code](https://code.visualstudio.com/api/extension-capabilities/overview) (lista fechada de lugares), [Obsidian](https://obsidian.md/help/plugin-security) (o custo do poder total), [OpenClaw](https://github.com/openclaw/openclaw/security/advisories/GHSA-cwj3-vqpp-pmxr) (falha por usar lista de proibidos em vez de lista de permitidos), [Ink & Switch](https://www.inkandswitch.com/essay/malleable-software/) (software moldável).

**Agentes e segurança:** [Vercel](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals) (guia fixo contra skill), [WebGen-Agent](https://arxiv.org/html/2509.22644v1) (captura e clique melhoram o resultado), [Anthropic](https://www.anthropic.com/research/how-we-contain-claude) (contenção), [CVE-2025-53773](https://embracethered.com/blog/posts/2025/github-copilot-remote-code-execution-via-prompt-injection/) (o agente grava um arquivo que tira os pedidos de permissão dele mesmo), [MCPoison](https://research.checkpoint.com/2025/cursor-vulnerability-mcpoison/) (configuração aprovada pelo nome e trocada depois, sem nova pergunta), [Connection-Allowlist](https://developer.chrome.com/blog/connection-allowlist-announcement) (o cabeçalho que fecha a rede), [opções do executável do Electron](https://www.electronjs.org/docs/latest/tutorial/fuses) e [cofre do sistema](https://www.electronjs.org/docs/latest/api/safe-storage), [MXC](https://github.com/microsoft/mxc/issues/1061) (isolamento da Microsoft; a falha com o Git Bash foi corrigida no [Git para Windows 2.98.0-rc0](https://github.com/git-for-windows/git/releases/tag/v2.98.0-rc0.windows.1), ainda versão de teste).

As fontes de cada afirmação estão em [pesquisa/](pesquisa/).

## Limites

- **Os juízes de aparência eram agentes de IA,** que viram as imagens sem saber qual jeito era qual. Nenhuma pessoa julgou os painéis.
- A prova com IA é pequena: 15 painéis, 3 pedidos, um modelo pequeno. O plano pede repetir com 10 pedidos variados.
- Os tempos foram medidos com outros programas abertos. Valem como ordem de grandeza e como comparação entre jeitos, não como promessa.
- O texto dos relatórios é o que cada agente entregou. Quando um relatório e [MEDICOES.md](MEDICOES.md) discordam, vale MEDICOES.md.
