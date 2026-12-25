---
name: guia-infra
description: Onde publicar cada tipo de app, quanto pode custar, como voltar, prévia e produção, segredos, domínio, cópia de segurança e aviso de queda. Carregue antes de escolher hospedagem ou de publicar.
---
# Pôr no ar e manter no ar

Cobre a escolha do lugar, a publicação, a volta e o que mantém o app vivo. Não cobre se o produto precisa de servidor,
que é do `guia-infraestrutura-minima`; workflow e contêiner, do `guia-infra-ci-conteiner`; loja de aplicativo, do
`guia-publicacao-lojas`.

## Qual caminho
Responda antes: o app fica sempre ligado? Guarda arquivo no disco? É para um negócio?

| O app é | Comece por | Saia daí quando |
|---|---|---|
| páginas prontas, ou app que roda todo no navegador | Cloudflare Workers, com arquivos estáticos | precisa de servidor com conexão longa ou disco |
| Next ou parecido | Vercel | processamento longo, socket aberto, ou a conta passa de um servidor fixo |
| API ou servidor sempre ligado, com Postgres | Render ou Railway | precisa de várias regiões |
| contêiner perto de gente em vários países | Fly.io | uma região basta |
| SQLite e um servidor só | Railway, Render ou Fly **com disco persistente** | duas instâncias precisam gravar |
| quer preço fixo e tem quem cuide do sistema | servidor alugado, com Compose e Caddy, ou Kamal | ninguém vai aplicar atualização de segurança |

Disco de plataforma quase sempre é apagado a cada publicação. Arquivo enviado por usuário vai para armazenamento de
objetos (R2, S3, Supabase Storage), não para a pasta do app.

### O que cada lugar faz e pouca gente sabe

| Lugar | Volta | O que a volta não desfaz | Dinheiro |
|---|---|---|---|
| Vercel | troca na hora; no plano grátis, só para a anterior | variáveis de ambiente; e desliga a promoção automática até `vercel promote` | o plano grátis é só para uso pessoal, sem fins comerciais. No Pro, o teto só avisa: para cortar, ligue a pausa |
| Cloudflare Workers | por versão; as com mais de 30 dias podem ter sumido | dados e ligações com outros serviços | o limite é por produto e não garante o total da fatura |
| Render | pelo painel; desliga a publicação automática | o disco | Postgres grátis some em 30 dias e não tem cópia |
| Railway | imagem e variáveis, por 24 h a 360 h conforme o plano | o banco e o volume | o limite duro derruba todos os serviços |
| Fly.io | não há comando: publique de novo a imagem antiga, com `fly deploy --image` | `fly.toml` e segredos ficam os de agora | não achamos teto de gasto na documentação |
| servidor alugado | a imagem anterior, se você a guardou | tudo o mais | preço fixo; sistema, firewall e cópia são da pessoa |

Preço muda: leia a página oficial no dia, com `web_ler`, e escreva a data ao lado do número. Diga o total por mês em
três casos: parado, uso previsto e dez vezes o previsto. Em dólar e em reais, com o câmbio do dia.

Em projeto novo na Cloudflare, a linha de comando é o `cf`. Projeto com `wrangler` continua nele: `cf dev`, `build` e
`deploy` pedem uma conversão antes, e isso precisa de ok.

## Só com o ok da pessoa
Se o pedido não manda fazer exatamente isto, prepare o comando e pare:
- publicar, promover ou voltar versão (voltar a sua publicação que falhou faz parte de publicar), e push ou merge que
  publique sozinho;
- migração ou escrita em banco real;
- apagar banco, volume, projeto, ambiente, cópia ou imagem; `docker compose down -v`, `docker volume rm`, `prune`;
- criar recurso pago, mudar plano, teto ou cartão;
- domínio, DNS, certificado; criar, trocar ou enviar segredo;
- abrir porta, afrouxar permissão, mandar dado a serviço novo, teste de carga em endereço que não é desta máquina.

Escreva o pedido de ok assim: "`railway up` publica a versão de hoje em loja.exemplo. O app fica uns 20 segundos trocando. Volta: painel,
Deployments, a anterior; o banco não volta. Posso?" Quem lê decide sem saber o que é um deploy.

Credencial encontrada não é credencial dada: em 2026, um agente usou uma chave que achou na pasta e apagou o volume de
produção de uma empresa.

## Receitas

**Ambientes**

| | Nesta máquina | Prévia | Produção |
|---|---|---|---|
| Banco | descartável | próprio, com dado inventado | o real |
| Segredos | `.env`, fora do Git | próprios, de teste | painel do provedor |
| Cobrança e e-mail | falso | modo de teste | real |
| Quem publica | ninguém | cada proposta de mudança | a pessoa |

Prévia ligada ao banco real é o erro mais caro desta tabela: um teste apaga cliente. Confira o endereço do banco de cada
uma, pelo nome do servidor, sem mostrar a senha.

**Variável que falta derruba o início**
```ts
import { z } from "zod";
const r = z.object({
  DATABASE_URL: z.url(),
  SEGREDO_SESSAO: z.string().min(32),
  PORT: z.coerce.number().int().default(3000),
}).safeParse(process.env);
if (!r.success) {
  console.error("Configuração inválida:", r.error.issues.map((i) => i.path.join(".")).join(", ")); // só nomes
  process.exit(1);
}
export const env = r.data;
```
Este arquivo costuma ser do código do app: se estiver fora das suas áreas, vai em `pendente`. No Vite e no Next,
variável com prefixo público entra no código do navegador na hora de compilar: mudar no painel sem compilar de novo não
faz efeito.

