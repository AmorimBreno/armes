# Distribuir o Armes: do instalador ao primeiro uso

Objetivo: a pessoa baixa **um arquivo**, dá dois cliques, cola a chave do OpenRouter numa janela e começa a usar. Nada de Node, Git ou terminal do lado dela.

## O que a pessoa vê

1. Baixa `Armes-Setup-<versão>.exe` (link da página de Releases do repositório).
2. Dá dois cliques. O instalador não pede administrador: instala só para o usuário em `%LOCALAPPDATA%\Programs\Armes`, cria o atalho **Armes** na Área de Trabalho e no Menu Iniciar e já abre o app.
3. Na primeira abertura aparece **"Conecte o OpenRouter"**. Ela cola a chave (`sk-or-…`, criada em openrouter.ai/keys) e clica em **Conectar**. O app confere a chave no OpenRouter, guarda e segue. Se ela clicar em **Agora não**, o app abre igual e a janela volta a ser oferecida em **Configurações → OpenRouter**.
4. Atualizar = baixar o instalador novo e abrir por cima. Projetos, tema, chave e o Rascunho ficam em `%APPDATA%\Armes` e não são tocados. Desinstalar = Configurações do Windows → Aplicativos → Armes (isso também não apaga `%APPDATA%\Armes`; para zerar tudo, apague essa pasta).

## O Rascunho (quadro avulso)
- Na página inicial, o botão **Rascunho** (ao lado de "Novo projeto"; também em Arquivo → Rascunho) abre um quadro em branco, igual ao dos projetos, sem chat nem diagramas. Existe um só e ele **fica até a pessoa apagar**: sair da tela, fechar o app e abrir de novo não perde nada.
- Onde fica: `%APPDATA%\Armes\rascunho.json`, um arquivo só (notas, textos, formas, desenhos, páginas, pastas, fotos e a posição/zoom do quadro). As fotos entram reduzidas (lado maior até 1600 px) dentro do próprio arquivo, então ele se copia e se guarda como qualquer arquivo. Limite de 40 MB; chegando perto, o app avisa "O rascunho está cheio. Apague algo para continuar." e recusa foto nova.
- Gravação: o app salva sozinho, poucos instantes depois de cada mudança, e de novo ao sair da tela ou fechar a janela. Se o Windows encerrar o app à força, perde-se no máximo os últimos segundos. Se não der para gravar (disco cheio, arquivo bloqueado), aparece "Não consegui salvar o rascunho neste computador." e o que está na tela continua lá; o app tenta de novo sozinho.
- Reinstalar ou atualizar não apaga o Rascunho. Para apagar: botão **Apagar rascunho…** na tela do Rascunho (pede confirmação; apaga também as cópias de recuperação `rascunho.bak*.json`, se houver) ou apagar `rascunho.json` e `rascunho.bak*.json` da pasta `%APPDATA%\Armes` com o app fechado.
- Arquivo ilegível: o app guarda uma cópia (`rascunho.bak.json`; se esse nome já estiver em uso, `rascunho.bak-<número>.json`, e ficam no máximo 3 cópias), abre um Rascunho vazio e avisa. O arquivo só sai do lugar depois de a cópia existir: se não der para guardá-la (arquivo preso por outro programa, por exemplo), o app não abre o Rascunho vazio por cima, avisa "Não consegui abrir o rascunho salvo" e tenta de novo na próxima vez. O arquivo guarda só o conteúdo do quadro: sem caminhos do computador (de cada foto fica só o nome do arquivo, como texto alternativo) e sem a chave do OpenRouter.

## Onde a chave fica
- Só no computador da pessoa, em `%APPDATA%\Armes\armes-secrets.json`, **criptografada pelo Windows (DPAPI, via `safeStorage` do Electron)**: só o mesmo usuário Windows, no mesmo computador, consegue abrir.
- A página nunca lê a chave de volta; ela só pergunta "há chave?" e manda salvar ou remover. Quem usa a chave é o processo principal.
- Nada é enviado para o repositório, para logs ou para outro servidor. Além da conferência em `https://openrouter.ai/api/v1/key`, a chave só vai do processo principal ao núcleo do Armes na mesma máquina (`POST http://127.0.0.1:<porta>/api/config/key`, a cada abertura e quando a pessoa salva ou remove a chave); o núcleo a guarda só na memória.

