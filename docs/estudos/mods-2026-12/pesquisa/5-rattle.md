# A linguagem Rattle

Relatório de um agente leitor, 21 e 22/12/2026. Os números e caminhos valem para a base `4ccad7e` mais o chat simples. `<rascunho>` é a pasta temporária dos testes, que não foi guardada.

## resumo
Não reescrever o Armes em Rattle agora, nem inteiro nem em parte. "Feita para agentes" quer dizer que o agente escreve código e prova, e um verificador confere; não trata de um app que se modifica rodando. Bloqueios, em ordem: (1) oficialmente só gera executável x86-64 Linux, e o Armes precisa rodar no Windows; (2) é prévia de pesquisa sem manutenção nem auditoria, com um commit e nenhuma versão; (3) a biblioteca oficial não inicia processos e não tem GUI, HTTP, TLS, JSON nem SQLite; (4) não há carga a quente: cada mod teria de ser compilado em Linux e rodar em processo separado; (5) provar função custou de 2,4 a 7,9 linhas de prova por linha de código em três exemplos oficiais. Os ganhos de velocidade medidos são em compressão, ray tracing e programas pequenos, nunca em interface. O melhor uso seria provar a regra pura de permissões, mas o risco real está no que a prova não cobre. A modelabilidade vem da arquitetura de extensão em HTML/CSS/JS e TypeScript. Vale copiar o método: especificação curta revisada por pessoa, agente proibido de afrouxar a checagem, prévia, aprovação e versão fixada por hash.

