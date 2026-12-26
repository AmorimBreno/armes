/* Armes · GlobalChat: o chat do CHEFE DO PROJETO (cada projeto tem o seu; o nome do módulo ficou por compatibilidade).
   O chat global de verdade (fora dos projetos, consulta os chefes) é outro módulo: global-panel.js (ArmesGlobal).
   Sem núcleo (protótipo), a IA é mockada por palavras-chave.
   Requer: app/app-data.js. Usa se existirem: shared/icons.js (ArmesIcons), agents/agents-kit.js (ArmesAgents, blob do
   assistente), diagrams/diagram-embed.js (DiagramEmbed, mini prévia), app/chat-elements.js (ChatEls: abertura do projeto,
   cabeça das mensagens com o blob do chefe, linhas de ação, agentes das bancadas, arquivos do turno, permissão e caminho
   das perguntas). CSS: global-chat.css (+ chat-elements.css).
   mount(..., { noBlob }): sem o blob no cabeçalho (a tela de chat do projeto mostra o chefe nas mensagens).
   Eventos: emite 'open-tab' ({ projectId, id: 'b:'|'f:'|'tree'|... }) quando se clica num arquivo, bancada ou agentes no chat.

   GlobalChat.mount(el, { mode: 'docked'|'floating', getContext, onClose, trigger })
     -> { el, open, close, toggle, focus, isOpen, setProject, destroy }
   getContext: () => ({ projectId, benchId, selection: [ids ou {id,title}] })
   trigger: elemento (botão) que recebe o foco ao fechar; sem ele volta ao elemento que tinha o foco ao abrir.
   open() não rouba o foco (o hospedeiro abre ao restaurar a tela); quem abriu por gesto do usuário chama focus().
   Mensagens persistem em AppData.get(id).messages: { from:'ai'|'me', t, ctx?:[ids], ask?:{q,opts,picked,bench,pending?,menu?,runs?}, diagram?:{id,benchId,projectId} }.
   ask.pending: pergunta que uma bancada "Aguardando você" espera; responder retoma a bancada. A bancada pode guardar o molde em b.pending = { q, opts, work }
   (usado quando a pergunta ainda não está em nenhuma mensagem). ask.menu: menu de próximos passos (não é uma decisão do projeto): escolher executa o
   pedido de ask.runs[i] como se o usuário o tivesse digitado.
   A conversa (resposta em andamento, rascunho) vive FORA da tela, por projeto: trocar Chat ⇄ Whiteboard não perde a resposta;
   ao desmontar a última tela, a resposta pendente é concluída na hora (nenhum timer sobra).
   Eventos: escuta AppData 'board-selection' e 'current'; emite 'open-diagram' ({projectId,benchId,diagramId}) e 'decision'
   ({projectId,benchId}); AppData.addDiagram emite 'diagram'.
   Níveis (chat simples em núcleo com "niveis" em /api/versao): o seletor é o nivel-menu.js, o recibo da resposta é o recibo.js e o
   gasto do mês é o uso-mes.js. Em núcleo antigo, nada disso aparece e o seletor continua sendo o de modelo. */
