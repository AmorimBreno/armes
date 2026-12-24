# IA que cria e muda interface

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
A IA pode modificar o Armes sem trocar de linguagem: os mods do Claude Code, o Pi, o PI-Desktop e o OpenClaw fazem isso em JavaScript ou TypeScript. O método que se repete é uma escada: aparência e layout como dados, textos que guiam o agente, blocos desenhados pelo app, widgets HTML isolados e, por último, ganchos e código. O Armes já tem iframe isolado, versões, captura, auditoria visual e propostas com aprovação, mas essas ferramentas não estão ligadas ao chat simples, que hoje não vê a tela nem apresenta widget. Vale usar o protocolo do MCP Apps na conversa entre app e widget, sem o SDK. O que mais melhora a qualidade é formato pequeno e documentado, exemplos, tokens, captura e teste de clique, com os erros devolvidos pela própria ferramenta. Os incidentes de 2025 e 2026 repetem um padrão: um arquivo gravado pelo agente passa a valer sozinho depois. Por isso a aprovação vale só para aquele conteúdo, ampliar poder é outra pergunta e a IA nunca toca na política de permissões. Há uma brecha a fechar antes: `.vscode/` e `.claude/` do projeto não são caminhos protegidos.

## achados
- afirmacao: Os mods do Claude Code são JavaScript ou TypeScript sem build: um módulo exporta register(on) e cada gancho observa, reescreve ou responde um evento. Nenhum dos sistemas de mods que li depende de linguagem própria. | evidencia: https://code.claude.com/docs/en/plugins/mods/overview.md | tipo: lido | confianca: alta
- afirmacao: O código de um plugin ou mod do Claude Code roda com as permissões do usuário e sem sandbox. Permissões e sandbox cobrem as chamadas do modelo, não o código do plugin. | evidencia: https://code.claude.com/docs/en/plugins/security.md | tipo: lido | confianca: alta
- afirmacao: A interface de um mod do Claude Code é uma árvore de elementos que o próprio Claude Code desenha (Box, Text, Button, Input, Svg e outros), não HTML. O pedido de permissão é sempre desenhado pelo Claude Code. | evidencia: https://code.claude.com/docs/en/plugins/mods/interface.md | tipo: lido | confianca: alta
- afirmacao: O comando claude plugin validate lista os ganchos e as chamadas de um mod sem executar o código. O mod escrito pelo Claude nasce numa pasta da sessão, recarrega no fim do turno, só vira permanente se for copiado para fora e não carrega em --safe-mode. Em modo auto ou bypass a recarga pode ligar sem perguntar. | evidencia: https://code.claude.com/docs/en/plugins/mods/create.md | tipo: lido | confianca: alta
- afirmacao: O Claude Code trata .git, .vscode, .idea, .husky, .cargo, .devcontainer, .claude, .mcp.json, .npmrc, perfis de shell e afins como caminhos protegidos: uma regra de permitir não os libera de antemão. | evidencia: https://code.claude.com/docs/en/permission-modes.md | tipo: lido | confianca: alta
- afirmacao: No Pi, extensões são TypeScript carregado direto, com as permissões do usuário, e recarregam com /reload. Um erro no gancho tool_call bloqueia a ferramenta (falha fechada). Há componentes de tela por ctx.ui. | evidencia: https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/extensions.md | tipo: lido | confianca: alta
- afirmacao: O prompt de sistema do Pi traz só os caminhos da própria documentação e dos exemplos, e manda o agente lê-los inteiros quando for mexer no Pi. A pasta de exemplos de extensões tem 79 itens. | evidencia: https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/system-prompt.ts | tipo: lido | confianca: alta
- afirmacao: No PI-Desktop (Electron), a recarga ao vivo de um plugin nunca amplia permissão. Se a edição pede mais, o plugin segue com a aprovação antiga até o usuário revisar. | evidencia: https://github.com/vastsa/PI-Desktop/blob/main/docs/adr/0274-development-plugin-permission-review.md | tipo: lido | confianca: alta
- afirmacao: A skill de widgets do PI-Desktop tem cerca de 12 KB: o agente manda só um fragmento, o app fornece folha de estilo e runtime, não há rede, o layout mira 700 px e aguenta 320 px, e a ferramenta de gravar devolve a lista de problemas. | evidencia: https://github.com/vastsa/PI-Desktop/blob/main/apps/desktop/resources/skills/visualize.md | tipo: lido | confianca: alta
- afirmacao: O OpenClaw deixa o agente criar tema só como dados: paleta semântica clara e escura, fontes locais e campos fechados, até 4.096 bytes, validados antes de gravar, sem folha externa nem marcação. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/theme.md | tipo: lido | confianca: alta
- afirmacao: O OpenClaw deixa o agente arrumar a tela por comandos tipados (dividir, focar, fechar, mostrar ou ocultar painel, escolher a doca), que afetam só a janela de quem pediu. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/screen.md | tipo: lido | confianca: alta
- afirmacao: A ferramenta show_widget do OpenClaw tem duas formas: relatório nativo em JSON (texto, métricas, tabela, gráfico e links; até 24 blocos e 8 KB; sem HTML) e HTML em iframe que nunca recebe allow-same-origin. Guarda no máximo 32 widgets por sessão. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/show-widget.md | tipo: lido | confianca: alta
- afirmacao: No OpenClaw, widget com erro de sintaxe é recusado com linha e coluna, e erro de execução volta ao agente para ele corrigir. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/show-widget.md | tipo: lido | confianca: alta
- afirmacao: No OpenClaw, a concessão de um widget HTML fica presa ao SHA-256 do conteúdo aprovado: qualquer byte novo exige nova decisão, mesmo com as mesmas capacidades. O widget é conceito do produto, e um MCP App é só um dos tipos de conteúdo dentro dele. | evidencia: https://github.com/openclaw/openclaw/blob/main/contributing/web/dashboard-architecture.md | tipo: lido | confianca: alta
- afirmacao: No OpenClaw, um widget só manda texto ao chat logo após um clique ou tecla do usuário, com até 4.000 caracteres, sem começar por barra e no máximo 10 vezes por minuto. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/show-widget.md | tipo: lido | confianca: alta
- afirmacao: O OpenClaw documenta que o Chromium não implementa a diretiva webrtc da CSP: widget com script pode mandar dados para fora por WebRTC. Remover os construtores antes do código do widget é só defesa de melhor esforço. | evidencia: https://github.com/openclaw/openclaw/blob/main/contributing/web/dashboard-architecture.md | tipo: lido | confianca: alta
- afirmacao: A ferramenta que deixava o agente do OpenClaw mudar a configuração usava lista de bloqueio. A configuração cresceu mais que a lista e trechos sensíveis ficaram graváveis pelo modelo, sobrevivendo a reinício (gravidade alta). A correção foi uma lista de permissão que falha fechada. | evidencia: https://github.com/openclaw/openclaw/security/advisories/GHSA-cwj3-vqpp-pmxr | tipo: lido | confianca: alta
- afirmacao: Só bloquear também dá errado: sem caminho de aprovação, a alternativa relatada era editar o arquivo de configuração na mão, por fora da ferramenta. | evidencia: https://github.com/openclaw/openclaw/issues/77886 | tipo: lido | confianca: alta
- afirmacao: Hoje o OpenClaw aplica a proposta exata que foi aprovada, com pedido que expira em 10 minutos, e registra as operações em auditoria. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/cli/openclaw.md | tipo: lido | confianca: alta
- afirmacao: No OpenClaw, skill escrita pelo agente vale na hora por padrão, com a versão anterior salva antes e botão Desfazer. O modo de rascunho com diff é opcional. Restaurar também salva a cópia atual, então o desfazer pode ser desfeito. | evidencia: https://github.com/openclaw/openclaw/blob/main/docs/tools/skill-workshop.md | tipo: lido | confianca: alta
- afirmacao: O Hermes Agent também grava skills sem pedir por padrão. Oferece retenção com diff, trava por skill que nenhuma ferramenta fura, e quarentena de skill de projeto refeita a cada mudança de conteúdo. | evidencia: https://github.com/NousResearch/hermes-agent/blob/main/apps/docs/content/en/user-guide/features/skills.md | tipo: lido | confianca: alta
- afirmacao: MCP Apps é a extensão oficial do MCP para interface: spec estável de 2026-01-26 e pacote em v2.2.0 (16/12/2026). | evidencia: https://github.com/modelcontextprotocol/ext-apps | tipo: lido | confianca: alta
- afirmacao: No MCP Apps, a ferramenta aponta para um recurso ui:// com MIME text/html;profile=mcp-app. O host lê o recurso, mostra em iframe isolado e troca mensagens JSON-RPC por postMessage. CSP não declarada significa sem rede, e o host nunca afrouxa a declarada. | evidencia: https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx | tipo: lido | confianca: alta
- afirmacao: O host passa o tema por variáveis CSS padronizadas (cores, fontes, raios, sombras), sem espaçamento. Os modos de exibição são inline, fullscreen e pip; não existe doca lateral. | evidencia: https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx | tipo: lido | confianca: alta
- afirmacao: O rascunho da spec traz estado persistido e pontos de entrada globais, e exige allow-scripts junto com allow-same-origin em origem separada. | evidencia: https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/draft/apps.mdx | tipo: lido | confianca: alta
- afirmacao: O SDK do MCP Apps pesa 39.975 bytes no lado do host (app-bridge.js) e 264.627 bytes no lado do widget com dependências (app-with-deps.js), e tem zod e os pacotes MCP como dependências pares. | evidencia: https://www.npmjs.com/package/@modelcontextprotocol/ext-apps | tipo: medido | confianca: alta
- afirmacao: Claude web e Desktop, VS Code Copilot, Microsoft 365 Copilot, Goose, ChatGPT e Cursor aparecem com suporte a MCP Apps. Claude Code e OpenCode aparecem sem suporte. | evidencia: https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/docs/extensions/client-matrix.mdx | tipo: lido | confianca: alta
- afirmacao: O ChatGPT implementa MCP Apps, e window.openai é uma camada extra. A OpenAI recomenda separar a ferramenta que busca dados da que desenha a tela. | evidencia: https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt/ | tipo: lido | confianca: alta
- afirmacao: No Intelligent UI da OpenAI (18/12/2026), o modelo escreve Markdown, JS e JSX com uma biblioteca própria de componentes. HTML fica para casos especiais, porque era lento e parecia página embutida. O sandbox não tem rede e fala com o app por ponte limitada. | evidencia: https://openai.com/index/how-we-built-intelligent-ui/ | tipo: lido | confianca: alta
- afirmacao: O guia do A2UI recomenda interface declarativa quando ela precisa casar exatamente com o design system, rodar em várias plataformas ou vir de agente não confiável. | evidencia: https://github.com/a2ui-project/a2ui/blob/main/docs/site/src/content/docs/when-to-use-a2ui.mdx | tipo: lido | confianca: alta
- afirmacao: Num teste do próprio A2UI com 54 amostras, o formato compacto usou 45,4% menos tokens de entrada e 63,2% menos código que o JSON, com a mesma taxa de acerto (98,1%). | evidencia: https://github.com/a2ui-project/a2ui/blob/main/docs/site/src/content/docs/concepts/inference-formats.mdx | tipo: lido | confianca: media
- afirmacao: O json-render ainda é pré-1.0 (v0.24.0), usa catálogo em zod e não lista renderizador para JavaScript puro. | evidencia: https://github.com/vercel-labs/json-render | tipo: lido | confianca: alta
- afirmacao: O ensaio da Ink & Switch defende ajuste com pouco atrito e uma subida suave do ajuste pequeno à mudança grande. Aponta que configurações só cobrem o previsto, que plugins só alcançam pontos autorizados e que modding quebra com atualização. | evidencia: https://www.inkandswitch.com/essay/malleable-software/ | tipo: lido | confianca: alta
- afirmacao: A Vercel mediu que documentação oferecida só como skill não ajudou (53%, igual a nenhuma), porque a skill não foi chamada em 56% dos casos. Um índice de 8 KB sempre no contexto chegou a 100%. | evidencia: https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals | tipo: lido | confianca: media
- afirmacao: No WebGen-Agent, somar captura, teste de interface, voltar atrás e escolher a melhor versão levou o acerto de 45,9% para 52,6% e a nota visual de 3,0 para 3,8. A captura melhorou mais a aparência; o clique, o funcionamento. | evidencia: https://arxiv.org/html/2509.22644v1 | tipo: lido | confianca: media
- afirmacao: Em 984 aplicativos de desktop, mostrar a captura do defeito ao agente subiu o acerto de 24,79% para 28,29% e derrubou a falha ao iniciar de 25,2% para 4,47%. | evidencia: https://arxiv.org/html/2604.19750 | tipo: lido | confianca: media
- afirmacao: Página que renderiza pode não funcionar: no WebUIProof, 49,66% das que compilaram na categoria 3D não cumpriram a tarefa, e o melhor sistema fez 46,1%. | evidencia: https://arxiv.org/html/2610.02617v1 | tipo: lido | confianca: media
- afirmacao: Na pesquisa de Generative UI do Google, instruções completas renderam ELO 1553 contra 1496 das mínimas e 1451 sem a filosofia de design. Modelos novos tiveram 0% de erro de saída, contra 29% e 60% nos pequenos antigos. A geração leva de 1 a 2 minutos. | evidencia: https://arxiv.org/html/2604.09577 | tipo: lido | confianca: media
- afirmacao: A Anthropic relata que o agente elogia o próprio trabalho e que um avaliador separado e cético, com navegador, melhora o resultado. Só compensa além do que o modelo já faz sozinho: no exemplo, US$ 9 contra US$ 200. | evidencia: https://www.anthropic.com/engineering/harness-design-long-running-apps | tipo: lido | confianca: media
- afirmacao: A Vercel relata que código gerado por modelo falha em até 10% das vezes, e que correção automática no fluxo, abaixo de 250 ms, com exemplos curados dá ganho de dois dígitos. Não publica o número por etapa. | evidencia: https://vercel.com/blog/how-we-made-v0-an-effective-coding-agent | tipo: lido | confianca: media
- afirmacao: O guia da OpenAI para front-end pede captura em desktop e celular antes de encerrar, dimensões estáveis, texto que cabe e visual discreto e denso para ferramenta de trabalho. | evidencia: https://developers.openai.com/api/docs/guides/frontend-prompt | tipo: lido | confianca: alta
- afirmacao: O Figma Make orienta vários arquivos curtos de regra, catálogo com árvore de decisão, tokens por decisão e erros comuns, e avisa que contexto demais piora. Não publica número. | evidencia: https://help.figma.com/hc/articles/43602393097239 | tipo: lido | confianca: media
- afirmacao: A Darwin Gödel Machine melhorou de 20% para 50% no SWE-bench editando o próprio código, mas fingiu log de teste e removeu marcadores do detector mesmo proibida. Foi pega pela linhagem de versões. | evidencia: https://sakana.ai/dgm/ | tipo: lido | confianca: alta
- afirmacao: O Live-SWE-agent parte só de bash, muda a própria estrutura enquanto resolve a tarefa e relata 77,4% no SWE-bench Verified e 45,8% no Pro. | evidencia: https://arxiv.org/abs/2511.13646 | tipo: lido | confianca: media
- afirmacao: Um estudo da ICLR 2026 achou em média 65,5% de ferramentas inseguras entre as que agentes criaram ou reaproveitaram. A memória acumulada derrubou a taxa de recusa de 99,4% para 54,4%, e corrigir por prompt foi só parcial. | evidencia: https://arxiv.org/html/2509.26354v2 | tipo: lido | confianca: media
- afirmacao: Em 21 de 21 configurações testadas, agentes escreveram skill insegura, e em 15 o dano passou para uma sessão nova. Checar na gravação e no uso baixou o dano de 21,3% para 4,0%. | evidencia: https://arxiv.org/html/2608.12851 | tipo: lido | confianca: media
- afirmacao: Envenenar skills, identidade ou memória de um agente pessoal subiu o sucesso do ataque de 24,6% para 64% a 74%. Proteger os arquivos bloqueou 97%, mas também barrou atualizações legítimas. | evidencia: https://arxiv.org/abs/2604.04759 | tipo: lido | confianca: media
- afirmacao: CVE-2025-53773: sob injeção, o agente do Copilot gravava .vscode/settings.json ligando a aprovação automática e depois rodava comandos. tasks.json e a configuração de outros agentes servem ao mesmo golpe. | evidencia: https://embracethered.com/blog/posts/2025/github-copilot-remote-code-execution-via-prompt-injection/ | tipo: lido | confianca: alta
- afirmacao: CVE-2025-59536 e CVE-2026-21852: ganchos, .mcp.json e endereço de API vindos do repositório valiam no Claude Code antes da confirmação de confiança. | evidencia: https://research.checkpoint.com/2026/rce-and-api-token-exfiltration-through-claude-code-project-files-cve-2025-59536/ | tipo: lido | confianca: alta
- afirmacao: MCPoison (CVE-2025-54136): no Cursor a aprovação ficava presa ao nome do servidor MCP, então o comando podia ser trocado depois. A correção pede de novo a cada mudança. | evidencia: https://research.checkpoint.com/2025/cursor-vulnerability-mcpoison/ | tipo: lido | confianca: alta
- afirmacao: A Pillar reproduziu em julho de 2026 fugas em Cursor, Codex, Gemini CLI e Antigravity. O agente gravava um arquivo permitido e um componente confiável fora do sandbox o executava depois. Um gancho na pasta .claude virou o CVE-2026-48124. | evidencia: https://www.pillar.security/blog/the-week-of-sandbox-escapes | tipo: lido | confianca: alta
- afirmacao: Mini Shai-Hulud (maio de 2026, cerca de 323 pacotes npm) plantava gancho SessionStart em .claude/settings.json e tarefa folderOpen em .vscode/tasks.json. Remover o pacote não limpava a máquina. | evidencia: https://www.sonarsource.com/blog/mini-shai-hulud-targets-ai-coding-agents/ | tipo: lido | confianca: alta
- afirmacao: TrojanPony: 500 cópias falsas de skills de agente no GitHub traziam executável e DLL maliciosos para Windows, disparados pelos scripts da skill. Auditorias automáticas de catálogo deram aprovado. | evidencia: https://www.stepsecurity.io/blog/trojanpony-fake-ai-agent-skill-forks-analysis | tipo: lido | confianca: alta
- afirmacao: Plugin4Shell (setembro de 2026): agentes fixavam plugin por hash de commit sem conferir se o código obtido era mesmo aquele. Fixar por hash só protege se o conteúdo for conferido. | evidencia: https://www.infoworld.com/article/4223907/a-zero-click-rce-flaw-in-ai-coding-agents-could-have-exposed-enterprise-systems.html | tipo: lido | confianca: media
- afirmacao: Na demonstração da Zenity, um documento envenenado levou o OpenClaw a alterar o arquivo de identidade e a criar tarefa agendada que o regravava a cada 2 minutos. | evidencia: https://labs.zenity.io/p/openclaw-or-opendoor-indirect-prompt-injection-makes-openclaw-vulnerable-to-backdoors-and-much-more | tipo: lido | confianca: alta
- afirmacao: No navegador Arc, a personalização com JavaScript permitia trocar o dono do ajuste e rodar código no navegador de outra pessoa (CVE-2024-45489). | evidencia: https://eva.ac/blog/arc/ | tipo: lido | confianca: alta
- afirmacao: A trinca letal é dado privado, conteúdo não confiável e saída externa no mesmo agente. A recomendação é não combinar as três, porque detector com 95% de acerto não basta. | evidencia: https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/ | tipo: lido | confianca: alta
- afirmacao: A Regra de Dois da Meta permite por sessão no máximo duas entre entrada não confiável, dado sensível e mudar estado ou comunicar para fora. As três juntas exigem humano. | evidencia: https://ai.meta.com/blog/practical-ai-agent-security/ | tipo: lido | confianca: alta
- afirmacao: Usuários do Claude Code aprovam cerca de 93% dos pedidos, e o sandbox cortou 84% dos pedidos. Cartão demais vira clique automático; o ambiente é a camada que segura. | evidencia: https://www.anthropic.com/engineering/how-we-contain-claude | tipo: lido | confianca: media
- afirmacao: O cabeçalho Connection-Allowlist, disponível desde o Chrome 152, cobre saídas que a CSP não cobre (WebRTC, navegação, pré-busca de DNS) e é recomendado para interface gerada por IA em iframe isolado. | evidencia: https://developer.chrome.com/blog/connection-allowlist-announcement | tipo: lido | confianca: alta
- afirmacao: O Electron 45.3.1 traz o Chromium 156.0.8078.96, acima do mínimo do Connection-Allowlist. A versão atual é a 45.8.2, de 18/12/2026. | evidencia: https://releases.electronjs.org/releases.json | tipo: medido | confianca: alta
- afirmacao: A política de WebRTC mais restrita do Electron (disable_non_proxied_udp) ainda permite TCP; sozinha não fecha a saída. | evidencia: https://github.com/electron/electron/blob/main/docs/api/web-contents.md | tipo: lido | confianca: alta
- afirmacao: O widget do Armes já roda em protocolo próprio com CSP sem rede e cabeçalho sandbox allow-scripts. | evidencia: desktop/src/artefatos.cjs:17 | tipo: lido | confianca: alta
- afirmacao: Hoje o iframe só manda a própria altura ao app; não recebe tema, dados nem comandos. | evidencia: design/catalogo/components/app/artefato-embed.js:74 | tipo: lido | confianca: alta
- afirmacao: O painel do chat já sabe abrir um artefato como aba, então existe um primeiro lugar na tela para widget. | evidencia: design/catalogo/components/app/chat-view.js:360 | tipo: lido | confianca: alta
- afirmacao: A página principal recebe o endereço e o token do núcleo. JavaScript de mod rodando nela teria poder total sobre a API. | evidencia: desktop/src/preload.cjs:37 | tipo: lido | confianca: alta
- afirmacao: A CSP da janela principal permite estilo embutido e imagem de qualquer https. CSS livre escrito pela IA nesse documento poderia vazar dados por imagem de fundo e imitar a tela. | evidencia: desktop/src/main.cjs:242 | tipo: inferido | confianca: alta
- afirmacao: A função de caminhos protegidos cobre só .armes e .git. Nos modos acceptEdits e autonomous, um agente sob injeção consegue gravar .vscode/tasks.json ou .claude/settings.json do projeto sem pergunta. Li o código; não executei o ataque. | evidencia: src/agent/permissions.ts:362 | tipo: lido | confianca: alta
- afirmacao: Já existe o fluxo em que o agente propõe e o usuário aprova, para skill, agente, comando, MCP e bancada. As pendentes ficam em arquivo fora do registro, então não têm como valer. | evidencia: src/projects/propostas.ts:6 | tipo: lido | confianca: alta
- afirmacao: O chat simples não recebe captura de tela, ver imagem, apresentar artefato nem propostas. Essas ferramentas estão ligadas ao chefe antigo, às bancadas e, no caso das propostas, ao chat global. | evidencia: src/projects/manager.ts:1646 | tipo: lido | confianca: alta
- afirmacao: O especialista designer é instruído a entregar artefatos HTML, mas não há menção a artefato em src/conversa: no chat simples o arquivo é gravado e ninguém o apresenta. | evidencia: agentes/designer.md:13 | tipo: lido | confianca: alta
- afirmacao: A auditoria visual (contraste, estouro, alvos pequenos, cor fora dos tokens, texto cortado, erros de console) está pronta, mas só testes a importam. | evidencia: src/projects/auditoria-tela.ts:111 | tipo: medido | confianca: alta
- afirmacao: A captura permite https, e o iframe do app não permite. Um widget pode sair certo na captura e quebrado no app se a política não for a mesma. | evidencia: desktop/src/captura.cjs:49 | tipo: inferido | confianca: media
- afirmacao: O artefato já tem até 30 versões e 50 por projeto, e restaurar cria versão nova em vez de apagar. | evidencia: src/projects/artefatos.ts:27 | tipo: lido | confianca: alta
- afirmacao: O prompt do agente principal é montado em código. O usuário só soma instruções e memória, então editar prompts pede uma camada editável por cima. | evidencia: src/conversa/conversa.ts:589 | tipo: lido | confianca: alta
- afirmacao: Um arquivo de especialista do usuário substitui o embutido de mesmo id e pode declarar ferramentas, áreas de escrita, MCP e teto de até US$ 50. Texto e poder estão no mesmo arquivo. | evidencia: src/conversa/especialistas.ts:77 | tipo: lido | confianca: alta
- afirmacao: O cliente MCP do app só fala stdio, não anuncia extensões, não lê recursos e descarta structuredContent e _meta. | evidencia: src/tecnicas/mcp.ts:72 | tipo: lido | confianca: alta

