---
name: guia-publicacao-lojas
description: Preparar um app para Google Play e App Store - identidade, versão, build de produção, permissões, textos da loja, privacidade e checklist de envio.
---
# Guia de publicação nas lojas

As regras das lojas mudam. Use este guia como roteiro e, antes do envio, confira na documentação oficial da Google Play e da App Store os itens marcados com (conferir).

## O que só o usuário decide
Lojas de destino, nome público, identificador do pacote e versão inicial. O identificador não pode mudar depois da primeira publicação: confirme antes de gravar.

## Passos
1. **Identidade**: nome, identificador e versão iguais em todos os arquivos do projeto (`app.json`, `eas.json`, `package.json` ou o equivalente). O número de build sobe a cada envio.
2. **Build de produção**: configuração separada da de desenvolvimento, sem endereço de teste nem registro de depuração.
3. **Permissões**: peça só as que o app usa, cada uma com o motivo escrito para a pessoa. Tire as que vieram de bibliotecas e não são usadas.
4. **Textos da loja** em `publicacao/`: título, descrição curta, descrição completa, novidades da versão, e a lista de imagens que faltam com os tamanhos (conferir).
5. **Privacidade**: rascunho da política em `publicacao/privacidade.md`, dizendo quais dados são coletados, para quê, por quanto tempo e com quem são divididos. É um rascunho: a pessoa revisa antes de publicar. As respostas do formulário de dados da loja saem do mesmo texto.
6. **Conta e exclusão**: se o app cria conta, precisa haver um jeito de apagá-la (conferir).
7. **Checklist** em `publicacao/checklist.md`, com o que está pronto e o que depende da pessoa.

## Nunca
- Gravar chave de assinatura, senha, certificado ou conta de serviço no projeto. Deixe só o lugar indicado e confira se o `.gitignore` cobre esses arquivos.
- Enviar para a loja sem o pedido explícito do usuário.

## Conferência final
Versão e identificador coerentes, nenhuma permissão sem motivo, nenhum segredo no repositório, política de privacidade igual ao que o app faz, e o build de produção aberto pelo menos uma vez num aparelho ou emulador.
