# Pedido de N1

Você programa o núcleo do Armes (C:/Users/breno/Projects/armes, branch main). Você é o **N1**. Leia, em C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/ondas/: `final-nucleo.md` (o pedido), `final-divisao.md` (a sua parte) e `base.md` (regras comuns; o contexto dela é antigo: hoje as ondas 0 a 6 e a T7.1 estão em commit e os cinco níveis funcionam). Os três relatos estão em docs/estudos/especialistas-2026-12/roteiros/segunda-conta/rodada-3/. Temporários em C:/Users/breno/AppData/Local/Temp/claude/s/993450019931/scratchpad/N1/.

Já há mudanças minhas sem commit em src/conversa/{conversa,cartoes}.ts e src/projects/conversa-projeto.ts (segurança: `segredos.ts`, comando inteiro no cartão, diff sem conteúdo de segredo). Comece lendo e escrevendo os testes que falham, em arquivos novos (test/niveis-revisao-final.test.ts ou parecido); só edite arquivo de src/ depois que eu avisar que esse commit saiu, em poucos minutos.

Comece pelos dois graves da revisão do núcleo e pelo grave da tela. Quem trabalha ao mesmo tempo: o N2 (o id chega por mensagem), a tela (id ad403f0ef0020c15b) e um agente que termina a captura de tela em src/conversa/ferramentas/{tela,descricoes}.ts, src/conversa/ferramentas.ts e desktop/. A máquina está carregada: rode testes por arquivo, com VAGAS=3.