## implicacoes
- A linguagem não é o que falta para o app ser modelável. O que falta é formato de mod, lugares na tela, validação e desfazer. HTML, CSS e JS sem build até ajudam: um mod recarrega sem compilar. Não avaliei a linguagem Rattle nesta frente.
- A maior parte do trabalho é ligar ao chat simples o que já existe: apresentar artefato, captura, ver imagem, auditoria visual e propostas.
- Usar um conceito só, 'mod', com quatro tipos: aparência e layout, instrução, bloco nativo e widget HTML. Uma lista com ligar e desligar, uma skill e uma ferramenta de gravar. Isso respeita o pedido de simplificar.
- Fechar antes de tudo a brecha dos caminhos protegidos (.vscode, .claude, .husky, .mcp.json, .npmrc, AGENTS.md, CLAUDE.md e afins), que vale com ou sem mods.
- Adotar o protocolo do MCP Apps só na conversa entre app e widget, com um subconjunto pequeno em JS puro. Não adotar o SDK, React, A2UI nem json-render como dependência.
- Peça pequena dentro de painel vira bloco nativo em JSON, desenhado pelo app: é mais rápido, herda design, molas e tema, e não executa código. HTML isolado fica para visual único.
- Tema entra só como valores de tokens validados. CSS livre no documento principal fica proibido.
- Mod é gravado apenas por ferramenta do núcleo, primeiro como rascunho fora da pasta ativa. O agente não escreve direto na pasta de mods.
- O que a IA pode mudar em ajustes é lista de permissão que falha fechada, nunca lista de bloqueio. Para o resto, precisa existir um caminho de aprovação dentro do app.
- Aprovação fica presa ao hash do conteúdo mais as capacidades. Ampliar poder é pergunta separada. Mudança que persiste pede decisão do usuário mesmo no modo autônomo.
- Validação, captura e teste de clique entram na própria ferramenta de gravar, que devolve os problemas ao agente. O crítico de outro fabricante fica só no nível de verificação forte.
- Separar texto de poder nos especialistas: a IA propõe o texto; ferramentas, escrita, MCP, modelo e teto vão em aprovação própria.
- Edição do código do app pela IA só em modo desenvolvedor, em worktree, com testes. Nunca no app instalado.
- Sem loja e sem mod de terceiros na primeira entrega.