## achados
- afirmacao: É prévia de pesquisa: o README declara que não há manutenção, não aceita contribuições, não passou por auditoria de segurança e não deve ser usada em produção. | evidencia: https://github.com/anthropics/rattle/blob/main/README.md?plain=1#L3 (também L6 e L72) | tipo: lido | confianca: alta
- afirmacao: Em 21/12/2026 o repositório oficial tem 1 commit (3237c1496, de 17/12/2026), 0 versões publicadas, 0 tags, 29.897 estrelas e 612 itens abertos. | evidencia: gh api repos/anthropics/rattle, /commits, /releases e /tags, consultados em 21/12/2026 | tipo: medido | confianca: alta
- afirmacao: Os 636 issues/PRs e os 3.147 comentários têm autor com associação NONE: não achei resposta identificável de mantenedor. Ressalva: quem tem vínculo privado com a organização também aparece como NONE. | evidencia: gh api --paginate repos/anthropics/rattle/issues?state=all e repos/anthropics/rattle/issues/comments, campo author_association | tipo: medido | confianca: media
- afirmacao: O sentido de 'feita para agentes' é o de autoria: o assistente de provas (AnTT) foi feito para verificação com agentes como usuários; o agente escreve código e prova, a máquina confere, a pessoa revisa contratos e especificação. Nada na documentação lida trata de agente modificando um app em execução. | evidencia: https://github.com/anthropics/rattle/blob/main/antt/docs/overview.md?plain=1#L10 ; https://github.com/anthropics/rattle/blob/main/AGENTS.md?plain=1#L3 ; https://github.com/anthropics/rattle/blob/main/README.md?plain=1#L14 | tipo: lido | confianca: alta
- afirmacao: As duas skills oficiais (rattle e antt) ensinam um modelo a escrever contratos, invariantes e provas, com um laço curto de checagem a cada edição. Avisam para esperar vinte execuções ou mais, proíbem afrouxar contrato para passar e mandam plantar defeitos para testar a própria checagem. | evidencia: https://github.com/anthropics/rattle/blob/main/skills/rattle/SKILL.md?plain=1#L16 (também L22, L24 e L222) ; https://github.com/anthropics/rattle/blob/main/skills/antt/SKILL.md | tipo: lido | confianca: alta
- afirmacao: O único alvo oficial é x86-64 Linux sem glibc. A linguagem e a biblioteca padrão são declaradas incompletas. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/REFERENCE.md?plain=1#L44 ; https://github.com/anthropics/rattle/blob/main/README.md?plain=1#L87 ; https://github.com/anthropics/rattle/blob/main/rattle/README.md?plain=1#L25 | tipo: lido | confianca: alta
- afirmacao: Mais alvos aparece como questão em aberto, sem data. Um dos autores disse no Hacker News que escolheram um alvo só para a prévia e que a equipe está comprometida com o projeto, o que contrasta com o aviso de projeto não mantido. | evidencia: https://github.com/anthropics/rattle/blob/main/README.md?plain=1#L87 ; https://news.ycombinator.com/item?id=50955126 ; https://news.ycombinator.com/item?id=50955111 ; https://news.ycombinator.com/item?id=50956103 | tipo: lido | confianca: media
- afirmacao: O executável supõe processador x86-64-v3 (AVX2) e kernel com o comportamento do Linux 6.18; nada confere essas suposições em tempo de execução. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md?plain=1#L33 ; https://github.com/anthropics/rattle/blob/main/rattle/README.md?plain=1#L31 | tipo: lido | confianca: alta
- afirmacao: No Windows o repositório nem termina o checkout, por causa de nomes de arquivo reservados (con.rs, Con.antt e um com asterisco). A issue e o PR de correção seguem abertos. | evidencia: https://github.com/anthropics/rattle/issues/42 ; https://github.com/anthropics/rattle/pull/49 | tipo: lido | confianca: alta
- afirmacao: O caminho indicado para Windows é WSL2 ou contêiner Docker, e a indicação é da comunidade, não da Anthropic. O contêiner proposto foi testado em Apple Silicon, não em Windows. | evidencia: https://github.com/anthropics/rattle/issues/336 ; https://github.com/anthropics/rattle/pull/341 | tipo: lido | confianca: media
- afirmacao: Existe um porte não oficial para Windows x64 (fork usado pelo motor de jogos RattleSnake): traduz um subconjunto da linguagem para C e compila com clang, exige WSL para rodar o compilador e não verifica provas nem a vida útil de ponteiros crus. | evidencia: https://github.com/SamG-Coder/RattleSnake (README) ; https://github.com/SamG-Coder/rattle/blob/9ee7c0d42bce1a43aaa8b4c6f6785e23fe3b22b5/rattle/compiler/backend/windows/build.sh | tipo: lido | confianca: alta
- afirmacao: macOS e ARM só têm portes não oficiais. No rattle-arm as provas vão até a representação intermediária e o executável ARM é testado, não provado. No AnTT, fora de x86-64 Linux só houve execuções de teste. | evidencia: https://github.com/mikamika06/awesome-rattle (seção Run Rattle somewhere else) ; https://github.com/anthropics/rattle/blob/main/antt/docs/overview.md?plain=1#L57 | tipo: lido | confianca: media
- afirmacao: Não há backend WASM oficial. O da comunidade (criado em 18/12) roda em navegador e Node, concorda com o interpretador em 643 de 754 programas de teste, não tem sockets nem FFI, fica 1,5 a 1,6 vez mais lento que o nativo e nenhuma prova cobre o código gerado. | evidencia: https://github.com/mikamika06/rattle-wasm (README) | tipo: lido | confianca: media
- afirmacao: A ponte TypeScript/Node para Rattle em WASM publicou medição própria em que nenhum caso foi mais rápido que JavaScript: Adler-32 de 1 MiB em 5,07 ms contra 3,85 ms, e matriz-vetor em 0,158 ms contra 0,021 ms. | evidencia: https://wasmbridge.com/workloads | tipo: lido | confianca: media
- afirmacao: A biblioteca padrão não consegue iniciar processo filho, porque a lógica do verificador não permite as chamadas. Também não tem mmap nem io_uring. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/library/std/README.md?plain=1#L122 ; https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md?plain=1#L278 | tipo: lido | confianca: alta
- afirmacao: Na camada de chamadas de sistema (6.629 linhas) não há fork, vfork, execve, clone, wait4, kill, mmap, mprotect nem seccomp. Há landlock, no_new_privs, epoll, inotify e sockets. | evidencia: Busca por nome no arquivo https://github.com/anthropics/rattle/blob/main/rattle/library/std/src/os/linux.rt | tipo: medido | confianca: alta
- afirmacao: A std tem arquivos, TCP/UDP/DNS, threads, sincronização, coleções, tempo, sinais e async na linguagem. Procurei e não achei como biblioteca oficial: janela ou GUI, X11/Wayland, OpenGL/Vulkan, HTTP, TLS, JSON, SQLite, regex, criptografia e executor async. | evidencia: Lista de arquivos de rattle/library e third_party via gh api git/trees no commit 3237c1496, mais busca de código no repositório | tipo: medido | confianca: alta
- afirmacao: Não há gerenciador de pacotes, scripts de build nem macros procedurais oficiais. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md?plain=1#L277 | tipo: lido | confianca: alta
- afirmacao: A comunidade já publicou JSON, TLS, HTTP, runtime async e uma leitura de SQLite, mas são projetos com dias de vida; vários se dizem experimentais e parte compila sem prova. | evidencia: https://github.com/mikamika06/awesome-rattle (seções Web and networking e Libraries) | tipo: lido | confianca: media
- afirmacao: O kit de interface nativa que achei (rpui) desenha por software, fala X11 e lista botão, caixa de seleção e campo de texto como widgets. O README diz que todas as compilações até agora são sem prova. | evidencia: https://github.com/avias8/rpui (README) | tipo: lido | confianca: media
- afirmacao: Função estrangeira entra como axioma, e nenhum teorema cobre o executável resultante. Programa que é chamado por código estrangeiro precisa desligar a prova. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md?plain=1#L280 ; https://github.com/anthropics/rattle/blob/main/rattle/compiler/backend/abi/ffi/README.md?plain=1#L95 | tipo: lido | confianca: alta
- afirmacao: Dá para gerar objeto compartilhado para um hospedeiro em C, mas ele tem de ficar carregado para sempre e tem heap próprio. Isso impede trocar o mod por uma versão nova dentro do mesmo processo. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/compiler/backend/abi/ffi/README.md?plain=1#L127 (também L138 e L139) | tipo: lido | confianca: alta
- afirmacao: Procurei e não achei recarga a quente, REPL, JIT nem carregamento dinâmico na biblioteca. O modo incremental remenda o executável em disco, só sem prova, e não um processo vivo. | evidencia: Busca de código em anthropics/rattle por hot reload (0 ocorrências) e dlopen (3, nenhuma na biblioteca) ; https://github.com/anthropics/rattle/blob/main/rattle/README.md | tipo: medido | confianca: media
- afirmacao: Um mod em Rattle dentro do app vivo não é viável hoje. O máximo seria a IA gerar um programa, compilar e provar em Linux, e o app chamar esse programa como processo separado. | evidencia: Inferência a partir de alvo único, ausência de carga dinâmica e regra de permanência do objeto compartilhado (achados acima) | tipo: inferido | confianca: alta
- afirmacao: O Ratchet é o exemplo mais próximo que achei do desejo do dono: agente cujo motor e cujas ferramentas geradas precisam passar na verificação antes de rodar. Cada execução é um processo novo em executor Linux isolado, com teto de quatro minutos para teorema e veredito, e o hash do executável aprovado fica fixado. | evidencia: https://github.com/h1km4t1ll0/ratchet/blob/main/docs/ARCHITECTURE.md (seções How Hex verifies generated programs e Executable identity after saving) | tipo: lido | confianca: alta
- afirmacao: As ferramentas que o agente do Ratchet cria só transformam texto e fazem conta: não leem arquivos do espaço de trabalho, não acessam rede, não chamam modelo nem outras ferramentas. Não criam painel nem widget. | evidencia: https://github.com/h1km4t1ll0/ratchet/blob/main/docs/GUIDE.md?plain=1#L232 | tipo: lido | confianca: alta
- afirmacao: Mesmo nos apps feitos em Rattle a tela é web: o Ratchet tem interface em TypeScript/JavaScript no navegador e o OpenTick embute uma página HTML de 130 KB num servidor que só roda em x86-64 Linux. | evidencia: https://github.com/h1km4t1ll0/ratchet (README, Inside the repository) ; https://github.com/RitOnchain/opentick (README, Run it natively) | tipo: lido | confianca: alta
- afirmacao: Há uma tentativa pública de reescrever em Rattle o harness Pi, da mesma família da dependência pi-ai do Armes. O autor registra que a linguagem não inicia processos nem tem TLS, usa libc e curl fora da verificação, e ainda não havia binário gerado por Rattle no último envio (18/12). | evidencia: https://github.com/dpraj007/ri-harness (README) ; package.json (dependência @earendil-works/pi-ai) | tipo: lido | confianca: alta
- afirmacao: Não há binário oficial. Compilar o compilador leva de 4 a 6 horas em 12 núcleos com 32 GiB de memória; usar exige 16 GiB, cerca de 10 GB de disco, gcc e Bazelisk. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/README.md?plain=1#L31 (também L55 e L66) | tipo: lido | confianca: alta
- afirmacao: A máquina do dono tem 15,7 GiB de RAM e 12 threads, Docker 29.5.3 instalado e só a distribuição docker-desktop no WSL, parada. Fica abaixo do pedido oficial para construir o compilador (32 GiB) e no limite do pedido para usar (16 GiB). | evidencia: Leitura local com node os.totalmem, docker --version e wsl -l -v em 21/12/2026 | tipo: medido | confianca: alta
- afirmacao: Binários prontos existem só de terceiros e só para x86-64 Linux: o pacote do rattleup tem 881 MiB comprimido e instala em 15 a 25 segundos nas máquinas do GitHub. O próprio instalador avisa que o checksum vem do mesmo lugar que o arquivo. | evidencia: https://github.com/mikamika06/rattleup (README e release rattle-3237c1496) | tipo: lido | confianca: alta
- afirmacao: Oficialmente há formatador, tracer e servidor de linguagem só para AnTT; os executáveis não têm tabela de linhas para depurador. Suporte de editor para arquivos .rt achei só em projeto da comunidade (rattlekit), criado em 18/12. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/GUIDE.md?plain=1#L283 ; https://github.com/ohernandezdev/rattlekit | tipo: lido | confianca: media
- afirmacao: O compilador tem falhas declaradas: o front end compila errado alguns programas sem dar erro, e a auditoria por agentes achou cerca de 40 defeitos nele e cerca de dez no suporte a código estrangeiro. Caches velhos do AnTT já aceitaram afirmações falsas. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL_DETAILS.md?plain=1#L274 (também L392) ; https://github.com/anthropics/rattle/blob/main/rattle/docs/THREAT_MODEL.md?plain=1#L53 | tipo: lido | confianca: alta
- afirmacao: O AnTT tem três meses, kernels com dias de idade e nenhuma auditoria externa. Os autores contam 591 respostas positivas erradas desde 31/08 e listas não publicadas de cerca de 750 e 1.200 falhas, na maioria recusa indevida, custo e mensagem ruim. | evidencia: https://github.com/anthropics/rattle/blob/main/antt/docs/overview.md?plain=1#L62 (também L75, L88 e L89) | tipo: lido | confianca: alta
- afirmacao: Debug 10 vezes mais rápido que Rust e menos de 100 ms da edição ao binário são metas do README, não resultados. A equivalência com LLVM O3 é afirmação, e o README do backend O3 diz que só o benchmark do zlib mede esse backend. | evidencia: https://github.com/anthropics/rattle/blob/main/README.md?plain=1#L11 (e L12) ; https://github.com/anthropics/rattle/blob/main/rattle/compiler/backend/codegen/optimizing/README.md?plain=1#L46 | tipo: lido | confianca: alta
- afirmacao: Medição da própria Anthropic, marcada como preliminar: a descompressão chega a 1,51-1,56 vez a velocidade da libdeflate em arquivos inteiros e cai para 0,35-0,36 em pedaços de 4 KiB com processo novo. O ray tracer leva de 0,9 a 1,0 do tempo do Embree nas cenas grandes e de 1,2 a 1,6 nas pequenas. | evidencia: https://github.com/anthropics/rattle/blob/main/rattle/examples/zlib/benchmark/README.md?plain=1#L77 (e L85) ; https://github.com/anthropics/rattle/blob/main/rattle/examples/ray_tracer/README.md?plain=1#L279 | tipo: lido | confianca: alta
- afirmacao: Medição independente: compilação debug 5,7 vezes mais rápida que rustc só sem prova (0,0463 s contra 0,2654 s); com prova, a primeira compilação levou 39m18s. O O3 ficou de 6,6% a 10,4% mais rápido que rustc O3 num programa pequeno. | evidencia: https://www.rattleproof.ai/ | tipo: lido | confianca: media
- afirmacao: Outras medições de usuários: contagem de texto provada em 88,28 ms contra 76,92 ms do Rust e 140,49 ms do Go; da edição ao binário cerca de 4 ms sem prova e de 2,1 a 3,4 s com prova. Nenhuma medição que achei envolve interface gráfica. | evidencia: https://github.com/anthropics/rattle/issues/113 ; https://github.com/anthropics/rattle/issues/24 | tipo: lido | confianca: media
- afirmacao: Custo da prova por linha de código, contado por mim: chunks 51 linhas de código e 209 de prova (4,1 vezes); exprc 713 e 5.641 (7,9 vezes); zlib 6.176 e 15.061 (2,4 vezes). Somando a especificação: 4,5, 9,0 e 2,6 vezes. | evidencia: Contagem via gh api em 337 arquivos de https://github.com/anthropics/rattle/tree/main/rattle/examples, sem brancos nem comentários, lemas contados como prova, fora testes, benchmark e third_party | tipo: medido | confianca: alta
- afirmacao: Por bytes, o ray tracer tem cerca de 294 KB de código para 937 KB de provas (3,2 vezes), e o exemplo de arredondamento tem 4,7 KB para 223 KB (47 vezes). | evidencia: Tamanhos via gh api git/trees de rattle/examples no commit 3237c1496 | tipo: medido | confianca: media
- afirmacao: Aplicada às 50.165 linhas de TypeScript em src, a razão de 2,4 a 7,9 daria de 122 mil a 397 mil linhas de prova, se todo o código tivesse contrato funcional. É ordem de grandeza, não orçamento. | evidencia: Conta minha: contagem local de src multiplicada pelas razões medidas nos exemplos | tipo: inferido | confianca: media
- afirmacao: No dialeto Rust a prova é quase toda automática, mas o veredito só garante segurança de memória. TypeScript em Node já dá essa garantia no código da aplicação, então o ganho para o Armes seria quase nulo. | evidencia: https://github.com/mikamika06/rattleup (README, Hello world) ; https://github.com/RitOnchain/opentick (README, How it's built); a comparação com TypeScript é inferência minha | tipo: inferido | confianca: media
- afirmacao: Crítica com fato reproduzido: um parser verificado recusava três programas razoáveis, porque a própria especificação dizia isso. A prova vale tanto quanto a especificação. | evidencia: https://modulovalue.com/blog/bugs-in-a-verified-parser/ | tipo: lido | confianca: alta
- afirmacao: Crítica com medição: uma ferramenta de mutação deixou 1.624 de 7.680 defeitos plantados sem detecção em 127 programas, e o compress do exemplo zlib continua provado mesmo sem comprimir. É limite do contrato, não defeito do verificador. | evidencia: https://github.com/anthropics/rattle/issues/24 | tipo: lido | confianca: alta
- afirmacao: São opinião, não fato: que é marketing e será abandonada, que Lean, Dafny ou F* bastariam, e que a linguagem trava trabalho de aprendizado de máquina de propósito. A parte factual da última crítica (falhas abertas não publicadas) já é declarada na documentação do AnTT. | evidencia: https://news.ycombinator.com/item?id=50953345 ; https://macintog.github.io/rattle-ml-audit/ ; https://news.ycombinator.com/item?id=50984921 | tipo: lido | confianca: media
- afirmacao: Melhor argumento a favor: um terceiro provou uma regra de permissão de chamadas de ferramenta de agente (nega por padrão, negação vence) com especificação de 43 linhas, em cerca de 40 minutos e 30 tentativas do Claude Code, sem intervenção humana, com 11 de 11 defeitos plantados recusados e 19,7% mais rápida que a versão em Rust. | evidencia: https://www.rattleproof.ai/ | tipo: lido | confianca: media
- afirmacao: Limites declarados desse mesmo caso: sem entrada e saída, sem análise de texto, identificadores numéricos em vez de nomes, uma propriedade provada só em parte e outra de forma fraca, só x86-64 Linux, e não serve para produção. | evidencia: https://www.rattleproof.ai/ | tipo: lido | confianca: alta
- afirmacao: No Armes, permissions.ts (856 linhas) se declara política estática, não sandbox. A decisão depende de análise do comando bash, expressões regulares e realpath, que são análise de texto e acesso a disco, fora do que aquele caso provou. | evidencia: src/agent/permissions.ts:5-10, 205-301, 500-522, 747-796 | tipo: lido | confianca: alta
- afirmacao: A parte pura e provável sem refazer o resto (tabela de ação por ferramenta e a precedência entre negar, perguntar e permitir) é da ordem de dezenas de linhas dentro das 856. | evidencia: Estimativa minha pela leitura de src/agent/permissions.ts:747-796; não refatorei para medir | tipo: inferido | confianca: media
- afirmacao: Se o dono quiser garantia formal na regra de permissões sem sair do JavaScript, há opções fora do Rattle: o Cedar tem pacote oficial para JS/TS via WASM, formalização em Lean e versão de 16/12/2026; o Dafny compila para JavaScript, com última versão de 25/08/2025. | evidencia: https://github.com/cedar-policy/cedar/tree/main/cedar-wasm ; https://github.com/cedar-policy/cedar-spec ; https://github.com/dafny-lang/dafny | tipo: lido | confianca: alta
- afirmacao: Tamanho do que seria reescrito: 50.165 linhas de TypeScript em src e 31.335 linhas de tela e desktop em JS, CSS, HTML e CJS. O app usa Electron 45.3.1 e Node 22.13 ou mais novo. | evidencia: Contagem local em src, design/catalogo/components, design/catalogo/shared e desktop/src; package.json | tipo: medido | confianca: alta

