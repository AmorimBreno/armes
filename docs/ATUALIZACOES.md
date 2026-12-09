# Atualizações do app de desktop

O app instalado procura versões novas nos **Releases** do repositório (GitHub). Nada é baixado ou instalado sem o clique do usuário.

## Para o usuário
- Configurações → **Atualizações**: mostra a versão, **Verificar agora** e, quando há versão nova, **Baixar e instalar**.
- O app também verifica sozinho 15 s depois de abrir e a cada 6 h (só avisa).
- Ao instalar: baixa o instalador, confere o SHA-256, abre o instalador (por usuário, sem administrador) e fecha. O instalador substitui o app e o reabre. Projetos, bancadas e a chave (em `%APPDATA%\Armes`) não são tocados.
- Em desenvolvimento (app não empacotado) e nos testes a atualização fica desligada.

## Para quem publica uma versão
1. Commitar tudo e dar push do código.
2. `cd desktop` e `npm run release -- 1.0.1` (a versão tem de ser maior que a de `desktop/package.json`). Gera `dist-installer/Armes-Setup-1.0.1.exe` e `.exe.sha256`.
3. Rodar o comando `gh release create v1.0.1 ...` que o script imprime. O release precisa ter a tag `vX.Y.Z`, o instalador `Armes-Setup-X.Y.Z.exe` e o hash (o campo `digest` do GitHub ou o arquivo `.sha256`). Sem hash o app recusa instalar.

## Segurança
- O instalador só é aceito se vier de `https://github.com/AmorimBreno/armes/releases/download/`.
- Rascunhos e pré-lançamentos são ignorados; só se oferece versão maior que a instalada.
- O instalador **não é assinado** (sem certificado de código): o Windows pode mostrar o SmartScreen. A conferência do hash protege contra arquivo corrompido, não contra quem controla o repositório. Para um produto final, assinar o instalador é o próximo passo.