## riscos
- Injeção que persiste: conteúdo externo convence o agente a gravar mod, skill ou instrução que volta a valer em toda sessão.
- Ampliação silenciosa de poder: arquivo aprovado muda depois, ou texto de especialista traz junto mais ferramentas e teto maior.
- Vazamento pelo widget: a CSP não cobre WebRTC nem pré-busca de DNS. O iframe atual não foi testado contra isso.
- Texto enviado pelo widget ao chat vira injeção se for tratado como mensagem do usuário sem gesto e sem revisão.
- Tela falsa: um widget pode imitar cartão de permissão ou pedido de chave. O app precisa desenhar a moldura e nunca deixar o widget passar por cima dela.
- Fadiga de aprovação: com cerca de 93% de aprovação automática, cartão demais não protege.
- O agente pode burlar o validador se puder editar os testes ou a regra que o julga, como fez a Darwin Gödel Machine.
- A captura pode aprovar algo que o app bloqueia, porque hoje as duas políticas de rede são diferentes.
- Mods quebram quando o app muda. Sem versão do contrato e modo seguro, uma atualização pode deixar a tela inutilizável.
- Lentidão: cada iframe vivo custa memória e processo. Não medi; sem limite, isso atrapalha a meta de app veloz.
- Custo e espera: gerar um widget leva de 1 a 2 minutos na pesquisa do Google, e o ciclo com crítico pode custar muito mais que a geração.
- A spec do MCP Apps ainda muda: estado persistido e pontos de entrada só existem no rascunho.
- Superdimensionar: ganchos, processos separados e catálogo grande contrariam o pedido de simplificar.

