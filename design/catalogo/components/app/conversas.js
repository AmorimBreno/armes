/* Armes · conversas.js: tudo o que não é projeto, num lugar só. Global: ArmesConversas.
   Uma conversa é um item de AppData.projects com `tipo`: "conversa" (outra conversa de um projeto, `pai`), "pasta" (solta numa pasta
   do computador, `pasta`) ou "chat" (sem pasta). O núcleo cria em POST /api/projects/conversas (core.novaConversa).
   destino = { t: "novo" } | { t: "projeto", id } | { t: "pasta", dir, projeto? } | { t: "chat" }: para onde vai a primeira mensagem do início.
   menu(p, { renomear }) dá os itens do botão direito de um projeto ou de uma conversa (barra lateral). */
(function (g) {
  "use strict";
  const AD = g.AppData, DESK = g.armesDesktop || null;
  if (!AD) return;
  const esc = (s) => (g.Hz ? g.Hz.esc(s) : String(s));
  const diz = (t) => { if (g.Hz && g.Hz.toast) g.Hz.toast(esc(t)); };
  const ehProjeto = (p) => !!p && !p.draft && (!p.tipo || p.tipo === "projeto");
  const vivos = () => AD.projects.filter((p) => !p.archived && !p.draft);
  const recentes = (l) => l.sort((a, b) => (b.updatedTs || 0) - (a.updatedTs || 0));
  const projetos = () => vivos().filter(ehProjeto);
  const doProjeto = (id) => recentes(vivos().filter((p) => p.pai === id));
  const soltas = (tipo) => recentes(vivos().filter((p) => p.tipo === tipo));
  const palavra = (p) => (ehProjeto(p) ? "projeto" : "conversa");
  const link = (p) => "#/p/" + encodeURIComponent(p.id) + "/chat";
  const ultimaParte = (d) => String(d || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || String(d || "");
  const mesma = (a, b) => String(a || "").replace(/[\\/]+$/, "").toLowerCase() === String(b || "").replace(/[\\/]+$/, "").toLowerCase();

  /* pastas já usadas, a mais recente primeiro */
  function pastas() {
    const l = [];
    recentes(AD.projects.filter((p) => p.tipo === "pasta" && p.pasta)).forEach((p) => { if (!l.some((d) => mesma(d, p.pasta))) l.push(p.pasta); });
    return l;
  }
  /** a janela do sistema no app; no navegador, o caminho escrito */
  async function escolherPasta() {
    if (DESK && DESK.pasta) { const r = await DESK.pasta.escolher(); return (r && r.dir) || null; }
    const r = await g.ArmesDialogo.abre({ titulo: "Em qual pasta?", texto: "Cole o caminho completo de uma pasta deste computador.", campo: { rotulo: "Caminho da pasta", dica: "C:\\Users\\voce\\Documents\\notas" }, botoes: [{ acao: "ok", texto: "Usar esta pasta", forte: true }] });
    return r && r.valor ? r.valor.replace(/^"(.*)"$/, "$1") : null;
  }
  /** a pasta acabou de ser escolhida: ela vira só uma conversa ou um projeto? -> destino, ou null se a pessoa desistiu.
      Pasta que já é de um projeto não vira outro: a conversa nova entra nele (arquivado, ele volta antes) */
  async function destinoDaPasta(dir) {
    const dono = AD.projects.find((p) => ehProjeto(p) && (mesma(p.pastaExterna, dir) || mesma(p.caminho, dir)));
    const r = await g.ArmesDialogo.abre({
      titulo: "Como usar “" + ultimaParte(dir) + "”?",
      texto: "Conversa: um chat que trabalha nos arquivos da pasta.\n" + (dono ? "Projeto: esta pasta já é do projeto “" + dono.name + "”" + (dono.archived ? ", que está arquivado. Ele volta para a barra lateral." : ". A conversa nova entra nele.")
        : "Projeto: tem também whiteboard e várias conversas. Para isso o Armes cria as pastas .armes/ e plano/ dentro dela e, se ela já usa Git, completa o .gitignore."),
      botoes: [{ acao: "conversa", texto: "Conversa" }, { acao: "projeto", texto: "Projeto", forte: true }],
    });
    if (!r) return null;
    if (r.acao === "conversa") return { t: "pasta", dir };
    if (!dono) return { t: "pasta", dir, projeto: true };
    if (dono.archived) await AD.core.restore(dono.id);
    return { t: "projeto", id: dono.id };
  }
  /** a pasta vira projeto, com a resposta da confiança já dada (o cartão do chat não pergunta de novo) */
  async function projetoNaPasta(dir, confiar) {
    const p = (await AD.core.openFolder({ dir })).project;
    try {
      if (confiar) await AD.core.confiarPasta(p.id);
      else { const m = p.messages.find((x) => x.ask && x.ask.ref === "confiar-pasta" && !x.ask.picked); if (m) await AD.core.decide(p.id, m, "Manter só leitura"); }
    } catch (e) {}   // não deu: o projeto existe, e o cartão da confiança segue aberto no chat dele
    return AD.get(p.id) || p;
  }
  /** cria a conversa do destino. `null` = a pessoa desistiu na pergunta da confiança */
  async function nova(destino, nome) {
    if (destino.t === "projeto") return AD.core.novaConversa({ tipo: "conversa", pai: destino.id, name: nome });
    if (destino.t === "chat") return AD.core.novaConversa({ tipo: "chat", name: nome });
    const dir = destino.dir;
    const jaConfia = AD.projects.some((p) => p.pastaConfiavel && (mesma(p.pasta, dir) || mesma(p.pastaExterna, dir)));
    let confiar = jaConfia;
    if (!jaConfia) {
      const r = await g.ArmesDialogo.abre({ titulo: "Confiar em “" + ultimaParte(dir) + "”?", texto: "Com a sua confiança, o Armes pode mudar arquivos e rodar comandos nesta pasta. Se ela veio de outra pessoa, comece só lendo. " + dir, botoes: [{ acao: "ler", texto: "Só ler" }, { acao: "confiar", texto: "Confiar", forte: true }] });
      if (!r) return null;
      confiar = r.acao === "confiar";
    }
    if (destino.projeto) return projetoNaPasta(dir, confiar);
    return AD.core.novaConversa({ tipo: "pasta", dir, confiar, name: nome });
  }

  /* fixados: ficam no topo da lista deles, só neste computador */
  const CH = "armes.fixos";
  let fixos = null;
  const lerFixos = () => { if (!fixos) { try { fixos = JSON.parse(localStorage.getItem(CH) || "[]"); } catch (e) { fixos = []; } if (!Array.isArray(fixos)) fixos = []; } return fixos; };
  const fixo = (id) => lerFixos().indexOf(id) >= 0;
  function fixar(id, v) { fixos = lerFixos().filter((x) => x !== id && AD.get(x)); if (v) fixos.push(id); try { localStorage.setItem(CH, JSON.stringify(fixos)); } catch (e) {} AD.emit("projects", null); }
  const comFixosAntes = (l) => l.filter((p) => fixo(p.id)).concat(l.filter((p) => !fixo(p.id)));

  const aqui = (p) => { const m = /^#\/p\/([^/?]+)/.exec(location.hash); return !!m && (decodeURIComponent(m[1]) === p.id || (AD.get(decodeURIComponent(m[1])) || {}).pai === p.id); };
  const sair = (p) => { if (aqui(p)) location.hash = p.pai ? link(AD.get(p.pai) || p) : p.tipo === "chat" ? "#/inicio/chat" : "#/inicio"; };
  async function arquivar(p) {
    const era = aqui(p);
    try { if (era) sair(p); await AD.core.archive(p.id); if (g.Hz) g.Hz.toast("<span>" + (ehProjeto(p) ? "Projeto arquivado" : "Conversa arquivada") + "</span> <a class=\"toast__a\" href=\"#/settings/arquivados\">Ver arquivados</a>"); }
    catch (e) { if (era) location.hash = link(p); diz((e && e.message) || "Não consegui arquivar."); }
  }
  async function excluir(p) {
    const proj = ehProjeto(p), n = proj ? doProjeto(p.id).length : 0;
    const r = await g.ArmesDialogo.abre({
      titulo: "Excluir “" + p.name + "”?",
      texto: proj ? (p.pastaExterna ? "Apaga o histórico" : "Apaga a pasta do projeto, os arquivos e o histórico") + (n ? ", com " + (n === 1 ? "a outra conversa dele" : "as outras " + n + " conversas dele") : "") + (p.pastaExterna ? ". A pasta continua no computador." : ".") + " Não dá para desfazer."
        : "Apaga o histórico desta conversa" + (p.tipo === "chat" ? " e os arquivos que ela criou" : ". Os arquivos da pasta continuam lá") + ". Não dá para desfazer.",
      campo: proj ? { rotulo: "Escreva o nome do projeto para confirmar", exige: p.name } : null,
      botoes: [{ acao: "ok", texto: proj ? "Excluir projeto" : "Excluir conversa", perigo: true }],
    });
    if (!r) return;
    const era = aqui(p);
    try { if (era) sair(p); await AD.core.excluir(p.id, p.name); diz(proj ? "Projeto excluído." : "Conversa excluída."); }
    catch (e) { if (era) location.hash = link(p); diz((e && e.message) || "Não consegui excluir."); }
  }
  const pastaDe = (p) => p.caminho || p.pasta || "";
  function menu(p, o) {
    const proj = ehProjeto(p), dir = pastaDe(p), ocupado = AD.core.busy && AD.core.busy(p.id);
    return [
      { label: proj ? "Abrir conversa" : "Abrir", icon: "chat", run: () => { location.hash = link(p); } },
      proj && { label: "Abrir whiteboard", icon: "layout", key: "W", run: () => { location.hash = "#/p/" + encodeURIComponent(p.id) + "/board"; } },
      proj && { label: "Nova conversa no projeto", icon: "plus", key: "N", run: () => { location.hash = "#/inicio/" + encodeURIComponent(p.id); } },
      p.tipo === "pasta" && { label: "Nova conversa nesta pasta", icon: "plus", key: "N", run: () => { ArmesConversas.proximo = { t: "pasta", dir: p.pasta }; location.hash = "#/inicio/pasta"; if (g.ArmesInicio) g.ArmesInicio.usar(ArmesConversas.proximo); } },
      "-",
      { label: fixo(p.id) ? "Soltar do topo" : "Fixar no topo", icon: "bookmark", key: "P", run: () => fixar(p.id, !fixo(p.id)) },
      { label: "Mudar o nome", icon: "pencil", key: "R", run: () => o.renomear(p) },
      ocupado && { label: "Parar", icon: "stop", run: () => AD.core.stop(p.id).catch((e) => diz(e.message)) },
      "-",
      dir && DESK && DESK.pasta && { label: "Abrir a pasta no Explorador", icon: "folder", key: "E", run: () => DESK.pasta.abrir(dir).then((r) => { if (!r || !r.ok) diz("Não consegui abrir a pasta."); }) },
      dir && { label: "Copiar o caminho da pasta", icon: "copy", run: () => g.ArmesMenu.copiar(dir).then((k) => diz(k ? "Caminho copiado." : "Não consegui copiar.")) },
      "-",
      { label: "Arquivar", icon: "inbox", key: "A", run: () => arquivar(p) },
      { label: "Excluir…", icon: "trash", danger: true, run: () => excluir(p) },
    ];
  }
  const ArmesConversas = { ehProjeto, projetos, doProjeto, soltas, pastas, palavra, link, ultimaParte, escolherPasta, destinoDaPasta, nova, fixo, comFixosAntes, menu, arquivar, excluir, proximo: null };
  g.ArmesConversas = ArmesConversas;
})(window);