## implicacoes
- O plano não deve ter etapa de reescrita em Rattle, nem piloto. Manter Electron, TypeScript e HTML/CSS/JS.
- Corrigir a premissa ao responder o dono: 'feita para agentes' é sobre o agente provar o código que escreve, não sobre a IA interna editar o app enquanto ele roda.
- Animações, design e cara de desktop moderno dependem da tela web. O que existe de interface nativa em Rattle é um kit de dias, com três widgets e sem prova.
- A modelabilidade se resolve com camada de extensão: widgets e painéis em HTML/CSS/JS isolados, prompts e skills como arquivos editáveis, com prévia e desfazer. A linguagem do núcleo não muda isso.
- Vale copiar o fluxo do Ratchet em TypeScript: a IA propõe, a checagem automática roda, o usuário vê a prévia, aprova, o hash do que foi aprovado fica gravado e versão diferente não roda sem nova aprovação.
- Vale copiar duas regras das skills oficiais: ao consertar um mod, a IA não pode afrouxar a checagem nem ampliar a permissão para passar; e a própria checagem é testada plantando defeitos.
- Permissões continuam em TypeScript. O passo proporcional é separar a decisão pura da análise de bash e de caminhos, e cobrir com testes de propriedade e de mutação sobre os testes que já existem.
- Se um dia houver exigência de garantia formal na regra de permissões, avaliar Cedar antes de Rattle, porque roda em JavaScript e no Windows. Hoje seria exagero diante do pedido de simplificar.
- Velocidade deve ser tratada medindo partida, memória, renderização e troca de mensagens do app atual. Nenhuma evidência liga a lentidão, se houver, à linguagem.
- Opcional e fora do plano principal: oferecer as duas skills oficiais a quem quiser programar em Rattle usando o Armes. Só serve em Linux, WSL ou Docker.