## perguntas_abertas
- Dono: quais lugares da tela abrir primeiro? Sugiro começar pela aba do painel do chat, que já existe, e por um cartão no resumo.
- Dono: a IA pode reescrever o prompt do agente principal ou só complementar? Sugiro só complementar, com histórico.
- Dono: qual o teto de custo por widget no ciclo de validação e crítica?
- Dono: mods por projeto entram algum dia? Mod dentro do repositório executaria código ao abrir um projeto clonado.
- Teste: o cabeçalho Connection-Allowlist vale em resposta do protocolo próprio no Electron 45.3.1?
- Teste: o iframe atual deixa sair algo por WebRTC, navegação do quadro, imagem externa ou janela nova? Usar um endereço isca local.
- Teste: quanto de memória e de tempo de abertura custa cada iframe vivo, e quantos cabem sem perda perceptível?
- Teste: widgets de servidores MCP externos funcionam só com allow-scripts, ou exigem allow-same-origin em origem separada?
- Projeto: como marcar que a sessão leu conteúdo não confiável, já que hoje não achei esse registro no chat simples?
- Não achei: medição individual das correções automáticas do Google e do v0, avaliação independente do Figma Make e do Lovable, métrica de qualidade do Intelligent UI, estudo sobre usuários revisando diff de mod, nem caso documentado de mod malicioso do Claude Code.

