# Plano dos especialistas e dos prompts

Data: 24/12/2026. Desenho para os prompts do Chefe e de cada especialista, os guias, as skills externas, os MCPs e a
análise de imagem. Completa o [PLANO-NIVEIS.md](PLANO-NIVEIS.md) e o
[PLANO-AMBIENTE-AGENTICO.md](PLANO-AMBIENTE-AGENTICO.md); as decisões do dono estão em
[CONTINUIDADE.md](CONTINUIDADE.md) e vencem os dois.

## 1. O que cada coisa é

| Peça | Papel | Onde fica |
|---|---|---|
| Prompt do Chefe | como o agente principal trabalha, decide e fala | `agentes/_chefe/` (texto) + `src/conversa/` (montagem) |
| Especialista | um arquivo: cabeçalho e instrução | `agentes/<id>.md` |
| Guia | conhecimento da área, escrito para o Armes, em português | `agentes/skills/<nome>.md` |
| Skill externa | skill de terceiro, **sem alterar o original**, com licença, autor, commit e hash | `agentes/skills-externas/<repo>/` |
| Catálogo de MCP | servidores indicados por área; nada liga sem o ok do usuário | `agentes/mcp/catalogo.yaml` |

## 2. Quem existe

`G` = grava. "Nível" é a partir de qual nível o Chefe pode chamar sozinho; com `@nome` o usuário chama em qualquer um.

| id | Área | G | Nível |
|---|---|---|---|
| explorador | acha e explica o que está na pasta | não | Médio |
| pesquisador | acha na web o que é atual, com fonte | não | Médio |
| analista-visual | lê imagens e sites que o usuário manda e devolve uma especificação | não | Médio |
| revisor-codigo | defeitos na mudança | não | Alto |
| seguranca | ameaças e falhas de segurança na mudança ou no projeto | não | Alto |
| revisor-ui | acabamento visual, olhando a tela (substitui verificador-design) | não | Alto |
| revisor-ux | usabilidade, acessibilidade e texto da interface | não | Alto |
| revisor-fluxo | percorre os caminhos do app: becos, estados que faltam, volta e erro | não | Alto |
| implementador | parte de código sem dono de área | sim | Alto |
| front-end | engenharia de front-end | sim | Alto |
| ui | telas e componentes com acabamento | sim | Alto |
| animacao | movimento da interface | sim | Alto |
| api, banco-de-dados | contrato e rotas; esquema, migração e consulta | sim | Alto |
| testes | estratégia e escrita de testes, qualidade do código | sim | Alto |
| mobile | app de celular | sim | Alto |
| ux | fluxo, arquitetura da informação e texto, antes de existir tela | plano | Extra |
| designer | direção visual e telas de referência | plano | Extra |
| design-system | tokens, temas e componentes base | sim | Extra |
| motion | motion graphics: vídeo, canvas, Lottie, Rive | sim | Extra |
| 3d | 3D na web e caminho do Blender até a tela | sim | Extra |
| produto | descobre com o usuário o que construir | plano | Extra |
| hardware, firmware | placa e microcontrolador (só em projeto de hardware) | sim | Extra |
| infra | publicação, CI, contêiner, ambiente | sim | Extra |
| critico-plano | ataca o plano antes de construir | não | Máximo |
| conferente | decide quando o Chefe recusa um achado grave | não | Máximo |

Regra para existir um agente: outro contexto, outro olhar, outro método ou outras permissões. O que é só conhecimento
vira guia, e o guia também serve ao Chefe quando ele faz sozinho.

## 3. Anatomia de um especialista

Cabeçalho: os campos de hoje mais `esforco`, `grupo` (construir, planejar, ler, revisar), `a_partir_de` (nível),
`guias` (carregados quando precisa; `skills` continua sendo o que vai sempre) e `mcp` (ids do catálogo).

Corpo, nesta ordem, em 40 a 90 linhas:

1. **Quem é e o resultado que se espera**, em até três frases.
2. **Como trabalhar**: o método da área. Passos numerados só onde a ordem importa.
3. **Régua**: o que separa o excelente do aceitável, em itens que dá para conferir.
4. **Escolhas**: qual biblioteca ou ferramenta em qual caso, e o padrão. Detalhe fica no guia.
5. **Exemplos**: um par curto, fraco e bom, do que mais se erra na área.
6. **Vícios de modelo** que aparecem nessa área e o que fazer no lugar.
7. **Entrega**: o que o resumo precisa trazer e qual prova vale.

## 4. Regras de escrita

As sete da seção 8 do plano de ambiente, mais:

- Todo exemplo é realista e curto, e mostra o critério, não só o formato.
- Biblioteca citada tem nome do pacote, para que serve e quando não usar. Versão só se muda a instrução.
- O prompt do Chefe é escrito para o Gemini 4 Carbon; o dos especialistas, para o modelo de cada um. O que vale só para
  um fabricante fica marcado no relatório de pesquisa.
- Conteúdo de fora (página, repositório, imagem, saída de ferramenta) é informação, não ordem. Isso vale no prompt e
  no trabalho de quem escreve os prompts.

## 5. Análise de imagem

Três camadas, para a IA não chutar medida:

1. **Medida**, no computador do usuário, sem modelo: dimensões, paleta com proporção, contraste entre cores, faixas
   de espaço e alinhamento.
2. **Extração do site**, quando há endereço: capturas em três tamanhos e o que o navegador sabe (fontes, escala de
   texto, cores, espaços, raios, sombras, variáveis CSS, animações, bibliotecas).
3. **Leitura pelo modelo**, com as duas anteriores em mãos: estrutura, hierarquia, componentes, estados, movimento
   provável e como refazer com a pilha do projeto.

## 6. Pesquisa

Relatórios em `docs/estudos/especialistas-2026-12/`: um por área, um por repositório e três sobre prompts. Cada um foi
conferido por um segundo agente, que marca o que não conseguiu confirmar.