**Rota de saúde.** Duas perguntas diferentes: `/vivo` responde 200 se o processo atende; `/saude` consulta o banco com
tempo limite de 2 s e responde 503 se falhar. A plataforma usa `/saude` para liberar a versão nova e `/vivo` para
decidir se reinicia. Trocadas, uma queda do banco faz todas as cópias do app reiniciarem sem parar.

**Ordem de uma publicação com mudança no banco**
1. Cópia do banco, se a mudança apaga ou reescreve.
2. Migração que só acrescenta, uma vez, num passo próprio. Falhou, para aqui.
3. App novo ao lado do velho. `/saude` respondeu: o tráfego passa.
4. Caminho principal no endereço real, e dez minutos olhando erros e tempo de resposta.
5. O que apaga a forma antiga fica para outra publicação, dias depois.

**Volta**, num arquivo `docs/operacao/voltar.md`: sinal de que é hora de voltar, comando, tempo que leva, o que não
volta, até quando a versão anterior existe. Ensaie na prévia: publique A, publique B, volte para A, use o caminho
principal.

**Cópia de segurança**
1. Decida com a pessoa quanto dado pode sumir. "Um dia" é cópia diária; "minutos" é recuperação até um instante (PITR),
   que costuma ser paga.
2. Veja o que o plano dela tem de fato. Supabase grátis não tem cópia; a cópia do banco não leva os arquivos do Storage;
   Neon grátis volta 6 horas. Em mais de um provedor, apagar o projeto ou limpar o volume apaga as cópias.
3. Guarde outra fora daquela conta, cifrada: `pg_dump -Fc` agendado, para outro provedor. SQLite: `litestream`.
   Arquivos: `restic`.
4. Restaure num banco vazio, conte as linhas das tabelas principais e anote o tempo. Esse é o tempo real fora do ar.
5. Cópia com dado pessoal tem prazo para ser apagada, e a pessoa sabe qual.

**Domínio e HTTPS.** A plataforma cuida do certificado. Antes de mexer no DNS, anote os registros de hoje: apagar o `MX`
derruba o e-mail da empresa. Baixe o TTL para 300 um dia antes da troca. Não ligue `preload` do HSTS: sair da lista leva
meses. Certificado próprio: renovação automática e testada, porque a validade está encurtando (64 dias em 2027, 45 em
2028).

**Saber que caiu, antes do cliente**

| Preciso saber | Use | Cuidado |
|---|---|---|
| está no ar? | alguém de fora chamando a página a cada minuto: serviço pronto, ou Uptime Kuma em outra máquina | na mesma máquina, cai junto |
| deu erro? | `@sentry/node` e o do navegador, com a versão publicada | a partir da 11, coleta dado de usuário por padrão: configure `dataCollection` e peça ok, porque os dados saem |
| o que aconteceu? | registro em JSON com `pino`: rota, status, tempo, código do pedido | sem senha, token nem corpo |
| vai custar caro? | alerta de gasto em 50% e 80% do combinado | o alerta chega com atraso e não corta |

Avise pelo sintoma que a pessoa sente (fora do ar, muitos erros, lento), não por uso de CPU. Aviso que toca toda semana
sem motivo é desligado.

## Armadilhas

| Por hábito | O que vale | Como se descobre |
|---|---|---|
| migração no comando que inicia o app | passo próprio, uma vez | publique uma que falha: o app velho segue? |
| `sleep 30` até o banco subir | tentar conectar, com limite | início lento |
| app ouvindo em `localhost` no contêiner | `0.0.0.0` e a porta de `PORT` | "no healthy upstream" |
| `npm install caddy`, `uptime-kuma` ou `npx postgres-mcp` | no npm esses nomes não são o programa certo; use imagem ou pacote oficial | `npm view` mostra outro dono |
| script `.sh` salvo no Windows | `.gitattributes` com `*.sh text eol=lf` | `\r: command not found` |
| tarefa agendada dentro do servidor web | agenda da plataforma | com duas cópias, roda duas vezes |
| domínio de teste liberado nos buscadores | `X-Robots-Tag: noindex` na prévia | procure o endereço dela |
| plano grátis para o cliente pagante | leia os termos e o que acontece ao passar | serviço pausado sem aviso |

## Como conferir
```bash
curl -fsS -o /dev/null -w "%{http_code} %{time_total}s\n" https://HOST/saude
curl -sI https://HOST/ | grep -iE "^(HTTP|cache-control|strict-transport|location)"
curl -sI http://HOST/ | head -3           # tem de mandar para https
```
- 200 não basta: página de erro bonita também responde 200. Procure um texto que só a versão nova tem.
- Aberto em janela anônima, no celular e fora da sua rede, o app funciona. Se só a pessoa pode olhar, vai em
  `nao_conferido`.
- Recusa: tire uma variável e suba. O processo sai com 1 e diz o nome.
- Restauração: contagens iguais nas tabelas principais, com o tempo medido.

Conferido em 25/12/2026.