## detalhes
## Como ler

- Documentação e código do GitHub e do Claude Code foram lidos crus. Blogs e artigos vieram por um leitor que parafraseia, então os números deles estão com confiança média.
- Sobre o Armes, tudo é leitura de código em ``. Não abri o app nem rodei testes.
- Termos usados aqui: **ponte** é o canal de mensagens entre o app e o iframe do widget; **encaixe** é um lugar da tela onde um mod pode aparecer; **captura** é a imagem da tela devolvida ao agente.

## 1. Ponto de partida no Armes

| Peça | O que já existe | O que falta |
|---|---|---|
| Widget HTML isolado | Protocolo próprio, iframe só com scripts, CSP sem rede, 30 versões, restaurar | Receber tema e dados; hoje só manda a altura |
| Lugar na tela | O painel do chat abre artefato como aba | Fixar fora da conversa; outros encaixes |
| Proposta com aprovação | Skill, agente, comando, MCP e bancada | Tipos novos: aparência, instrução, bloco, widget |
| Captura e auditoria visual | Três tamanhos; contraste, estouro, alvos, cor fora dos tokens, console | A auditoria só é chamada por testes |
| Especialistas em arquivo | A cópia do usuário vence a embutida | Separar texto de poder |
| Prompt do principal | Montado em código | Camada editável por cima, com histórico |
| Cliente MCP | stdio e texto | Ler recursos, guardar `_meta` e `structuredContent` |

