---
name: guia-ux
description: Formato de plano/ux.md com exemplo inteiro e conferidor, o que cortar de um formulário, que forma dar a cada fluxo, lista de ramos esquecidos e teste com gente. Carregue antes de desenhar fluxo ou mapa de telas.
---
# Fluxos e telas, antes do visual

Cobre passos, ramos, telas e onde cada coisa mora. Não cobre como escrever as frases, que é do `guia-ux-texto`, nem revisar
tela pronta, do `guia-revisao-ux`.

## O plano, por inteiro

`T` é tela e `F` é frase. O número deixa citar sem repetir, e o conferidor acha o que ficou solto. Os fluxos 2 e 3 vão no mesmo
formato; aqui estão cortados.

```markdown
# Experiência: sobra do dia

## Situação de uso
Quando a padaria vai fechar e sobrou pão, o balconista quer que alguém busque ainda hoje, para não jogar fora. (suposto:
ele está atendendo e usa o próprio celular)

## Tarefas, da mais importante
1. Balconista oferece a sobra de hoje, em menos de um minuto, entre um cliente e outro.
2. Entidade reserva uma oferta e sabe onde e até quando buscar.
3. Balconista confirma quem levou.

## Nomes
| Nome | O que é | Não usar |
|---|---|---|
| oferta | a sobra de um dia, com quantidade e hora limite | doação, anúncio, lote |
| reservar | garantir que a oferta é sua | aceitar, pegar |

## Fluxos
### 1. Oferecer a sobra
Entrada: aviso das 18h no celular (F1), ou T1. Fim: a oferta aparece no topo de T1, com F6.
| Passo | A pessoa | O app | Se der errado |
|---|---|---|---|
| 1 | toca em F2 | abre T2 já com a quantidade de ontem | |
| 2 | acerta quilos e hora limite | aceita "2,5" e "2.5" | hora que já passou: F7, junto do campo |
| 3 | toca em F5 | volta a T1 | sem rede: F8, e o que digitou fica |

- **Desiste em T2:** fecha sem perguntar. Voltando no mesmo dia, encontra o que digitou.
- **Quer mudar depois:** pode, até alguém reservar. Depois, só cancelar, com F9.
- **Ninguém reserva:** na hora limite a oferta sai do ar, e T1 mostra F10.
- **Duas entidades ao mesmo tempo:** a primeira leva. A segunda vê F11 e as outras ofertas perto.

## Telas
### T1 Hoje
Para: saber se há oferta no ar e se alguém vem. Primeiro: a oferta de hoje, com quem reservou.
Ações: F2. Vai para: T2. Dados: quantidade, hora limite, entidade, telefone.
Vazio: F3 e F2. Carregando: a última oferta conhecida. Erro: F8. Sem permissão: não existe, cada padaria vê a sua.
### T2 Oferecer sobra
Para: publicar em menos de um minuto. Primeiro: quilos. Ações: F5. Vai para: T1. Campos: quilos (a entidade decide se vale a viagem); hora limite (tira a oferta do ar).
Vazio: no primeiro dia, quilos em branco com F4. Carregando: F5 ocupado. Erro: F7, F8.

## Textos
| id | Onde | Frase |
|---|---|---|
| F1 | aviso das 18h | Sobrou alguma coisa hoje? Ofereça agora, e alguém busca ainda hoje. |
| F2 | T1, botão | Oferecer sobra |
| F3 | T1, vazio | Nenhuma oferta hoje. |
| F4 | T2, ajuda do campo quilos | Pode ser aproximado. Um saco grande tem uns 5 kg. |
| F5 | T2, botão | Publicar oferta |
| F6 | T1, depois de publicar | Oferta no ar até {hora}. Avisamos você quando alguém reservar. |
| F7 | T2, hora no passado | Essa hora já passou. Escolha uma depois de {agora}. |
| F8 | T1 e T2, sem rede | Sem conexão. O que você escreveu está guardado. Tente de novo. |
| F9 | T1, cancelar reservada | Cancelar a oferta? {entidade} já reservou e será avisada. [Cancelar oferta] [Manter oferta] |
| F10 | T1, ninguém reservou | Ninguém reservou a oferta de hoje. |
| F11 | entidade, perdeu a vez | Outra entidade reservou antes. Há mais {n} perto de você. |

## Decisões
| Decisão | Por quê | O que se perde |
|---|---|---|
| sem foto e sem lista de itens | tira um minuto de quem está no balcão, e a entidade só precisa dos quilos | a entidade não sabe o que há no saco |

## A confirmar
| Suposto | Se estiver errado | Como checar barato |
|---|---|---|
| o balconista usa o próprio celular | a oferta precisa de um computador no caixa | perguntar em 3 padarias |
```

Grave o conferidor pelo `bash` em `.scratch/conferir-ux.mjs` e rode `node .scratch/conferir-ux.mjs plano/ux.md`. Se o plano
está dividido, passe todos os arquivos no mesmo comando.

