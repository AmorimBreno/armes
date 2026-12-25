---
name: guia-mobile-prova
description: "O que cada lugar prova num app de celular (web, emulador Android, iPhone, versão final) e os comandos de adb e Maestro para teclado, voltar, letra grande, sem rede, link frio e velocidade. Carregue antes de conferir, testar ou medir um app de celular."
---
# Provar um app de celular

Cobre o que rodar em cada lugar e o que cada um não alcança. Não cobre como escrever a tela, que é do `guia-mobile`, nem plano de testes do
projeto, do `guia-testes`.

## Que prova para que afirmação

| Você quer dizer | Prova que vale | Prova que engana |
|---|---|---|
| os tipos e as versões batem | `npx tsc --noEmit`, `CI=1 npx expo install --check` | o servidor de desenvolvimento subiu |
| o pacote monta | `npx expo export --platform android` | uma tela que abriu na web |
| o fluxo e os textos estão certos | web ou emulador, clicando do começo ao fim | teste que simula a tela inteira |
| o teclado não cobre o campo | foto do emulador com o teclado aberto | web, que não tem teclado |
| o rascunho sobrevive | voltar, encerrar o app e abrir de novo | trocar de aba |
| o link abre a tela certa | `am force-stop` antes de abrir o link | link com o app já aberto |
| funciona no iPhone | alguém com o iPhone na mão, e a foto | emulador Android |
| está rápido | versão `release`, medida antes e depois | modo de desenvolvimento, ou "parece liso" |

## Primeiro: o que há nesta máquina

```bash
adb devices; emulator -list-avds
adb shell getprop ro.build.version.sdk      # o nível de API, para a entrega
```
- O Armes recusa `export` e programa fora da pasta do projeto: `adb` e `emulator` precisam estar no `PATH` do sistema. Se `command -v adb` não
  acha, siga com web e testes, escreva em `nao_conferido` que nada rodou em Android e diga em `pendente` o que falta: Android Studio instalado e a
  pasta `platform-tools` no `PATH`. Isso é a pessoa quem faz.
- Caminho do aparelho (`/dev/tty`, `/sdcard`) vai dentro de aspas, junto do comando: solto, o Armes recusa, e o bash do Windows o troca por uma
  pasta do computador.
- Há emulador na lista e nenhum aparelho: suba com `emulator -avd <nome>`, em `segundo_plano`, e espere `adb wait-for-device`.
- Aparelho de verdade ligado: é o celular da pessoa. Não limpe dados nem mude ajustes dele sem ela pedir.

## Web, a camada barata

`npx expo start --web --port 8090`, em `segundo_plano`, só se `react-dom` e `react-native-web` estão no projeto. Capture em celular e em tablet, com
`passos` do início ao fim. Serve para ordem das telas, texto, vazio, erro e largura. Não serve para teclado, entalhe, gesto, voltar do
Android, permissão, aviso, vibração nem token. `Alert.alert` não mostra nada, e puxar para atualizar não existe: um botão que "não faz nada"
na web pode estar certo no aparelho.

## Emulador Android

Primeiro ponha o app nele, com o comando em `segundo_plano`: `npx expo start --android` (Expo Go) ou `npx expo run:android`
(app de desenvolvimento). Em Flutter, `flutter run`; em Kotlin, `./gradlew installDebug`. Crie a pasta das fotos: `mkdir -p .scratch`.

Uma rodada por fluxo mudado. Troque `com.exemplo.app` e `meuapp` pelos valores do `app.json`; no Expo Go, o pacote é `host.exp.exponent` e o
endereço começa com `exp://`.

| O que ver | Comando | Passa quando |
|---|---|---|
| foto | `adb exec-out screencap -p > .scratch/t1.png`, e abra com `read_file` | você descreveu o que está na imagem |
| nomes e áreas | `adb exec-out "uiautomator dump /dev/tty"` | todo botão tem texto ou `content-desc` |
| teclado | `adb shell input tap X Y`, depois a foto | o campo e o botão de enviar aparecem |
| voltar | `adb shell input keyevent 4` | fecha o teclado, depois a folha, depois a tela |
| letra grande | `adb shell settings put system font_scale 2.0` | nenhuma ação cortada |
| escuro | `adb shell cmd uimode night yes` | todo texto legível, barra do sistema também |
| largura | `adb shell wm density 320`, e `adb shell wm size 720x1600` (360 dp) ou `1600x2560` (800 dp) | nada cortado em 360; em 800, nada esticado |
| movimento reduzido | `adb shell settings put global transition_animation_scale 0`, e reabra: é esse que o React Native lê | nada depende da animação para aparecer |
| sem rede | `adb shell cmd connectivity airplane-mode enable` | lista antiga fica, gravação vai para a fila |
| processo morto | `adb shell am force-stop com.exemplo.app`, e reabra | o rascunho e a sessão voltaram |
| erros | `adb logcat -d "*:E"` | nenhum erro do seu app depois do fluxo |