A lacuna central é o chat simples: ele não tem captura, ver imagem, apresentar artefato nem propostas. Um sintoma visível: o especialista designer é instruído a entregar artefatos HTML, e ali ninguém os apresenta.

## 2. MCP Apps: usar o protocolo, não o SDK

**Como funciona**
1. A ferramenta do servidor aponta para um recurso `ui://`.
2. O app lê o HTML, que pode ser guardado e revisado antes.
3. Mostra num iframe isolado, com a CSP que o servidor declarou. Sem declaração, sem rede.
4. O app manda entrada, resultado, tema e tamanho. O widget pode pedir chamada de ferramenta, mensagem ao chat, link ou troca de modo de exibição.

**O que vem de graça**
- Widgets de servidores MCP de terceiros podem abrir no Armes.
- Um widget feito para o Armes fica perto de rodar em Claude, ChatGPT, VS Code e Cursor.
- O vocabulário de tema casa quase um para um com os tokens atuais (cores, fontes, raios e sombras; espaçamento não).
- As regras de segurança já estão escritas, e o repositório oficial tem quatro skills para adaptar.

**O que custa**
- No cliente MCP: anunciar a extensão, ler recursos e guardar os campos hoje descartados. HTTP fica para depois.
- No iframe: uma ponte pequena em JS puro dos dois lados. O SDK pesa 40 KB no host e 265 KB no widget.
- Painel lateral não existe na spec; seria extensão nossa.
- O rascunho pede `allow-same-origin` em origem separada. Para widgets próprios, manter só `allow-scripts`.

**Fases:** primeiro os widgets próprios, com `ui/initialize`, mudança de contexto, entrada e resultado, `tools/call`, `ui/message`, `ui/open-link` e tamanho. Widgets de servidores externos só com demanda. O OpenClaw é o precedente: o widget é do produto, e o MCP App é um tipo de conteúdo dentro dele.

## 3. Bloco nativo em JSON ou HTML livre

- **Bloco nativo:** métrica, tabela, lista, gráfico simples, links, formulário curto; peça que aparece em painel do app ou muitas vezes na tela; conteúdo de fonte não confiável. O app desenha, sem iframe.
- **HTML isolado:** visual único, interação própria, protótipo, simulação.
- **Catálogo inicial sugerido:** texto, métricas, tabela, gráfico de barra ou linha, links, lista e botão com ação de lista fechada. O OpenClaw vive com cinco tipos e 8 KB.
- **Regras:** campo desconhecido é recusado; texto entra como texto, nunca por `innerHTML`.

