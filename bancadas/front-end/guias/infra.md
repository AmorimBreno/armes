# Guia de infraestrutura do front-end (bancada Front-end)

O infra-front propõe o menor nível que resolve o app. Subir de nível depois é possível; descer é caro.

## Nível 1 — Local (uma pessoa)
**Para**: ferramentas pessoais, utilitários, leitores e editores de arquivos do próprio usuário.
- Sem servidor e sem contas. O app roda no navegador (ou empacotado como app de desktop/celular).
- Dados no aparelho: IndexedDB/OPFS no navegador, arquivos locais no desktop. Exportar e importar como arquivo é o backup.
- Custo: zero de hospedagem (estático) ou nenhum (desktop).
- Bancadas extras: nenhuma.

## Nível 2 — Pequena equipe (algumas pessoas, com contas)
**Para**: ferramentas internas, times pequenos, clientes de um negócio.
- Login (e-mail e senha ou provedor social), um papel simples (admin, membro).
- Backend simples (API REST) e banco gerenciado; arquivos num armazenamento de objetos.
- Sincronização por requisição (sem tempo real); trabalho offline opcional.
- Bancadas extras: API e Banco de dados.

## Nível 3 — Multiusuário (muita gente ao mesmo tempo)
**Para**: produtos públicos, colaboração em tempo real, muitos acessos simultâneos.
- Contas com papéis e permissões por objeto; convites; auditoria.
- Tempo real (WebSocket/SSE), resolução de conflito (CRDT ou bloqueio), filas para trabalho pesado.
- Escala horizontal, cache, limites de uso, observabilidade.
- Bancadas extras: API, Banco de dados e, quando houver, filas e serviços externos.

## Segurança — o mínimo de cada tipo de app
- **Todo app**: CSP restritiva; nada de `innerHTML` com conteúdo do usuário; dependências fixadas; segredos fora do front.
- **Abre arquivos do usuário (PDF, imagens, documentos)**:
  - processar o arquivo sem executar nada dele: no PDF, desligar JavaScript, ações automáticas e formulários com script
    (no pdf.js: `isEvalSupported: false`, sem `enableScripting`);
  - links do documento só abrem com confirmação mostrando o endereço real, sempre com `rel="noopener noreferrer"`, e
    esquemas perigosos (`javascript:`, `data:`, `file:`) bloqueados;
  - anexos embutidos não abrem sozinhos; limite de tamanho e de páginas para não travar o aparelho;
  - anotações guardadas separadas do arquivo original (ou num arquivo novo), sem alterar o original sem o usuário pedir.
- **Tem contas**: senha com hash forte no servidor, sessão com cookie `HttpOnly`/`Secure`/`SameSite`, limite de tentativas.
- **Recebe upload**: tipo conferido pelo conteúdo, tamanho máximo, nome reescrito, nunca servido do mesmo domínio sem `Content-Disposition`.
- **Tempo real/colaboração**: autorização em cada mensagem, não só na conexão.

## Como recomendar
1. Quem usa? Só o usuário → nível 1. Um grupo conhecido → nível 2. Público/muitos ao mesmo tempo → nível 3.
2. Os dados precisam sair do aparelho? Não → nível 1 basta.
3. Precisa de tempo real entre pessoas? Só então nível 3.
Na pergunta, mostre os 3 níveis em uma linha cada, marque o recomendado e diga em uma frase o que o usuário ganharia e
perderia escolhendo o de cima.
