# Atualizações do app de desktop

O app instalado procura versões novas nos **Releases** do repositório (GitHub). Nada é baixado ou instalado sem o clique do usuário.

## Para o usuário
- Configurações → **Atualizações**: mostra a versão, **Verificar agora** e, quando há versão nova, **Baixar e instalar**.
- O app também verifica sozinho 15 s depois de abrir e a cada 6 h (só avisa).
- Ao instalar: baixa o instalador, confere o SHA-256, abre o instalador (por usuário, sem administrador) e fecha. O instalador substitui o app e o reabre. Projetos, bancadas e a chave (em `%APPDATA%\Armes`) não são tocados.
- Em desenvolvimento (app não empacotado) e nos testes a atualização fica desligada.

## Para quem publica uma versão
O instalador é gerado pelo GitHub Actions (`.github/workflows/release.yml`), num Windows da nuvem. Isso evita o Smart App Control da máquina local, que bloqueia o executável temporário e sem assinatura que o construtor roda.
1. `cd desktop` e `npm run release -- 1.2.0 --so-versao` (a versão tem de ser maior que a de `desktop/package.json`).
2. Rodar o que o script imprime: commit da versão, `git tag v1.2.0` e `git push origin main v1.2.0`.
3. A aba **Actions** mostra o fluxo: confere tag e versão, tipos e testes, gera o instalador e o SHA-256 e cria o release `v1.2.0` com os dois arquivos. Sem hash o app recusa instalar.
- Para só gerar o instalador sem publicar: Actions → Release → Run workflow (o arquivo fica como artefato da execução).
- Gerar localmente (`npm run release -- 1.2.0`) continua possível em máquina que permita rodar o executável do construtor.

## Segurança
- O instalador só é aceito se vier de `https://github.com/AmorimBreno/armes/releases/download/`.
- Rascunhos e pré-lançamentos são ignorados; só se oferece versão maior que a instalada.
- O instalador **não é assinado** (sem certificado de código): o Windows pode mostrar o SmartScreen. A conferência do hash protege contra arquivo corrompido, não contra quem controla o repositório. Para um produto final, assinar o instalador é o próximo passo.