## riscos
- Adotar agora prenderia o produto a um projeto que o próprio README declara não mantido, sem versão e com falhas conhecidas.
- Os binários prontos vêm de terceiros; não conferi hashes. Usar um deles no app criaria risco de cadeia de suprimento.
- Selo de 'verificado' dá falsa confiança: contrato fraco também prova, e compilação sem prova não garante nem segurança de memória.
- Mover só a regra pura de permissões para Rattle deixaria de fora a análise de bash e de caminhos, onde está o risco, e ainda acrescentaria um processo Linux ao app de Windows.
- Exigir WSL ou Docker do usuário final para criar um mod quebraria a proposta de app simples e rápido.
- Ficar de fora tem risco baixo: se surgir alvo oficial para Windows ou WASM, a reavaliação é barata com os gatilhos listados em detalhes.
- A evidência tem quatro dias de vida. Números da comunidade são dos próprios autores e podem mudar; não reproduzi nenhum.
- Trocar Rattle por Cedar ou Dafny sem necessidade comprovada repetiria o erro de superdimensionar.

## perguntas_abertas
- Haverá alvo oficial para Windows, WASM ou ARM, e quando? O README trata como questão em aberto e não achei data.
- A Anthropic vai manter e versionar o projeto? O README diz que não é mantido; um autor disse no Hacker News que a equipe está comprometida.
- Algum backend WASM da comunidade vai ganhar cobertura de prova e desempenho melhor que JavaScript?
- Onde o Armes perde tempo hoje (partida, renderização, processos, modelo)? Não medi nesta frente.
- Quantas linhas de permissions.ts sobram como decisão pura depois de separar análise de bash e de caminhos? Tenho só estimativa.
- O artigo do The New Stack (https://thenewstack.io/anthropic-rattle-verified-language/) devolveu 403; não li o texto e não o usei como evidência.

## detalhes
## Veredito por parte do Armes

| Parte | Rattle serve hoje? | Motivo |
|---|---|---|
| Tela, animações, design | Não | Sem GUI oficial; rpui é kit de dias, X11, sem prova. Apps em Rattle usam HTML na tela |
| Servidor e laço do agente | Não | Não inicia processos, sem TLS/HTTP/JSON oficiais. A reescrita pública do harness Pi esbarrou nisso |
| Widgets e painéis criados pela IA | Não | Sem carga a quente; objeto compartilhado não pode ser descarregado; só Linux |
| Ferramentas puras geradas pela IA | Só em contêiner Linux | O Ratchet faz, com processo separado e teto de 4 minutos para provar; só transforma texto |
| Regra de permissões | Melhor caso, ainda não | A parte provável é pequena; o risco está na análise de bash e de caminhos |
| Leitura de entrada não confiável | Não agora | O caso modulovalue mostra parser provado com especificação errada |
| Núcleo numérico em WASM | Não | Na medição da wasmbridge, nenhum caso venceu JavaScript |

## O melhor argumento a favor, com honestidade

A regra que decide se uma chamada de ferramenta é permitida é pura, curta, tem especificação estável e erro caro. É o perfil ideal para prova, e a rattleproof.ai mostrou que um agente consegue fazer isso em cerca de 40 minutos com especificação de 43 linhas. O que precisaria ser verdade:

| Condição | Hoje |
|---|---|
| Alvo oficial Windows ou WASM coberto por prova | Falso |
| Projeto mantido, versionado e auditado | Falso |
| Ferramenta instalável em minutos | Em parte: só por binário de terceiros e só em x86-64 Linux |
| Isolar e iniciar processos pela biblioteca | Falso para iniciar; existe landlock, só em Linux |
| Função pura, pequena, com especificação estável | Em parte: vale para a precedência de regras, não para as 856 linhas |

## Mods em Rattle: o que daria e o que não daria

- Dentro do processo vivo: não. Faltam carga dinâmica na biblioteca, descarregamento, JIT e REPL.
- Fora do processo: possível. A IA escreve o programa, um contêiner Linux compila e prova, e o app chama o executável. O custo é exigir Docker ou WSL do usuário e esperar a prova.
- Em nenhum dos casos o mod desenha painel: a tela continuaria em HTML/CSS/JS.

## Método que vale copiar, em TypeScript

1. **Proposta**: a IA gera o mod como arquivo, com nome, exemplo e permissões declaradas.
2. **Checagem automática curta** a cada edição, com mensagem de erro que a IA consegue usar.
3. **Conserto sem afrouxar**: na correção, a IA não muda permissão, contrato nem exemplo; mudança desses itens vira pedido novo.
4. **Prévia** com dado de exemplo antes de ligar.
5. **Aprovação** do usuário, com hash do conteúdo aprovado gravado.
6. **Execução isolada**, e recusa se o hash mudou.
7. **Teste da checagem**: plantar defeitos e conferir que ela pega.

Referência de escopo no Ratchet: ferramenta criada pelo agente não lê arquivos, não usa rede, não chama modelo nem outra ferramenta, com limite de 32 por espaço. Mudança no próprio motor segue caminho separado: o agente gera um patch, a pessoa inspeciona o diff e compila à parte.

## Custo

- Provas: de 2,4 a 7,9 linhas por linha de código nos três exemplos que contei. O dialeto Rust reduz isso, mas garante só segurança de memória.
- Ferramentas: 32 GiB para construir o compilador e 16 GiB para usar. A máquina do dono tem 15,7 GiB. Uma medição independente registrou pico de 7,30 GiB na construção, então o número oficial pode ser folgado.
- Não estimo prazo de reescrita: não tenho base para isso.

## Gatilhos para reavaliar (todos juntos)

1. Alvo oficial Windows ou WASM.
2. Primeira versão publicada e aviso de projeto não mantido retirado.
3. Biblioteca capaz de iniciar processos, ou necessidade restrita a função pura chamada de JavaScript.
4. Um caso concreto no Armes em que um erro de regra pura tenha custado caro e os testes não tenham pego.

## Procurei e não achei

Recarga a quente, REPL, JIT, dlopen na biblioteca, GUI, HTTP, TLS, JSON, SQLite, regex, criptografia, executor async, gerenciador de pacotes, servidor de linguagem oficial para .rt, binário oficial, data para outros alvos e resposta identificável de mantenedor nas issues.

## Limites desta pesquisa

- Não compilei nem executei Rattle. Todo desempenho citado é da Anthropic ou de terceiros.
- Projetos da comunidade foram lidos pelo README ou pela lista awesome-rattle, sem testar.
- Cedar e Dafny: conferi só que existem, que atendem JavaScript e a data da última versão. Não avaliei adequação.
- Nenhum arquivo do repositório foi alterado. Rascunhos em <rascunho>/rattle.