Limites: `X Y` saem do `bounds` do `uiautomator`, não do olho. O que passa por `adb reverse` continua respondendo em modo avião: para provar
"sem rede", pare também o servidor. No fim, desfaça tudo:
```bash
adb shell settings put system font_scale 1.0; adb shell cmd uimode night no; adb shell wm size reset; adb shell wm density reset
adb shell settings put global transition_animation_scale 1; adb shell cmd connectivity airplane-mode disable
```

**Link frio**, nas duas situações, com e sem conta:
```bash
adb shell am force-stop com.exemplo.app
adb shell am start -W -a android.intent.action.VIEW -d "meuapp://pedidos/42" com.exemplo.app
adb exec-out screencap -p > .scratch/link.png
```
Com conta, aparece o pedido 42, e voltar leva à lista. Sem conta, o login, e depois dele o pedido 42. Endereço com `&`: ponha tudo o que vem
depois de `adb shell` entre aspas simples.

**Permissão negada:** `adb shell pm revoke com.exemplo.app android.permission.POST_NOTIFICATIONS` encerra o app; reabra e use o recurso. Para ver a
pergunta de novo, instale do zero: `adb uninstall`, que apaga os dados do app. Só em emulador.

**Envio em dobro:** dois toques seguidos, `adb shell "input tap X Y & input tap X Y"`, com o servidor demorando 3 segundos. Conte as linhas
gravadas, não as mensagens na tela.

## Teste que fica

Lógica, regra da fila e formatação: teste de unidade no executor do projeto. Tela: `@testing-library/react-native`. Rota e proteção de login:
`renderRouter` e `screen`, de `expo-router/testing-library`, com `toHavePathname`.

Caminho crítico, no emulador: Maestro. É um programa à parte, com Java 17 ou mais novo; se `maestro --version` não responde, não instale por conta
própria. Um arquivo por caminho em `.maestro/`:
```yaml
appId: com.exemplo.app
---
- launchApp:
    clearState: true
- tapOn: { id: "novo-pedido" }
- inputText: "Pão francês"
- tapOn: { id: "salvar" }
- extendedWaitUntil: { visible: "Pão francês", timeout: 8000 }
- stopApp
- launchApp
- assertVisible: "Pão francês"
```
`clearState` apaga os dados do app: rode só em emulador.

`MAESTRO_CLI_NO_ANALYTICS=true maestro test .maestro/`. Aponte por `testID`, porque texto muda. Espera com condição, e não um tempo fixo. As
três últimas linhas são a prova de verdade: o dado estava gravado, não só na tela. No Expo Go, use `openLink` no lugar de `launchApp`.

## iPhone sem Mac

O simulador da Apple só existe no Mac. Na ordem do que custa menos:
1. A pessoa abre o projeto no Expo Go do iPhone dela, na mesma rede. Dê o comando que sobe (`npx expo start`, que mostra o código QR) e
   de 2 a 4 passos do que olhar: teclado, topo, gesto de voltar, letra grande. O login na Expo, se ele pedir, é ela quem faz.
2. App de desenvolvimento gerado na nuvem: conta na Expo, cota de builds e conta paga da Apple.
3. Simulador na nuvem, ou máquina Mac do CI: plano pago ou minutos.

Os itens 2 e 3 gastam dinheiro ou cota: só com o pedido dizendo isso. Senão, vão em `pendente`.

## Velocidade

Só na versão final, no aparelho mais fraco que houver: `npx expo run:android --variant release`. Meça três vezes, mude uma coisa, meça de novo.

| O que | Comando | Limite |
|---|---|---|
| partida a frio | `adb shell am force-stop com.exemplo.app`, e `adb shell am start -W -n com.exemplo.app/.MainActivity`: `TotalTime` | o Play marca como ruim a partir de 5 s; compare com a medida de antes |
| rolagem e animação | `adb shell dumpsys gfxinfo com.exemplo.app reset`, role a lista, e repita sem `reset` | menos quadros atrasados que antes; nenhum acima de 700 ms |
| tamanho | o `.apk` de antes e o de depois | cresceu? diga qual pacote |

O que não melhorou, desfaça. Emulador serve para comparar antes e depois, não para dizer "roda a 60 quadros".

## Falsos defeitos

| Parece | É |
|---|---|
| tela vermelha ou faixa de aviso | o modo de desenvolvimento; leia a mensagem, e conte só o erro do app |
| o app não acha o servidor | `localhost` dentro do emulador é ele mesmo: `10.0.2.2`, ou `adb reverse tcp:3000 tcp:3000` |
| mudança não aparece | código nativo novo num app de desenvolvimento velho: gere de novo |
| teclado não sobe na foto | o emulador usa o teclado do computador: `adb shell settings put secure show_ime_with_hard_keyboard 1` |

Conferido em 25/12/2026.