(function (g) {
  "use strict";
  const AD = g.AppData;
  /* modo real (core-link.js): mensagens, perguntas e respostas vêm do núcleo pelo SSE; a IA de exemplo abaixo não roda */
  const LIVE = () => !!(AD && AD.live && AD.core);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduced = () => (g.ArmesMotion ? g.ArmesMotion.reduce() : matchMedia("(prefers-reduced-motion: reduce)").matches);
  const ico = (n, s) => (g.ArmesIcons ? g.ArmesIcons.svg(n, { size: s || 20 }) : "");
  const KIND = { architecture: "Arquitetura", flow: "Fluxo", graph: "Grafo de execução" };
  const clip = (t, n) => { t = String(t || "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t; };
  const NEXT = { opts: ["Desenhar a arquitetura", "Mapear o fluxo de uso", "Montar o plano de execução"], runs: ["arquitetura", "fluxo", "plano"] };
  const SUGGEST = ["Mostrar a arquitetura", "Resumir o andamento", "Mostrar o fluxo", "Qual a vibe do projeto?"];
  const SUGGEST_LIVE = ["Resumir o andamento", "Montar o plano de execução", "Explicar a estrutura do projeto", "O que falta fazer?"];
  /* sugestões iniciais por tipo de projeto */
  const SUGGEST_KIND = {
    web: ["Resumir o andamento", "Mostrar as telas e o fluxo de uso", "Montar o plano de execução", "O que falta fazer?"],
    mobile: ["Resumir o andamento", "Mostrar as telas do aplicativo", "Montar o plano de execução", "O que falta fazer?"],
    hardware: ["Resumir o andamento", "Mostrar o esquema elétrico", "Planejar o firmware", "Montar a lista de materiais"],
  };
  /* resposta da IA: markdown seguro (markdown.js); sem o módulo, texto simples */
  const mdOf = (t) => (g.ArmesMarkdown ? g.ArmesMarkdown.render(t, { headings: false }) : "<p>" + esc(t) + "</p>");
  const plural = (n, a, b) => n + " " + (n === 1 ? a : b);
  const CE = () => g.ChatEls || null;
  const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  const TRAIL_MAX = 80;   // turno antigo: desenha só as últimas linhas (o resumo conta todas)
  const STICK_PX = 48;   // a menos de 48 px do fim, a rolagem acompanha a resposta
  const SOBRE_PX = 72;   // quanto do cartão aberto continua à vista quando a rolagem para acima dele
  let seq = 0;

  /* ── perguntas pendentes das bancadas "Aguardando você" (a aba Decisões manda responder aqui) ──
     A pergunta vem da própria bancada (b.pending) ou já está numa mensagem do projeto (ask.pending); sem nenhuma das duas, uma pergunta genérica. */
  const openAsk = (p, bid) => p.messages.some((m) => m.ask && !m.ask.picked && (m.ask.bench || m.bench) === bid);
  function ensurePending(p) {
    if (LIVE()) return;   // no modo real a pergunta da bancada já é uma mensagem do núcleo (com id)
    p.benches.forEach((b) => {
      if (b.state !== "waiting" || openAsk(p, b.id)) return;
      const d = b.pending && b.pending.q ? b.pending : { q: "Como seguimos em " + b.name + "?", opts: ["Seguir o plano", "Ajustar o plano"] };
      p.messages.push({ from: "ai", t: b.name + " está esperando a sua resposta.", ask: { q: d.q, opts: d.opts.slice(), picked: null, bench: b.id, pending: true } });
    });
  }
  /* nova conversa: apaga o histórico, mas a pergunta real que uma bancada espera continua lá (não vira uma pergunta genérica) */
  function restart(p) {
    const keep = p.messages.filter((m) => m.ask && m.ask.pending && !m.ask.picked);
    p.messages.length = 0; keep.forEach((m) => p.messages.push(m));
    ensurePending(p); AD.account(p, { type: "reset" });
  }
  /* respondeu a pergunta pendente: a bancada volta a andar e o projeto deixa de aguardar */
  function resume(p, b) {
    b.state = "running";
    b.agents.forEach((a) => { if (a.state === "waiting") { a.state = "working"; a.task = (b.pending && b.pending.work) || "Retomando o trabalho"; } });
    if (p.status === "waiting" && !p.benches.some((x) => x.state === "waiting")) { p.status = "running"; AD.emit("projects", p); }
  }

  /* ── IA mockada ── */
  function mockAI(text, p, ctx, nSel) {
    const t = text.toLowerCase(), pre = nSel ? "Considerei " + plural(nSel, "item selecionado", "itens selecionados") + " no quadro. " : "";
    const bench = (p.benches.find((b) => b.id === ctx.benchId) || p.benches[0] || {});
    const dia = (kind, title, msg) => {
      const ex = AD.allDiagrams(p.id).find((d) => d.ai && d.kind === kind);
      return ex ? { text: pre + "Esse diagrama já está pronto, então abri o mesmo de novo em vez de criar outro.", diagram: { kind, title, reuse: ex } } : { text: pre + msg, diagram: { kind, title } };
    };
    if (/arquitetur|estrutura|camadas/.test(t)) return dia("architecture", "Arquitetura de " + p.name, "Montei a arquitetura do projeto. Ela já aparece como aba e como peça no whiteboard.");
    if (/fluxo|jornada|passo a passo/.test(t)) return dia("flow", "Fluxo de " + p.name, "Desenhei o fluxo principal. Dá para abrir e conferir cada passo.");
    if (/plano|grafo|execu[cç]/.test(t)) return dia("graph", "Plano de execução de " + p.name, "Organizei o plano como um grafo de execução, com o que depende de quê.");
    if (/vibe|estilo|paleta|visual|tom\b/.test(t)) return { text: pre + "Para seguir com o design, preciso de uma decisão sua.", ask: { q: "Qual a vibe de " + p.name + "?", opts: ["Calma", "Divertida", "Minimalista"], bench: bench.id } };
    if (/resum|andamento|status|falta|pendente|como est/.test(t)) {
      const parts = p.benches.map((b) => b.name + ": " + b.progress.done + " de " + b.progress.total + " passos").join("\n");
      const wait = p.benches.filter((b) => b.state === "waiting").map((b) => b.name);
      return { text: pre + "Andamento de " + p.name + ":\n" + parts + (wait.length ? "\n\nEstou esperando você em " + wait.join(" e ") + "." : "\n\nNão há nada esperando por você agora.") };
    }
    if (/\b(oi|ol[aá]|bom dia|boa tarde|boa noite)\b/.test(t)) return { text: "Oi! Posso resumir o andamento de " + p.name + ", mostrar a arquitetura ou o fluxo, ou tirar uma dúvida." };
    /* pedido livre: cita o que o projeto já diz (o resumo, ou o que o usuário acabou de escrever) e oferece os três caminhos */
    const cite = p.summary ? "Pelo resumo de " + p.name + " (“" + clip(p.summary, 140) + "”)" : "Sobre o que você escreveu (“" + clip(text, 100) + "”)";
    return { text: pre + cite + ", posso seguir de três jeitos. Escolha um, ou peça um resumo do andamento.", ask: { q: "Por onde começamos?", opts: NEXT.opts.slice(), runs: NEXT.runs.slice(), bench: bench.id, menu: true } };
  }

  /* ── níveis do chat simples: o que é só texto e HTML (exportado para os testes) ── */
  const ETAPA = { fazer: "Fazendo", entender: "Entendendo o pedido", planejar: "Planejando", criticar: "Revendo o plano", aprovar: "Esperando o seu ok no plano", desenhar: "Desenhando", construir: "Construindo", conferir: "Conferindo", corrigir: "Corrigindo", entregar: "Entregando" };
  const NO_MARCO = ["construir", "conferir", "corrigir", "entregar"];
  const QUAL = { turnos: "Limite de turnos", tempo: "Limite de tempo", correcoes: "Limite de correções", delegacoes: "Limite de especialistas", mes: "Limite do mês" };
  const usdTxt = (v) => (g.UsoMes ? g.UsoMes.usd(v) : "US$ " + (+v || 0).toFixed(2).replace(".", ","));
  /* Máximo, do ok do plano até a entrega: "etapa 1 de 2: Reservar (1 de 3 partes prontas)". O número e as partes prontas vêm no andamento do trabalho; os nomes, do plano */
  function marcoTxt(t, plano) {
    const a = t.andamento, ms = (plano && plano.marcos) || [], i = a ? ms.findIndex((m) => m.n === a.marco) : -1;
    if (i < 0 || !NO_MARCO.includes(t.etapa)) return "";
    const ps = (plano.partes || []).filter((x) => x.marco === a.marco), ok = ps.filter((x) => (a.prontas || []).includes(x.id)).length;
    return (ms.length > 1 ? "etapa " + (i + 1) + " de " + ms.length + ": " : "") + clip(ms[i].titulo || "", 60) + (ps.length ? " (" + ok + " de " + plural(ps.length, "parte pronta", "partes prontas") + ")" : "");
  }
  /* "Médio · Conferindo · Chefe e 2 especialistas · US$ 0,03"; com plano aprovado, "Máximo · Construindo, etapa 1 de 2: …" */
  const trabalhoTxt = (t, n, niveis, plano) => [g.NivelMenu ? g.NivelMenu.nome(t.nivel, niveis) : "", [ETAPA[t.etapa] || "Trabalhando", marcoTxt(t, plano)].filter(Boolean).join(", "), n ? "Chefe e " + plural(n, "especialista", "especialistas") : "só o Chefe", usdTxt(t.custoUsd)].filter(Boolean).join(" · ");
  /* mensagem à espera: o que se escreve antes de o plano abrir vira mudança nele */
  const filaTxt = (pos, t) => "Na fila (" + pos + "ª). " + (t && t.estado === "rodando" && ["entender", "planejar", "criticar"].includes(t.etapa) ? "Se abrir um plano, entra nele." : "Roda quando o chefe terminar.");
  /* planos do Máximo na conversa: o trabalho é o mesmo quando os dois dizem qual é e bate */
  const mesmoTrabalho = (a, b) => !a || !b || a === b;
  /* há um plano mais novo do mesmo trabalho. O aprovado e o parado são a resposta final, e não um plano trocado */
  function planoTrocado(m, msgs) {
    const a = m.ask; if (!a || !a.plano || a.plano.aprovacao || a.picked === "Aprovar" || a.picked === "Parar") return false;
    return (msgs || []).some((x) => x !== m && x.ask && x.ask.plano && (+x.ask.plano.versao || 0) > (+a.plano.versao || 0) && mesmoTrabalho(x.trabalho, m.trabalho));
  }
  /* o número que a pessoa conta: o 1º, o 2º... plano (ou contrato) deste trabalho na conversa. O do núcleo pula, porque ele conta também os que o crítico devolveu; o mesmo plano mostrado de novo não é outro */
  function versaoNaTela(m, msgs, de) { const vistas = new Set(); for (const x of msgs || []) { const c = de(x); if (c && mesmoTrabalho(x.trabalho, m.trabalho)) vistas.add(+c.versao || 1); if (x === m) return vistas.size; } return 1; }
  const planoDe = (x) => x.ask && x.ask.plano, contratoDe = (x) => x.contrato;
  /* o pedido de mudança escrito na caixa do chat já está na mensagem logo abaixo: o cartão não o repete */
  const recadoDoPlano = (m, msgs) => ((msgs || []).some((x) => x.entendida === "plano" && String(x.t || "").trim() === String(m.ask.texto || "").trim()) ? "" : m.ask.texto);
  const planoHtml = (m, p, restanteUsd) => g.PlanoCard.html(m.ask.plano, { respondido: m.ask.picked, restanteUsd, substituido: planoTrocado(m, p.messages), especialistas: p.especialistas, texto: recadoDoPlano(m, p.messages), acoes: m.ask.opts, versao: versaoNaTela(m, p.messages, planoDe) });
  /* o plano do trabalho em curso: o que vem com ele ou o do último cartão */
  function planoDoTrabalho(t, msgs) {
    if (t.plano) return t.plano;
    for (let i = (msgs || []).length - 1; i >= 0; i--) { const m = msgs[i]; if (m.ask && m.ask.plano && mesmoTrabalho(m.trabalho, t.id)) return m.ask.plano; }
    return null;
  }
  /* muitos itens iguais: o último cartão do trabalho em curso acompanha os itens, quando eles vêm com o trabalho. null = só os números do cartão */
  function itensAoVivo(m, t, msgs) {
    const u = t && t.id === m.trabalho && t.ultracode; if (!u || !Array.isArray(u.itens)) return null;
    if ((msgs || []).slice((msgs || []).indexOf(m) + 1).some((x) => x.ask && x.ask.ultracode && x.trabalho === m.trabalho)) return null;
    return u;
  }
  function ultracodeHtml(m, t, msgs) {
    const a = m.ask, u = itensAoVivo(m, t, msgs), n = (e) => u.itens.filter((i) => i.estado === e).length;
    let c = a.ultracode;
    if (u) {   // a estimativa do cartão era para o que faltava nele: encolhe junto
      const falta = (x) => Math.max(0, x.total - x.feitos - x.falharam), agora = Object.assign({}, c, { feitos: n("feito"), falharam: n("falhou") });
      c = Object.assign(agora, { projecaoUsd: falta(c) ? c.projecaoUsd * falta(agora) / falta(c) : 0 });
    }
    return g.UltracodeCard.html(c, u || undefined, { respondido: a.picked, acoes: a.opts });
  }
  /* com níveis, toda frase entre uma ação e outra chega escrita ao vivo: só é a resposta quando a etapa é a de responder */
  const escrevendo = (etapa) => (!etapa || etapa === "fazer" || etapa === "entregar" ? "Escrevendo a resposta" : "Trabalhando no pedido");
  /* resposta ao vivo ainda sem texto: quem diz o que acontece é a linha de baixo, e não um cabeçalho com um vão */
  const vazia = (m) => !!m.streaming && !m.bench && !String(m.t || "").trim();
  /* as linhas são só acrescentadas; quando uma já desenhada sai da lista (a nota que chegou também como mensagem), o trecho é refeito:
     sem isso ela ficaria na tela, e a próxima ação seria pulada */
  const saiuLinha = (v, itens) => { const a = v.n ? v.ult : null, b = itens[v.n - 1]; return !!a && a !== b && !(b && a.ts === b.ts && a.kind === b.kind && a.text === b.text && a.name === b.name); };
  /* cartão que o app fechou sozinho (Parar, app fechado ou prazo vencido): não foi escolha sua, e a tela não diz que foi. Na permissão o
     núcleo grava o "não" e põe o porquê no fim do texto */
  function semEscolha(m) {
    const a = m.ask || {}, nota = a.kind === "permission" && a.picked && (/_\((parado|sem resposta a tempo)[^()]*\)_\s*$/.exec(m.t || "") || [])[1];
    return nota === "sem resposta a tempo" ? "Sem resposta a tempo: valeu o Não." : a.picked === "parado" || nota ? "Pergunta encerrada sem resposta." : "";
  }
  /* a última resposta sua que fez o trabalho andar de novo: o tempo em que o cartão esperou você não é tempo de trabalho. Permissão e
     ferramenta de fora são perguntas no meio dele, e não recomeçam a conta */
  const respostaEm = (msgs) => Math.max(0, ...(msgs || []).map((m) => (m.ask && m.ask.kind !== "permission" && m.ask.kind !== "mcp" && +m.ask.respondidaEm) || 0));
  /* os botões do recibo, sem o que faz a mesma coisa que o Mudar do cartão do contrato deste trabalho */
  const acoesDoRecibo = (m, msgs) => (g.ContratoCard && (m.contrato || (m.trabalho && (msgs || []).some((x) => x.contrato && x.trabalho === m.trabalho))) ? (m.acoes || []).filter((a) => a && a.acao !== "mudar-contrato") : m.acoes);
  /* o que a resposta ao plano leva ao núcleo: { extra } ou { falta: frase } */
  function respostaDoPlano(op, marcados, recado) {
    if (op === "Pedir mudança") return recado ? { extra: { texto: recado } } : { falta: "Escreva no recado o que você quer mudar no plano." };
    return { extra: op === "Aprovar" ? Object.assign({ marcados }, recado ? { texto: recado } : {}) : null };
  }
  /* cartão "limite": o que acabou, quanto foi usado e, com um nível acima pronto, o que muda nele. Quando cada escolha se explica, a
     frase logo acima do cartão já disse o que acabou, e a conta a contradiz: parar na mesma falha dá "1 de 2" */
  function limiteHtml(l, niveis, explica) {
    if (!l || explica) return "";
    const n = l.subirPara && (niveis || []).find((x) => x.id === l.subirPara);
    return '<div class="gask__meta">' + ico("clock", 13) + "<span>" + (QUAL[l.qual] || "Limite do trabalho") + (l.uso ? ": <strong>" + esc(l.uso) + "</strong>" : "") + "</span></div>" +
      (n ? '<p class="gask__dettxt"><strong>Nível ' + esc(n.nome) + ".</strong> Quem faz: " + esc(n.quemFaz) + ". Quem confere: " + esc(n.quemConfere) + ".</p>" : "");
  }
  /* @especialista: o termo que o cursor está escrevendo ({ ini, q }), quem combina com ele e a lista */
  function termoArroba(t, pos) { const m = /(?:^|[\s(])@([\p{L}\d-]*)$/u.exec(String(t || "").slice(0, pos)); return m ? { ini: pos - m[1].length - 1, q: m[1] } : null; }
  const semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  function acharEspecialistas(lista, q) {
    const k = semAcento(q), nota = (e) => { const a = semAcento(e.id), b = semAcento(e.nome); return a.startsWith(k) || b.startsWith(k) ? 0 : a.includes(k) || b.includes(k) ? 1 : 2; };
    return (Array.isArray(lista) ? lista : []).map((e) => [nota(e), e]).filter((x) => x[0] < 2).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }
  const arrobaHtml = (l, at, id) => l.map((e, i) => '<li role="option" id="' + id + "-" + i + '" data-esp="' + esc(e.id) + '" aria-selected="' + (i === at) + '"' + (i === at ? ' class="is-at"' : "") + (e.disponivel === false ? ' aria-disabled="true"' : "") + "><b>" + esc(e.nome || e.id) + " <span>@" + esc(e.id) + "</span></b><span>" + esc(e.disponivel === false ? "Não dá para chamar agora. " + (e.motivo || "") : e.quandoUsar || "") + "</span></li>").join("");
  /* quando algo fica em aberto, a resposta termina com o recibo em texto (textoDoRecibo, em src/conversa/recibo.ts): do título em
     negrito, sozinho no começo de um parágrafo, até a linha "Nível … · US$ …". Com o cartão do recibo logo abaixo, esse fim sai */
  const TITULO_RECIBO = /(?:^|\n\n)\*\*(?:Parado|Não concluído|Pronto, com partes sem conferir|Pronto)\.\*\*(?=\s|$)/g;
  function semTextoDoRecibo(t, recibo) {
    t = String(t || ""); if (!recibo) return t;
    let ini = -1; for (const m of t.matchAll(TITULO_RECIBO)) ini = m.index;
    const fim = t.trimEnd().split("\n\n").pop();
    return ini >= 0 && /^Nível \S.* · US\$ [\d.,]+(?: \(simulado\))?$/.test(fim) ? semParada(t.slice(0, ini).trimEnd(), recibo) : t;
  }
  /* "_Parei antes do fim: limite do mês._" sai quando o motivo já está logo abaixo do recibo */
  const semParada = (t, r) => (r.motivo && r.estado !== "concluido" ? t.replace(/(?:^|\n\n)_Parei antes do fim: [^\n]*_$/, "") : t);
  /* pedido para rodar os comandos da conferência: a pergunta (ask.q) traz todos numa linha só ("… · …"), e a mensagem os traz em lista,
     com o que cada um roda. Só separa se a lista for a mesma da pergunta: na dúvida, mostra a pergunta inteira, sem esconder nada */
  function pedidoDeComandos(q, t) {
    const itens = (b, re) => { const l = String(b || "").split("\n").map((x) => re.exec(x)); return l.every(Boolean) ? l : []; };
    const blocos = String(t || "").split("\n\n"), cmds = blocos.map((b) => itens(b, /^- `(.*)`$/)).find((l) => l.length);
    const junto = cmds && " " + cmds.map((c) => c[1]).join(" · "); q = String(q || "");
    if (!junto || !q.endsWith(junto)) return null;
    /* a parte do package.json vai até o motivo, entre parênteses, no fim. Um script com quebra de linha não separa item por item:
       aí ela aparece inteira, porque é por ela que a pessoa decide */
    const cab = "\n\nNo package.json:\n", s = String(t || ""), ini = s.indexOf(cab), fim = s.lastIndexOf("\n\n(");
    const corpo = ini < 0 ? "" : s.slice(ini + cab.length, fim > ini ? fim : undefined), linhas = corpo ? itens(corpo, /^- (.+?): `(.*)`$/) : [];
    return { pergunta: q.slice(0, -junto.length), comandos: cmds.map((c) => c[1]), scripts: linhas.map((l) => [l[1], l[2]]), bruto: linhas.length ? "" : corpo };
  }
  const comandosHtml = (c) => '<div class="gperm__cmds">' + c.comandos.map((x) => "<pre>" + esc(x) + "</pre>").join("") + "</div>" +
    (c.scripts.length || c.bruto ? '<div class="gperm__sc"><span>O que cada um roda, no package.json:</span>' +
      (c.bruto ? "<pre>" + esc(c.bruto) + "</pre>" : "<dl>" + c.scripts.map((s) => "<div><dt>" + esc(s[0]) + "</dt><dd><code>" + esc(s[1]) + "</code></dd></div>").join("") + "</dl>") + "</div>" : "");
  /* permissão: o app tem dois jeitos de dizer as mesmas respostas; na tela elas têm um nome só e uma ordem só, com a que vale menos
     tempo na frente. data-perm leva de volta o que o app mandou */
  const PERM = { "Permitir": ["Permitir desta vez", 0], "Só desta vez": ["Permitir desta vez", 0], "Sempre neste projeto": ["Permitir sempre neste projeto", 1], "Negar": ["Não", 3], "Não": ["Não", 3] };
  const nomePerm = (x) => (Object.hasOwn(PERM, x) ? PERM[x][0] : x);
  function respostasHtml(opts) {
    const l = (Array.isArray(opts) ? opts : []).filter((x) => typeof x === "string" && x.trim()), peso = (x) => (Object.hasOwn(PERM, x) ? PERM[x][1] : 2);
    return '<div class="ce-acts" role="group" aria-label="Resposta">' + (l.length ? l : ["Permitir", "Negar"]).sort((a, b) => peso(a) - peso(b)).map((x, i) => '<button class="ce-btn' + (i ? "" : " ce-btn--pri") + '" type="button" data-perm="' + esc(x) + '">' + esc(nomePerm(x)) + "</button>").join("") + "</div>";
  }
  /* o que acontece com o Não e, quando o app diz, o prazo. acao: "comando", "conferir", "gravar", "ler" ou "" */
  const NAO = { comando: "o comando não roda, e o Chefe segue sem ele", conferir: "nada roda, e o trabalho fica sem essa conferência", gravar: "o arquivo não é gravado, e o Chefe segue sem ele", ler: "o arquivo não é lido, e o Chefe segue sem ele" };
  function naoTxt(acao, ask) {
    const e = (ask && ask.explica) || {}, min = ask && +ask.prazoMin;
    return (e["Não"] || e["Negar"] || "Se você disser Não, " + (NAO[acao] || "isso não é feito, e o Chefe segue sem ele") + ".") + (min > 0 ? " Sem resposta em " + plural(Math.round(min), "minuto", "minutos") + ", vale o Não." : "");
  }
  /* o motivo sem repetir o comando que já está logo acima: "instala ou baixa pacotes: npm install" → "Instala ou baixa pacotes." */
  function motivoTxt(porque, alvo) {
    let s = String(porque || "").trim(); const a = String(alvo || "").trim();
    if (a && s.endsWith(a)) s = s.slice(0, -a.length).replace(/[\s:]+$/, "");
    return s ? s[0].toUpperCase() + s.slice(1).replace(/\.?$/, ".") : "";
  }
  /* "Permitir bash: npm install?" → a ferramenta e o alvo. Já respondido, o cartão diz a ação em palavras: "Rodar o comando npm install" */
  function alvoDaPermissao(q) { const m = /^Permitir\s+([\w-]+)(?:\s+em\s+([\s\S]+?)|:\s*([\s\S]+?))?\?$/.exec(q || "") || []; return { tool: m[1] || "", alvo: m[2] || m[3] || "" }; }
  function pedidoTxt(q) {
    const { tool, alvo } = alvoDaPermissao(q), acao = tool === "bash" ? "Rodar o comando " : /write|edit/.test(tool) ? "Gravar o arquivo " : tool === "read_file" ? "Ler o arquivo " : "";
    return acao && alvo ? acao + alvo : q || "";
  }
  /* a resposta que um cartão recebeu. A escrita no chat fica na mensagem logo abaixo; a que venceu o prazo não foi escolha sua */
  const NO_CHAT = "resposta no chat";
  function escolhaHtml(a) {
    const p = a.kind === "permission" ? nomePerm(a.picked) : a.picked, tx = String(a.texto || "");
    if (a.picked === NO_CHAT) return "Respondida no chat.";
    if (/^sem resposta a tempo/i.test(tx)) return "Sem resposta a tempo: valeu <strong>" + esc(p) + "</strong>.";
    return "Você escolheu: <strong>" + esc(p) + "</strong>" + (tx ? '<span class="gask__said">“' + esc(tx) + "”</span>" : "");
  }
  /* botões que agem na hora. Com explica (rótulo → frase), cada escolha leva embaixo uma linha do que ela faz */
  function botoesHtml(opts, rec, attr, id, explica) {
    if (!opts.length) return '<span class="gask__hint">Responda no chat para continuar.</span>';
    const diz = (x) => (explica && Object.hasOwn(explica, x) && explica[x]) || "", com = opts.some(diz);
    return '<div class="gask__opts' + (com ? " gask__opts--diz" : "") + '" role="group" aria-labelledby="' + id + '">' + opts.map((x, i) => {
      const b = '<button type="button" ' + attr + '="' + esc(x) + '"' + (rec != null && x === rec ? ' class="is-pri"' : "") + (diz(x) ? ' aria-describedby="' + id + "-e" + i + '"' : "") + ">" + esc(x) + "</button>";
      return com ? '<div class="gask__esc">' + b + (diz(x) ? '<span id="' + id + "-e" + i + '">' + esc(diz(x)) + "</span>" : "") + "</div>" : b;
    }).join("") + "</div>";
  }

  /* ── a ordem da conversa: só dados ── */
  const mts = (m) => m.ts || m._lts || (m._lts = Date.now());
  const mkey = (m, i) => m.id || "i" + i;
  /* queued vem do núcleo (e sai quando a mensagem começa a rodar); queuedPos é a resposta do POST, só vale até o eco do SSE */
  const naFila = (m) => !!(m.queued || (m.queuedPos && m.local));
  /* cartão já respondido: fica depois do que o Chefe disse antes da resposta ("preciso de uma decisão" → cartão → o que veio dela).
     E o envio automático "Resposta à pergunta “…”: X" não aparece, porque o cartão já mostra a escolha */
  const FALA = { question: Infinity, plano: 1, ultracode: 1, mcp: 1 };   // conversa antiga, sem a hora da resposta: quantas falas depois do cartão ainda são de antes dela
  function ordemRespondidas(msgs) {
    const movidas = new Set(), ocultas = new Set(), depois = new Map();
    const passa = (x) => !(x.from === "me" || x.ask || x.contrato || x.recibo || x.system || x.streaming);
    msgs.forEach((m, i) => {
      const a = m.ask;
      if (!a || !a.picked || m.bench || a.bench) return;
      /* pergunta de especialista (ce-<id>, conversa.ts): sem a hora, o que vem depois dela nasceu da resposta */
      const quando = +a.respondidaEm || (a.plano && a.plano.aprovacao && +a.plano.aprovacao.em) || 0, especialista = !!a.quem || /^ce-/.test(String(a.ref || m.id || ""));
      const max = quando ? Infinity : especialista ? 0 : FALA[a.kind] || 0;
      let j = i;
      while (j + 1 < msgs.length && j - i < max && passa(msgs[j + 1]) && (!quando || mts(msgs[j + 1]) <= quando)) j++;
      if (j > i) { movidas.add(m); if (!depois.has(j)) depois.set(j, []); depois.get(j).push(m); }
      if (a.kind !== "question") return;
      const q = String(a.q || "").trim(), resp = q && msgs.slice(j + 1).find((x) => x.from === "me");
      if (resp && !resp.failed && !naFila(resp) && String(resp.t || "").indexOf("Resposta à pergunta “" + q + "”") === 0) ocultas.add(resp);
    });
    return { movidas, ocultas, depois };
  }
  /* atividade entre as mensagens, agrupada pelo horário: cada grupo fica depois da última mensagem anterior a ele */
  const ABRE = { perguntar: 1, propor_plano: 1, lista_de_itens: 1, pedir_mcp: 1 };   // a ação que abre um cartão é a primeira a terminar depois dele, e é do que veio antes
  function gruposDe(ev, msgs) {
    const out = new Map(), lastOf = new Map();
    let mi = 0, key = "^", antes = "^", cartao = false;
    /* a frase que o Chefe disse ao parar e perguntar sai duas vezes do núcleo, como nota e como mensagem: fica a mensagem */
    const virouMensagem = (e) => { const tx = String(e.text || "").trim(); if (!tx || e.bench || e.quem) return false; for (const m of msgs) { if (mts(m) < e.ts) continue; if (m.from === "me") return false; if (!m.ask && !m.quem && !m.bench && !m.streaming && String(m.t || "").trim() === tx) return true; } return false; };
    (ev || []).forEach((e) => {
      /* aviso do sistema ("Parado.") não abre grupo: a ação que termina logo depois dele é do turno que parou e fica antes do aviso */
      while (mi < msgs.length && mts(msgs[mi]) <= e.ts) { const m = msgs[mi]; if (!m.system) { antes = key; key = mkey(m, mi); cartao = !!m.ask && !m.bench; } mi++; }
      const k = cartao && e.kind === "tool" && !e.bench && ABRE[e.name] ? antes : key; cartao = false;
      let gp = out.get(k);
      if (!gp) out.set(k, (gp = { key: k, tools: [], items: [], benches: new Map(), btime: new Map(), files: new Map(), t0: e.ts, t1: e.ts }));
      gp.t1 = e.ts;
      if (e.kind === "say") { if (!virouMensagem(e)) gp.items.push(e); }
      else if (e.kind === "tool") {
        gp.tools.push(e); gp.items.push(e);
        if (e.status === "ok" && e.path && (e.name === "write_file" || e.name === "edit_file") && !gp.files.has(e.path)) gp.files.set(e.path, e.name === "write_file");
      } else {
        gp.benches.set(e.bench.id, e.bench); lastOf.set(e.bench.id, k);
        const bt = gp.btime.get(e.bench.id); if (bt) bt[1] = e.ts; else gp.btime.set(e.bench.id, [e.ts, e.ts]);
      }
    });
    /* o cartão de uma bancada fica só no último grupo em que ela aparece (ela seguiu trabalhando depois da resposta) */
    out.forEach((gp) => gp.benches.forEach((b, bid) => { if (lastOf.get(bid) !== gp.key) gp.benches.delete(bid); }));
    return out;
  }
  const simplificados = new Set();   // trabalhos que o usuário mandou terminar mais simples (vale até o evento `trabalho` dizer)

  /* ── conversa por projeto (fora da tela) ──
     busy: respondendo · typing: texto do "pensando" · live: texto que está sendo escrito · job: conclui a resposta na hora */
  const convos = {};
  const convoOf = (pid) => convos[pid] || (convos[pid] = { pid, busy: false, typing: null, live: null, job: null, timers: [], views: [], draft: "" });
  const notify = (c, kind) => c.views.slice().forEach((v) => v(kind));
  function wait(c, fn, ms) { const id = setTimeout(() => { c.timers = c.timers.filter((x) => x !== id); fn(); }, ms); c.timers.push(id); }
  function flush(c) { c.timers.forEach(clearTimeout); c.timers = []; const j = c.job; c.job = null; if (j) j(); }

  function finish(c, p, r, bid) {
    const m = { from: "ai", t: r.text };
    let reuse = null;
    if (r.diagram) {
      reuse = r.diagram.reuse;
      if (reuse) m.diagram = { id: reuse.id, benchId: reuse.benchId, projectId: p.id };
      else { const dg = AD.addDiagram(p.id, bid, { title: r.diagram.title, kind: r.diagram.kind, ai: true }); if (dg) m.diagram = { id: dg.id, benchId: bid, projectId: p.id }; }
    }
    if (r.ask) m.ask = Object.assign({}, r.ask, { picked: null });
    AD.account(p, { type: "ai", chars: (r.text || "").length });
    p.messages.push(m); c.live = null; c.typing = null; c.busy = false; c.job = null;
    notify(c, "done");
    if (reuse && m.diagram) AD.emit("open-diagram", { projectId: p.id, benchId: m.diagram.benchId, diagramId: m.diagram.id });
  }
  /* "Pensando" -> texto aparecendo -> mensagem final. r = { text, diagram?, ask? } */
  function reply(c, p, r, bid) {
    c.busy = true; c.typing = "Pensando"; c.live = null; c.job = () => finish(c, p, r, bid);
    notify(c, "typing");
    wait(c, () => {
      c.typing = null; c.live = ""; notify(c, "live");
      const full = r.text, step = reduced() ? full.length : 3;
      (function tick() {
        c.live = full.slice(0, c.live.length + step);
        notify(c, "tick");
        if (c.live.length < full.length) wait(c, tick, 22); else finish(c, p, r, bid);
      })();
    }, reduced() ? 200 : 750);
  }

  function mount(host, o) {
    o = o || {};
    if (!AD) throw new Error("GlobalChat precisa de AppData");
    const floating = o.mode === "floating", uid = ++seq;
    const root = document.createElement("section");
    root.className = "gchat " + (floating ? "gchat--floating is-boot" : "gchat--docked") + (o.noHead ? " gchat--nohead" : "");
    root.setAttribute("aria-label", "Chat com o chefe do projeto");
    root.innerHTML =
      '<div class="gc-head"><span class="gc-blob" data-blob></span>' +
      '<div class="gc-title"><strong data-name></strong><span data-gc-role>Chefe do projeto</span></div>' +
      '<button class="gc-stop" type="button" data-stop hidden aria-label="Parar o que está rodando neste projeto" title="Parar o chat e as bancadas deste projeto">' + ico("stop", 16) + "<span>Parar</span></button>" +
      '<button class="gc-ib" type="button" data-new aria-label="Nova conversa" title="Nova conversa" aria-expanded="false" aria-controls="gcn-' + uid + '"' + (LIVE() ? " hidden" : "") + ">" + ico("plus") + "</button>" +
      (floating ? '<button class="gc-ib" type="button" data-close aria-label="Fechar o chat do chefe do projeto" title="Fechar (Esc)">' + ico("close") + "</button>" : "") + "</div>" +
      '<div class="gc-confirm" id="gcn-' + uid + '" data-confirm hidden role="group" aria-label="Confirmar nova conversa"><span>Começar uma nova conversa? A conversa atual será apagada.</span><div class="gc-confirm__acts"><button type="button" class="is-primary" data-new-yes>Apagar e começar</button><button type="button" data-new-no>Cancelar</button></div></div>' +
      '<div class="gc-log" role="log" aria-live="polite" aria-label="Mensagens" tabindex="0" data-log></div>' +
      '<div class="gc-note" data-note role="status" hidden></div>' +
      '<div class="gc-sugg" data-sugg role="group" aria-label="Sugestões"></div>' +
      '<div class="gc-foot"><form class="gc-comp" data-form><div class="gc-ctx" data-ctx></div>' +
      '<div class="gc-atts" data-atts role="list" aria-label="Imagens coladas"></div>' +
      '<ul class="gc-arr" id="gca-' + uid + '" role="listbox" aria-label="Especialistas" data-arr hidden></ul>' +
      '<textarea rows="1" data-input placeholder="Escreva para o chefe do projeto" aria-label="Mensagem para o chefe do projeto"></textarea>' +
      '<div class="gc-row">' + (LIVE() ? '<span class="gc-tierw"><button class="gc-tier" type="button" data-tier aria-haspopup="menu" aria-expanded="false" aria-controls="gct-' + uid + '"></button>' +
      '<div class="gc-tiermenu" id="gct-' + uid + '" role="menu" aria-label="Nível do modelo do chefe" data-tiermenu hidden></div></span><span class="gc-modelw" data-modelw hidden></span>' : '<span class="gc-hint">Enter envia, Shift+Enter quebra linha</span>') +
      (o.noHead ? '<button class="gc-stop gc-stop--comp" type="button" data-stop hidden aria-label="Parar o que está rodando neste projeto" title="Parar">' + ico("stop", 16) + "<span>Parar</span></button>" : "") +
      '<button class="gc-send" type="submit" data-send aria-label="Enviar mensagem" disabled>' + ico("send") + "</button></div></form>" +
      (LIVE() ? '<div class="gc-usage" data-usage></div>' : "") + "</div>";
    host.appendChild(root);
    const $ = (s) => root.querySelector(s);
    const attsEl = $("[data-atts]"), atts = [], IMG_OK = /^image\/(png|jpeg|gif|webp)$/;   // imagens coladas na caixa de mensagem
    let attSeq = 0;
    const log = $("[data-log]"), input = $("[data-input]"), sendBtn = $("[data-send]"), newBtn = $("[data-new]"), ctxEl = $("[data-ctx]"), suggEl = $("[data-sugg]"), confirmEl = $("[data-confirm]"), stopBtn = $("[data-stop]"), noteEl = $("[data-note]"), tierBtn = $("[data-tier]"), tierMenu = $("[data-tiermenu]"), usageEl = $("[data-usage]");
    /* nível do modelo com que o chefe responde (por projeto, guardado no aparelho) e a linha de contexto, custo e modelo embaixo da caixa */
    const TIERS = [["light", "Leve", "var(--a-green)", "Mais rápido e barato"], ["medium", "Médio", "var(--a-blue)", "Equilíbrio para o dia a dia"], ["heavy", "Pesado", "var(--a-violet)", "Mais capaz, mais caro"]];
    const tierKey = () => "armes.chat.tier." + (st.pid || "");
    const tierNow = () => { try { const t = localStorage.getItem(tierKey()); return TIERS.some((x) => x[0] === t) ? t : "medium"; } catch (e) { return "medium"; } };
    /* chat simples (projeto em modo conversa): no lugar do nível do modelo, o seletor de nível do trabalho (nivel-menu.js);
       em núcleo antigo, o de modelo e esforço (model-menu.js) */
    let mmenu = null, mmPid = null, nmenu = null, nmPid = null;
    const comNiveis = (p) => !!(p && p.modo === "conversa" && g.NivelMenu && AD.core && AD.core.temNiveis && AD.core.temNiveis() && p.niveis && p.niveis.length);
    const semSaldo = () => !!(AD.usoMes && AD.usoMes.atingido);
    const restante = () => (AD.usoMes ? AD.usoMes.restanteUsd : undefined);
    function paintModel() {
      const w = $("[data-modelw]"); if (!w) return false;
      const p = proj(), nv = comNiveis(p), on = nv || !!(p && p.modo === "conversa" && g.ModelMenu && AD.core && AD.core.modelos);
      const tw = root.querySelector(".gc-tierw"); if (tw) tw.hidden = on;
      w.hidden = !on;
      if (mmenu && (!on || nv)) { mmenu.destroy(); mmenu = null; mmPid = null; }
      if (nmenu && (!nv || nmPid !== p.id)) { nmenu.destroy(); nmenu = null; nmPid = null; }
      if (!on) return false;
      if (nv) {
        if (nmenu) { nmenu.paint({ niveis: p.niveis, nivel: p.nivel }); return true; }
        nmPid = p.id;
        nmenu = g.NivelMenu.create({
          niveis: p.niveis, valor: p.nivel,
          onChange: (v) => {
            if (!nmenu.isOpen()) input.focus({ preventScroll: true });
            if (!v.soNesta) AD.core.setNivel(p.id, v.nivel).catch((err) => liveErr(err.message || "Não consegui trocar o nível."));
          },
          onAjustar: () => { location.hash = "#/settings/modelos"; },
        });
        w.appendChild(nmenu.el);
        return true;
      }
      if (!mmenu || mmPid !== p.id) {
        if (mmenu) mmenu.destroy();
        mmPid = p.id;
        mmenu = g.ModelMenu.create({ key: "armes.chat.modelo." + p.id, catalog: () => AD.core.modelos(), fallback: () => ((proj() && proj().modelos) || {}).medium, onChange: () => { paintUsage(); input.focus({ preventScroll: true }); } });
        w.appendChild(mmenu.el);
      } else mmenu.paint();
      return true;
    }
    /* o que vai junto da mensagem: o nível "só desta" ou, com a troca ainda a caminho do núcleo, o novo. Sem escolha, nada: vale o do projeto */
    function escolhaNivel(p) {
      if (!nmenu || !comNiveis(p)) return null;
      const v = nmenu.value();
      return Object.assign(v.soNesta ? { nivel: v.nivel, soNesta: true } : p._nivelIndo ? { nivel: v.nivel } : {}, v.ultracode ? { ultracode: true } : {});
    }
    const escolhaModelo = () => (mmenu && proj() && proj().modo === "conversa" ? mmenu.value() : null);
    function paintTier() {
      if (paintModel()) { paintUsage(); return; }
      if (!tierBtn) return;
      const t = TIERS.find((x) => x[0] === tierNow()), p = proj(), mods = (p && p.modelos) || {};
      /* igual ao botão do chat simples (model-menu.js): o nome do modelo e, ao lado, o nível, em texto, sem pílula nem cor (a cor fica no menu) */
      const nm = mods[t[0]] ? nomeModelo(mods[t[0]]) : "";
      tierBtn.innerHTML = (nm ? '<span class="gc-tier__m">' + esc(nm) + "</span>" : "") + '<span class="gc-tier__e">' + t[1] + "</span>" + ico("chevron-down", 12);
      tierBtn.setAttribute("aria-label", "Nível do modelo do chefe: " + t[1] + (nm ? " (" + nm + ")" : "") + ". Trocar");
      tierBtn.title = nm ? nm + " · " + t[1] : t[1];
      /* redesenho com o menu aberto (o núcleo mandou algo): o foco continua no mesmo item, não cai no body */
      const fx = !tierMenu.hidden && tierMenu.contains(document.activeElement) ? document.activeElement.getAttribute("data-tier-set") : null;
      tierMenu.innerHTML = TIERS.map((x) => '<button type="button" role="menuitemradio" aria-checked="' + (x[0] === t[0]) + '" data-tier-set="' + x[0] + '"><i aria-hidden="true" style="background:' + x[2] + '"></i><span><b>' + x[1] + "</b><small>" + esc(mods[x[0]] ? nomeModelo(mods[x[0]]) : x[3]) + "</small></span>" + (x[0] === t[0] ? ico("check", 14) : "") + "</button>").join("");
      if (fx) { const k = tierMenu.querySelector('[data-tier-set="' + fx + '"]'); if (k) k.focus({ preventScroll: true }); }
      paintUsage();
    }
    function tierOpen(open, refocus) {
      if (!tierMenu) return;
      tierMenu.hidden = !open; tierBtn.setAttribute("aria-expanded", String(open));
      if (open) { const c = tierMenu.querySelector('[aria-checked="true"]') || tierMenu.querySelector("button"); c && c.focus({ preventScroll: true }); }
      else if (refocus) tierBtn.focus({ preventScroll: true });
    }
    /* nome do modelo como no catálogo ("Claude Sonnet 5.5"), nunca o id cru; o catálogo é lido uma vez e o nome fica guardado (model-menu.js) */
    let nomesPedidos = false;
    function nomeModelo(id) {
      if (!g.ModelMenu || !g.ModelMenu.nome) return String(id).split("/").pop();
      if (!nomesPedidos && AD.core && AD.core.modelos) { nomesPedidos = true; AD.core.modelos().then((c) => { g.ModelMenu.lembrar(c); if (!st.dead && !escolhaModelo()) paintTier(); }, () => {}); }
      return g.ModelMenu.nome(id);
    }
    const pct1 = (v) => (v < 10 && Math.round(v * 10) % 10 ? (Math.round(v * 10) / 10).toFixed(1).replace(".", ",") : String(Math.round(v))) + "%";
    function paintUsage() {
      if (!usageEl) return;
      const p = proj(); if (!p) { usageEl.textContent = ""; return; }
      const esc_ = escolhaModelo(), raw = AD.usageOf ? AD.usageOf(p).reduce((a, b) => a + b, 0) : p.ctx || 0, cost = (p.cost && p.cost.total) || 0, model = esc_ || tierBtn ? "" : (p.modelos || {})[tierNow()] || "";   // com o seletor de nível, o modelo já está no botão
      usageEl.innerHTML = '<span class="gc-usage__bar" aria-hidden="true"><i style="width:' + Math.min(100, raw).toFixed(1) + '%"></i></span><span>Contexto <span class="num">' + pct1(raw) + "</span></span><span aria-hidden=\"true\">·</span><span>Custo <span class=\"num\">US$ " + cost.toFixed(2).replace(".", ",") + "</span><span class=\"gc-usage__lg\"> neste projeto</span></span>" + (AD.usoMes && g.UsoMes ? '<span aria-hidden="true">·</span>' + g.UsoMes.linha(AD.usoMes) : "") + saldoHtml() + "<span class=\"gc-usage__sp\"></span>" + (model ? '<span class="gc-usage__m" title="Modelo do chefe no nível escolhido: ' + esc(model) + '">' + esc(nomeModelo(model)) + "</span>" : "");
    }
    /* saldo do OpenRouter (GET /api/saldo): o que ainda dá para gastar; os detalhes ficam no título */
    const usd2 = (v) => "US$ " + (+v || 0).toFixed(2).replace(".", ",");
    const REINICIO = { daily: "todo dia", weekly: "toda semana", monthly: "todo mês" };
    function saldoHtml() {
      const s = AD.saldo; if (!s) return "";
      const k = s.chave || {}, linhas = [];
      if (k.limite != null) linhas.push("Esta chave tem limite de " + usd2(k.limite) + (REINICIO[k.reinicio] ? " por " + { daily: "dia", weekly: "semana", monthly: "mês" }[k.reinicio] : "") + " e ainda pode gastar " + usd2(k.restante) + ". Esse limite vale mesmo com mais crédito na conta.");
      else linhas.push("Esta chave não tem limite de gasto próprio.");
      if (s.conta) linhas.push("Saldo da conta: " + usd2(s.conta.saldo) + " (comprado " + usd2(s.conta.comprado) + ", usado " + usd2(s.conta.usado) + ").");
      else linhas.push("O saldo da conta só aparece com uma chave de gerenciamento do OpenRouter.");
      linhas.push("Gasto da chave: " + usd2(k.usoDia) + " hoje, " + usd2(k.usoMes) + " no mês.");
      const tem = s.disponivel != null, baixo = tem && s.disponivel < 1;
      // "Restante na chave" quando quem trava é o limite da chave (difere do saldo da conta no site); "Saldo" quando é a conta
      const rotulo = !tem ? "OpenRouter no mês" : s.fonte === "chave" ? "Restante na chave" : "Saldo OpenRouter", valor = tem ? s.disponivel : k.usoMes;
      return '<span aria-hidden="true">·</span><a class="gc-usage__saldo' + (baixo ? " is-low" : "") + '" href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener noreferrer" title="' + esc(linhas.join("\n")) + '" aria-label="' + esc((!tem ? "Gasto no OpenRouter no mês: " : s.fonte === "chave" ? "Restante no limite da chave do OpenRouter: " : "Saldo do OpenRouter: ") + usd2(valor) + ". " + linhas.join(" ")) + '"><span class="gc-usage__saldo-r">' + rotulo + ' </span><span class="num">' + usd2(valor) + "</span></a>";
    }
    /* "+" Nova conversa pede confirmação em linha: abrir leva o foco para a ação; cancelar (botão, "+" de novo ou Esc) devolve o foco ao "+" */
    const askNew = (open, refocus) => {
      confirmEl.hidden = !open; newBtn.setAttribute("aria-expanded", String(open));
      if (open) $("[data-new-yes]").focus({ preventScroll: true }); else if (refocus) newBtn.focus({ preventScroll: true });
    };

    const st = { pid: null, conv: null, selection: [], open: !floating, opener: null, timers: [], embeds: new Map(), afe: new Map(), stick: true, dirty: false, ready: false, dead: false, settle: 0, raf: 0, pend: new Set(), ajustePlano: false };
    const later = (fn, ms) => { const id = setTimeout(() => { st.timers = st.timers.filter((x) => x !== id); fn(); }, ms); st.timers.push(id); return id; };
    /* elemento de cada mensagem (as já desenhadas não são refeitas: sem animação repetida, sem prévia remontada) */
    const els = new Map(), owner = new WeakMap();
    let liveEl = null, liveText = null, qn = 0;

    /* flutuante: nasce sem animar (o hospedeiro abre logo em seguida ao restaurar a tela) */
    if (floating) st.raf = requestAnimationFrame(() => { st.raf = requestAnimationFrame(() => { st.raf = 0; root.classList.remove("is-boot"); }); });

    /* blob do assistente: pensando enquanto espera, digitando (teclado) enquanto escreve */
    let blob = null;
    const blobOn = () => { if (!blob && !o.noBlob && g.ArmesAgents) { try { blob = g.ArmesAgents.create("chefe", { mount: $("[data-blob]") }); } catch (e) { blob = null; } } };
    /* fechado/oculto: destrói o blob (o laço global do kit anima tudo que existe) */
    const blobOff = () => { if (blob) { try { blob.destroy(); } catch (e) {} blob = null; } };
    if (o.noBlob) $("[data-blob]").remove();
    if (!floating && !o.noBlob) blobOn();
    const mood = (s) => { if (blob) try { blob.setState(s); } catch (e) {} };

    const proj = () => AD.get(st.pid);
    /* modo real: "Pensando" enquanto o núcleo não começa a escrever a resposta do chat */
    const liveTyping = () => { if (!LIVE()) return null; const p = proj(); if (!p || !p._chat || !p._chat.thinking) return null; return p.messages.some((m) => m.streaming && !m.bench) ? null : p._chat.thinking; };
    const ctxNow = () => (o.getContext ? o.getContext() || {} : {});
    function pickProject(id) { return id || ctxNow().projectId || AD.current || (AD.projects[0] && AD.projects[0].id) || null; }

    /* ── seleção do whiteboard como contexto ── */
    const norm = (x) => (typeof x === "object" ? { id: x.id, title: x.title || x.id } : { id: x, title: String(x) });
    function selIds() {
      const ids = st.selection.map((x) => x.id);
      (ctxNow().selection || []).map(norm).forEach((x) => { if (ids.indexOf(x.id) < 0) ids.push(x.id); });
      return ids;
    }
    function renderCtx() {
      const n = selIds().length;
      ctxEl.innerHTML = n ? '<span class="gc-chip" title="' + esc(st.selection.map((x) => x.title).join(", ")) + '"><span>' + plural(n, "item como contexto", "itens como contexto") + '</span><button type="button" data-ctx-rm aria-label="Remover contexto">' + ico("close", 14) + "</button></span>" : "";
    }

    /* ── mensagens ── */
    function findDiagram(d) {
      const p = AD.get(d.projectId), b = p && p.benches.find((x) => x.id === d.benchId);
      return b && b.diagrams.find((x) => x.id === d.id) || { id: d.id, title: "Diagrama", kind: "architecture" };
    }
    const sigItens = (m) => { const p = proj() || {}, u = itensAoVivo(m, p.trabalho, p.messages); return u ? ":" + u.fase + u.itens.map((i) => i.estado).join() : ""; };
    /* assinatura do que se vê: muda = redesenha o elemento (no modo real o texto também muda: upsert do núcleo) */
    /* a pergunta aberta (a mais antiga sem resposta) fica acima da caixa de texto, como no Claude Code; respondida, volta ao chat */
    const sigOf = (m) => (m.entendida || "") + (m.ask ? (m.ask.kind || "") + ":" + (m.ask.picked || "") + ":" + (m.ask.veredito || "") + ":" + (m.ask.suposicoes ? m.ask.suposicoes.length : 0) + ":" + (m.ask.filaPosicao ? (m.ask.filaPosicao.atual || 1) + "/" + (m.ask.filaPosicao.total || 1) : "") + ":" + (m.ask.aceitesP0 ? m.ask.aceitesP0.length : 0) + ":" + (m.ask.parecerEstruturado && m.ask.parecerEstruturado.achados ? m.ask.parecerEstruturado.achados.length : 0) + (m.ask.plano ? ":" + (m.ask.plano.aprovacao ? "ok" : "") + planoTrocado(m, (proj() || {}).messages) : "") + (m.ask.ultracode ? sigItens(m) : "") : "") + (LIVE() ? "|" + (m.streaming ? "s" : (m.t || "").length) + (m.failed ? "f" : "") + (m.local ? "l" : "") + (filaPos(m) ? "q" + filaPos(m) : "") + (m.discarded ? "d" + (aoFechar(m) ? "f" : "") : "") + (m.diagram ? "g" : "") + (m.recibo || m.acoes ? JSON.stringify([m.recibo, m.acoes]) : "") + (m.contrato ? JSON.stringify(m.contrato) + podeMudar(m) : "") : "");
    /* saiu da fila porque o app fechou, e não por Parar: o núcleo manda o aviso "nao-rodou-<id>" dela ao reabrir */
    const aoFechar = (m) => !!(proj() || {}).messages?.some((x) => x.id === "nao-rodou-" + m.id);
    /* mensagem sua esperando a vez (o núcleo estava ocupado): 1, 2, 3... na ordem da fila; 0 = não está na fila */
    function filaPos(m) {
      if (!LIVE() || m.from !== "me" || m.discarded || m.failed || !naFila(m)) return 0;
      const p = proj(); if (!p) return 0;
      let n = 0;
      for (const x of p.messages) { if (x.from === "me" && !x.discarded && !x.failed && naFila(x)) n++; if (x === m) return n; }
      return 0;
    }
    const benchName = (bid) => { const p = proj(), b = p && bid && p.benches.find((x) => x.id === bid); return b ? b.name : ""; };
    /* de onde vem a pergunta: "API › Pagamento" (bancada e fase), quando é de uma bancada */
    function crumbOf(m) {
      const E = CE(), p = proj(), bid = m.bench || (m.ask && m.ask.bench), b = p && bid && p.benches.find((x) => x.id === bid);
      return E && b ? '<span class="ce gask__crumb">' + E.crumbHTML([b.name].concat(b.fase && b.fase.nome ? [b.fase.nome] : [])) + "</span>" : "";
    }
    /* pedido de permissão ainda sem resposta: quem pede aparece em pessoa (o blob do papel, precisando de você), com o comando exato */
    function permHtml(m, pop) {
      const a = m.ask, E = CE(), p = proj(), b = p && m.bench && p.benches.find((x) => x.id === m.bench);
      const ag = b && (b.agents.find((x) => x.state === "waiting") || b.agents.find((x) => x.state === "working") || b.agents[0]);
      const role = ag ? E.roleOf(ag) : m.quem ? m.quem.papel : "chefe", who = ag ? E.ROLE[role][0] : m.quem ? m.quem.nome : "O chefe";   // m.quem: especialista do chat simples
      const { tool, alvo: target } = alvoDaPermissao(a.q);
      const verb = tool === "bash" ? "quer rodar um comando" : /write|edit/.test(tool) ? "quer gravar um arquivo" : tool === "read_file" ? "quer ler um arquivo" : "pede permissão";
      const why = motivoTxt((/\(([^()]+)\)\.?\s*$/.exec(m.t || "") || [])[1], target);
      const crumb = b ? [b.name].concat(b.fase && b.fase.nome ? [b.fase.nome] : []) : ["Chat do projeto"];
      const cmds = target ? null : pedidoDeComandos(a.q, m.t);
      const nao = naoTxt(cmds ? "conferir" : tool === "bash" ? "comando" : /write|edit/.test(tool) ? "gravar" : tool === "read_file" ? "ler" : "", a);
      return '<section class="ce ce-ask ce-perm gperm' + (pop ? " is-pop" : "") + '" aria-label="Pedido de permissão">' + E.crumbHTML(crumb) +
        '<div class="ce-ask__in"><div class="ce-perm__h"><span class="ce-perm__blob" aria-hidden="true">' + E.faceHTML(role, 48, null, "attention") + '</span><span><span class="ce-who">' + esc(who) + '</span> <span class="ce-verb">' + (cmds ? "quer conferir o trabalho" : verb) + "</span></span></div>" +
        (target ? "<pre>" + esc(target) + "</pre>" : '<p class="ce-ask__q">' + esc(cmds ? cmds.pergunta : a.q) + "</p>" + (cmds ? comandosHtml(cmds) : "")) + (why ? '<p class="ce-perm__why">' + esc(why) + "</p>" : "") + '<p class="ce-perm__why">' + esc(nao) + "</p></div>" +
        respostasHtml(a.opts) + "</section>";
    }
    /* cartões que usam seleção + botão "Confirmar" (perguntas, menus, propostas); os demais (phase, parada, conferencia,
       approval, portao, verificacao e qualquer tipo futuro) usam botões de ação direta no estilo limpo de fase */
    const FORM_KINDS = { question: 1, menu: 1, proposal: 1 };
    function askFilesHtml(list) {
      if (!Array.isArray(list) || !list.length) return "";
      const vis = list.slice(0, 8), extra = list.length - vis.length;
      return '<ul class="gask__chips" aria-label="Arquivos alterados">' +
        vis.map((f) => {
          const p = String(f || "").replace(/\\/g, "/"), i = p.lastIndexOf("/"), dir = i >= 0 ? p.slice(0, i + 1) : "", name = p.slice(i + 1) || p;
          return '<li><button type="button" class="gask__chip" data-open="' + esc(p) + '" title="' + esc(p) + '" aria-label="Abrir ' + esc(p) + '">' + ico("file", 12) + '<span class="gask__chip-t">' + (dir ? "<span>" + esc(dir) + "</span>" : "") + esc(name) + "</span></button></li>";
        }).join("") +
        (extra > 0 ? '<li><span class="gask__chip is-more">+' + extra + " mais</span></li>" : "") +
        "</ul>";
    }
    function askWarnsHtml(list, info) {   // info: notas neutras (o que o Armes fez), sem o triângulo de alerta
      if (!Array.isArray(list) || !list.length) return "";
      const items = list.filter((x) => x != null && String(x).trim());
      if (!items.length) return "";
      return '<ul class="gask__warns' + (info ? " gask__warns--info" : "") + '" aria-label="' + (info ? "Notas" : "Avisos") + '">' +
        items.map((w) => '<li><span class="gask__warn-i" aria-hidden="true">' + ico(info ? "info" : "warning", 14) + "</span><span>" + esc(w) + "</span></li>").join("") +
        "</ul>";
    }
    function askDetalheHtml(detalhe, label, always) {
      const d = String(detalhe || "").trim();
      if (!d) return "";
      if (!always && d.length <= 160 && !/\r?\n/.test(d)) return '<p class="gask__dettxt">' + esc(d) + "</p>";
      return '<details class="gask__rev gask__det"><summary>' + ico("chevron-down", 12) + "<span>" + esc(label || "Ver detalhes") + '</span></summary><pre class="gask__pre">' + esc(d) + "</pre></details>";
    }
    function askResumoHtml(resumo, collapseLong) {
      const r = String(resumo || "").trim();
      if (!r) return "";
      if (collapseLong && (r.length > 420 || r.split(/\r?\n/).length > 6)) {
        return '<details class="gask__rev gask__det"><summary>' + ico("chevron-down", 12) + '<span>Ver resumo</span></summary><div class="md">' + mdOf(r) + "</div></details>";
      }
      return '<div class="gask__sum md">' + mdOf(r) + "</div>";
    }
    function askContextoHtml(a) {
      const parts = [];
      if (a.muda && String(a.muda).trim()) {
        parts.push('<p class="gask__ctx"><strong>O que muda:</strong> ' + esc(a.muda) + "</p>");
      }
      if (a.porQueRecomendo && String(a.porQueRecomendo).trim()) {
        parts.push('<p class="gask__ctx"><strong>Por que recomendo:</strong> ' + esc(a.porQueRecomendo) + "</p>");
      }
      return parts.length ? '<div class="gask__ctxbox">' + parts.join("") + "</div>" : "";
    }
    function askSuposicoesHtml(a) {
      const list = Array.isArray(a.suposicoes) ? a.suposicoes.filter((s) => s && s.texto) : [];
      if (!list.length) return "";
      const vis = list.slice(0, 5);
      const tot = typeof a.suposicoesTotal === "number" && a.suposicoesTotal > vis.length ? a.suposicoesTotal : list.length;
      const items = vis.map((s) => {
        const tags = [];
        if (s.mudaProduto) tags.push('<span class="gask__stag is-hi">muda o produto</span>');
        if (s.custoSeErrado === "alto") tags.push('<span class="gask__stag is-warn">custo alto se errado</span>');
        return "<li><span>" + esc(s.texto) + "</span>" + (tags.length ? '<span class="gask__stags">' + tags.join("") + "</span>" : "") + "</li>";
      }).join("");
      return '<div class="gask__sups"><div class="gask__sups-h"><strong>Suposições assumidas</strong><button type="button" class="gask__sups-all" data-open-dec>Ver todas (' + tot + ")</button></div><ul>" + items + "</ul></div>";
    }
    function askEvidenciaHtml(ev) {
      const s = String(ev || "").trim();
      if (!s) return "";
      return '<details class="gask__rev gask__det"><summary>' + ico("check", 13) + '<span>Evidência da verificação</span></summary><p class="gask__dettxt" style="padding:0 var(--s-3) var(--s-3)">' + esc(s) + "</p></details>";
    }
    function askMudouHtml(a) {
      if (!a.mudou || typeof a.mudou !== "object") return "";
      const r = a.mudou.resumo ? '<p class="gask__ctx"><strong>O que mudou:</strong> ' + esc(a.mudou.resumo) + "</p>" : "";
      const fs = Array.isArray(a.mudou.arquivos) && a.mudou.arquivos.length ? askFilesHtml(a.mudou.arquivos) : "";
      return (r ? '<div class="gask__ctxbox">' + r + "</div>" : "") + fs;
    }
    function askAceitesHtml(a) {
      const list = Array.isArray(a.aceitesP0) ? a.aceitesP0.filter((x) => typeof x === "string" && x.trim()) : [];
      if (!list.length) return "";
      return '<div class="gask__ac"><strong>O que o produto precisa cumprir</strong><ul>' +
        list.slice(0, 7).map((x) => "<li>" + esc(x) + "</li>").join("") +
        "</ul></div>";
    }
    function askParecerEstruturadoHtml(a) {
      const pe = a.parecerEstruturado;
      if (!pe || typeof pe !== "object" || !Array.isArray(pe.achados) || !pe.achados.length) return "";
      const SEV = { grave: ["is-err", "Crítico"], importante: ["is-warn", "Importante"], menor: ["", "Observação"] };
      const rows = pe.achados.slice(0, 12).map((x) => {
        const s = SEV[x.severidade] || SEV.menor;
        return '<li><span class="gask__stag ' + s[0] + '">' + s[1] + "</span> <strong>" + esc(x.onde || "") + "</strong>: " + esc(x.falha || "") + (x.correcao ? " — " + esc(x.correcao) : "") + "</li>";
      }).join("");
      return '<details class="gask__rev gask__det"><summary>' + ico("list", 13) + "<span>Achados da revisão (" + pe.achados.length + ")</span></summary><ul class=\"gask__pe\">" + rows + "</ul></details>";
    }
    function askFilaBadgeHtml(a) {
      if (!a.filaPosicao || typeof a.filaPosicao.total !== "number" || a.filaPosicao.total <= 1) return "";
      return '<span class="gask__fila">Pergunta ' + esc(a.filaPosicao.atual || 1) + " de " + esc(a.filaPosicao.total) + "</span>";
    }
    function askHtml(m, pop) {
      const fechado = semEscolha(m);
      if (fechado) m = Object.assign({}, m, { ask: Object.assign({}, m.ask, { picked: "—" }) });
      const a = m.ask, id = "gq-" + uid + "-" + (++qn), cls = "gask" + (pop ? " is-pop" : "");
      if (a.kind === "permission" && !a.picked && CE()) return permHtml(m, pop);
      if (a.kind === "mcp" && a.mcp && g.McpView) return g.McpView.cartao(a.mcp, { respondido: a.picked === NO_CHAT || a.picked, acoes: a.opts, prazoMin: a.prazoMin });
      if (a.kind === "plano" && a.plano && g.PlanoCard) return planoHtml(m, proj() || {}, restante());
      if (a.kind === "ultracode" && a.ultracode && g.UltracodeCard) { const p = proj() || {}; return ultracodeHtml(m, p.trabalho, p.messages); }
      if (a.picked === "—") return '<div class="' + cls + '"><span class="gask__q">' + esc(a.kind === "permission" ? pedidoTxt(a.q) : a.q || "") + '</span><span class="gm__done">' + (fechado || "Pergunta encerrada sem resposta.") + "</span></div>";
      const opts = Array.isArray(a.opts) ? a.opts.filter((x) => typeof x === "string" && x.trim()) : [];
      const kind = a.kind || "";
      const inc = a.veredito === "inconclusivo", corr = a.veredito === "corrigir";
      const incNote = inc ? '<p class="gask__warn" role="status"><span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>O verificador não deu parecer conclusivo.</span></p>" : "";
      const parecerLbl = inc ? "Parecer do verificador (sem veredito — inconclusivo)" : corr ? "Parecer do verificador de design (aponta correções)" : "Parecer do verificador de design";
      const parecer = a.parecer ? '<details class="gask__rev' + (inc || corr ? " is-warn" : "") + '"><summary>' + ico(inc || corr ? "warning" : "check", 14) + parecerLbl + '</summary><div class="md">' + mdOf(a.parecer) + "</div></details>" : "";
      const warns = askWarnsHtml(a.avisos) + askWarnsHtml(a.notas, true);
      const custoTxt = a.custo != null && a.custo !== "" ? (typeof a.custo === "number" ? usd2(a.custo) : String(a.custo)) : "";
      const custo = custoTxt ? '<div class="gask__meta">' + ico("clock", 13) + '<span>Gasto até aqui: <strong class="num">' + esc(custoTxt) + "</strong></span></div>" : "";
      const files = askFilesHtml(a.arquivos);
      const ctxBox = askContextoHtml(a);
      const sups = askSuposicoesHtml(a);
      const evBox = askEvidenciaHtml(a.evidencia);
      const mudouBox = askMudouHtml(a);
      const acBox = askAceitesHtml(a);
      const peBox = askParecerEstruturadoHtml(a);
      const filaBadge = a.picked ? "" : askFilaBadgeHtml(a);
      const limite = kind === "limite" ? limiteHtml(a.limite, (proj() || {}).niveis, a.picked || a.explica) : "";
      const isKnown = kind === "limite" || kind === "phase" || kind === "parada" || kind === "conferencia" || kind === "approval" || kind === "verificacao" || !kind || !!FORM_KINDS[kind];
      let extra = "";
      if (kind === "parada") {
        extra = custo + askResumoHtml(a.resumo, false) + warns + files + evBox + askDetalheHtml(a.detalhe, "Detalhes técnicos", true);
      } else if (kind === "conferencia") {
        const cmd = a.comando ? '<div class="gask__cmd"><span class="gask__cmd-i is-err" aria-hidden="true">' + ico("warning", 14) + "</span><code>" + esc(a.comando) + "</code></div>" : "";
        const rawOut = String(a.detalhe || "");
        const firstLine = rawOut.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)[0] || "";
        const checkBox = cmd || firstLine ? '<div class="gask__check">' + cmd + (firstLine ? '<p class="gask__first">' + esc(clip(firstLine, 240)) + "</p>" : "") + "</div>" : "";
        extra = checkBox + askResumoHtml(a.resumo, false) + warns + files + askDetalheHtml(rawOut, "Ver saída da conferência", true);
      } else if (kind === "verificacao") {
        extra = ctxBox + askResumoHtml(a.resumo, false) + warns;
      } else if (!isKnown) {
        /* portão, entrega, ajuste direto e qualquer tipo futuro: nunca exibe códigos internos */
        const cmd = a.comando ? '<div class="gask__cmd"><span class="gask__cmd-i" aria-hidden="true">' + ico("code", 14) + "</span><code>" + esc(a.comando) + "</code></div>" : "";
        extra = custo + ctxBox + mudouBox + acBox + cmd + askResumoHtml(a.resumo, !a.entrega) + incNote + warns + sups + evBox + peBox + parecer + files + askDetalheHtml(a.detalhe, "Ver detalhes", false);
      } else {
        /* phase, approval, question, menu, proposal */
        extra = limite + ctxBox + acBox + askResumoHtml(a.resumo, false) + incNote + warns + sups + evBox + peBox + parecer + files + askDetalheHtml(a.detalhe, "Ver detalhes", false);
      }
      const cmds = kind === "permission" ? pedidoDeComandos(a.q, m.t) : null;   // já respondido: os comandos estão em lista no texto, logo acima
      const head = (a.picked ? "" : crumbOf(m)) + filaBadge + '<span class="gask__q"' + (a.picked ? "" : ' id="' + id + '"') + ">" + esc(cmds ? cmds.pergunta : kind === "permission" ? pedidoTxt(a.q) : a.q || "") + "</span>" + extra;
      const anexados = a.anexados && a.anexados.length ? '<span class="gask__said">' + ico("image", 14) + " " + plural(a.anexados.length, "imagem anexada", "imagens anexadas") + "</span>" : "";
      if (a.picked) return '<div class="' + cls + '">' + head + '<span class="gm__done">' + escolhaHtml(a) + anexados + "</span></div>";
      /* aprovação de fase: dois botões que agem na hora; o ajuste se escreve no chat, para o chefe, que entende se é ajuste ou pergunta e repassa à bancada */
      if (kind === "phase") {
        const fOpts = opts.filter((x) => x !== "Pular para a implementação");
        return '<div class="' + cls + ' is-phase">' + head + botoesHtml(fOpts, a.recomendada, "data-fase", id) +
          (fOpts.length ? '<span class="gask__hint">Para pedir um ajuste, diga ao chefe o que mudar; ele repassa à bancada.</span>' : "") + "</div>";
      }
      /* parada, conferência, aprovação de plano (INC-27) e fallback genérico (portao, verificacao, tipos futuros — CHEF-21) */
      const isDirect = kind === "limite" || kind === "parada" || kind === "conferencia" || kind === "approval" || (!(!kind || !!FORM_KINDS[kind] || !!(a.multipla || a.livre || a.anexos)));
      if (isDirect) {
        const rec = a.recomendada || (kind === "approval" ? opts[0] : null);
        const mod = kind === "parada" ? " is-parada" : kind === "conferencia" ? " is-check" : kind === "approval" ? " is-approval" : " is-generic";
        return '<div class="' + cls + " is-phase" + mod + '">' + head + botoesHtml(opts, rec, "data-act", id, a.explica) + "</div>";
      }
      const hint = a.multipla ? '<span class="gask__hint">Pode escolher mais de uma.</span>' : "";
      const hasInput = opts.length || a.livre || a.anexos;
      return '<div class="' + cls + '"' + (a.multipla ? " data-multi" : "") + ">" + head + hint +
        (opts.length ? '<div class="gask__opts" role="group" aria-labelledby="' + id + '">' +
          opts.map((x) => {
            const rec = a.recomendada === x;
            return '<button type="button" aria-pressed="false" data-o="' + esc(x) + '" title="' + esc(x) + '"' + (rec ? ' class="is-rec"' : "") + ">" + (rec ? '<span class="gask__ot">' + esc(x) + '</span><span class="gask__rec">recomendada</span>' : esc(x)) + "</button>";
          }).join("") + "</div>" : "") +
        (a.livre ? '<textarea class="gask__txt" data-txt rows="2" maxlength="2000" placeholder="Outra resposta…" aria-label="Resposta livre"></textarea>' : "") +
        (a.anexos ? '<div class="gask__att"><label class="gask__attbtn">' + ico("attach", 16) + '<span>Anexar imagens</span><input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple data-att></label><ul class="gask__files" data-files aria-live="polite"></ul></div>' : "") +
        (hasInput ? '<button class="gask__ok" type="button" data-ok disabled>Confirmar</button>' : '<span class="gask__hint">Responda no chat para continuar.</span>') + "</div>";
    }
    /* a execução parou: cartão com o que aconteceu, por quê, o que fazer e o link do provedor; o texto técnico fica fechado */
    const LIMITE = { "limite-chamadas": 1, orcamento: 1, tempo: 1, repeticao: 1 };
    function falhaHtml(f) {
      const aviso = !!LIMITE[f.tipo];
      const url = f.link && /^https:\/\//.test(f.link.url) ? f.link.url : "";
      const tags = [f.agente && ["Agente", f.agente], f.provedor && ["Provedor", f.provedor], f.status && ["Código", String(f.status)]].filter(Boolean)
        .map((x) => '<span class="gfail__tag"><span>' + x[0] + "</span>" + esc(x[1]) + "</span>").join("");
      return '<div class="gfail' + (aviso ? " is-limit" : "") + '" role="' + (aviso ? "status" : "alert") + '">' +
        '<div class="gfail__head"><span class="gfail__ico">' + ico(aviso ? "clock" : "warning", 16) + '</span><strong>' + esc(f.titulo) + "</strong></div>" +
        '<p class="gfail__why">' + esc(f.causa) + "</p>" +
        (f.acao ? '<p class="gfail__do">' + esc(f.acao) + "</p>" : "") +
        (url ? '<div class="gfail__acts"><a class="gfail__btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(f.link.rotulo || "Abrir") + " " + ico("arrow-up-right", 14) + "</a></div>" : "") +
        (f.bruto && f.bruto !== f.causa ? '<details class="gfail__raw"><summary>' + ico("chevron-down", 12) + "Detalhes técnicos</summary>" + (tags ? '<div class="gfail__tags">' + tags + "</div>" : "") + "<pre>" + esc(f.bruto) + "</pre></details>" : "") +
        "</div>";
    }
    const RESOLVER = { "limite-mensal": ["#/settings/modelos?limite", "Mudar o limite"], "sem-modelo": ["#/settings/modelos", "Escolher o modelo"] };   // recusas que se resolvem em Configurações
    const ENTENDIDA = { pergunta: "Usei como resposta à pergunta.", plano: "Usei como pedido de mudança no plano." };   // o que você escreveu com um cartão aberto
    /* quem tem o botão Mudar é o cartão do contrato; no recibo ele só fica quando o cartão não está na conversa */
    const reciboDe = (m) => (g.Recibo ? g.Recibo.html(m.recibo, acoesDoRecibo(m, (proj() || {}).messages), { semSaldo: semSaldo() }) : "");
    /* só o contrato mais novo da conversa muda, e não enquanto o trabalho dele espera uma resposta sua ou o mês virar */
    const MUDA = { rodando: 1, parado: 1, concluido: 1, nao_concluido: 1 };
    function podeMudar(m) {
      const p = proj(); if (!LIVE() || !p || !m.trabalho || p.messages.findLast((x) => x.contrato) !== m) return false;
      const t = p.trabalho; return !t || t.id !== m.trabalho || !t.estado || !!MUDA[t.estado];
    }
    function msgInner(m, pop) {
      if (m.from === "me") {
        const n = m.ctx ? m.ctx.length : 0;
        let st = "";
        if (m.failed) st = '<span class="gm__st is-err" role="alert">' + ico("warning", 14) + "<span>Não enviada. " + esc(m.error || "") + "</span>" + (RESOLVER[m.codigo] ? '<a href="' + RESOLVER[m.codigo][0] + '">' + RESOLVER[m.codigo][1] + "</a>" : "") + '<button type="button" data-retry>Tentar de novo</button></span>';
        else if (m.discarded) st = '<span class="gm__st">' + (aoFechar(m) ? "Não rodou: o app fechou" : "Descartada ao parar") + "</span>";
        else if (filaPos(m)) st = '<span class="gm__st is-fila">' + ico("clock", 14) + "<span>" + filaTxt(filaPos(m), (proj() || {}).trabalho) + "</span></span>";
        else if (ENTENDIDA[m.entendida]) st = '<span class="gm__st">' + ENTENDIDA[m.entendida] + "</span>";
        else if (m.soNesta && m.nivel && g.NivelMenu) st = '<span class="gm__st">Nível ' + esc(g.NivelMenu.nome(m.nivel)) + ", só nesta mensagem</span>";
        const pid = (proj() || {}).id, ims = (m.anexos || []).map((c, i) => {
          const src = (m._thumbs && m._thumbs[i]) || (AD.core && AD.core.boards && pid ? AD.core.boards.toUrl("armes-asset:" + pid + "/" + c) : "");
          return src ? '<img src="' + esc(src) + '" alt="Imagem de referência ' + esc(c.split("/").pop()) + '" title="' + esc(c) + '" loading="lazy">' : "";
        }).join("");
        return (n ? '<span class="gc-chip"><span>' + plural(n, "item como contexto", "itens como contexto") + "</span></span>" : "") + (ims ? '<div class="gm__imgs">' + ims + "</div>" : "") + '<div class="gm__b">' + esc(m.t) + "</div>" + st;
      }
      /* quem fala: a bancada (ícone e nome) ou o chefe do projeto (o blob dele ao lado do nome) */
      const from = m.bench && benchName(m.bench) ? '<span class="gm__from">' + ico("bench", 12) + esc(benchName(m.bench)) + "</span>"
        : !m.system && CE() ? '<div class="ce gm__chefe">' + CE().from(m.quem ? { role: m.quem.papel, name: m.quem.nome } : { role: "chefe", name: "Chefe" }) + "</div>" : "";
      if (m.streaming && (proj() || {}).modo === "conversa") return from + '<div class="gm__t md" data-live data-md>' + mdOf(m.t || "") + "</div>";   // chat simples: a resposta já sai formatada
      if (m.streaming) return from + '<p class="gm__t gc-live" data-live>' + esc(m.t || "") + "</p>";
      const permDiz = m.ask && m.ask.kind === "permission" && (m.ask.picked ? pedidoTxt(m.ask.q) !== m.ask.q : CE());   // o cartão de permissão já diz o que foi pedido
      if (m.falha) return from + falhaHtml(m.falha) + reciboDe(m);
      /* o texto que só repete a pergunta do cartão logo abaixo some (fica o resto, como a recomendação) */
      let tx = g.Recibo ? semTextoDoRecibo(m.t, m.recibo) : m.t || "";
      if (m.ask && m.ask.q && !m.system) {
        const q = String(m.ask.q).trim();
        if (q && tx.trim().startsWith(q)) tx = tx.trim().slice(q.length).trim();
        else if (q) tx = tx.split(/\n{2,}/).filter((par) => par.trim() !== q).join("\n\n").trim();   // especialista: "Produto está conversando com você." e a pergunta num parágrafo dela
      }
      let h = from + (tx && !permDiz ? (m.system ? '<p class="gm__t gm__t--sys">' + esc(tx) + "</p>" : '<div class="gm__t md">' + mdOf(tx) + "</div>") : "");
      if (m.diagram) {
        const dg = findDiagram(m.diagram);
        h += '<button type="button" class="gdg' + (pop ? " is-pop" : "") + '" data-dg aria-label="Ver diagrama: ' + esc(dg.title) + '">' + (g.DiagramEmbed ? '<span class="gdg__pv" data-pv></span>' : "") + '<span class="gdg__row"><span class="gdg__ico">' + ico("layout", 20) + '</span><span class="gdg__t"><strong title="' + esc(dg.title) + '">' + esc(dg.title) + "</strong><span>" + (KIND[dg.kind] || "Diagrama") + '</span></span><span class="gdg__go">Ver diagrama ' + ico("arrow-up-right", 14) + "</span></span></button>";
      }
      if (m.artefato && g.ArtefatoEmbed) h += g.ArtefatoEmbed.cardHtml(m.artefato, { rich: true });   // artefato HTML: prévia, "Abrir" (aba) e "⋯" (artefato-embed.js)
      if (m.contrato && g.ContratoCard) h += g.ContratoCard.html(m.contrato, { podeMudar: podeMudar(m), especialistas: (proj() || {}).especialistas, versao: versaoNaTela(m, (proj() || {}).messages, contratoDe) });
      h += reciboDe(m);
      if (m.ask) h += askHtml(m, pop);   // a pergunta fica na conversa, no lugar dela (o agente pergunta por último)
      return h;
    }
    function nodeFor(m) {
      let el = els.get(m);
      if (el && el._sig === sigOf(m)) return el;
      const fresh = !el;
      if (!el) { el = document.createElement("div"); els.set(m, el); owner.set(el, m); }
      el._sig = sigOf(m);
      el.className = "gm " + (m.from === "me" ? "gm--me" : "gm--ai") + (fresh && st.ready ? " is-new" : "");
      const lidos = fresh ? [] : [".rc__d", ".plc__tudo", ".plc__nao", ".ulc__det"].filter((s) => { const d = el.querySelector(s); return d && d.open; });
      el.innerHTML = msgInner(m, false); linkMsg(el, m);
      lidos.forEach((s) => { const d = el.querySelector(s); if (d) d.open = true; });   // o recibo, o plano ou os itens que você estava lendo continuam abertos
      if (m._marcados) el.querySelectorAll("input[data-ferramenta], input[data-especialista]").forEach((i) => { i.checked = m._marcados.includes(i.value); });   // redesenhado: o que você desmarcou continua desmarcado, e o recado do plano não some
      if (m._marcados && m.ask && m.ask.plano && g.PlanoCard) g.PlanoCard.quemFaz(el);
      if (m._recado) { const x = el.querySelector(".plc [data-txt]"); if (x) x.value = m._recado; }
      return el;
    }
    const msgOf = (n) => { const el = n && n.closest(".gm"); return el ? owner.get(el) : null; };
    function liveNode() {
      if (!liveEl) {
        liveEl = document.createElement("div"); liveEl.className = "gm gm--ai gm--live" + (st.ready ? " is-new" : "");
        const p = document.createElement("p"); p.className = "gm__t gc-live"; liveText = document.createTextNode(""); p.appendChild(liveText); liveEl.appendChild(p);
      }
      return liveEl;
    }
    /* a mensagem escrita vira a definitiva no mesmo elemento: sem piscar nem pular */
    function adopt(m) {
      if (!liveEl || !liveEl.isConnected) return;
      els.set(m, liveEl); owner.set(liveEl, m); liveEl._sig = sigOf(m); liveEl.className = "gm gm--ai";
      liveEl.innerHTML = msgInner(m, true); linkMsg(liveEl, m); liveEl = null; liveText = null;
    }
    const typEl = document.createElement("div"); typEl.className = "gc-typing"; typEl.setAttribute("role", "status");
    const emptyEl = document.createElement("div"); emptyEl.className = "gc-empty";
    function patch(want) {
      for (let i = 0; i < want.length; i++) { const n = want[i]; if (log.childNodes[i] !== n) log.insertBefore(n, log.childNodes[i] || null); }
      while (log.childNodes.length > want.length) log.lastChild.remove();
    }

    /* prévia viva dos 3 últimos cartões de diagrama; fechado/oculto não anima nada */
    function clearEmbeds() { st.embeds.forEach((e) => { try { e.destroy(); } catch (x) {} }); st.embeds.clear(); st.pend.clear(); st.afe.forEach((e) => { try { e.destroy(); } catch (x) {} }); st.afe.clear(); }
    /* prévia dos 3 últimos artefatos (miniatura silenciosa; o resto fica só com o cartão) */
    function afePreviews() {
      if (!g.ArtefatoEmbed || !g.ArtefatoEmbed.mountShot || (floating && !st.open)) return;
      const p = proj(), last = (p ? p.messages : []).filter((m) => m.artefato).slice(-3);
      st.afe.forEach((e, m) => { if (last.indexOf(m) < 0 || !(els.get(m) && els.get(m).contains(e.el))) { try { e.destroy(); } catch (x) {} st.afe.delete(m); } });
      last.forEach((m) => {
        if (st.afe.has(m)) return;
        const card = els.get(m) && els.get(m).querySelector(".afe-card--rich"); if (!card || !card.isConnected) return;
        const inst = g.ArtefatoEmbed.mountShot(card); if (inst) st.afe.set(m, inst);
      });
    }
    function previews() {
      if (!g.DiagramEmbed || (floating && !st.open)) return;
      const p = proj(), last = (p ? p.messages : []).filter((m) => m.diagram).slice(-3);
      st.embeds.forEach((e, m) => { if (last.indexOf(m) < 0) { try { e.destroy(); } catch (x) {} st.embeds.delete(m); const pv = els.get(m) && els.get(m).querySelector("[data-pv]"); if (pv) pv.hidden = true; } });
      /* uma prévia por vez, depois da mensagem aparecer: cada uma desenha um diagrama inteiro (junto com a aba, vira um quadro longo) */
      let k = 0;
      last.forEach((m) => {
        if (st.embeds.has(m) || st.pend.has(m)) return;
        st.pend.add(m);
        later(() => {
          if (!st.pend.delete(m) || st.dead || hidden() || st.embeds.has(m)) return;
          const pv = els.get(m) && els.get(m).querySelector("[data-pv]"); if (!pv || !pv.isConnected) return;
          try { st.embeds.set(m, g.DiagramEmbed.mount(pv, findDiagram(m.diagram), { interactive: false, fit: true })); } catch (e) { pv.hidden = true; }
        }, 240 + 280 * k++);
      });
    }

    /* ── atividade entre as mensagens (modo real): o que as ferramentas e os agentes das bancadas fizeram (gruposDe). O último
       grupo, com o projeto trabalhando, fica vivo; os outros recolhem num resumo ("12 ações · 3 arquivos · 41 s") e mostram os
       arquivos do turno. ── */
    const acts = new Map();   // chave do grupo (id da mensagem antes dele, ou "^") -> { el, ck, segs, n, done, body }
    /* o que o reconhecedor de entidades conhece do projeto: arquivos (árvore + os que as ações tocaram) e bancadas */
    let ctxMemo = null, ctxKey = "";
    function linkCtx() {
      const p = proj(); if (!p) return null;
      const ev = (p._chat && p._chat.ev) || [], key = p.id + "|" + (p.tree ? p.tree.length : 0) + "|" + ev.length + "|" + p.benches.length;
      if (ctxMemo && key === ctxKey) return ctxMemo;
      const files = new Set();
      const walk = (ns, pre) => (ns || []).forEach((n) => { const path = pre + n.name; if (n.type === "file") files.add(path); else walk(n.children, path + "/"); });
      walk(p.tree, "");
      ev.forEach((e) => { if (e.kind === "tool" && e.path && e.status !== "denied" && e.status !== "error") files.add(e.path); });   // escrita bloqueada ou que falhou: o arquivo não existe, não vira selo
      ctxKey = key; ctxMemo = { files, benches: p.benches.map((b) => ({ id: b.id, name: b.name, icon: b.icon })) };
      return ctxMemo;
    }
    function linkMsg(el, m) {
      if (!CE() || !CE().linkify || m.from === "me" || m.system) return;
      el.querySelectorAll(".gm__t.md, .gfail__why").forEach((t) => CE().linkify(t, linkCtx()));
      linkArtefato(el, m);
    }
    /* artefato citado no texto da bancada: o nome da fase (ou a palavra "artefato") vira link que reabre o artefato no painel.
       Vale para mensagens antigas também: o artefato é o da mensagem ou o mais recente que a bancada tinha apresentado até ali. */
    function artefatoDe(m) {
      const p = proj(); if (!p) return null;
      const lista = p.artefatos || [];
      if (m.artefato && m.artefato.id) return lista.find((a) => a.id === m.artefato.id) || m.artefato;
      if (!m.bench) return null;
      const ate = (+m.ts || Date.now()) + 2000;
      return lista.filter((a) => a.benchId === m.bench && (+a.criadoEm || 0) <= ate).sort((a, b) => (+b.criadoEm || 0) - (+a.criadoEm || 0))[0] || null;
    }
    function linkArtefato(el, m) {
      const E = CE(); if (!E || !E.entHTML) return;
      const a = artefatoDe(m); if (!a) return;
      const fase = m.ask && m.ask.kind === "phase" ? (String(m.ask.q || "").match(/“(.+)”/) || [])[1] : "";
      const esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp("(" + (fase ? esc2(fase) + "|" : "") + "artefato(?: interativo)?)", "i");
      let feito = 0;
      el.querySelectorAll(".gm__t.md, .gask__sum").forEach((box) => {
        if (feito >= 2) return;
        const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement.closest("button, a, code, pre, .ce-ent, [data-open]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
        for (let n = w.nextNode(); n; n = w.nextNode()) {
          const r = re.exec(n.nodeValue); if (!r) continue;
          const after = n.splitText(r.index); after.nodeValue = after.nodeValue.slice(r[0].length);
          const tmp = document.createElement("span");
          tmp.innerHTML = E.entHTML({ t: r[0], icon: "monitor", open: "a:" + a.id, title: "Abrir o artefato “" + (a.titulo || "") + "”" }, { inline: true });
          after.parentNode.insertBefore(tmp.firstChild, after);
          feito++; break;
        }
      });
    }
    /* pasta aberta em modo só leitura (ainda sem confiança): o motivo provável de uma ação bloqueada */
    const soLeitura = () => { const p = proj(); return !!(p && (p.pastaConfiavel === false || p.permissionMode === "plan")); };
    function whoOf(e, gp) {
      const E = CE(); if (!e.bench) return { name: "Chefe", role: "chefe" };
      const p = proj(), snap = gp.benches.get(e.bench) || (p && p.benches.find((b) => b.id === e.bench));
      const a = snap && (snap.agents || []).find((x) => x.id === e.agent);
      if (a) { const r = E.roleOf(a); return { name: a.nome || E.ROLE[r][0], role: r }; }
      /* chat simples: reaberta a tela, quem já terminou não está mais na equipe, e ele é um especialista, não uma bancada */
      return { name: e.bench === "conversa" ? e.quem || "Especialista" : (snap && snap.name) || "Bancada", role: null };
    }
    /* rodada terminada: as frases dos agentes e as ações recolhem num resumo só ("Front-end · 14 ações · 5 notas · 3 min"),
       como o Claude Code faz depois que acaba; ficam à vista o cartão dos agentes, os arquivos e as mensagens. Abre de novo com um clique. */
    let recN = 0;
    function recolher(v, gp) {
      const box = v.el.querySelector("[data-trail]"); if (!box || v.body || gp.items.length < 3) return;
      const notas = gp.items.filter((e) => e.kind === "say").length, acoes = gp.items.length - notas, blk = gp.items.filter((e) => e.kind === "tool" && e.status === "denied").length;
      const ms = Math.max(1000, (gp.items[gp.items.length - 1].ts || 0) - (gp.items[0].ts || 0)), s = Math.round(ms / 1000);
      const p = proj(), ids = [...new Set(gp.items.map((e) => e.bench).filter(Boolean))];
      const quem = ids.map((id) => { const b = gp.benches.get(id) || (p && p.benches.find((x) => x.id === id)); return (b && b.name) || ""; }).filter(Boolean);
      const body = document.createElement("div"); body.className = "gm-act__body"; body.id = "gm-rec-" + uid + "-" + (++recN); body.hidden = true;
      while (box.firstChild) body.appendChild(box.firstChild);
      const head = document.createElement("button"); head.type = "button"; head.className = "ce-trail__head gm-act__head";
      head.setAttribute("aria-expanded", "false"); head.setAttribute("aria-controls", body.id);
      head.innerHTML = '<span class="ce-chev" aria-hidden="true">' + ico("chevron-right", 14) + '</span><span class="ce-trail__sum">' +
        "<span>" + esc(quem.length ? quem.join(", ") : "Chefe") + "</span>" +
        (acoes ? "<span><b>" + acoes + "</b> " + (acoes === 1 ? "ação" : "ações") + "</span>" : "") + (CE().blockedHTML ? CE().blockedHTML(blk) : "") +
        (notas ? "<span><b>" + notas + "</b> " + (notas === 1 ? "nota" : "notas") + "</span>" : "") +
        "<span>" + (s >= 60 ? Math.floor(s / 60) + " min" : s + " s") + "</span></span>";
      head.addEventListener("click", () => { const open = head.getAttribute("aria-expanded") !== "true"; head.setAttribute("aria-expanded", open); body.hidden = !open; });
      box.append(head, body); v.body = body;
    }
    function dropAct(v) { v.el.remove(); v.ck.remove(); }
    function actNode(gp, live) {
      const E = CE(); let v = acts.get(gp.key);
      if (v && v.done && (live || v.n < gp.items.length)) { dropAct(v); acts.delete(gp.key); v = null; }   // voltou a andar sem mensagem nova: refaz vivo. E a ação que abriu um cartão só termina depois dele
      if (v && saiuLinha(v, gp.items)) { dropAct(v); acts.delete(gp.key); v = null; }
      if (!v) {
        const el = document.createElement("div"); el.className = "gm-act ce";
        el.innerHTML = '<div data-trail></div><div data-files></div>';
        const ck = document.createElement("div"); ck.className = "gm-check ce";
        v = { el, ck, ckSig: "", segs: [], seg: null, n: 0, done: false }; acts.set(gp.key, v);
      }
      /* os agentes não têm cartão na conversa: ficam na linha de baixo, ao lado do chefe, enquanto trabalham (paintCrew) */
      /* ações e narração na ordem: cada frase do agente abre um trecho novo de ações (como no Claude Code);
         no fim, cada trecho recolhe no seu resumo e as frases ficam à vista */
      if (gp.items.length) {
        const box = v.body || v.el.querySelector("[data-trail]"), skip = live || v.n ? 0 : Math.max(0, gp.items.length - TRAIL_MAX);
        for (; v.n < gp.items.length; v.n++) {
          const e = gp.items[v.n];
          if (e.kind === "say") { if (v.n >= skip) box.appendChild(E.note(e.text, whoOf(e, gp), linkCtx())); v.seg = null; continue; }
          if (!v.seg) { v.seg = { trail: null, n: 0, blk: 0, files: new Set(), t0: e.ts, t1: e.ts }; v.segs.push(v.seg); }
          const s = v.seg; s.n++; s.t1 = e.ts; if (e.status === "denied") s.blk++;
          if (e.status === "ok" && e.path && (e.name === "write_file" || e.name === "edit_file")) s.files.add(e.path);
          if (!s.trail) s.trail = E.trail(box, { live });   // trecho antigo cortado: fica só o resumo, no lugar certo
          if (v.n < skip) continue;
          s.trail.add(E.toolLine(e, whoOf(e, gp), { soLeitura: soLeitura() }));
        }
        v.ult = gp.items[v.n - 1];
      }
      /* checklist: os passos de cada bancada do grupo ("feito", "em andamento", "falta"), como a lista de tarefas do
         Claude Code: só enquanto a bancada trabalha. Esperando você, parada ou concluída, ela some */
      const lists = [];
      gp.benches.forEach((b) => {
        if (!b.steps || !b.steps.length) return;
        const running = live && b.state === "running", next = b.steps.findIndex((s) => !s.done);
        if (!running) return;
        lists.push(E.checklist({ title: b.name + (b.fase ? " · " + b.fase : ""), icon: b.icon, live: running, items: b.steps.map((s, i) => ({ t: s.t, st: s.done ? "done" : running && i === next ? "now" : "todo" })) }));
      });
      const ckHtml = lists.join("");
      if (ckHtml !== v.ckSig) { v.ckSig = ckHtml; v.ck.innerHTML = ckHtml; }
      if (!live && !v.done) {
        v.done = true;
        v.segs.forEach((s) => { if (!s.trail) return; s.trail.finish({ ms: Math.max(1000, s.t1 - s.t0), n: s.n, blocked: s.blk, files: s.files.size, flat: s.n === 1 && s.trail.el.querySelectorAll("li").length === 1 }); });
        if (gp.files.size) E.files(v.el.querySelector("[data-files]"), [...gp.files].map(([path, novo]) => ({ path, novo })));
        recolher(v, gp);
      }
      return v.el;
    }

    /* ── abertura do projeto (conversa vazia): o chefe ao lado do dia e uma frase com o estado das bancadas ── */
    let hello = null, helloSig = "";
    function opening(p) {
      const E = CE(), now = new Date(), h = now.getHours();
      const parts = [(h < 12 ? "Bom dia." : h < 18 ? "Boa tarde." : "Boa noite.") + " "];
      const ent = (b) => ({ t: b.name, icon: b.icon || "bench", open: "b:" + b.id });
      const wait = p.benches.filter((b) => b.state === "waiting"), run = p.benches.filter((b) => b.state === "running");
      const join = (arr) => arr.reduce((acc, b, i) => acc.concat(i ? [i === arr.length - 1 ? " e a " : ", a "] : [], [ent(b)]), []);
      if (wait.length) parts.push("A ", ...join(wait), wait.length === 1 ? " está esperando você. " : " estão esperando você. ");
      run.slice(0, 2).forEach((b) => {
        const ag = b.agents.filter((a) => a.state === "working" || a.state === "waiting");
        parts.push("A ", ent(b), ag.length ? " segue com " : " está trabalhando. ");
        if (ag.length) parts.push({ t: plural(ag.length, "agente", "agentes"), agents: ag.slice(0, 4).map(E.roleOf) }, ". ");
      });
      if (!wait.length && !run.length) parts.push(p.benches.length ? "Nenhuma bancada está rodando agora. " : "O projeto ainda não tem bancadas. ");
      const nf = p.benches.reduce((n, b) => n + b.files.length, 0);
      if (nf) parts.push("Até aqui: ", { t: plural(nf, "arquivo", "arquivos"), icon: "file", k: "write", open: "tree" }, " escritos.");
      const cost = p.cost && p.cost.total ? " · US$ " + p.cost.total.toFixed(2).replace(".", ",") : "";
      return '<div class="ce gc-open"><div class="ce-say__date"><span class="ce-say__who" data-hello></span><b>' + DIAS[now.getDay()] + '</b><span class="ce-say__when">' + now.getDate() + " de " + MESES[now.getMonth()] + "<br>" + now.getFullYear() + "</span></div>" +
        E.say(parts) + '<p class="gc-open__hint">Peça um plano, uma explicação ou uma mudança.' + esc(cost) + "</p></div>";
    }
    function paintEmpty(p) {
      const E = CE();
      if (!E || !p) { emptyEl.className = "gc-empty"; return false; }
      const html = opening(p);
      if (html === helloSig && emptyEl.firstChild) return true;
      helloSig = html; if (hello) { hello.destroy(); hello = null; }
      emptyEl.className = "gc-empty gc-empty--open"; emptyEl.innerHTML = html;
      const m = emptyEl.querySelector("[data-hello]");
      if (g.ArmesAgents) { try { hello = g.ArmesAgents.create("chefe", { mount: m, size: 56, decorative: true }); } catch (e) { hello = null; } }
      else m.innerHTML = E.faceHTML("chefe", 56);
      return true;
    }
    function dropHello() { if (hello) { hello.destroy(); hello = null; } helloSig = ""; }

    /* ── o que o chefe está fazendo agora: embaixo de tudo (abaixo do checklist) enquanto o projeto trabalha.
       O blob do chefe anima conforme a ação (pensando, escrevendo, lendo, esperando você) e o tempo conta desde o começo do turno. ── */
    const nowEl = document.createElement("div"); nowEl.className = "gc-now ce"; nowEl.setAttribute("role", "status");
    nowEl.innerHTML = '<span class="gc-now__crew" data-now-crew><span class="gc-now__ag is-chefe" tabindex="0" data-now-me><span class="gc-now__say" aria-hidden="true" data-now-say></span><span class="gc-now__blob" aria-hidden="true" data-now-blob></span></span></span><span class="gc-now__t" data-now-t></span><span class="gc-now__s" data-now-s></span>' +
      '<div class="gc-tr" aria-live="off" data-tr hidden><span class="gc-tr__t" data-tr-t></span><button type="button" class="gc-tr__b" data-simples>Terminar mais simples</button><span class="gc-tr__s" role="status" data-tr-s></span></div>';
    let nowBlob = null, nowState = "", nowT0 = 0, nowTimer = 0, nowTxt = "";
    const dur = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s >= 60 ? Math.floor(s / 60) + " min " + (s % 60) + " s" : s + " s"; };
    function whatNow(p, lt, gs) {
      const ask = p.messages.some((m) => m.ask && !m.ask.picked && m.ask.pending && !String(m.ask.ref || "").startsWith("mcp-rota-"));   // cartão aberto pela lista de servidores: ninguém para por causa dele
      if (ask || p.benches.some((b) => b.state === "waiting")) return ["attention", "Esperando você"];
      const etapa = p.trabalho && comNiveis(p) ? p.trabalho.etapa : "";
      if (p.messages.some((m) => m.streaming && !m.bench)) return ["coding", escrevendo(etapa)];
      /* chat simples: com especialistas trabalhando, o chefe espera por eles (as ações deles não são do chefe) */
      if (p.equipe && (p.equipe.agentes || []).some((a) => a.state === "working")) return ["thinking", "Esperando a equipe"];
      /* a última ação do próprio chefe (as das bancadas e dos especialistas aparecem com eles) */
      const ev = (p._chat && p._chat.ev) || [];
      let last = null;
      for (let i = ev.length - 1; i >= 0 && i >= ev.length - 40; i--) { if (ev[i].kind === "tool" && !ev[i].bench) { last = ev[i]; break; } }
      /* só vale ação deste turno: a que veio antes da sua última mensagem (fora da fila) é do turno anterior */
      const me = [...p.messages].reverse().find((m) => m.from === "me" && !naFila(m)), t0 = me ? mts(me) : 0;
      if (last && last.ts < t0) last = null;
      if (last && Date.now() - last.ts < 15000) {
        const n = last.name;
        if (n === "bash" || n === "rodar_comando") return ["coding", "Rodando um comando"];
        if (n === "write_file" || n === "edit_file") return ["coding", "Escrevendo arquivos"];
        if (n === "read_file" || n === "list_dir" || n === "ver_imagem" || n === "mapa" || n === "memoria" || n === "usar_skill") return ["reading", "Lendo arquivos"];
        if (n === "grep" || n === "glob") return ["reading", "Procurando nos arquivos"];
        if (n === "web_buscar" || n === "web_ler" || n === "analisar_site") return ["reading", "Pesquisando na web"];
        if (n === "capturar_tela" || n === "analisar_imagem") return ["reading", "Conferindo a tela"];
        if (n === "contrato") return ["thinking", "Escrevendo o contrato"];
        if (n === "tarefas" || n === "definir_tarefas") return ["thinking", "Organizando as tarefas"];
        if (n === "delegar") return ["thinking", "Distribuindo o trabalho"];
      }
      if (lt) return ["thinking", lt];
      const run = p.benches.filter((b) => b.state === "running");
      if (run.length) return ["coding", run.length === 1 ? "A bancada " + run[0].name + " está trabalhando" : run.length + " bancadas trabalhando"];
      return ["thinking", "Trabalhando no pedido"];
    }
    let acaoEm = 0;   // hora do último clique num botão do recibo (Continuar, Consertar): também recomeça a conta
    function paintNow(p, lt, gs) {
      if (!p) { stopNow(); return; }
      if (nowT0) nowT0 = Math.max(nowT0, respostaEm(p.messages), acaoEm);   // a hora da resposta chega depois da primeira pintura
      else {
        /* o turno começa na sua última mensagem ou resposta a um cartão (se é recente); sem ela, agora */
        const t = Math.max(respostaEm(p.messages), acaoEm, ...p.messages.map((m) => (m.from === "me" ? mts(m) : 0)));
        nowT0 = t && Date.now() - t < 6 * 3600e3 ? t : Date.now();
        clearInterval(nowTimer); nowTimer = setInterval(() => {   // o tempo anda e a ação velha (mais de 15 s) sai
          if (st.dead) { stopNow(); return; }
          const q = proj(), lt2 = liveTyping();
          /* o projeto parou e nenhum evento redesenhou a conversa: a linha sai e o relógio para */
          if (!q || (LIVE() && !AD.core.busy(q.id) && !lt2)) { stopNow(); render(); return; }
          if (nowEl.isConnected) paintNow(q, lt2);
        }, 1000);
      }
      const w = whatNow(p, lt, gs);
      if (!nowBlob && g.ArmesAgents) { try { nowBlob = g.ArmesAgents.create("chefe", { mount: nowEl.querySelector("[data-now-blob]"), size: 34, state: w[0], decorative: true }); nowState = w[0]; } catch (e) { nowBlob = null; } }
      if (nowBlob && nowState !== w[0]) { try { nowBlob.setState(w[0]); } catch (e) {} nowState = w[0]; }
      if (!nowBlob && !g.ArmesAgents && CE() && !nowEl.querySelector("[data-now-blob]").firstChild) nowEl.querySelector("[data-now-blob]").innerHTML = CE().faceHTML("chefe", 34);
      if (nowTxt !== w[1]) {
        nowTxt = w[1]; nowEl.querySelector("[data-now-t]").textContent = w[1];
        nowEl.querySelector("[data-now-say]").textContent = "Chefe: " + w[1];
        nowEl.querySelector("[data-now-me]").setAttribute("aria-label", "Chefe do projeto: " + w[1]);
      }
      paintCrew(p); paintTrab(p);
      nowEl.querySelector("[data-now-s]").textContent = dur(Date.now() - nowT0);
    }
    /* chat simples com níveis: em que nível e etapa o trabalho está, quem trabalha e quanto já gastou. O Parar é o de sempre (data-stop) */
    function paintTrab(p) {
      const box = nowEl.querySelector("[data-tr]"), t = p.trabalho, on = !!(t && comNiveis(p));
      nowEl.classList.toggle("tem-tr", on); box.hidden = !on; if (!on) return;
      const por = (s, v) => { const el = box.querySelector(s); if (el.textContent !== v) el.textContent = v; };   // só quando muda: não tira o foco nem a seleção
      const n = ((p.equipe && p.equipe.agentes) || []).filter((a) => a.state === "working" || a.state === "waiting").length, fechando = !!t.simplificar || simplificados.has(t.id);
      por("[data-tr-t]", trabalhoTxt(t, n, p.niveis, t.nivel === "maximo" ? planoDoTrabalho(t, p.messages) : null));
      por("[data-tr-s]", fechando ? "Vou fechar com o que já está feito: sem novas delegações, sem novas correções e sem revisão." : "");
      box.querySelector("[data-tr-s]").hidden = !fechando;
      box.querySelector("[data-simples]").hidden = fechando || !!(t.estado && t.estado !== "rodando");
    }
    /* agentes trabalhando agora (bancadas rodando ou esperando você): um blob cada, ao lado do chefe; no hover (ou no foco)
       o balão diz quem é e o que está fazendo; o clique abre a bancada. Quem terminou sai da linha */
    const nowCrew = new Map(), AG_NOME = { "verificador-design": "Verificador de design", "infra-front": "Infra do front" };
    function paintCrew(p) {
      const E = CE(), box = nowEl.querySelector("[data-now-crew]"); if (!E) return;
      const want = [];
      p.benches.forEach((b) => { if (b.state === "running" || b.state === "waiting") (b.agents || []).forEach((a) => { if (a.state === "working" || a.state === "waiting") want.push({ k: b.id + "/" + a.id, b, a }); }); });
      // chat simples: os especialistas chamados pelo chefe (clique para parar só aquele)
      if (p.equipe) (p.equipe.agentes || []).forEach((a) => { if (a.state === "working" || a.state === "waiting") want.push({ k: "conversa/" + a.id, b: { id: "conversa", name: "Equipe", conversa: true }, a }); });
      const keys = new Set(want.map((x) => x.k));
      nowCrew.forEach((c, k) => { if (!keys.has(k)) { dropAg(c); nowCrew.delete(k); } });
      want.forEach(({ k, b, a }) => {
        const role = E.roleOf(a), r = E.ROLE[role] || E.ROLE.chefe, st = E.AST[a.state] || "idle", s = E.ST[st] || E.ST.idle;
        let c = nowCrew.get(k);
        if (!c) {
          const el = document.createElement("button"); el.type = "button"; el.className = "gc-now__ag"; el.style.setProperty("--c", "var(--agent-" + r[1] + ")");
          el.innerHTML = '<span class="gc-now__say" aria-hidden="true"></span><span class="gc-now__blob" aria-hidden="true"></span>';
          box.appendChild(el);
          const mount = el.querySelector(".gc-now__blob"); let blob = null;
          if (g.ArmesAgents) { try { blob = g.ArmesAgents.create(role, { mount, size: 30, state: st, decorative: true }); } catch (e) { blob = null; } }
          if (!blob) mount.innerHTML = E.faceHTML(role, 30);
          if (b.conversa) el.addEventListener("click", () => { el.disabled = true; AD.core.pararAgente(p.id, a.id).catch(() => { el.disabled = false; }); });
          else el.addEventListener("click", () => AD.emit("open-tab", { projectId: p.id, id: "b:" + b.id }));
          c = { el, blob, st }; nowCrew.set(k, c);
        }
        if (c.blob && c.st !== st) { try { c.blob.setState(st); } catch (e) {} }
        c.st = st; c.el.dataset.st = st;
        const nome = a.nome || AG_NOME[a.id] || (a.id && !/^executar/.test(a.id) ? a.id.charAt(0).toUpperCase() + a.id.slice(1).replace(/-/g, " ") : r[0]);   // nó genérico do workflow: o nome do papel
        const txt = b.conversa ? (a.task || nome + ": " + s[1]) : nome + " · " + b.name + ": " + (a.task || s[1]);
        const say = c.el.querySelector(".gc-now__say"); if (say.textContent !== txt) say.textContent = txt;
        c.el.setAttribute("aria-label", txt + (b.conversa ? ". Parar " + nome : ". Abrir a bancada"));
        if (b.conversa) c.el.title = "Clique para parar " + nome;
      });
    }
    function dropAg(c) { if (c.blob) { try { c.blob.destroy(); } catch (e) {} } c.el.remove(); }
    function stopNow() {
      nowCrew.forEach(dropAg); nowCrew.clear();
      nowT0 = 0; clearInterval(nowTimer); nowTimer = 0; nowTxt = ""; nowState = "";
      if (nowBlob) { try { nowBlob.destroy(); } catch (e) {} nowBlob = null; }
      nowEl.querySelector("[data-now-blob]").textContent = "";
    }

    function render(quiet) {
      if (st.dead) return;
      if (floating && !st.open) { st.dirty = true; return; }
      st.dirty = false;
      const was = st.ready; if (quiet) st.ready = false;
      if (!(st.conv && st.conv.live != null)) liveEl = liveText = null;
      const p = proj(), c = st.conv, msgs = p ? p.messages : [], want = [];
      const lt = liveTyping();
      const keep = new Set();
      if (LIVE()) {
        const gs = p && CE() ? gruposDe(p._chat && p._chat.ev, msgs) : new Map();
        const viva = (m) => m.streaming && p.modo === "conversa";   // chat simples: a frase ao vivo pode virar narração; as ações seguem abertas até a resposta chegar
        let li = msgs.length - 1; while (li >= 0 && (msgs[li].system || viva(msgs[li]))) li--;   // o aviso do sistema não abre grupo (gruposDe)
        const lastKey = li >= 0 ? mkey(msgs[li], li) : "^", busy = !!(p && AD.core.busy(p.id));
        /* fim da conversa, como no Claude Code: o checklist de quem trabalha, o que o chefe faz agora e, por último, a
           pergunta aberta (ela tem prioridade). Respondida, a pergunta volta ao lugar dela e sobe com a conversa */
        let pinned = null;
        const abertas = msgs.filter((m) => m.ask && !m.ask.picked);
        const act = (k) => {
          const gp = gs.get(k); if (!gp || !(gp.tools.length || gp.benches.size)) return;
          /* vivo: o último grupo, ou o de uma bancada que segue rodando (o chefe pode ter respondido no meio) */
          const live = busy && (k === lastKey || [...gp.benches.values()].some((b) => b.state === "running" || b.state === "waiting"));
          const el = actNode(gp, live), v = acts.get(k);
          keep.add(k);
          if (v.body || el.querySelector("[data-trail]").firstChild || el.querySelector("[data-files]").firstChild) want.push(el);   // sem ações nem arquivos (só a bancada no grupo): nada a mostrar
          if (v.ckSig && live) pinned = v.ck;
        };
        if (!msgs.length && !lt && !gs.size) {
          if (!paintEmpty(p)) emptyEl.innerHTML = "<h3>Chefe do projeto" + (p ? " " + esc(p.name) : "") + "</h3><p>Ele conhece o estado deste projeto e coordena as bancadas. Peça um plano, uma explicação ou uma mudança.</p>";
          want.push(emptyEl);
        } else {
          const ord = ordemRespondidas(msgs);
          act("^"); msgs.forEach((m, i) => {
            if (!abertas.includes(m) && !ord.movidas.has(m) && !ord.ocultas.has(m) && !vazia(m)) want.push(nodeFor(m));
            (ord.depois.get(i) || []).forEach((c) => want.push(nodeFor(c)));
            act(mkey(m, i));
          });
          if (pinned) want.push(pinned);
          /* só esperando você (nada roda, nada se escreve): a pergunta fala por si, sem o "Esperando você" em cima */
          const esperando = abertas.length && !lt && !p.benches.some((b) => b.state === "running") && !msgs.some((m) => m.streaming);
          if ((busy || lt) && !esperando) { paintNow(p, lt, gs); want.push(nowEl); } else if (esperando) stopNow();
          abertas.forEach((m) => want.push(nodeFor(m)));
        }
        if (!busy && !lt) stopNow();
      } else if (!msgs.length && !(c && (c.typing || c.live != null))) {
        if (!paintEmpty(p)) emptyEl.innerHTML = "<h3>Chefe do projeto" + (p ? " " + esc(p.name) : "") + "</h3><p>Peça um resumo, um diagrama ou uma decisão. Eu apresento o resultado aqui e nas outras telas.</p>";
        want.push(emptyEl);
      } else {
        msgs.forEach((m) => want.push(nodeFor(m)));
        if (c.typing) { typEl.textContent = c.typing; want.push(typEl); }
        if (c.live != null) { want.push(liveNode()); liveText.data = c.live; }
      }
      patch(want);
      if (!emptyEl.isConnected) dropHello();
      acts.forEach((v, k) => { if (!keep.has(k)) { dropAct(v); acts.delete(k); } });
      const alive = new Set(msgs); els.forEach((el, m) => { if (!alive.has(m)) els.delete(m); });
      st.ready = was;
      previews(); afePreviews();
    }
    function sugg() {
      if (LIVE()) { suggEl.hidden = true; suggEl.textContent = ""; return; }   // no app não há sugestões acima da caixa de texto
      const busy = !!(st.conv && st.conv.busy);
      const pk = proj() && proj().kind;
      suggEl.innerHTML = (LIVE() ? SUGGEST_KIND[pk] || SUGGEST_LIVE : SUGGEST).map((s) => '<button type="button" data-s="' + esc(s) + '"' + (busy ? " disabled" : "") + ">" + esc(s) + "</button>").join("");
    }
    /* ── modo real: aviso único acima da caixa de mensagem (erro, ligação caída, aviso do núcleo, modo demonstração) ── */
    let noteKey = "";
    function paintNote() {
      if (!LIVE() || st.dead) return;
      const p = proj(), down = AD.conn && AD.conn.state === "down", n = p && p._notice, h = AD.health;
      let lvl = null, txt = "", act = "";
      if (st.err) { lvl = "err"; txt = st.err; }
      else if (down) { lvl = "err"; txt = AD.conn.error || "Sem conexão com o núcleo do Armes."; }
      else if (n) { lvl = n.level === "err" ? "err" : "warn"; txt = n.text; if (/chave|saldo/i.test(txt)) act = '<a href="#/settings">Abrir configurações</a>'; }
      else if (st.ajustePlano) { lvl = "info"; txt = "Escreva no chat o que ajustar no plano…"; }
      else if (st.flash) { lvl = "info"; txt = st.flash; }
      else if (semSaldo() && g.UsoMes) { lvl = "warn"; txt = g.UsoMes.aviso(AD.usoMes); act = '<a href="#/settings/modelos?limite">Mudar o limite</a>'; }
      else if (h && h.semChave === true) { lvl = "info"; txt = "Sem a chave do OpenRouter, a IA não responde."; act = '<a href="#/settings">Adicionar chave</a>'; }
      const key = lvl + "|" + txt + "|" + act;
      if (key === noteKey) return; noteKey = key;
      noteEl.hidden = !lvl; noteEl.className = "gc-note" + (lvl ? " is-" + lvl : "");
      noteEl.setAttribute("role", lvl === "err" ? "alert" : "status");
      noteEl.innerHTML = lvl ? ico(lvl === "info" ? "info" : "warning", 14) + "<span>" + esc(txt) + (act ? " " + act : "") + "</span>" + (st.err ? '<button type="button" class="gc-note__x" data-note-x aria-label="Fechar aviso" title="Fechar aviso">' + ico("close", 12) + "</button>" : "") : "";
    }
    function liveErr(t) { st.err = t || null; paintNote(); }
    function say(t) { st.flash = t; paintNote(); clearTimeout(st.flashT); st.flashT = later(() => { st.flash = null; paintNote(); }, 5000); }
    function moodLive() {
      const p = proj(); if (!p) return;
      const streaming = p.messages.some((m) => m.streaming && !m.bench), lt = liveTyping();
      mood(streaming ? "coding" : lt ? "thinking" : "idle");
      if (streaming || lt) log.setAttribute("aria-busy", "true"); else log.removeAttribute("aria-busy");
    }
    function liveMsg(d) {
      if (st.dead) return;
      if (d.kind === "tick" && d.msg) {
        if (hidden()) { st.dirty = true; return; }
        const el = els.get(d.msg), lv = el && el.isConnected && el.querySelector("[data-live]");
        if (lv && lv.hasAttribute("data-md")) {   // formatar custa mais que escrever: no máximo ~12 vezes por segundo
          if (!lv._t) lv._t = later(() => { lv._t = 0; if (st.dead || !d.msg.streaming || !lv.isConnected) return; lv.innerHTML = mdOf(d.msg.t); if (st.stick) toEnd(); }, 80);
          return;
        }
        if (lv) { lv.textContent = d.msg.t; if (st.stick) toEnd(); return; }
      }
      if (d.kind === "new" && d.msg && d.msg.from === "me") { st.err = null; st.ajustePlano = false; }
      if (d.kind === "new" && d.msg && d.msg.ask) st.sobre = false;   // cartão novo: é ele que você precisa ver
      if (d.msg && d.msg.ask && d.msg.ask.kind === "approval" && d.msg.ask.picked && d.msg.ask.picked !== "Pedir ajuste") st.ajustePlano = false;
      render(); head(); fit(); syncAsks(); moodLive(); paintNote();
      if (!st.stick || hidden()) return;
      /* o plano novo é mais alto que a tela: quem acompanhava o fim vê o começo dele, e não só os botões */
      const plano = d.kind === "new" && d.msg && d.msg.ask && d.msg.ask.plano && !d.msg.ask.picked && els.get(d.msg);
      if (plano) { st.stick = false; plano.scrollIntoView({ block: "start" }); } else toEnd();
    }
    function head() {
      const p = proj(), busy = !!(st.conv && st.conv.busy);
      if (LIVE()) root.querySelectorAll("[data-stop]").forEach((b) => { b.hidden = !(p && AD.core.busy(p.id)); });
      $("[data-name]").textContent = p ? p.name : "Sem projeto";
      /* com quem se fala: rótulo visível e nome acessível (o chat global é outro painel, com o rótulo "Chat global") */
      $("[data-gc-role]").textContent = p ? "Chefe do projeto · " + p.name : "Chefe do projeto";
      root.setAttribute("aria-label", p ? "Chat com o chefe do projeto " + p.name : "Chat com o chefe do projeto");
      newBtn.disabled = busy || !(p && p.messages.length);
      if (newBtn.disabled && !confirmEl.hidden) askNew(false);
      sugg();
    }
    function fit() {
      input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px";
      const p = proj(), meus = p ? atts.filter((a) => a.pid === p.id) : [];
      sendBtn.disabled = !!(st.conv && st.conv.busy) || !p || meus.some((a) => a.st === "up") || !(input.value.trim() || meus.some((a) => a.st === "ok"));
    }
    /* imagens coladas (ou soltas) na caixa de mensagem: sobem na hora para referencias/ e vão com a mensagem; o chefe as vê */
    function drawAtts() {
      const p = proj();
      for (let i = atts.length - 1; i >= 0; i--) if (!p || atts[i].pid !== p.id) { URL.revokeObjectURL(atts[i].url); atts.splice(i, 1); }   // trocou de projeto: as do outro saem
      attsEl.innerHTML = atts.map((a) => '<div class="gc-att' + (a.st !== "ok" ? " is-" + a.st : "") + '" role="listitem">' +
        '<img src="' + esc(a.url) + '" alt="' + esc(a.nome) + '">' +
        (a.st === "up" ? '<span class="gc-att__st">Enviando…</span>' : a.st === "err" ? '<span class="gc-att__st" role="alert">' + esc(a.err || "Não enviada") + "</span>" : "") +
        '<button type="button" class="gc-att__x" data-att-x="' + a.id + '" aria-label="Remover ' + esc(a.nome) + '" title="Remover ' + esc(a.nome) + '">' + ico("close", 12) + "</button></div>").join("");
      fit();
    }
    function colar(files) {
      const p = proj(); if (!p) return;
      [...files].forEach((f) => {
        if (!IMG_OK.test(f.type)) return;
        const a = { id: ++attSeq, pid: p.id, nome: f.name || "imagem.png", url: URL.createObjectURL(f), st: "up" };
        if (atts.filter((x) => x.pid === p.id).length >= ANEXOS_MAX) { URL.revokeObjectURL(a.url); flash("No máximo " + ANEXOS_MAX + " imagens por mensagem."); return; }
        atts.push(a);
        if (f.size > ANEXO_MAX) { a.st = "err"; a.err = "Maior que 8 MB"; return; }
        if (!LIVE()) { a.caminho = "referencias/" + a.nome; a.st = "ok"; return; }   // catálogo: só mostra
        const rd = new FileReader(), fim = () => { if (atts.includes(a)) drawAtts(); };
        rd.onload = () => AD.core.anexarReferencia(p.id, a.nome, String(rd.result)).then(
          (r) => { a.caminho = r.caminho; a.st = "ok"; },
          (err) => { a.st = "err"; a.err = (err && err.message) || "Não enviada"; }
        ).finally(fim);
        rd.onerror = () => { a.st = "err"; a.err = "Não consegui ler"; fim(); };
        rd.readAsDataURL(f);
      });
      drawAtts();
    }
    function flash(t) { noteEl.textContent = t; noteEl.className = "gc-note is-err"; noteEl.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { noteEl.hidden = true; }, 4000); }
    attsEl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-att-x]"); if (!b) return;
      const i = atts.findIndex((a) => String(a.id) === b.dataset.attX); if (i < 0) return;
      URL.revokeObjectURL(atts[i].url); atts.splice(i, 1); drawAtts(); input.focus();
    });
    input.addEventListener("paste", (e) => {
      const fs = [...((e.clipboardData && e.clipboardData.files) || [])].filter((f) => IMG_OK.test(f.type));
      if (!fs.length) return;
      if (!e.clipboardData.getData("text/plain")) e.preventDefault();   // só imagem: nada de texto para colar
      colar(fs);
    });
    const form = $("[data-form]");
    form.addEventListener("dragover", (e) => { if (e.dataTransfer && [...e.dataTransfer.items].some((i) => i.kind === "file")) { e.preventDefault(); form.classList.add("is-drop"); } });
    form.addEventListener("dragleave", (e) => { if (!form.contains(e.relatedTarget)) form.classList.remove("is-drop"); });
    form.addEventListener("drop", (e) => { form.classList.remove("is-drop"); if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); colar(e.dataTransfer.files); } });
    /* rolagem: instantânea (smooth brigaria com a escrita a cada 22 ms); só acompanha se o usuário está no fim */
    /* o fim da conversa. Você escreveu com um cartão aberto (st.sobre): ele continua embaixo de tudo, e o que interessa é o que vem logo
       acima dele. Rolar até o cartão volta ao fim de sempre */
    function fimDe() {
      const max = log.scrollHeight - log.clientHeight, p = st.sobre && proj(), m = p && p.messages.find((x) => x.ask && !x.ask.picked), el = m && els.get(m);
      if (!el || !el.isConnected) { st.sobre = false; return max; }
      return Math.max(0, Math.min(max, log.scrollTop + el.getBoundingClientRect().top - log.getBoundingClientRect().bottom + SOBRE_PX));
    }
    const toEnd = () => { log.scrollTop = fimDe(); };
    const hidden = () => floating && !st.open;
    log.addEventListener("scroll", () => {
      if (ro && log.clientWidth !== larg) return;   // a largura mudou e o navegador ajustou a rolagem: não foi você que saiu do fim
      if (st.sobre && log.scrollTop > fimDe() + STICK_PX) st.sobre = false;
      st.stick = fimDe() - log.scrollTop < STICK_PX;
    }, { passive: true });
    let larg = 0;
    const ro = g.ResizeObserver ? new ResizeObserver(() => {
      if (log.clientWidth !== larg) { larg = log.clientWidth; fit(); }   // outra largura, outra quebra de linha: a caixa de texto muda de altura
      if (st.stick && !hidden()) toEnd();
    }) : null; if (ro) ro.observe(log);
    /* imagens anexadas a um cartão (descoberta em fases): enviadas na hora para referencias/, os caminhos vão em anexos */
    const ANEXO_MAX = 8 * 1024 * 1024, ANEXOS_MAX = 6, anexosEl = new WeakMap();
    const anexosDe = (card) => { let a = anexosEl.get(card); if (!a) { a = { caminhos: [], subindo: 0 }; anexosEl.set(card, a); } return a; };
    function anexar(card, files) {
      const p = proj(), a = anexosDe(card), ul = card.querySelector("[data-files]");
      const item = (nome, st) => { const li = document.createElement("li"); li.className = "gask__file" + (st ? " is-" + st : ""); li.textContent = nome; ul.appendChild(li); return li; };
      [...files].forEach((f) => {
        if (a.caminhos.length + a.subindo >= ANEXOS_MAX) { item(f.name + ": no máximo " + ANEXOS_MAX + " imagens", "err"); return; }
        if (f.size > ANEXO_MAX) { item(f.name + ": maior que 8 MB", "err"); return; }
        const li = item(f.name + " · enviando…", "up");
        if (!LIVE() || !p) { a.caminhos.push("referencias/" + f.name); li.textContent = f.name; li.className = "gask__file"; syncAsks(); return; }   // catálogo: só mostra
        a.subindo++; syncAsks();
        const rd = new FileReader();
        rd.onload = () => AD.core.anexarReferencia(p.id, f.name, String(rd.result)).then(
          (r) => { a.caminhos.push(r.caminho); li.textContent = f.name; li.className = "gask__file"; li.title = r.caminho; },
          (err) => { li.textContent = f.name + ": " + ((err && err.message) || "não consegui enviar"); li.className = "gask__file is-err"; }
        ).finally(() => { a.subindo--; syncAsks(); });
        rd.onerror = () => { a.subindo--; li.textContent = f.name + ": não consegui ler"; li.className = "gask__file is-err"; syncAsks(); };
        rd.readAsDataURL(f);
      });
    }
    /* aprovação de fase aberta (ou ajuste de plano em andamento): a caixa de mensagem lembra o que escrever */
    const PH = input.getAttribute("placeholder");
    function faseAberta() { const p = proj(); return p ? [...(p.messages || [])].reverse().find((m) => m.ask && m.ask.kind === "phase" && !m.ask.picked) : null; }
    function syncPlaceholder() {
      if (st.ajustePlano) { input.setAttribute("placeholder", "Escreva no chat o que ajustar no plano…"); return; }
      const m = LIVE() ? faseAberta() : null, f = m && (String(m.ask.q || "").match(/“(.+)”/) || [])[1];
      input.setAttribute("placeholder", m ? "Peça ao chefe um ajuste em " + (f ? "“" + f + "”" : "a fase") + " ou pergunte algo" : PH);
    }
    function pedirAjuste(m) { syncPlaceholder(); input.focus(); st.stick = true; }
    function pedirAjustePlano() { st.ajustePlano = true; syncPlaceholder(); paintNote(); input.focus({ preventScroll: true }); st.stick = true; }
    function syncAsks() { syncPlaceholder(); const busy = !!(st.conv && st.conv.busy); root.querySelectorAll("[data-ok]").forEach((b) => { const card = b.closest(".gask"); const txt = card.querySelector("[data-txt]"), att = anexosDe(card); b.disabled = busy || att.subindo > 0 || !(card.querySelector('[data-o][aria-pressed="true"]') || (txt && txt.value.trim()) || att.caminhos.length); }); }

    /* reação ao que a conversa faz (vale para qualquer tela montada) */
    function onConv(kind) {
      if (st.dead) return;
      const c = st.conv;
      if (kind === "tick") { if (hidden()) return; if (liveText) liveText.data = c.live; if (st.stick) toEnd(); return; }
      if (kind === "typing") { mood("thinking"); log.setAttribute("aria-busy", "true"); }
      else if (kind === "live") mood("coding");
      else if (kind === "done") { mood("idle"); log.removeAttribute("aria-busy"); const p = proj(); if (p && !hidden()) adopt(p.messages[p.messages.length - 1]); }
      head(); fit(); render();
      if (kind === "done") syncAsks();
      if (st.stick && !hidden()) toEnd();
    }

    /* o gasto do mês mudou com um plano esperando o ok: só o custo é trocado, sem tirar o cursor do recado */
    const saldoNoPlano = () => log.querySelectorAll(".plc").forEach((c) => { const m = msgOf(c); if (m && !m.ask.picked && c.querySelector("[data-act]")) g.PlanoCard.saldo(c, m.ask.plano, restante()); });

    /* o que falta num cartão, dito nele mesmo, logo acima dos botões; "" tira o aviso */
    function avisoNoCartao(card, txt) {
      let el = card.querySelector("[data-falta]");
      if (!txt) { if (el) el.remove(); return; }
      if (!el) { el = document.createElement("p"); el.className = "gask__warn"; el.setAttribute("role", "alert"); el.setAttribute("data-falta", ""); card.insertBefore(el, card.querySelector(".gask__opts")); }
      el.innerHTML = '<span class="gask__warn-i" aria-hidden="true">' + ico("warning", 14) + "</span><span>" + esc(txt) + "</span>";
    }

    /* ── Mudar o contrato (Extra e Máximo): a caixa de texto já começa com "Mudar o contrato: " e, com esse começo, o envio vai para o
       trabalho do contrato, e não como mensagem nova. Apagar o começo desiste. O trabalho fica na conversa, como o rascunho ── */
    const MUDAR = (g.ContratoCard && g.ContratoCard.MUDAR) || "Mudar o contrato: ";
    function pedirMudanca(tid) {
      const c = st.conv; if (!c) return;
      c.mudar = tid;
      if (!input.value.startsWith(MUDAR)) input.value = MUDAR + input.value;
      c.draft = input.value; fecharArroba(); fit(); liveErr(null);
      input.focus({ preventScroll: true }); input.setSelectionRange(input.value.length, input.value.length);
    }
    /* true = o texto era um pedido de mudança e já foi tratado aqui */
    function mudarContrato(p, c, text, imagens) {
      const tid = c.mudar; if (!tid) return false;
      if (!text.startsWith(MUDAR.trim())) { c.mudar = null; return false; }
      const oque = text.slice(MUDAR.trim().length).trim();
      if (!oque) { liveErr("Escreva o que mudar no contrato."); return true; }
      if (imagens) { liveErr("O pedido de mudança vai só com texto. Tire as imagens para enviar."); return true; }
      c.mudar = null; c.draft = input.value = ""; fecharArroba(); fit(); liveErr(null); st.stick = true;
      AD.core.acaoTrabalho(p.id, tid, "mudar-contrato", oque).then(() => { if (!st.dead && st.conv === c) say("Pedido de mudança enviado ao Chefe."); }, (err) => {
        /* recusado: o que você escreveu volta para a caixa, antes do que tiver começado a escrever depois */
        c.mudar = tid; c.draft = MUDAR + oque + (c.draft ? "\n" + c.draft : "");
        if (st.dead || st.conv !== c) return;
        input.value = c.draft; fit(); liveErr(err.message || "Não consegui mudar o contrato.");
      });
      return true;
    }

    /* ── envio ── */
    function send(text) {
      const p = proj(), c = st.conv; text = (text || "").trim();
      const meus = p ? atts.filter((a) => a.pid === p.id) : [];
      if (meus.some((a) => a.st === "up")) return;   // ainda subindo: o botão fica desligado até terminar
      const ax = meus.filter((a) => a.st === "ok");
      if (!text && ax.length) text = ax.length > 1 ? "Imagens de referência." : "Imagem de referência.";
      if (!p || !c || !text || c.busy) return;
      const tirar = () => { meus.forEach((a) => atts.splice(atts.indexOf(a), 1)); drawAtts(); };
      if (LIVE() && mudarContrato(p, c, text, ax.length)) return;
      if (LIVE()) {   // modo real: POST /messages; a mensagem aparece na hora e a resposta chega pelo SSE (com o núcleo ocupado, ela entra na fila)
        const sel = st.selection.map((x) => x.title).filter(Boolean);
        const body = sel.length ? text + "\n\n(Contexto do quadro: " + sel.join(", ") + ")" : text;
        input.value = ""; c.draft = ""; st.stick = st.sobre = true; fecharArroba();
        if (st.ajustePlano) { st.ajustePlano = false; syncPlaceholder(); paintNote(); }
        const nv = escolhaNivel(p);   // com níveis, o modelo é decidido em Configurações, e não por mensagem
        AD.core.send(p.id, body, nv ? null : tierNow(), ax.map((a) => a.caminho), escolhaModelo(), nv).catch(() => {});
        if (nv) nmenu.enviada();
        meus.forEach((a) => URL.revokeObjectURL(a.url)); tirar();
        fit(); return;
      }
      if (st.ajustePlano) { st.ajustePlano = false; syncPlaceholder(); }
      const ctx = ctxNow(), ids = selIds(), m = { from: "me", t: text }; if (ids.length) m.ctx = ids;
      if (ax.length) { m.anexos = ax.map((a) => a.caminho); m._thumbs = ax.map((a) => a.url); }
      tirar();
      p.messages.push(m); input.value = ""; c.draft = ""; st.stick = true;
      if (!confirmEl.hidden) askNew(false);
      AD.account(p, { type: "me", chars: text.length });
      reply(c, p, mockAI(text, p, ctx, ids.length), (p.benches.find((b) => b.id === ctx.benchId) || p.benches[0] || {}).id);
      fit();
    }

    /* ── @especialista (chat simples com níveis): a lista abre ao escrever @ e ajuda a acertar o nome ── */
    const arrEl = $("[data-arr]"), arr = { l: [], at: -1 };
    function desenharArroba() {
      arrEl.innerHTML = arrobaHtml(arr.l, arr.at, arrEl.id);
      if (arr.at < 0) { input.removeAttribute("aria-activedescendant"); return; }
      input.setAttribute("aria-activedescendant", arrEl.id + "-" + arr.at);
      arrEl.children[arr.at].scrollIntoView({ block: "nearest" });
    }
    function fecharArroba() {
      if (arrEl.hidden) return;
      arrEl.hidden = true; arr.l = []; arr.at = -1;
      ["aria-activedescendant", "aria-controls", "aria-autocomplete"].forEach((a) => input.removeAttribute(a));
    }
    function abrirArroba() {
      const p = proj(), t = comNiveis(p) && input.selectionStart === input.selectionEnd ? termoArroba(input.value, input.selectionStart) : null;
      const l = t ? acharEspecialistas(p.especialistas, t.q) : [];
      if (!l.length) { fecharArroba(); return; }
      arr.l = l; arr.at = l.findIndex((e) => e.disponivel !== false); arrEl.hidden = false;
      input.setAttribute("aria-controls", arrEl.id); input.setAttribute("aria-autocomplete", "list");
      desenharArroba();
    }
    function escolherArroba(i) {
      const e = arr.l[i], pos = input.selectionStart, t = termoArroba(input.value, pos);
      if (!e || e.disponivel === false) return;
      fecharArroba(); if (!t) return;
      const antes = input.value.slice(0, t.ini) + "@" + e.id + " ";
      input.value = antes + input.value.slice(pos).replace(/^ /, ""); input.setSelectionRange(antes.length, antes.length);
      if (st.conv) st.conv.draft = input.value;
      fit(); input.focus({ preventScroll: true });
    }
    arrEl.addEventListener("mousedown", (e) => e.preventDefault());   // o clique não tira o cursor da caixa de texto
    arrEl.addEventListener("click", (e) => { const li = e.target.closest("[data-esp]"); if (li) escolherArroba([...arrEl.children].indexOf(li)); });
    input.addEventListener("input", abrirArroba);
    input.addEventListener("click", abrirArroba);
    input.addEventListener("blur", fecharArroba);
    input.addEventListener("keydown", (e) => {
      if (arrEl.hidden || e.isComposing) return;
      const n = arr.l.length, tomar = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === "Escape") { tomar(); fecharArroba(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { tomar(); arr.at = e.key === "ArrowDown" ? (arr.at + 1) % n : (arr.at <= 0 ? n : arr.at) - 1; desenharArroba(); }
      else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey && arr.at >= 0) { tomar(); escolherArroba(arr.at); }
    });

    /* ── eventos da interface ── */
    /* arquivo, bancada ou agentes citados no chat abrem a aba no painel (quem hospeda escuta 'open-tab') */
    function openFrom(v, x) {
      const p = proj(); if (!p || !v) return;
      let id = v;
      if (v === "todos") id = "tree";
      else if (v === "agentes") { const b = x.closest("[data-bench]"); if (!b) return; id = "b:" + b.dataset.bench; }
      else if (!/^(b|f|d|a):|^(tree|summary)$/.test(v)) id = "f:" + v;
      if (LIVE() && AD.core.abrirArquivo && id.startsWith("f:")) {
        AD.core.abrirArquivo(p.id, id.slice(2)).then((erro) => { if (erro && !st.dead && st.pid === p.id) liveErr(erro); }); return;
      }
      AD.emit("open-tab", { projectId: p.id, id });
    }
    root.addEventListener("keydown", (e) => {
      if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches('.ce [role="link"][data-open]')) { e.preventDefault(); e.target.click(); }
    });
    root.addEventListener("click", (e) => {
      const t = e.target, p = proj(), c = st.conv;
      let x;
      if ((x = t.closest("[data-open-dec]"))) {
        if (p) AD.emit("open-tab", { projectId: p.id, id: "decisions" });
        return;
      }
      if ((x = t.closest(".ce [data-open], .ce-ent[data-open], .gask [data-open]"))) { e.stopPropagation(); openFrom(x.dataset.open, x); return; }
      if ((x = t.closest("[data-perm]"))) {
        const m = msgOf(x); if (!p || !m || !m.ask) return;
        x.closest(".ce-acts").querySelectorAll("button").forEach((b) => { b.disabled = true; });
        if (LIVE()) AD.core.decide(p.id, m, x.dataset.perm).then(() => { liveErr(null); input.focus({ preventScroll: true }); }, (err) => { liveErr(err.message || "Não consegui enviar a resposta."); x.closest(".ce-acts").querySelectorAll("button").forEach((b) => { b.disabled = false; }); });
        else { m.ask.picked = x.dataset.perm; render(); }
        return;
      }
      if ((x = t.closest("[data-tier-set]"))) { try { localStorage.setItem(tierKey(), x.dataset.tierSet); } catch (er) {} paintTier(); tierOpen(false, true); return; }
      if (t.closest("[data-tier]")) { tierOpen(tierMenu.hidden); return; }
      if (tierMenu && !tierMenu.hidden && !t.closest("[data-tiermenu]")) tierOpen(false);
      if ((x = t.closest("[data-s]"))) { send(x.dataset.s); return; }
      if ((x = t.closest("[data-retry]")) && LIVE()) {
        const m = msgOf(x); if (!p || !m) return;
        if (m.codigo === "nivel-bloqueado") { delete m.nivel; delete m.soNesta; delete m.ultracode; }   // o nível pedido não abre: vai com o do projeto
        x.disabled = true; AD.core.resend(p.id, m).catch(() => {}); return;
      }
      if ((x = t.closest("[data-contrato-mudar]")) && LIVE()) { const m = msgOf(x); if (p && m && m.trabalho) pedirMudanca(m.trabalho); return; }
      if ((x = t.closest("[data-tr-acao]")) && LIVE()) {
        const m = msgOf(x), tid = m && (m.trabalho || (m.recibo && m.recibo.trabalho)); if (!p || !tid) return;
        if (x.dataset.trAcao === "mudar-contrato") { pedirMudanca(tid); return; }   // precisa dizer o quê: escreve-se na caixa de texto
        const card = x.closest(".rc"), bs = [...card.querySelectorAll("[data-tr-acao]")];
        const religar = () => { bs.forEach((b) => { b.removeAttribute("aria-busy"); b.disabled = false; }); g.Recibo.saldo(card, semSaldo()); };
        bs.forEach((b) => { b.setAttribute("aria-busy", "true"); b.disabled = true; }); st.stick = true; liveErr(null); acaoEm = Date.now();
        AD.core.acaoTrabalho(p.id, tid, x.dataset.trAcao).then(() => { religar(); input.focus({ preventScroll: true }); }, (err) => { religar(); liveErr(err.message || "Não consegui fazer isso agora."); });
        return;
      }
      if ((x = t.closest("[data-simples]")) && LIVE()) {
        const tid = p && p.trabalho && p.trabalho.id; if (!tid) return;
        x.disabled = true; liveErr(null);
        AD.core.acaoTrabalho(p.id, tid, "simplificar").then(() => {
          x.disabled = false; simplificados.add(tid); const q = proj(); if (st.dead || !q) return;
          paintTrab(q); input.focus({ preventScroll: true });
        }, (err) => { x.disabled = false; liveErr(err.message || "Não consegui terminar mais simples."); });
        return;
      }
      if ((x = t.closest("[data-stop]")) && LIVE()) {
        if (!p) return; x.disabled = true;
        AD.core.stop(p.id).then((r) => { x.disabled = false; st.ajustePlano = false; syncPlaceholder(); liveErr(null); if (p.modo !== "conversa") say("Parei o que estava rodando" + (r && r.discarded ? " e descartei " + plural(r.discarded, "mensagem da fila", "mensagens da fila") : "") + "."); head(); input.focus({ preventScroll: true }); },
          (err) => { x.disabled = false; liveErr(err.message || "Não consegui parar."); });
        return;
      }
      if ((x = t.closest("[data-dg]"))) {
        const m = msgOf(x);
        if (m && m.diagram) AD.emit("open-diagram", { projectId: m.diagram.projectId, benchId: m.diagram.benchId, diagramId: m.diagram.id });
        return;
      }
      if ((x = t.closest("[data-o]"))) {
        const card = x.closest(".gask");
        if (card.hasAttribute("data-multi")) x.setAttribute("aria-pressed", x.getAttribute("aria-pressed") !== "true");   // escolha múltipla: cada opção liga e desliga
        else card.querySelectorAll("[data-o]").forEach((b) => b.setAttribute("aria-pressed", b === x));
        syncAsks(); return;
      }
      if ((x = t.closest("[data-fase]"))) {
        const m = msgOf(x), op = x.dataset.fase; if (!p || !m || !m.ask || m.ask.picked) return;
        if (op === "Pedir ajuste") { pedirAjuste(m); return; }
        const card = x.closest(".gask"), btns = card ? [...card.querySelectorAll("[data-fase]")] : [x];
        if (!LIVE()) {
          m.ask.picked = op;
          const b = p.benches.find((k) => k.id === (m.ask.bench || m.bench));
          if (b) { b.decisions.push({ q: m.ask.q, a: op }); if (m.ask.pending && b.state === "waiting" && !openAsk(p, b.id)) resume(p, b); }
          render(); input.focus({ preventScroll: true });
          AD.emit("decision", { projectId: p.id, benchId: b && b.id });
          return;
        }
        btns.forEach((b) => { b.disabled = true; }); st.stick = true;
        AD.core.decide(p.id, m, op, null).then(() => { liveErr(null); input.focus({ preventScroll: true }); }, (err) => { btns.forEach((b) => { b.disabled = false; }); liveErr(err.message || "Não consegui enviar a resposta."); });
        return;
      }
      if ((x = t.closest("[data-act]"))) {
        const m = msgOf(x), op = x.dataset.act; if (!p || !m || !m.ask || m.ask.picked) return;
        const card = x.closest(".gask"), btns = card ? [...card.querySelectorAll("[data-act]")] : [x];
        const isPlanAdjust = m.ask.kind === "approval" && op === "Pedir ajuste";
        let extra = null;
        if (m.ask.kind === "mcp" && g.McpView && card) {
          const liga = op === m.ask.opts[0], falta = liga ? g.McpView.falta(card, m.ask.opts[1]) : "";
          if (falta) { avisoNoCartao(card, falta); return; }
          m._marcados = g.McpView.marcados(card);
          if (liga) extra = { marcados: m._marcados };
        }
        if (m.ask.kind === "plano" && g.PlanoCard && card) {
          const txt = card.querySelector("[data-txt]"), r = respostaDoPlano(op, g.PlanoCard.marcados(card), txt ? txt.value.trim() : "");
          if (r.falta) { avisoNoCartao(card, r.falta); if (txt) txt.focus(); return; }
          extra = r.extra;
        }
        if (!LIVE()) {
          m.ask.picked = op;
          const b = p.benches.find((k) => k.id === (m.ask.bench || m.bench));
          if (b) { b.decisions.push({ q: m.ask.q, a: op }); if (m.ask.pending && b.state === "waiting" && !openAsk(p, b.id)) resume(p, b); }
          render();
          if (isPlanAdjust) pedirAjustePlano(); else input.focus({ preventScroll: true });
          AD.emit("decision", { projectId: p.id, benchId: b && b.id });
          return;
        }
        btns.forEach((b) => { b.disabled = true; }); st.stick = true;
        AD.core.decide(p.id, m, op, extra).then(() => { liveErr(null);
          if (isPlanAdjust) pedirAjustePlano(); else input.focus({ preventScroll: true });
        }, (err) => {
          btns.forEach((b) => { b.disabled = false; });
          liveErr(err.message || "Não consegui enviar a resposta.");
        });
        return;
      }
      if ((x = t.closest("[data-ok]"))) {
        const card = x.closest(".gask"), picks = [...card.querySelectorAll('[data-o][aria-pressed="true"]')].map((b) => b.dataset.o), m = msgOf(card);
        const txtEl = card.querySelector("[data-txt]"), texto = txtEl ? txtEl.value.trim() : "";
        const pick = picks.length ? { dataset: { o: picks.join("; ") } } : null;
        if (!p || !c || !m || (!pick && !texto && !anexosDe(card).caminhos.length) || c.busy) return;
        if (LIVE()) {   // modo real: POST /decision (menu envia o pedido ao chat; aprovação e permissão destravam o núcleo)
          x.disabled = true; st.stick = true;
          const att = anexosDe(card), extra = m.ask.multipla || m.ask.livre || m.ask.anexos ? { texto: texto || undefined, anexos: att.caminhos } : null;
          if (att.subindo) { x.disabled = false; return; }
          const ans = m.ask.multipla ? picks : (picks[0] || "");
          const isPlanAdjust = m.ask.kind === "approval" && ans === "Pedir ajuste";
          AD.core.decide(p.id, m, ans, extra).then(() => { liveErr(null); if (isPlanAdjust) pedirAjustePlano(); else input.focus({ preventScroll: true }); }, (err) => { x.disabled = false; liveErr(err.message || "Não consegui enviar a resposta."); });
          return;
        }
        const a = m.ask; a.picked = pick ? pick.dataset.o : "Outra resposta"; if (texto) a.texto = texto;
        const b = p.benches.find((k) => k.id === a.bench) || p.benches[0];
        if (a.menu) {   // menu de próximos passos: executa o pedido escolhido, sem registrar decisão
          input.focus({ preventScroll: true }); st.stick = true;
          AD.account(p, { type: "me", chars: a.picked.length });
          reply(c, p, mockAI((a.runs || [])[a.opts.indexOf(a.picked)] || a.picked, p, ctxNow(), 0), b && b.id);
          return;
        }
        if (b) {
          b.decisions.push({ q: a.q, a: a.picked });
          if (a.pending && b.state === "waiting" && !openAsk(p, b.id)) resume(p, b);
        }
        input.focus({ preventScroll: true });
        st.stick = true;
        reply(c, p, { text: "Anotado: " + (a.pending ? a.picked : a.picked.toLowerCase()) + ". Guardei a decisão em " + (b ? b.name : p.name) + " e passo isso adiante." }, b && b.id);
        AD.account(p, { type: "decision" });
        AD.emit("decision", { projectId: p.id, benchId: b && b.id });
        return;
      }
      if (t.closest("[data-new]")) {
        if (!p || !c || c.busy) return;
        askNew(confirmEl.hidden); return;
      }
      if (t.closest("[data-new-no]")) { askNew(false, true); return; }
      if (t.closest("[data-new-yes]")) {
        askNew(false);
        if (!p || !c || c.busy) return;
        restart(p); st.ajustePlano = false; els.clear(); clearEmbeds(); head(); render(true); syncPlaceholder(); st.stick = true; log.scrollTop = 0; input.focus(); return;
      }
      if (t.closest("[data-note-x]")) { liveErr(null); input.focus({ preventScroll: true }); return; }
      if (t.closest("[data-close]")) { api.close(); return; }
      if (t.closest("[data-ctx-rm]")) { st.selection = []; renderCtx(); input.focus(); }
    });
    /* o que está marcado fica na mensagem a cada toque: a conversa redesenhada (Chat ⇄ Whiteboard) não volta a marcar o que você tirou */
    root.addEventListener("change", (e) => {
      if (!e.target.matches || !e.target.matches("input[data-ferramenta]")) return;
      const card = e.target.closest(".gask"), m = msgOf(card);
      if (m) m._marcados = g.McpView.marcados(card);
      avisoNoCartao(card, "");
    });
    root.addEventListener("change", (e) => {
      if (!e.target.matches || !e.target.matches("input[data-especialista]")) return;
      const card = e.target.closest(".gask"), m = msgOf(card);
      if (m) m._marcados = g.PlanoCard.marcados(card);
      g.PlanoCard.quemFaz(card);   // quem saiu deixa a parte dele com o Chefe, e o plano diz isso na hora
    });
    root.addEventListener("change", (e) => { const t = e.target; if (t.matches && t.matches("[data-att]") && t.files && t.files.length) { anexar(t.closest(".gask"), t.files); t.value = ""; } });
    root.addEventListener("input", (e) => {
      if (!e.target.matches || !e.target.matches("[data-txt]")) return;
      const card = e.target.closest(".plc"), m = card && msgOf(card);
      if (m) { m._recado = e.target.value; if (m._recado.trim()) avisoNoCartao(card, ""); }
      syncAsks();
    });
    input.addEventListener("input", () => { if (st.conv) st.conv.draft = input.value; fit(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });
    $("[data-form]").addEventListener("submit", (e) => { e.preventDefault(); send(input.value); });
    root.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      if (tierMenu && !tierMenu.hidden) { e.stopPropagation(); tierOpen(false, true); return; }   // Esc fecha o menu de nível primeiro
      if (!confirmEl.hidden) { e.stopPropagation(); askNew(false, true); return; }   // Esc fecha primeiro a confirmação, depois o chat
      if (floating && st.open) { e.stopPropagation(); api.close(); }
    });

    const offSel = AD.on("board-selection", (d) => {
      d = d || {}; if (d.projectId && st.pid && d.projectId !== st.pid) return;
      st.selection = (d.items || []).map(norm); renderCtx();
    });
    const fixed = !!(o.projectId || ctxNow().projectId);   // o hospedeiro já escolheu o projeto: "current" não troca
    const offCur = AD.on("current", (id) => { if (!fixed && id && id !== st.pid) api.setProject(id); });
    /* decisão registrada em outra tela montada (ex.: bancada que voltou a andar): atualiza o cabeçalho */
    const offDec = AD.on("decision", () => head());
    /* modo real: o que o núcleo manda pelo SSE (core-link.js) */
    const offLive = [];
    if (LIVE()) {
      const mine = (d) => d && d.projectId === st.pid;
      offLive.push(AD.on("messages", (d) => { if (mine(d)) liveMsg(d); }));
      offLive.push(AD.on("notice", (d) => { if (mine(d)) paintNote(); }));
      offLive.push(AD.on("conn", () => paintNote()), AD.on("health", () => paintNote()));
      offLive.push(AD.on("bench", (d) => { if (mine(d)) head(); }));
      offLive.push(AD.on("usage", (id) => { if (id === st.pid) paintUsage(); }), AD.on("saldo", () => paintUsage()), AD.on("versao", () => paintTier()), AD.on("projects", (d) => { if (!d || d.id === st.pid) paintTier(); }));
      offLive.push(AD.on("trabalho", (d) => { if (!mine(d)) return; if (nowEl.isConnected) paintTrab(proj()); log.querySelectorAll(".ulc").forEach((c) => { const m = msgOf(c); if (m) nodeFor(m); }); }));
      offLive.push(AD.on("uso-mes", () => { paintUsage(); paintNote(); if (g.Recibo) g.Recibo.saldo(log, semSaldo()); saldoNoPlano(); }));
      /* atividade (ferramentas e agentes): o histórico chega em rajada ao abrir, então redesenha uma vez por quadro */
      let actRaf = 0;
      offLive.push(AD.on("act", (d) => {
        if (!mine(d) || actRaf) return;
        actRaf = requestAnimationFrame(() => { actRaf = 0; if (st.dead) return; if (hidden()) { st.dirty = true; return; } render(); if (st.stick) toEnd(); });
      }), () => cancelAnimationFrame(actRaf));
      /* a equipe parou (ou voltou a andar): a resposta final pode ter chegado antes, com o projeto ainda ocupado; sem redesenhar,
         a linha do chefe ("Rodando um comando 16 s") ficaria presa no fim da conversa */
      let eqRaf = 0;
      offLive.push(AD.on("equipe", (d) => {
        if (!mine(d) || eqRaf) return;
        eqRaf = requestAnimationFrame(() => { eqRaf = 0; if (st.dead) return; if (hidden()) { st.dirty = true; return; } render(); head(); moodLive(); if (st.stick) toEnd(); });
      }), () => cancelAnimationFrame(eqRaf));
      offLive.push(AD.on("projects", () => { if (!st.dead && proj()) head(); }));
    }

    /* ── API ── */
    function detach() {
      const c = st.conv; if (!c) return;
      c.views = c.views.filter((v) => v !== onConv);
      if (!c.views.length) flush(c);   // ninguém mais olhando: conclui a resposta pendente na hora (sem timers sobrando)
      st.conv = null;
    }
    function setOpen(v) {
      if (!floating || v === st.open) return;
      const hadFocus = root.contains(document.activeElement);
      st.open = v; root.classList.toggle("is-open", v); root.inert = !v;
      if (!v && !confirmEl.hidden) { confirmEl.hidden = true; newBtn.setAttribute("aria-expanded", "false"); }
      clearTimeout(st.settle);
      if (v) {
        blobOn();
        st.opener = o.trigger || (root.contains(document.activeElement) ? null : document.activeElement);
        if (st.dirty || !log.firstChild) render(true); else previews();
        head(); if (st.stick) toEnd();
      } else {
        const back = o.trigger || st.opener;
        if (hadFocus && back && back.focus) back.focus({ preventScroll: true });
        /* depois da saída: some com o blob e com as prévias (nada anima escondido) */
        st.settle = later(() => { if (!st.open) { blobOff(); clearEmbeds(); } }, 360);
      }
    }
    const api = {
      el: root,
      open() { setOpen(true); },
      close() { const was = st.open; setOpen(false); if (was && o.onClose) o.onClose(); },
      toggle() { st.open ? api.close() : api.open(); },
      focus() { input.focus({ preventScroll: true }); },
      isOpen() { return st.open; },
      setProject(id) {
        const pid = pickProject(id);
        if (st.conv && pid === st.pid) { head(); fit(); return; }
        askNew(false); fecharArroba(); detach(); clearEmbeds(); els.clear(); acts.forEach(dropAct); acts.clear(); dropHello(); stopNow(); st.pid = pid; st.selection = []; st.stick = true; st.ready = false; st.ajustePlano = false;
        const p = proj();
        if (p) { ensurePending(p); st.conv = convoOf(pid); st.conv.views.push(onConv); input.value = st.conv.draft; }
        else input.value = "";
        log.textContent = ""; liveEl = liveText = null;
        head(); fit(); render(true); renderCtx();
        if (LIVE()) { st.err = null; noteKey = ""; moodLive(); paintNote(); tierOpen(false); paintTier(); }
        else if (st.conv && st.conv.busy) { mood(st.conv.live != null ? "coding" : "thinking"); log.setAttribute("aria-busy", "true"); } else { mood("idle"); log.removeAttribute("aria-busy"); }
        st.ready = true; if (!hidden()) toEnd();
      },
      destroy() {
        if (st.dead) return;
        st.dead = true; st.timers.forEach(clearTimeout); st.timers = [];
        if (st.raf) cancelAnimationFrame(st.raf);
        if (ro) ro.disconnect();
        offSel(); offCur(); offDec(); offLive.forEach((f) => f()); detach(); clearEmbeds(); acts.forEach(dropAct); acts.clear(); dropHello(); stopNow();
        if (mmenu) { mmenu.destroy(); mmenu = null; }
        if (nmenu) { nmenu.destroy(); nmenu = null; }
        if (blob) try { blob.destroy(); } catch (e) {}
        root.remove();
      }
    };
    if (floating) { root.inert = true; }
    api.setProject(pickProject());
    return api;
  }

  g.GlobalChat = { mount, trabalhoTxt, filaTxt, planoHtml, planoTrocado, planoDoTrabalho, respostaDoPlano, ultracodeHtml, limiteHtml, termoArroba, acharEspecialistas, arrobaHtml, semTextoDoRecibo, pedidoDeComandos, comandosHtml, respostasHtml, naoTxt, motivoTxt, pedidoTxt, escolhaHtml, botoesHtml, ordemRespondidas, gruposDe, acoesDoRecibo, versaoNaTela, respostaEm, semEscolha, escrevendo, vazia, saiuLinha };
})(window);
