---
name: guia-mobile-nativo
description: "App de celular em Flutter, Kotlin com Compose ou Swift com SwiftUI: pacotes, padrões atuais, o que mudou de nome e como conferir cada um no Windows. Carregue antes de mudar projeto com pubspec.yaml, build.gradle.kts ou Package.swift, ou de escolher uma dessas três para um app novo."
---
# Celular em Flutter, Kotlin e Swift

Cobre o que muda em relação ao Expo. A régua de tela é a mesma (teclado, voltar, letra grande, sem rede), e os comandos de emulador do
`guia-mobile-prova` servem para Flutter e Kotlin. Não cobre envio às lojas, que é do `guia-publicacao-lojas`.

## Qual caminho

| Situação | Escolha | O que a pessoa precisa saber antes |
|---|---|---|
| visual próprio, igual nos dois sistemas, desenhado quadro a quadro | Flutter | a linguagem é Dart; para iPhone, precisa de Mac ou de build na nuvem |
| só Android: serviço em segundo plano, widget, equipamento, tela dobrável | Kotlin e Compose | tudo se compila e se testa no Windows |
| só Apple: widget, relógio, recurso novo do iOS | Swift e SwiftUI | sem Mac, nada disso compila nem aparece aqui |
| nenhuma das três | Expo, do `guia-mobile` | |

Projeto que já existe fica na linguagem dele. Para um módulo nativo dentro de um app Expo, use só a parte de Kotlin ou de Swift abaixo.

## Flutter

| Preciso de | Pacote | Não use quando | Licença |
|---|---|---|---|
| rotas e link | `go_router` | o projeto já usa outro | BSD-3 |
| estado | `flutter_riverpod` ou `flutter_bloc`: o que já está no projeto; novo, o primeiro | um campo de uma tela só: `setState` | MIT |
| banco no aparelho | `drift` | poucas preferências | MIT |
| token | `flutter_secure_storage` | dado grande | BSD-3 |
| teste com permissão e janela do sistema | `patrol` | regra de cálculo: `flutter_test` | Apache-2.0 |
| peças Material e Cupertino, a partir do 3.50 | `material_ui`, `cupertino_ui` | projeto em versão anterior | BSD-3 |

- A partir do Flutter 3.50, `package:flutter/material.dart` e `cupertino.dart` estão obsoletos: as peças viraram pacotes. Projeto novo já importa
  os pacotes. Em projeto que existe, a troca (`dart fix --apply --code=migrate_design_widgets`) é pedido à parte, porque mexe em tudo.
- `ListView.builder` para lista de tamanho desconhecido; `ListView(children: ...)` monta todos os itens.
- `const` em todo widget que não muda. Quebre a tela em widgets, e não em métodos que devolvem widget: o método redesenha junto com o pai.
- Depois de um `await`, confira `context.mounted` antes de usar o `context`.
- Largura por `LayoutBuilder` ou `MediaQuery.sizeOf(context)`, e não pelo tipo do aparelho. `SafeArea` em volta do conteúdo, não do fundo.
- `dispose()` de cada `TextEditingController`, `AnimationController` e inscrição.
- Liquid Glass e o visual expressivo do Material 3 ainda não estão prontos no Flutter: não prometa.

**Conferir:** `flutter analyze`, `flutter test`, `flutter build apk --debug`, e o fluxo no emulador com `flutter run`, em `segundo_plano`. Acessibilidade entra em teste:
```dart
testWidgets('botões têm tamanho, nome e contraste', (tester) async {
  final semantica = tester.ensureSemantics();
  await tester.pumpWidget(const MeuApp());
  await tester.pumpAndSettle();
  await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
  await expectLater(tester, meetsGuideline(iOSTapTargetGuideline));
  await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
  await expectLater(tester, meetsGuideline(textContrastGuideline));
  semantica.dispose();
});
```
Velocidade: `flutter run --profile`, em aparelho. O modo de desenvolvimento é lento por natureza.

## Kotlin e Compose