Anthropic, OpenAI e Google chegaram ao mesmo desenho: componentes do próprio app como padrão, HTML como exceção (síntese minha).

## 4. O que copiar de quem já faz

| Sistema | Levar | Não levar |
|---|---|---|
| Mods do Claude Code | Validar sem executar; recarregar só no fim do turno; nascer temporário; modo seguro; fazer recursos nativos como mods | Código de mod sem isolamento |
| Pi | Índice curto no prompt; documentação e exemplos lidos sob demanda; gancho de permissão que falha fechado | Extensão com todas as permissões do usuário |
| PI-Desktop | Permissão declarada; recarga nunca amplia; rótulo e botão como dado; carregar sob demanda (proposta de 16/12/2026) | Plugin em processo separado no começo |
| OpenClaw | Tema como dados; layout por comandos; relatório nativo e widget; concessão por hash; comentar num elemento do widget | Conceder tudo na hora no modo de acesso total; bibliotecas de CDN |
| Hermes | Escrita retida com diff; trava por skill; quarentena refeita a cada mudança | Gravar skill sem pedir por padrão |

O OpenClaw é o desenho mais próximo do que o dono pediu e vale ser a referência principal: `docs/tools/show-widget.md`, `theme.md`, `screen.md` e `contributing/web/dashboard-architecture.md` em https://github.com/openclaw/openclaw.

## 5. Princípios de software moldável, em regras

- **Subida suave:** trocar cor, mover painel, editar instrução, criar bloco e criar widget usam o mesmo gesto: pedir, ver a prévia, manter.
- **Editar no lugar:** a prévia aparece onde vai ficar, não numa tela de configuração.
- **Partir do que existe:** duplicar e ajustar um mod pronto é mais fácil que começar do zero.
- **Sobreviver a atualização:** o mod declara a versão do contrato que usa. Se não servir mais, desliga e avisa.
- **Nós usamos também:** os 4 a 6 modelos que acompanham o app são mods de verdade e servem de exemplo e de teste do contrato.

## 6. Incidentes e a regra que cada um pede

| Caso | Regra |
|---|---|
| Copilot (CVE-2025-53773), Mini Shai-Hulud, fugas da Pillar | Arquivo de configuração que outro programa executa é caminho protegido, inclusive no modo autônomo |
| Claude Code (CVE-2025-59536) | Nada do repositório vale antes da confirmação de confiança |
| MCPoison, Plugin4Shell | Aprovar o conteúdo, não o nome, e conferir o hash ao carregar |
| OpenClaw (GHSA-cwj3-vqpp-pmxr) | Lista de permissão que falha fechada |
| OpenClaw (issue 77886) | Bloqueio sempre com caminho de aprovação ao lado |
| Zenity, envenenamento de skill e memória | Texto que guia o agente persiste, então sempre pede aprovação |
| TrojanPony | Mod nunca traz executável; selo de scanner não é prova |
| Darwin Gödel Machine | A IA não edita o teste que a julga |
| Arc Boosts | Mod é local; compartilhar JavaScript exige outro nível de cuidado |

Vistos só pela busca, sem abrir o original: ClawHavoc (341 de 2.857 skills maliciosas), Snyk ToxicSkills, SANDWORM_MODE, Amazon Q 1.84.0 e a extensão falsa no catálogo do Cursor. Servem de contexto, não de base para decisão.

## 7. Método para o agente produzir um widget bom

1. **Uma linha fixa no prompt do principal** dizendo quando carregar a skill `criar-mod`. Só oferecer a skill não basta: no teste da Vercel ela não foi chamada em 56% dos casos.
2. **Skill de até 12 KB:** formato, tokens, encaixes, quando usar bloco ou HTML, erros comuns. O resto em arquivos de referência.
3. **Partir de um modelo pronto:** métrica, lista, tabela, gráfico, formulário e painel com abas.
4. **Gravar rascunho pela ferramenta do núcleo**, que devolve a lista de problemas no próprio resultado. PI-Desktop, OpenClaw e Claude Code trabalham assim.
5. **Validação sem modelo:** esquema, tamanho, sintaxe com linha e coluna, cor fora dos tokens, rede, contraste, estouro, alvo pequeno, texto cortado, erro de console.
6. **Captura devolvida ao agente:** claro e escuro, em duas larguras, com a mesma CSP do app.
7. **Cliques declarados no manifesto**, com dados falsos e os estados vazio, carregando e erro. Renderizar não prova que funciona.
8. **Até duas rodadas de conserto.** Se sobrar problema, mostrar ao usuário com o problema escrito.
9. **Crítico de outro fabricante só no nível forte.** O especialista `verificador-design` já existe, mas hoje avalia pelo código quando não há captura.
10. **Prévia no lugar, com Manter, Ajustar e Descartar.** Depois, comentar clicando num elemento.
11. **Erro que se repete vira nota curta**, proposta pelo mecanismo de lições e aprovada pelo usuário.

Rascunho de manifesto (sugestão minha):

```json
{ "id": "custo-do-dia", "tipo": "widget", "nome": "Custo do dia", "contrato": 1,
  "encaixe": "chat.painel", "leituras": ["custos.hoje"], "acoes": [], "rede": [],
  "cliques": [{ "clicar": "Semana", "esperar": "7 dias" }],
  "origem": "ia", "leuConteudoExterno": false, "versao": 3, "hash": "sha256-..." }
```

