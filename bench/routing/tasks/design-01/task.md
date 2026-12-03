O formulário de contato do index.html (com o styles.css) está horrível de acessibilidade: leitor de tela não entende os campos, o texto cinza claro mal dá pra ler e no celular fica uma bagunça. Arruma.

Critérios de aceitação:
- página em pt-BR, com meta viewport
- todo campo com label associado
- botão de envio com texto visível e type="submit"
- texto e botão com contraste mínimo de 4.5:1 usando as variáveis --color-bg, --color-text, --color-primary e --color-on-primary no :root (nenhuma cor hex fora do :root, o resto usa var())
- abaixo de 600px os campos e o botão ocupam 100% da largura