- Material 3. O Material 2 está obsoleto: não misture os dois na mesma tela.
- Uma tela, dois composables: o que liga ao `ViewModel` e o que só recebe estado e eventos. O segundo é o que tem `@Preview` e teste.
- Estado da tela num `StateFlow`, lido com `collectAsStateWithLifecycle()`. `collectAsState()` segue trabalhando com o app escondido.
- `rememberSaveable` ou `SavedStateHandle` para o que a pessoa digitou: `remember` se perde ao girar e quando o sistema encerra o app.
- `LazyColumn` com `key` por id e `contentType` quando as linhas têm formas diferentes.
- Leia o estado que muda por quadro o mais tarde possível: `Modifier.offset { }` e `graphicsLayer { }`, com chaves, redesenham sem recompor.
- Tela de ponta a ponta: `enableEdgeToEdge()`, e as margens que o `Scaffold` entrega. Ignorar o `innerPadding` esconde a última linha.
- Campo de texto por estado (`rememberTextFieldState()`) em código novo; onde já é por `value` e `onValueChange`, siga.
- Navegação: Navigation 3 em app novo; o que o projeto usa, no que existe.
- Trabalho que precisa terminar com o app fechado: `WorkManager`. Não use para o que tem de acontecer agora.
- Largura por `currentWindowAdaptiveInfo()`: o Android 17 ignora retrato travado em tela de 600 dp ou mais.

**Conferir:** `./gradlew testDebugUnitTest lintDebug assembleDebug`, e o fluxo no emulador. Teste de tela com `createComposeRule`, apontando por texto
ou `testTag`; ele pede emulador (`./gradlew connectedDebugAndroidTest`). Velocidade: versão final, com R8 ligado, e Baseline Profile antes de
mexer em código. Falhou só na versão final? Quase sempre é regra que falta no R8.

## Swift e SwiftUI

**Sem Mac, pare e avise.** O Windows não tem Xcode, simulador nem SDK do iOS. O que dá para fazer aqui: escrever a lógica num pacote Swift sem
`UIKit` nem `SwiftUI`, que compila com o Swift para Windows se ele estiver instalado, e deixar as telas escritas e marcadas como nunca compiladas.
O caminho com prova é um CI com macOS, que gasta minutos da conta da pessoa: leve em `perguntas`.

- Estado em classe `@Observable`, guardada com `@State` por quem cria. `ObservableObject` e `@Published` só em app que atende iOS 16 ou
  anterior.
- `async`/`await` e `.task { }`, que cancela sozinho quando a tela some. Interface em `@MainActor`.
- `NavigationStack` com caminho em valor, para o link abrir a tela certa. `NavigationView` está obsoleto.
- Estilos de fonte do sistema (`.body`, `.headline`), porque crescem com o ajuste da pessoa. Tamanho fixo não cresce.
- Vidro (Liquid Glass) só em controle e navegação; no conteúdo, prejudica a leitura. Recurso novo, dentro de `if #available`.
- `List` ou `LazyVStack` com identidade estável; `ForEach` com `id: \.self` em dado que muda troca as linhas.
- Teste novo com Swift Testing (`@Test`, `#expect`); o que já é XCTest continua.

**Conferir, no Mac ou no CI:** `xcodebuild test -scheme <App> -destination 'platform=iOS Simulator,name=<aparelho>'`, e a tela em letra grande, tema
escuro e largura menor.

## Armadilhas

| O que se escreve por hábito | O que vale | Como se descobre |
|---|---|---|
| tela Flutter só com Material no iPhone | `Switch.adaptive` e parentes, ou a peça Cupertino, no que é do sistema | a pessoa estranha no iPhone |
| editar `android/` de projeto Expo como se fosse nativo | config plugin | `android/` fora do git |
| `GlobalScope.launch` | `viewModelScope`, ou `WorkManager` | trabalho some, ou continua depois de sair |
| chave de API em `local.properties` levada ao `BuildConfig` | a chave no servidor | está legível no `.apk` |
| `DispatchQueue.main.async` em código novo | `@MainActor` | aviso do compilador |
| "compila" sobre código Swift que ninguém compilou | "escrito, nunca compilado" | não há `.app` |

Conferido em 25/12/2026.