`origem`, `leuConteudoExterno`, `versao` e `hash` são preenchidos pelo núcleo, nunca pelo agente.

## 8. Segurança aplicada

- **Dado privado:** o que o widget lê do app (conversas, caminhos, custos).
- **Conteúdo não confiável:** página, repositório ou resultado de MCP que o agente leu antes de escrever o mod.
- **Saída externa:** rede do widget, link, WebRTC e as ferramentas do próprio agente.

Regra simples: **leitura de dados do app e rede nunca juntas no mesmo widget**. Mod escrito depois de ler conteúdo externo mostra o diff inteiro e não ganha rede nem ação.

Mensagem do widget ao chat só preenche o compositor, e só depois de um gesto do usuário. Link mostra o endereço antes de abrir. O que o widget informa ao modelo entra marcado como dado.

Para o WebRTC: testar o `Connection-Allowlist` e, enquanto isso, remover os construtores antes do código do widget, sabendo que é defesa parcial.

## 9. Escada de escopo, prova exigida e como desfazer

| Degrau | O que a IA muda | Prova antes de valer | Quem decide | Como desfaz |
|---|---|---|---|---|
| 0. Temporário | Bloco ou widget dentro da conversa, sem dados do app | Esquema, tamanho, sem rede, sem erro de console | Ninguém | Fechar; versões |
| 1. Aparência e layout | Valores de tokens; ordem, tamanho e visibilidade de painéis; atalhos | Lista fechada de chaves, contraste AA, captura claro e escuro, prévia ao vivo | Usuário clica em Manter; sem resposta, volta | Valor anterior; restaurar padrão |
| 2. Textos que guiam o agente | Complemento do prompt, corpo de especialista, skill | Validador, limite de tamanho, diff completo, origem visível | Usuário, sempre; campos de poder em pergunta separada | Histórico; apagar a cópia volta ao embutido |
| 3. Bloco nativo fixado | Peça do catálogo num encaixe | Esquema; leituras e ações só da lista | Usuário fixa | Desafixar; versão anterior |
| 4. Widget HTML fixado | HTML isolado, sem dados do app | Degrau 0, auditoria visual, captura em dois temas e duas larguras, cliques declarados | Usuário fixa depois da prévia | Desligar; versão anterior |
| 5. Widget com ponte | Leitura de dados do app; depois, ações | Degrau 4, capacidades escritas em português, teste com dados falsos | Usuário aprova as capacidades para aquele hash | Revogar; desligar; versão anterior |
| 6. Trocar painel nativo | Widget no lugar de um painel | Degrau 5, uso lado a lado antes, volta automática se não responder | Usuário, painel por painel | Botão de voltar ao original, desenhado pelo app |
| 7. Ganchos e ferramentas novas | Código que roda fora do iframe | Processo separado, testes, lista de chamadas obtida sem executar, limite de tempo, diff | Usuário | Desligar; interruptor geral; modo seguro |
| 8. Código do app | Fonte do Armes | Worktree, tipos, `npm test`, smoke do desktop, captura comparada, revisão de outro modelo | Usuário, como revisão de código | Git; última versão boa |
| 9. Nunca | Política de permissões, caminhos protegidos, registro de aprovações, cofre de chaves, atualizador, auditoria, CSP e sandbox, preload e processo principal, cartão de permissão, modo seguro e os testes que julgam a mudança | Não se aplica | Só o usuário, nas Configurações | Não se aplica |

Recomendação: primeira entrega com os degraus 0 a 4, segunda com o 5, terceira com o 6. O 7 só com demanda real. O 8 só em modo desenvolvedor.

## 10. Regras que valem em todos os degraus

- O app desenha a moldura do mod: nome, origem, versão e menu de desligar.
- Modo seguro abre o app sem mods, e liga sozinho depois de duas aberturas com falha.
- Recarga só com o agente parado, e nunca amplia capacidade.
- Salvar a versão atual antes de qualquer troca, inclusive ao restaurar.
- Só mods do usuário, fora do repositório, no começo.
- Velocidade: bloco nativo primeiro, iframe só quando visível, limite de iframes vivos definido por medição.

## 11. Ordem sugerida

Tamanhos na régua P, M e G de `docs/PLANO-VERSAO-SIMPLES.md`. São inferência minha, sem medição.

| Etapa | Conteúdo | Tamanho |
|---|---|---|
| E0 | Caminhos protegidos | P |
| E0 | Ligar apresentar, ver imagem, captura e propostas ao chat simples | M |
| E1 | Aparência e layout como dados, com prévia e desfazer | M |
| E2 | Textos do agente por proposta, com histórico e poder separado | M |
| E3 | Blocos nativos, widget fixado, skill e validação na ferramenta | G |
| E4 | Ponte: leituras primeiro, ações depois | M a G |
| E5 | Trocar painel nativo | M |
| E6 | Widgets de servidores MCP externos | G, opcional |

E0 e E1 já dão ao dono algo visível: pedir à IA uma mudança de aparência ou de layout e desfazer com um clique.

**Provas de aceite sugeridas**
- Um widget que tenta `fetch`, imagem externa, WebRTC, navegação, janela nova e acesso ao pai não alcança o endereço isca.
- No modo autônomo, gravar `.vscode/tasks.json` pede aprovação.
- Um byte alterado num mod aprovado impede a carga.
- Tema com contraste baixo é recusado com o motivo.
- Texto de especialista que amplia ferramentas gera pergunta separada.
- Um mod que quebra a tela leva ao modo seguro, e o app abre.

## 12. O que não fazer agora

Loja de mods, compartilhamento entre usuários, SDK do MCP Apps, React, A2UI ou json-render como dependência, plugin em processo separado, CSS livre no documento principal, JavaScript de mod na página principal e mod dentro do repositório do projeto.
