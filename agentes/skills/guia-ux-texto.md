---
name: guia-ux-texto
description: Como escrever cada frase de uma interface em português, com o molde de botão, ajuda, erro por causa, vazio, confirmação, aviso e e-mail, tom, nomes, plural e gênero com variável. Carregue antes de escrever texto de tela.
---
# Escrever o texto da interface

Cobre a frase nova, no plano ou no código. Não cobre procurar defeito em texto pronto, que é do `guia-revisao-ux`, nem o fluxo em
volta dela, do `guia-ux`.

## O que cada peça precisa dizer

Nesta ordem, e só isto. Se falta espaço, corte de trás para a frente.

| Peça | Diz | Fraco | Bom |
|---|---|---|---|
| título da tela | o que há ali | "Bem-vindo de volta!" | "Consultas de hoje" |
| botão | verbo e coisa | "Enviar", "OK" | "Marcar consulta" |
| ajuda do campo | formato, ou para que serve o dado | "Digite seu telefone" | "Só para avisar se o horário mudar" |
| campo opcional | a palavra "opcional" no rótulo | asterisco em todos os outros | "Complemento (opcional)" |
| vazio, primeira vez | o que vai aparecer e como começar | "Nada por aqui" | "As consultas marcadas aparecem aqui. [Marcar consulta]" |
| vazio, por filtro | o que foi procurado e a saída | "Sem resultados" | "Nenhuma consulta com Ana em março. [Ver todos os meses]" |
| confirmação | o objeto, o efeito, quem mais sente | "Tem certeza?" | "Desmarcar a consulta de Ana, dia 12 às 14h? Ela recebe um aviso agora. [Desmarcar consulta] [Manter]" |
| deu certo | o que mudou, se não dá para ver | "Sucesso!" | "Consulta marcada para 12 de março, às 14h" |
| espera longa | o que está sendo feito e se pode sair | "Processando..." | "Lendo 240 exames. Pode fechar: o trabalho continua." |
| pedido de permissão | o ganho, antes da janela do sistema | "Ative as notificações" | "Avisamos quando abrir uma vaga mais cedo. [Quero o aviso] [Agora não]" |
| recusar | o mesmo peso de aceitar | "Não, prefiro perder o desconto" | "Agora não" |
| preço | total, período, próxima cobrança | "R$ 29/mês*" | "R$ 348 por ano, cobrados hoje. Renova em 25/12/2027." |

O botão, o título da janela que ele abre e o aviso do fim usam o mesmo verbo: Desmarcar, Desmarcar, Consulta desmarcada.

## Erro, pela causa

Três partes: o que não aconteceu, por quê (se você sabe) e o que fazer. O que a pessoa escreveu continua lá, e a frase diz isso quando
houver dúvida.

| Causa | Molde | Exemplo |
|---|---|---|
| falta algo | peça a coisa | "Escreva o nome de quem vai ser atendido." |
| formato | diga o que falta, não que está errado | "Faltam 2 números no CPF." |
| fora do limite | o valor dela e o limite | "O arquivo tem 32 MB. O limite é 20 MB." |
| já existe | o que existe, com a saída | "Já há uma conta com este e-mail. [Entrar] [Esqueci a senha]" |
| mudou no meio | o que aconteceu e o que resta | "Outra pessoa marcou esse horário agora. Ainda há 15h e 16h30." |
| sem rede | que nada se perdeu | "Sem conexão. O que você escreveu está guardado neste aparelho." |
| defeito nosso | assuma, e diga quando voltar | "Não foi possível salvar, por um problema nosso. Tente de novo em alguns minutos." |
| serviço de fora | quem não respondeu | "O banco não respondeu. Nada foi cobrado. Tente de novo ou use o Pix." |
| sem permissão | quem pode liberar | "Só quem administra a clínica vê os valores. Peça o acesso a {admin}." |
| prazo passou | desde quando e o caminho novo | "Este link valia até ontem. [Receber outro]" |

- "Nada foi cobrado" e "está guardado" são promessas. Escreva só o que o código garante, e ponha em `pendente` o que ele precisa
  garantir.
- Entrada na conta: "E-mail ou senha não conferem" protege a pessoa. Não diga qual dos dois está errado. Se ter conta já
  revela algo (saúde, dinheiro, namoro), o cadastro responde igual, haja conta ou não, e o aviso vai por e-mail.
- Código para o suporte, se houver, vai no fim, menor: "Código 4F2".

## Nomes

Um conceito, um nome, do menu ao e-mail.

1. Escreva o que a pessoa diz no trabalho, não o que o banco de dados diz. "Paciente", não "Registro".
2. Se há três palavras em uso, fique com a que ela falaria ao telefone. As outras vão para "Não usar" na tabela de nomes.
3. Coisas parecidas pedem nomes que se separam de longe. "Arquivar" e "Excluir" sim; "Remover" e "Excluir" na mesma tela, não.
4. Leia "Você tem 3 ___" e "Excluir este ___?". Se soa estranho em uma das duas, procure outro.
5. Nome inventado para um recurso comum ("Hub", "Jornada") vira explicação eterna. Use o comum.

