/* Armes · GitView: painel explícito de Git do projeto (.git real do usuário).
   Camada exclusiva da interface: os agentes de IA nunca fazem commit, push ou troca de branch.
   Os snapshots internos do Armes (.armes/snapshots.git) continuam separados para restaurar bancadas. */
(function (g) {
  "use strict";
  const { ico, esc } = g.Hz;
  const AD = g.AppData;

  const STATUS_LBL = {
    M: ["Modificado", "mod"],
    A: ["Adicionado", "add"],
    D: ["Removido", "del"],
    R: ["Renomeado", "mod"],
    C: ["Copiado", "add"],
    UU: ["Conflito", "err"],
    AA: ["Conflito", "err"],
    DD: ["Conflito", "err"],
    "?": ["Novo", "new"],
  };

  function badge(code) {
    const info = STATUS_LBL[code] || [code || "Alterado", "mod"];
    return `<span class="gv-st gv-st--${info[1]}" title="${esc(info[0])}">${esc(code || "M")}</span>`;
  }

  function renderDiffLines(text) {
    if (!text) return '<p class="gv-empty">Sem diferenças de texto neste arquivo.</p>';
    const lines = String(text).split(/\r?\n/);
    return '<pre class="gv-diffcode">' + lines.map((line) => {
      const cls = line.startsWith("+++") || line.startsWith("---")
        ? "gv-dl gv-dl--hdr"
        : line.startsWith("@@")
          ? "gv-dl gv-dl--hunk"
          : line.startsWith("+")
            ? "gv-dl gv-dl--add"
            : line.startsWith("-")
              ? "gv-dl gv-dl--del"
              : "gv-dl";
      return `<span class="${cls}">${esc(line)}</span>`;
    }).join("\n") + "</pre>";
  }

  function shortDate(iso) {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso).slice(0, 10);
      return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " " +
        d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    } catch (e) {
      return "";
    }
  }

  function mount(el, opts) {
    const projectId = opts && opts.projectId;
    const api = AD && AD.core && AD.core.git;
    let dead = false;
    let status = null;
    let busy = false;
    let feedback = null; // { kind: "ok" | "err", text: string }
    let selectedDiff = null; // { path, staged, loading, diff, truncated, binary, error }
    let creatingBranch = false;
    let commitMsg = "";
    let stageAll = true;
    const selectedFiles = new Set();

    el.classList.add("gv");
    /* chat simples não tem bancadas: a nota sobre restaurar bancada só vale no modo bancadas */
    const conversa = () => { const p = AD && AD.get && AD.get(projectId); return !!p && p.modo === "conversa"; };

    function say(kind, text) {
      feedback = text ? { kind, text } : null;
      paint();
    }

    async function load() {
      if (!api || !projectId) {
        status = { ok: false, gitDisponivel: false, isRepo: false, error: "Conexão com o núcleo indisponível." };
        paint();
        return;
      }
      busy = true;
      paint();
      try {
        status = await api.status(projectId);
      } catch (e) {
        status = { ok: false, gitDisponivel: true, isRepo: false, error: (e && e.message) || "Não consegui ler o status do Git." };
      } finally {
        busy = false;
        if (!dead) paint();
      }
    }

    async function openDiff(path, staged) {
      if (!api || !projectId) return;
      selectedDiff = { path, staged: !!staged, loading: true, diff: "", truncated: false, binary: false, error: null };
      paint();
      try {
        const r = await api.diff(projectId, path, !!staged);
        if (dead) return;
        selectedDiff = {
          path,
          staged: !!staged,
          loading: false,
          diff: r && r.diff ? r.diff : "",
          truncated: !!(r && r.truncated),
          binary: !!(r && r.binary),
          error: r && !r.ok ? r.error || "Não consegui ler o diff." : null,
        };
      } catch (e) {
        if (dead) return;
        selectedDiff = { path, staged: !!staged, loading: false, diff: "", error: (e && e.message) || "Não consegui ler o diff." };
      }
      paint();
    }

    async function runAction(fn, okFallback) {
      if (busy) return;
      busy = true;
      feedback = null;
      paint();
      try {
        const r = await fn();
        if (dead) return;
        if (r && r.ok === false) {
          say("err", r.error || "A ação Git falhou.");
        } else {
          feedback = { kind: "ok", text: (r && r.message) || okFallback || "Concluído." };
          selectedDiff = null;
          selectedFiles.clear();
          await load();
          return;
        }
      } catch (e) {
        if (!dead) say("err", (e && e.message) || "Não consegui concluir a ação Git.");
      } finally {
        busy = false;
        if (!dead) paint();
      }
    }

    function fileRow(entry, staged) {
      const path = typeof entry === "string" ? entry : entry.path;
      const code = typeof entry === "string" ? "?" : entry.status;
      const active = selectedDiff && selectedDiff.path === path && !!selectedDiff.staged === !!staged;
      const checked = selectedFiles.has(path);
      return `<li class="gv-file${active ? " is-sel" : ""}">
        <label class="gv-file__ck" title="Selecionar para commit"><input type="checkbox" data-gv-ck="${esc(path)}"${checked ? " checked" : ""}></label>
        <button type="button" class="gv-file__btn" data-gv-diff="${esc(path)}" data-gv-staged="${staged ? "1" : "0"}">
          ${badge(code)}
          <span class="gv-file__p" title="${esc(path)}">${esc(path)}</span>
        </button>
      </li>`;
    }

    function paint() {
      if (dead) return;
      const fbHtml = feedback
        ? `<div class="gv-fb is-${feedback.kind}" role="${feedback.kind === "err" ? "alert" : "status"}">${ico(feedback.kind === "err" ? "warning" : "check", 15)}<span>${esc(feedback.text)}</span><button type="button" class="gv-fb__x" data-gv-fbx aria-label="Fechar aviso">${ico("close", 12)}</button></div>`
        : "";

      if (!status) {
        el.innerHTML = `<div class="gv-box"><p class="gv-empty" role="status">Lendo o estado do Git…</p></div>`;
        return;
      }

      if (status.gitDisponivel === false) {
        el.innerHTML = `<div class="gv-box">${fbHtml}<div class="gv-state">${ico("warning", 24)}<h3>Git não encontrado</h3><p>${esc(status.error || "Instale o Git no computador para usar controle de versão por aqui.")}</p></div></div>`;
        return;
      }

      if (!status.isRepo && status.ok === false) {
        el.innerHTML = `<div class="gv-box">${fbHtml}<div class="gv-state">${ico("warning", 24)}<h3>${status.precisaConfiar ? "Confirme que confia nesta pasta" : "Não consegui ler o Git"}</h3><p>${esc(status.error || "Tente de novo em instantes.")}</p></div></div>`;
        return;
      }

      if (!status.isRepo) {
        el.innerHTML = `<div class="gv-box">${fbHtml}
          <div class="gv-state">
            ${ico("code", 24)}
            <h3>Esta pasta ainda não é um repositório Git</h3>
            <p>Inicialize o Git para acompanhar branches, diffs, commits e sincronizar com seu remoto. Os arquivos internos do Armes já entram no <code>.gitignore</code> automaticamente.</p>
            <button type="button" class="gv-btn gv-btn--pri" data-gv-init${busy ? " disabled" : ""}>${ico("plus", 15)}<span>Inicializar repositório Git</span></button>
          </div>
          <p class="gv-foot">${ico("info", 14)}<span>${conversa() ? "As cópias de segurança do Armes ficam fora do seu histórico Git." : "Snapshots internos do Armes (restaurar bancada) ficam separados do seu histórico Git."}</span></p>
        </div>`;
        return;
      }

      const st = status;
      const branchLabel = st.branch || (st.headCommit ? `HEAD (${st.headCommit})` : "Sem commit ainda");
      const ahead = +st.ahead || 0;
      const behind = +st.behind || 0;
      const syncBadges = (ahead || behind)
        ? `<span class="gv-sync">${ahead ? `<span title="Commits locais ainda não enviados">↑${ahead}</span>` : ""}${behind ? `<span title="Commits no remoto para receber">↓${behind}</span>` : ""}</span>`
        : "";

      const branchOptions = (st.branches || []).map((b) => `<option value="${esc(b)}"${b === st.branch ? " selected" : ""}>${esc(b)}</option>`).join("");
      const totalChanges = (st.staged?.length || 0) + (st.modified?.length || 0) + (st.untracked?.length || 0) + (st.conflicted?.length || 0);

      const sections = [];
      if (st.conflicted && st.conflicted.length) {
        sections.push(`<section class="gv-sec"><h4>Conflitos (${st.conflicted.length})</h4><ul class="gv-files">${st.conflicted.map((x) => fileRow(x, false)).join("")}</ul></section>`);
      }
      if (st.staged && st.staged.length) {
        sections.push(`<section class="gv-sec"><h4>Preparados para commit (${st.staged.length})</h4><ul class="gv-files">${st.staged.map((x) => fileRow(x, true)).join("")}</ul></section>`);
      }
      if (st.modified && st.modified.length) {
        sections.push(`<section class="gv-sec"><h4>Modificados (${st.modified.length})</h4><ul class="gv-files">${st.modified.map((x) => fileRow(x, false)).join("")}</ul></section>`);
      }
      if (st.untracked && st.untracked.length) {
        sections.push(`<section class="gv-sec"><h4>Novos arquivos (${st.untracked.length})</h4><ul class="gv-files">${st.untracked.map((x) => fileRow(x, false)).join("")}</ul></section>`);
      }

      const diffHtml = selectedDiff
        ? `<section class="gv-diff" aria-label="Alterações do arquivo">
            <div class="gv-diff__hd">
              <strong title="${esc(selectedDiff.path)}">${esc(selectedDiff.path)}${selectedDiff.staged ? " (preparado)" : ""}</strong>
              <button type="button" class="gv-icon" data-gv-diffx aria-label="Fechar diff">${ico("close", 14)}</button>
            </div>
            ${selectedDiff.loading
              ? '<p class="gv-empty">Carregando alterações…</p>'
              : selectedDiff.error
                ? `<p class="gv-empty">${esc(selectedDiff.error)}</p>`
                : selectedDiff.binary
                  ? '<p class="gv-empty">Arquivo binário — sem pré-visualização de texto.</p>'
                  : renderDiffLines(selectedDiff.diff) + (selectedDiff.truncated ? '<p class="gv-note">Diff longo: exibindo o começo.</p>' : "")}
          </section>`
        : "";

      const logHtml = (st.log && st.log.length)
        ? `<section class="gv-sec"><h4>Últimos commits</h4><ul class="gv-log">${st.log.slice(0, 15).map((c) => `<li><code class="gv-hash">${esc(c.hash)}</code><span class="gv-sub" title="${esc(c.subject)}">${esc(c.subject)}</span><small>${esc(c.author)}${c.date ? " · " + esc(shortDate(c.date)) : ""}</small></li>`).join("")}</ul></section>`
        : '<section class="gv-sec"><h4>Últimos commits</h4><p class="gv-empty">Nenhum commit ainda.</p></section>';

      const newBranchBox = creatingBranch
        ? `<form class="gv-newbr" data-gv-brform>
            <input type="text" class="gv-in" data-gv-brname placeholder="nome-da-branch" maxlength="80" autocomplete="off" aria-label="Nome da nova branch">
            <button type="submit" class="gv-btn gv-btn--pri"${busy ? " disabled" : ""}>Criar</button>
            <button type="button" class="gv-btn" data-gv-brcancel>Cancelar</button>
          </form>`
        : "";

      const useSelected = selectedFiles.size > 0;
      const commitHint = useSelected
        ? `Commit com ${selectedFiles.size} arquivo(s) selecionado(s)`
        : (st.staged && st.staged.length && !stageAll)
          ? `Commit dos ${st.staged.length} arquivo(s) preparados`
          : "Incluir todas as alterações no commit";

      el.innerHTML = `<div class="gv-box">
        ${fbHtml}
        <header class="gv-top">
          <div class="gv-branch">
            <span class="gv-branch__pill">${ico("code", 14)}<b>${esc(branchLabel)}</b>${syncBadges}</span>
            ${st.branches && st.branches.length > 1 ? `<select class="gv-sel" data-gv-switch aria-label="Trocar de branch"${busy ? " disabled" : ""}>${branchOptions}</select>` : ""}
            <button type="button" class="gv-btn" data-gv-newbr${busy ? " disabled" : ""} title="Criar nova branch">${ico("plus", 14)}<span>Branch</span></button>
          </div>
          <div class="gv-acts">
            <button type="button" class="gv-icon" data-gv-refresh${busy ? " disabled" : ""} title="Atualizar status" aria-label="Atualizar status Git">${ico("retry", 15)}</button>
            ${st.remote ? `<button type="button" class="gv-btn" data-gv-pull${busy ? " disabled" : ""} title="Receber alterações (somente fast-forward)">Pull</button>` : ""}
            ${st.remote ? `<button type="button" class="gv-btn" data-gv-push${busy ? " disabled" : ""} title="Enviar commits para o remoto">Push${!st.upstream ? " (publicar)" : ""}</button>` : ""}
          </div>
        </header>
        ${st.remote ? `<p class="gv-remote" title="${esc(st.remote)}">Remoto: <span>${esc(st.remote)}</span></p>` : ""}
        ${newBranchBox}

        <section class="gv-commit" aria-label="Criar commit">
          <textarea class="gv-ta" data-gv-msg rows="2" maxlength="500" placeholder="Mensagem do commit…" aria-label="Mensagem do commit">${esc(commitMsg)}</textarea>
          <div class="gv-commit__row">
            <label class="gv-ck"><input type="checkbox" data-gv-all${stageAll && !useSelected ? " checked" : ""}${useSelected ? " disabled" : ""}><span>${esc(commitHint)}</span></label>
            <button type="button" class="gv-btn gv-btn--pri" data-gv-commit${busy || !commitMsg.trim() ? " disabled" : ""}>${ico("check", 14)}<span>Commit</span></button>
          </div>
        </section>

        ${totalChanges ? sections.join("") : '<p class="gv-clean">' + ico("check", 15) + "<span>Árvore limpa — nenhuma alteração pendente.</span></p>"}
        ${diffHtml}
        ${logHtml}
        <p class="gv-foot">${ico("info", 14)}<span>Ações Git são exclusivas suas; os agentes não fazem commit nem push. ${conversa() ? "As cópias de segurança do Armes ficam fora do seu histórico Git." : "Snapshots internos do Armes continuam separados."}</span></p>
      </div>`;
    }

    el.addEventListener("input", (e) => {
      if (e.target.matches("[data-gv-msg]")) {
        commitMsg = e.target.value;
        const btn = el.querySelector("[data-gv-commit]");
        if (btn) btn.disabled = busy || !commitMsg.trim();
      }
    });

    el.addEventListener("change", (e) => {
      const t = e.target;
      if (t.matches("[data-gv-all]")) { stageAll = !!t.checked; paint(); return; }
      if (t.matches("[data-gv-ck]")) {
        const path = t.dataset.gvCk;
        if (t.checked) selectedFiles.add(path); else selectedFiles.delete(path);
        paint();
        return;
      }
      if (t.matches("[data-gv-switch]")) {
        const name = t.value;
        if (name && status && name !== status.branch) {
          runAction(() => api.branch(projectId, name, false), `Branch alterada para ${name}.`);
        }
      }
    });

    el.addEventListener("submit", (e) => {
      if (!e.target.matches("[data-gv-brform]")) return;
      e.preventDefault();
      const inp = el.querySelector("[data-gv-brname]");
      const name = inp ? inp.value.trim() : "";
      if (!name) return say("err", "Informe o nome da nova branch.");
      creatingBranch = false;
      runAction(() => api.branch(projectId, name, true), `Branch ${name} criada.`);
    });

    el.addEventListener("click", (e) => {
      const t = e.target;
      if (t.closest("[data-gv-fbx]")) { feedback = null; paint(); return; }
      if (t.closest("[data-gv-diffx]")) { selectedDiff = null; paint(); return; }
      if (t.closest("[data-gv-refresh]")) { load(); return; }
      if (t.closest("[data-gv-init]")) { runAction(() => api.init(projectId), "Repositório Git inicializado."); return; }
      if (t.closest("[data-gv-newbr]")) {
        creatingBranch = !creatingBranch;
        paint();
        if (creatingBranch) { const inp = el.querySelector("[data-gv-brname]"); if (inp) inp.focus(); }
        return;
      }
      if (t.closest("[data-gv-brcancel]")) { creatingBranch = false; paint(); return; }
      if (t.closest("[data-gv-pull]")) { runAction(() => api.pull(projectId), "Alterações recebidas."); return; }
      if (t.closest("[data-gv-push]")) {
        const setUpstream = !!(status && !status.upstream);
        runAction(() => api.push(projectId, setUpstream), "Alterações enviadas.");
        return;
      }
      if (t.closest("[data-gv-commit]")) {
        const msg = commitMsg.trim();
        if (!msg) return;
        const files = selectedFiles.size ? [...selectedFiles] : undefined;
        const payload = files ? { message: msg, files } : { message: msg, stageAll };
        runAction(async () => {
          const r = await api.commit(projectId, payload);
          if (r && r.ok !== false) commitMsg = "";
          return r;
        }, "Commit criado.");
        return;
      }
      const diffBtn = t.closest("[data-gv-diff]");
      if (diffBtn) {
        openDiff(diffBtn.dataset.gvDiff, diffBtn.dataset.gvStaged === "1");
      }
    });

    load();
    return {
      refresh: load,
      destroy() { dead = true; el.classList.remove("gv"); el.innerHTML = ""; },
    };
  }

  g.GitView = { mount };
})(window);
