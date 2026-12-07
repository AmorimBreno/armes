# Distribuir o Armes: do instalador ao primeiro uso

Objetivo: a pessoa baixa **um arquivo**, dá dois cliques, cola a chave do OpenRouter numa janela e começa a usar. Nada de Node, Git ou terminal do lado dela.

## O que a pessoa vê

1. Baixa `Armes-Setup-<versão>.exe` (link da página de Releases do repositório).
2. Dá dois cliques. O instalador não pede administrador: instala só para o usuário em `%LOCALAPPDATA%\Programs\Armes`, cria o atalho **Armes** na Área de Trabalho e no Menu Iniciar e já abre o app.
3. Na primeira abertura aparece **"Conecte o OpenRouter"**. Ela cola a chave (`sk-or-…`, criada em openrouter.ai/keys) e clica em **Conectar**. O app confere a chave no OpenRouter, guarda e segue. Se ela clicar em **Agora não**, o app abre igual e a janela volta a ser oferecida em **Configurações → OpenRouter**.
4. Atualizar = baixar o instalador novo e abrir por cima. Projetos, tema e chave ficam em `%APPDATA%\Armes` e não são tocados. Desinstalar = Configurações do Windows → Aplicativos → Armes.

## Onde a chave fica
- Só no computador da pessoa, em `%APPDATA%\Armes\armes-secrets.json`, **criptografada pelo Windows (DPAPI, via `safeStorage` do Electron)**: só o mesmo usuário Windows, no mesmo computador, consegue abrir.
- A página nunca lê a chave de volta; ela só pergunta "há chave?" e manda salvar ou remover. Quem usa a chave é o processo principal.
- Nada é enviado para o repositório, para logs ou para outro servidor. A única chamada de rede é a conferência em `https://openrouter.ai/api/v1/key`.
- Hoje o app ainda roda com dados de demonstração (sem o núcleo do harness ligado); a chave já fica guardada para quando o núcleo for conectado.

## Gerar o instalador (quem desenvolve)
```powershell
cd desktop
npm install
npm run installer          # empacota e gera dist-installer\Armes-Setup-<versão>.exe
```
`npm run installer` usa `scripts/make-installer.mjs`: roda o empacotamento (`scripts/pack.mjs`) e entrega o pacote ao `electron-builder` (NSIS, instalação por usuário). Para reaproveitar o pacote que já existe: `node scripts\make-installer.mjs --no-pack`. A versão vem de `desktop/package.json` (`version`): suba antes de gerar um instalador novo.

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