## O núcleo do Armes (vai dentro do instalador)
- O instalador leva o núcleo (o servidor do harness) em `resources\core` e o app o sobe sozinho ao abrir, com o Node que já vem dentro do Electron (Node 24, com `node:sqlite`): a pessoa não instala Node.
- O núcleo escuta só em `127.0.0.1`, numa porta livre escolhida a cada abertura, e exige um token aleatório que só o app conhece. Dados em `%APPDATA%\Armes`: `armes.db` (histórico, execuções, checkpoints), `projetos\` (pastas dos projetos) e `projeto\`. Atualizar ou desinstalar não apaga essa pasta.
- O instalador não traz projetos de exemplo: o app abre com a lista vazia ("Nenhum projeto ainda"). Quem quiser o projeto "Armes" (só para o dono do repositório) roda, com o app fechado, `npm run seed:armes` na raiz do repositório (ver `tools/seed-armes/LEIA-ME.md`); ele não faz parte do instalador nem do núcleo empacotado.
- Se o núcleo não subir, o app abre só com o aviso de ligação ("Tentar de novo"); o Rascunho continua disponível. Se cair durante o uso, o app reinicia uma vez; caindo de novo, avisa para fechar e abrir o Armes. Fechar o app no meio de uma execução: o núcleo grava checkpoint e, ao abrir de novo, a execução volta pedindo confirmação.
- Com o núcleo, o pacote cresce ~78 MB (sem compactar); o instalador fica maior que os ~110 MB de antes.

## Gerar o instalador (quem desenvolve)
```powershell
cd desktop
npm install
npm run installer          # empacota e gera dist-installer\Armes-Setup-<versão>.exe
```
Antes, `npm install` também na raiz do repositório: o empacotamento compila o núcleo (`npm run build:core`) e copia as dependências de produção dele de `node_modules` da raiz (`scripts/stage-core.mjs`). Para conferir o pacote antes de gerar o instalador: `$env:ARMES_EXE="dist\Armes-win32-x64\Armes.exe"; node tools\core-check.mjs`.
`npm run installer` usa `scripts/make-installer.mjs`: roda o empacotamento (`scripts/pack.mjs`, que inclui o núcleo em `resources\core`) e entrega o pacote ao `electron-builder` (NSIS, instalação por usuário). Para reaproveitar o pacote que já existe: `node scripts\make-installer.mjs --no-pack`. A versão vem de `desktop/package.json` (`version`): suba antes de gerar um instalador novo.

## Publicar para outras pessoas baixarem (GitHub Release)
Fica a cargo de quem é dono do repositório, porque publica um arquivo para o público. Escolha uma das duas formas.

**Pela linha de comando** (precisa do `gh` logado na conta dona do repositório):
```powershell
cd desktop
npm run installer
gh release create v1.0.0 dist-installer\Armes-Setup-1.0.0.exe --repo AmorimBreno/armes --title "Armes 1.0.0" --notes "Instalador do Armes para Windows. Baixe, abra e cole sua chave do OpenRouter."
```

**Pelo navegador:** github.com/AmorimBreno/armes → *Releases* → *Draft a new release* → crie a tag `v1.0.0` → arraste `dist-installer\Armes-Setup-1.0.0.exe` → *Publish release*.

O link que você manda para as pessoas é a página do release (`https://github.com/AmorimBreno/armes/releases/latest`). O arquivo tem uns 110 MB; o limite do GitHub é 2 GB por arquivo.

## Já testado
Instalação e desinstalação silenciosas (`/S`) pelo usuário, atalhos criados e removidos, abertura do app instalado como pessoa nova (modal da chave com foco no campo, "Agora não" abre o app). Não foi testado salvar uma chave real nem a conferência no OpenRouter, que exigem rede e uma chave.

## Aviso de segurança do Windows (esperado)
O instalador **não é assinado** (certificado de assinatura é pago e fica para quando houver distribuição ampla). Por isso:
- O SmartScreen mostra "O Windows protegeu seu PC". Clique em **Mais informações → Executar assim mesmo**.
- Computadores com o **Controle Inteligente de Aplicativos** ligado (Windows 11 novo) podem bloquear o arquivo sem opção de executar. Nesse caso, desligue em Segurança do Windows → Controle de aplicativos e navegador, ou use o atalho de desenvolvimento (`Criar-atalho.cmd`).
- Navegadores podem marcar o download como "incomum" por ele ser novo e sem assinatura. Baixar de uma página de Release do GitHub e conferir o SHA-256 ajuda: `Get-FileHash .\Armes-Setup-1.0.0.exe -Algorithm SHA256`.

## Alternativa para quem desenvolve (sem instalador)
`Criar-atalho.cmd` (raiz do repositório) cria o atalho a partir do código. Exige Node 22.13+ e o repositório na máquina; é o caminho de quem mexe no app, não de quem só usa.