```js
import { readFileSync } from "node:fs";
const arqs = process.argv.length > 2 ? process.argv.slice(2) : ["plano/ux.md"], problemas = [];
const md = arqs.map((a) => readFileSync(a, "utf8").replace(/\r/g, "")).join("\n"), secoes = md.split(/^## /m);
const parte = (nome) => { const s = secoes.filter((x) => x.startsWith(nome)); if (!s.length) problemas.push(`falta a seção ${nome}`); return s.join("\n"); };
const sep = (l = "") => /^\|[\s:-]+\|/.test(l);
const linhas = (s) => s.split("\n").filter((l, i, a) => l.startsWith("|") && !sep(l) && !sep(a[i + 1])).map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
const [nomes, fluxos, telas, textos] = ["Nomes", "Fluxos", "Telas", "Textos"].map(parte);
const frases = linhas(textos), blocos = telas.split(/^### /m).slice(1);
const definidos = new Set([...frases.map((f) => f[0]), ...blocos.map((b) => b.match(/^T\d+/)?.[0])]);
const resto = secoes.filter((s) => !s.startsWith("Textos")).join("\n").replace(/^### T\d+/gm, "");
const usados = new Set(resto.match(/\b[TF]\d+\b/g) ?? []);
for (const [i, f] of frases.entries()) if (frases.findIndex((g) => g[0] === f[0]) !== i) problemas.push(`${f[0]} está em duas linhas`);
for (const id of usados) if (!definidos.has(id)) problemas.push(`${id} é citado e não existe`);
for (const id of definidos) if (id && !usados.has(id)) problemas.push(`${id} existe e nenhum passo ou tela usa`);
for (const b of blocos) for (const e of ["Vazio", "Carregando", "Erro"]) if (!b.includes(`${e}:`)) problemas.push(`${b.split("\n")[0]}: falta "${e}:"`);
for (const f of fluxos.split(/^### /m).slice(1)) for (const e of ["Entrada:", "Fim:", "Desiste"]) if (!f.includes(e)) problemas.push(`fluxo ${f.split("\n")[0]}: falta "${e}"`);
const proibidos = linhas(nomes).flatMap(([certo, , nao = ""]) => nao.split(",").map((p) => [p.trim(), certo])).filter(([p]) => p);
for (const [id, onde, frase] of frases) {
  for (const [p, certo] of proibidos) if (new RegExp(`(?<!\\p{L})${p}(?!\\p{L})`, "iu").test(frase)) problemas.push(`${id} diz "${p}": o nome é "${certo}"`);
  for (const s of frase.split(/[.!?:\[\]]+/)) if (s.trim().split(/\s+/).length > 20) problemas.push(`${id} tem frase com mais de 20 palavras`);
  if (/tem certeza|algo deu errado|inválid|\bops\b|bem-vindo/i.test(frase)) problemas.push(`${id} (${onde}): frase que não diz nada`);
}
console.log(problemas.length ? problemas.join("\n") : `ok: ${blocos.length} telas, ${frases.length} textos`);
process.exit(problemas.length ? 1 : 0);
```

Projeto grande: `plano/ux.md` fica com situação, tarefas, nomes e mapa de telas (a seção Telas), e cada fluxo vai em
`plano/ux/<tarefa>.md`, com Fluxos e Textos. Os números `T` e `F` não se repetem entre arquivos.

## O que cortar

Passe por cada campo, passo e decisão, nesta ordem, e pare na primeira que resolve.

| Pergunta | Se sim |
|---|---|
| ninguém usa a resposta? | tire |
| o sistema já sabe, ou descobre? (cidade pelo CEP, idioma, último valor) | preencha e deixe corrigir |
| dá para perguntar depois, quando fizer falta? | mova para lá |
| quase todo mundo responde igual? | use essa resposta como padrão e mostre que dá para mudar |
| só alguns precisam? | mostre só quando a resposta anterior pedir |
| dá para aceitar do jeito que a pessoa escreve? | aceite, e arrume no sistema |

Padrão marcado vale quando favorece quem usa. Aceitar propaganda ou pagar mais não é padrão, é armadilha.

## Que forma dar

| A situação | Forma | Não use |
|---|---|---|
| até uns 7 campos de um assunto só | uma tela | etapas |
| assuntos diferentes, ou a resposta muda o que vem depois | etapas, com o total à vista e volta sem perda | uma tela com tudo desabilitado |
| tarefa que leva dias ou depende de papel | lista de partes, cada uma com a sua situação | etapas em linha reta |
| mudar um valor na lista | editar ali mesmo | abrir tela |
| ver o detalhe sem perder a lista | painel ao lado; no celular, tela com volta ao mesmo ponto | janela por cima com rolagem |
| ajuste que se desfaz sem custo | vale na hora | botão Salvar longe |
| ajuste que afeta outros ou cobra | Salvar, com o que muda escrito antes | valer na hora |
| apagar, com volta possível | apaga e oferece desfazer | "Tem certeza?" |
| apagar de vez, cobrar, enviar a alguém | confirmação que nomeia o objeto e o efeito | confirmação em ação de rotina |
| espera de até 1 s; de até 10 s; maior | nada; sinal no lugar; progresso, e a pessoa pode sair | tela travada |
| muitos itens que se procuram | busca primeiro, filtro que mostra quantos há | rolagem sem fim, em que não se volta ao mesmo lugar |

