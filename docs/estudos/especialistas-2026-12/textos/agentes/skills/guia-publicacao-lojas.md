---
name: guia-publicacao-lojas
description: "Preparar app para Google Play e App Store: o que só a pessoa decide, identidade e versão, exigências e prazos de cada loja, privacidade, textos, atualização pelo ar e lista de envio. Carregue quando o pedido falar em loja, versão de produção ou atualizar app já instalado."
---
# Publicar nas lojas

Cobre deixar o app pronto e a papelada escrita. O envio é da pessoa: conta, pagamento, assinatura e o botão final. Não cobre site nem servidor, que
são do `guia-infra`.

## O que só a pessoa decide

| Decisão | Por que não dá para voltar |
|---|---|
| identificador (`com.empresa.app`) | não muda depois da primeira publicação |
| nome público | pode já ter dono na loja |
| em que loja, e com conta de pessoa ou de empresa | muda prazo, exigência e nome exibido |
| grátis ou pago, e o que se vende dentro | define que cobrança a loja aceita |

Falta uma? Leve em `perguntas` antes de gravar o identificador. O resto você prepara.

## Exigências que barram o envio

As regras mudam. Antes de um envio, abra a página oficial com `web_ler` e confira a linha que vai usar.

| Loja | Exigência | Desde |
|---|---|---|
| Google Play | alvo API 36 | 31/08/2026 |
| Google Play | páginas de memória de 16 KB, para lançar atualização: pacote nativo velho é o que quebra | 01/02/2027 |
| Google Play | conta pessoal criada depois de 13/11/2023: teste fechado com 12 pessoas por 14 dias antes de publicar | em vigor |
| Google Play | no Brasil, desenvolvedor verificado para app instalado por loja participante. APK passado direto e `adb` ficam fora desse prazo | 30/09/2026 |
| App Store | hoje, SDK 26 (Xcode 26); depois, SDK 27 e iOS 15 como mínimo | abril de 2027 |
| App Store | capturas do iPhone Duo, para app feito com o SDK do iOS 27.1 ou mais novo | abril de 2027 |

O teste fechado leva duas semanas: diga isso no começo, não na véspera.

**O que mais reprova na App Store**, pelo número da diretriz:
- 4.2, site embrulhado ou app sem função própria.
- 5.1.1, cria conta e não deixa apagar dentro do app. Pedir login para o que não precisa também.
- 4.8, login por rede social sem uma opção equivalente que proteja a privacidade.
- 3.1.1, vende conteúdo digital sem a compra da loja. A loja dos Estados Unidos aceita link para fora; as outras, confira.
- 1.2, conteúdo de quem usa sem filtro, denúncia e bloqueio.
- 5.1.2, manda dado pessoal a uma IA de terceiro sem avisar e pedir permissão.

## Receitas

### Identidade e versão
Um lugar só diz o nome, o identificador e a versão: no Expo, `app.json`. A versão que a pessoa vê (`version`) sobe quando algo muda para ela. O
número interno (`versionCode` no Android, `buildNumber` no iOS) sobe a cada envio, até dos recusados.

### Versão de produção
1. Configuração separada da de desenvolvimento, sem endereço de teste, registro de depuração nem conta de exemplo.
2. Permissão: compare a lista final com o que o app usa. Pacote traz permissão que ninguém pediu. No Expo, `npx expo config --type introspect` mostra
   o resultado, e `android.blockedPermissions` tira.
3. Cada permissão do iOS tem o texto do porquê, na língua do app: "Para fotografar a nota", e não "Este app precisa da câmera".
4. Abra essa versão num aparelho, do login à tarefa principal. Falha que só existe nela é comum, por causa do código encolhido.

### Atualização pelo ar
Com `expo-updates`, a correção de JavaScript e imagem chega sem loja. Mudança nativa, não: pacote novo, permissão ou SDK pedem versão nova.
- `runtimeVersion` é o que impede uma atualização de cair num app que não a aguenta. Use a política `fingerprint`, que muda sozinha quando o lado
  nativo muda. Com `appVersion`, alguém precisa lembrar de subir a versão.
- Solte aos poucos, começando por 10% (`eas update --rollout-percentage=10`), e saiba voltar antes de soltar.
- Publicar atualização atinge quem já usa: só com o pedido dizendo isso. A regra da loja vale igual: não mude por ali o que o app é.

### Textos e privacidade
Tudo em `publicacao/`, em rascunho, para a pessoa ler:
- `loja.md`: título, descrição curta, descrição longa, novidades da versão e a lista de imagens que faltam, com o tamanho que a loja pede hoje.
- `privacidade.md`: que dado, para quê, por quanto tempo, com quem se divide e como pedir para apagar. Tire do código, abrindo cada pacote que manda
  dado para fora (medição, falhas, anúncio, IA), e não de um modelo pronto. É rascunho: alguém responsável precisa aprovar.
- As respostas do formulário de dados de cada loja saem desse mesmo arquivo. Se os dois divergem, a loja reprova.
- `checklist.md`: pronto, falta, e quem faz.

## Armadilhas

| O que se faz por hábito | O que vale | Como se descobre |
|---|---|---|
| gravar chave de assinatura ou conta de serviço no projeto | fora da pasta, e só o nome da variável | `git ls-files`, procurando `.jks`, `.p8`, `.p12`, `.keystore` e JSON de conta |
| guardar a chave só numa máquina | cópia em lugar seguro, com a pessoa | perder a chave pode impedir atualizações |
| "coletamos seus dados para melhorar o serviço" | cada dado e o uso dele | a loja compara com o que o app envia |
| exigir login na abertura | mostrar o que dá sem conta, e deixar um acesso de teste para o revisor da loja | quem revisa não consegue entrar |

## Como conferir

- Nome, identificador e versão iguais em todo arquivo que os cita.
- Nenhuma permissão sem uso, e nenhum texto de permissão genérico.
- `git ls-files` sem chave, certificado ou `.env`.
- A política diz o mesmo que o formulário e que o código.
- A versão de produção abriu num aparelho ou emulador e completou a tarefa principal. Sem isso, o envio não está pronto: diga assim.

Conferido em 25/12/2026.