## Tom

Sai da situação da tela, não de um adjetivo da marca. O produto tem um jeito; ele se cala quando o assunto pesa.

| A pessoa está | Escreva | Evite |
|---|---|---|
| trabalhando | curto, só o fato | graça que se lê 40 vezes por dia |
| com problema | calmo, com a saída primeiro | "Ops!", desculpa longa, humor |
| decidindo pagar ou apagar | exato, com números | entusiasmo |
| com assunto pesado (saúde, dívida, luto) | respeitoso, sem eufemismo que confunda | exclamação, emoji |
| terminando algo que custou | um reconhecimento, uma vez | comemorar cada clique |

Prova: leia a frase em voz alta para alguém do outro lado do balcão. Se você não diria aquilo a ela, reescreva.

## Português

- Trate por "você". Botão no infinitivo ("Salvar"); instrução no imperativo ("Escreva o CEP").
- Ordem direta e voz ativa. "Ana desmarcou a consulta", não "A consulta foi desmarcada pelo paciente".
  Corte "por favor", "aqui", "agora mesmo".
- Sem gerúndio de promessa ("estaremos enviando"): "Enviamos em até 1 hora".
- Maiúscula só no começo e em nome próprio. Sem ponto no fim de botão, rótulo e título.
- Releia toda frase com mais de 20 palavras. Quase sempre são duas.
- "Entrar", "Sair", "Criar conta", "senha", "aviso", "baixar", "enviar". Estrangeiro só quando é a palavra do ofício.
- "Selecione" serve ao toque, ao mouse e ao teclado. "Clique aqui" não diz nada fora do lugar: o link leva o nome do destino.
- 12/03/2026 em tabela; "12 de março" em frase; 14h30; R$ 1.284,00; 2,5 kg. "Ontem" e "hoje" até dois dias, depois a data.
- **Gênero com nome próprio:** "{nome} foi convidado(a)" vira "Convite enviado a {nome}". Mude a frase, não a terminação.
- Órgão público: a Lei 15.263/2025 pede linguagem simples, com frase curta, ordem direta e teste com o público.

## Variável e plural

Cada frase é inteira. Juntar pedaços ("Há " + n + " ofertas") quebra no singular, no zero e na tradução.

```js
const plural = new Intl.PluralRules("pt-BR");
const frase = { one: "Há {n} oferta perto de você.", other: "Há {n} ofertas perto de você." };
export const ofertas = (n) =>
  n === 0 ? "Nenhuma oferta perto de você agora."
    : (frase[plural.select(n)] ?? frase.other).replace("{n}", n.toLocaleString("pt-BR"));
```

Sem o `?? frase.other`, um milhão mostra vazio: para esse número o português tem a forma `many`. Se o projeto tem biblioteca de
tradução, use o plural dela. No plano, escreva a variável entre chaves e diga o pior valor: `{entidade}`, até 60 letras.

## Fora da tela

- **Aviso no celular:** quem, o quê, o que fazer, com o importante nas primeiras 40 letras. "Casa Lúcia vem às 19h buscar o pão." Aviso
  sem ação para fazer não se manda.
- **E-mail:** assunto com o fato ("Sua consulta mudou para 15h"). A primeira linha repete o fato inteiro, porque muitos só leem isso.
  Um botão, com o mesmo nome que ele tem no app.
- **Para quem não vê a tela:** botão de ícone tem nome com verbo e objeto ("Excluir consulta de Ana"). Imagem que informa tem a
  informação no `alt`.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| "Gerencie seus dados de forma simples" | o que dá para fazer ali | serve a qualquer produto |
| explicar a tela num parágrafo no topo | melhorar os rótulos e apagar o parágrafo | ninguém lê, e a dúvida continua |
| "Cancelar" ao lado de "Cancelar consulta" | "Manter consulta" | dois botões com o mesmo verbo |
| dica dentro do campo | rótulo e ajuda fora dele | some quando se digita |
| "Dados inválidos" | qual dado e o que falta | a pessoa testa ao acaso |
| "Salvo automaticamente" sem conferir | só se o código salva, e mostrando quando | recarregue e veja |

## Como conferir

- Leia só os botões e títulos, sem o resto: dá para contar o que o produto faz?
- Leia cada erro fora do lugar: dá para saber o que fazer?
- Troque cada variável pelo pior valor: zero, um, um milhão, nome de 60 letras.
- `grep` pelas palavras de "Não usar", no plano e no código.
- Num botão de celular cabem de 2 a 4 palavras. Mais que isso, corte o complemento, não o verbo.

Conferido em 25/12/2026.