**Onde cada coisa mora**
- O menu leva os nomes do trabalho da pessoa ("Pacientes", "Agenda"), não os do sistema ("Cadastros", "Gestão").
- De 3 a 5 destinos: todos à vista, também no celular. Mais que isso: agrupe pelo que se faz junto.
- Uma coisa tem uma casa só. Pode haver atalhos para ela, com o mesmo nome.
- Toda tela tem endereço próprio, para voltar, recarregar e mandar o link.
- Configuração que se usa uma vez por mês não disputa lugar com a tarefa de todo dia.

## Ramos que se esquecem

Leia para cada tarefa. Os que não cabem, diga por quê em uma palavra.

| Ramo | O que decidir |
|---|---|
| parou no meio | o que fica guardado, por quanto tempo, e como se reencontra |
| voltou uma tela | o que digitou continua; o que já foi enviado não se repete |
| tocou duas vezes | uma vez só vale |
| sem rede, ou o serviço de fora caiu | o que ainda dá para fazer e quando tentar de novo |
| resposta que demora (boleto, análise, outra pessoa) | o que a pessoa vê enquanto espera, e como fica sabendo |
| ninguém respondeu | prazo, o que acontece no fim dele e quem é avisado |
| dois ao mesmo tempo | quem leva, e o que o outro vê |
| mudou de ideia depois | até quando desfaz, e quem mais é afetado |
| sem permissão | por que não pode e quem libera |
| perdeu a conta, o código não chegou | outro caminho, sem começar do zero |
| não arrasta, não distingue cor, precisa de mais tempo | botão no lugar do gesto, palavra junto da cor, prazo que se estende |
| zero, um, muitos | a tela com nada, com um só e com mil |
| a pessoa certa não é quem está na tela | mandar para outra, sem dividir senha |

**Primeiro uso.** Mostre o resultado antes de pedir: um exemplo, uma oferta de perto, um cálculo sem conta. Peça permissão de
aviso e de lugar no momento em que ela serve, dizendo para quê. Uma recusa não pode travar o resto.

**Produto com IA.** Diga o que ela faz e onde erra. Dê para parar, corrigir e desfazer. A fonte fica junto da afirmação. O que ela
faz em nome da pessoa (enviar, pagar, apagar) aparece antes, para aprovar.

**Quem é afetado sem usar.** O convidado, o paciente, quem recebe o aviso. O que essa pessoa vê, e como ela sai?

**Regra daqui que muda fluxo.** Cookies: recusar os opcionais já na primeira camada, tão fácil quanto aceitar (orientação da ANPD).
Produto que criança ou adolescente tende a usar: a proteção vem ligada, e declarar a própria idade não basta para conteúdo impróprio
(Lei 15.211/2025). O resto da parte legal é de quem é da área.

## Testar com gente

Agente não simula usuário: resposta inventada parece dado. Entregue o roteiro, para a pessoa fazer com 3 a 5 conhecidos do público.

- Dê a situação e o objetivo, não o caminho. Fraco: "Clique em Oferecer sobra e preencha os quilos." Bom: "São 18h e sobraram uns
  dois sacos de pão. Faça o que você faria."
- Peça para falar em voz alta e fique quieto. Ajuda só depois de um minuto parado, e isso conta como falha.
- Anote onde parou, o que esperava ver e a palavra que usou. A palavra dela vai para a tabela de nomes.
- Dois tropeços no mesmo lugar já pedem mudança. Opinião sobre cor, anote e siga.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| começar pela tela inicial | começar pela tarefa mais importante | a primeira tela tem números que ninguém pediu |
| uma tela para cada tabela do banco | uma tela para cada tarefa | "Clientes", "Pedidos" e "Itens", e nenhum "O que fazer hoje" |
| dividir em etapas para parecer simples | cortar campos antes | 5 etapas de 2 campos |
| "até 3 cliques", "até 7 itens" no menu | cada passo ser óbvio | regra sem tarefa junto |
| avisar de tudo | avisar do que pede ação, e deixar desligar por tipo | mais de um aviso por dia sem nada a fazer |
| copiar o concorrente inteiro | copiar a convenção, não o excesso dele | campo que nem ele usa |

## Como conferir

- O conferidor sai com `ok`, rodado depois da última gravação.
- Some os toques e os campos da tarefa principal. Compare com o que a pessoa faz hoje, no papel ou no WhatsApp: se der mais
  trabalho, ela não troca.
- Leia só a coluna "A pessoa": a história faz sentido sem saber que telas existem?
- Dê uma tela qualquer do plano a quem constrói: ela diz tudo, menos a aparência?

Conferido em 25/12/2026.
