/* Ambiente de administração: usuários e acessos, permissões, parâmetros, auditoria, backup e relatórios.
   Comando e administração do sistema entram em tudo; a B1 entra só em Usuários e acessos (cria e edita, sem dar perfil Comando, sem excluir). */
(function () {
  const { h } = P;
  const AdmApp = (window.AdmApp = {});
  const sa = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
  const csv = (nome, cab, linhas) => P.baixar(new TextEncoder().encode("\ufeff" + [cab.map(q).join(";"), ...linhas.map((l) => l.map(q).join(";"))].join("\r\n")), nome, "text/csv;charset=utf-8");
  const dtHora = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? iso : `${P.pad(d.getDate())}/${P.pad(d.getMonth() + 1)}/${d.getFullYear()} ${P.pad(d.getHours())}:${P.pad(d.getMinutes())}`; };

  AdmApp.inicio = async function (main) {
    const go = () => { window.scrollTo(0, 0); rota(main); };
    window.onhashchange = go; go();
  };
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const r = location.hash.replace(/^#\/?/, "").split("/")[0];
    // aba marcada conforme a tela (as telas trocam pelo # sem recarregar)
    const atual = P.isAdmin() ? r || "" : "usuarios";
    document.querySelectorAll("#nav a").forEach((t) => {
      const href = t.getAttribute("href"), alvo = href.split("#/")[1] || "";
      if (href.includes("admin/") && alvo === atual) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    if (!P.isB1()) return main.append(h("div", { class: "note warn" }, "O ambiente de administração é do Comando, da administração do sistema e da B1 (usuários)."));
    if (r === "usuarios" || !P.isAdmin()) return telaUsuarios(main);
    const T = { permissoes: telaPermissoes, parametros: telaParametros, auditoria: telaAuditoria, backup: telaBackup, relatorios: telaRelatorios }[r];
    return (T || telaPainel)(main);
  }

  /* ---------- painel ---------- */
  async function telaPainel(main) {
    const [us, aud] = await Promise.all([P.db.list("usuarios"), P.db.list("auditoria", [], ["em", "desc"], 8).catch(() => [])]);
    const n = (f) => us.filter(f).length;
    const card = (href, t, d) => h("a", { class: "tile", href }, h("b", {}, t), h("span", { class: "muted small" }, d));
    main.append(h("h2", {}, "Administração"),
      h("div", { class: "tiles" },
        card("#/usuarios", "Usuários e acessos", `${n((u) => u.ativo !== false)} ativos · ${n((u) => u.ativo !== false && u.trocarSenha)} no 1º acesso · ${n((u) => u.ativo === false)} inativos`),
        card("#/permissoes", "Permissões", "Perfis de acesso e o que cada um faz."),
        card("#/parametros", "Parâmetros", "Configurações do Livro, Escala, Alterações e Solicitações."),
        card("#/auditoria", "Auditoria", "Quem fez o quê: entradas, acessos, parâmetros e exclusões."),
        card("#/backup", "Backup", "Baixar uma cópia dos dados do portal."),
        card("#/relatorios", "Relatórios", "Efetivo, serviços, alterações, notificações e solicitações.")),
      h("section", { class: "panel" }, h("div", { class: "row spread" }, h("h3", {}, "Últimas ações"), h("a", { href: "#/auditoria" }, "Ver auditoria")),
        !aud.length ? h("p", { class: "muted small" }, "Nada registrado ainda.") :
          h("div", { class: "lines" }, aud.map((a) => h("div", { class: "small" }, h("b", {}, dtHora(a.em)), ` · ${a.nome} · ${a.acao}`, a.alvo ? h("span", { class: "muted" }, " · " + a.alvo) : null)))));
  }

  /* ---------- usuários e acessos ---------- */
  async function telaUsuarios(main) {
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Usuários e acessos")));
    const lista = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    main.append(formUsuario(() => render()), EF.formImportar(() => render()), lista);
    async function render() {
      const us = (await P.db.list("usuarios")).sort(P.ordemMil);
      lista.innerHTML = "";
      const busca = h("input", { type: "search", placeholder: "Buscar por nome, posto, perfil ou e-mail" });
      const fPerfil = h("select", {}, h("option", { value: "" }, "Todos os perfis"), P.PERFIS.map(([v, t]) => h("option", { value: v }, t)), h("option", { value: "sys" }, "Administração do sistema"));
      const fSit = h("select", {}, [["", "Todas as situações"], ["ativo", "Ativos"], ["1", "No 1º acesso"], ["inativo", "Inativos"]].map(([v, t]) => h("option", { value: v }, t)));
      const tb = h("tbody"), sel = new Set(), adm = P.isAdmin();
      const btExcl = h("button", { class: "ghost danger", style: adm ? "" : "display:none", onclick: () => excluir(us.filter((u) => sel.has(u.id))) });
      const marcar = () => { btExcl.disabled = !sel.size; btExcl.textContent = `Excluir acesso dos selecionados (${sel.size})`; };
      const desenha = () => {
        tb.innerHTML = "";
        const t = sa(busca.value);
        const ls = us.filter((u) => (!t || sa([P.nomeMil(u), u.nome, u.email, P.nomePerfil(u)].join(" ")).includes(t))
          && (!fPerfil.value || (fPerfil.value === "sys" ? u.admin : P.perfilDe(u) === fPerfil.value))
          && (!fSit.value || (fSit.value === "inativo" ? u.ativo === false : fSit.value === "1" ? u.ativo !== false && u.trocarSenha : u.ativo !== false && !u.trocarSenha)));
        for (const u of ls)
          tb.append(h("tr", {},
            adm ? h("td", {}, u.id === P.me.id || (u.admin && !P.isSys()) ? null : h("input", { type: "checkbox", "aria-label": "Selecionar", checked: sel.has(u.id),
              onchange: (ev) => { ev.target.checked ? sel.add(u.id) : sel.delete(u.id); marcar(); } })) : null,
            h("td", {}, h("b", {}, P.nomeMil(u)), h("div", { class: "small muted" }, u.nome || "")),
            h("td", { class: "small" }, u.email),
            h("td", {}, u.admin ? h("span", { class: "chip red" }, "Adm sistema") : null, " ",
              h("span", { class: "chip " + ({ comando: "red", b1: "info", voluntario: "warn" }[P.perfilDe(u)] || "") }, P.nomePerfil(u))),
            h("td", {}, u.ativo === false ? h("span", { class: "chip" }, "Inativo") : u.trocarSenha ? h("span", { class: "chip warn" }, "1º acesso") : h("span", { class: "chip ok" }, "Ativo")),
            h("td", {}, P.isAdmin() || (!u.admin && P.perfilDe(u) !== "comando") ? h("button", { class: "ghost", onclick: () => editar(u) }, "Editar") : null)));
        cont.textContent = `${ls.length} de ${us.length} cadastrados`;
      };
      const cont = h("h3", {});
      busca.oninput = desenha; fPerfil.onchange = fSit.onchange = desenha; marcar();
      lista.append(h("div", { class: "row spread" }, cont, h("div", { class: "row" }, btExcl,
          h("button", { class: "ghost", onclick: () => csv(`usuarios_${P.hoje()}.csv`, ["Militar", "Nome", "E-mail", "Perfil", "Adm sistema", "Situação"],
            us.map((u) => [P.nomeMil(u), u.nome, u.email, P.nomePerfil(u), u.admin ? "sim" : "", u.ativo === false ? "Inativo" : u.trocarSenha ? "1º acesso" : "Ativo"])) }, "CSV"))),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Buscar", busca), h("label", { class: "f" }, "Perfil", fPerfil), h("label", { class: "f" }, "Situação", fSit)),
        h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, adm ? h("th", {}) : null, h("th", {}, "Militar"), h("th", {}, "E-mail"), h("th", {}, "Perfil"), h("th", {}, "Situação"), h("th", {}))), tb)));
      desenha();
    }
    async function editar(u) {
      const f = campos(u);
      const r = await P.dialogo("Editar " + P.nomeMil(u), h("div", { class: "gf" }, f.el,
        h("label", { class: "ck" }, f.ativo, "Ativo no portal")),
        [["Cancelar"], ...(P.isAdmin() && u.id !== P.me.id && (!u.admin || P.isSys()) ? [["Excluir acesso", "excluir"]] : []), ...(P.DEMO ? [] : [["Enviar e-mail de nova senha", "reset"]]), ["Salvar", "ok", "primary"]]);
      if (r === "excluir") return excluir([u]);
      if (r === "reset") { await P.db.resetSenha(u.email); P.audit("Nova senha enviada", "usuarios/" + u.id, P.nomeMil(u)); return P.toast("E-mail de redefinição enviado para " + u.email); }
      if (r !== "ok") return;
      const d = f.dados();
      if (!d.guerra || !d.posto) return P.toast("Posto e nome de guerra são obrigatórios.", true);
      const patch = { posto: d.posto, quadro: d.quadro, guerra: d.guerra, nome: d.nome, perfil: d.perfil, b1: P.DEL, auxAdm: P.DEL, ativo: f.ativo.checked };
      if (P.isSys()) patch.admin = d.admin;
      await P.db.update("usuarios", u.id, patch);
      P.toast("Salvo."); P.usuarios(true); render();
    }
    /* exclui o perfil do portal (a pessoa não entra mais); a conta de login no Firebase só sai pelo console */
    async function excluir(lista) {
      lista = lista.filter((u) => u.id !== P.me.id);
      if (!lista.length) return;
      const nomes = lista.slice(0, 8).map(P.nomeMil).join(", ") + (lista.length > 8 ? ` e mais ${lista.length - 8}` : "");
      if (!confirm(`Excluir o acesso de ${lista.length} militar(es)?\n${nomes}\n\nEles deixam de entrar no portal. O pecúlio e o que já foi lançado no livro continuam.`)) return;
      let ok = 0;
      for (const u of lista) {
        try {
          for (const pc of await P.db.list("peculio", [["uid", "==", u.id]]).catch(() => [])) await P.db.update("peculio", pc.id, { uid: P.DEL });
          await P.db.del("usuarios", u.id); ok++;
        } catch (er) { P.toast(P.nomeMil(u) + ": " + EF.msgErro(er), true); }
      }
      P.usuarios(true); render();
      P.toast(`${ok} acesso(s) excluído(s).` + (P.DEMO ? "" : " Para usar o mesmo e-mail num novo login, apague também a conta em Firebase › Authentication."));
    }
    render();
  }
  function campos(u) {
    u = u || {};
    const posto = h("select", {}, h("option", { value: "" }, "—"), P.POSTOS.map((p) => h("option", { value: p }, p)));
    posto.value = u.posto || "";
    const quadro = h("input", { value: u.quadro || "", placeholder: "QOBM, BM, BM RR…" });
    posto.onchange = () => { if (!quadro.value && posto.value !== "VOL CIVIL") quadro.value = P.ehOficial({ posto: posto.value }) ? "QOBM" : "BM"; };
    const guerra = h("input", { value: u.guerra || "" }), nome = h("input", { value: u.nome || "" });
    // B1 dá os perfis militar, B1 e voluntário; Comando e Subcomando só quem tem todas as funções
    const perfil = h("select", {}, P.PERFIS.map(([v, t]) => h("option", { value: v, disabled: v === "comando" && !P.isAdmin() }, t)));
    perfil.value = P.perfilDe(u);
    posto.addEventListener("change", () => { if (posto.value === "VOL CIVIL") perfil.value = "voluntario"; else if (perfil.value === "voluntario") perfil.value = "militar"; });
    const admin = h("input", { type: "checkbox", checked: u.admin });
    const ativo = h("input", { type: "checkbox", checked: u.ativo !== false });
    return {
      ativo,
      el: [h("label", { class: "f" }, "Posto/graduação", posto), h("label", { class: "f" }, "Quadro", quadro),
        h("label", { class: "f" }, "Nome de guerra", guerra), h("label", { class: "f" }, "Nome completo", nome),
        h("label", { class: "f" }, "Perfil de acesso", perfil),
        P.isSys() ? h("label", { class: "ck" }, admin, "Administração do sistema") : null,
        h("p", { class: "small muted", style: "grid-column:1/-1" }, "Veja o que cada perfil faz em ", P.isAdmin() ? h("a", { href: "#/permissoes" }, "Permissões") : "Permissões", ".")],
      dados: () => ({ posto: posto.value, quadro: quadro.value.trim(), guerra: guerra.value.trim(), nome: nome.value.trim(), perfil: perfil.value, admin: admin.checked }),
    };
  }
  function formUsuario(pronto) {
    const f = campos(null);
    const email = h("input", { type: "email", placeholder: "email@exemplo.com" });
    const senha = h("input", { value: "3gbm" + Math.floor(1000 + Math.random() * 9000) });
    return h("details", { class: "sec" }, h("summary", {}, "+ Novo acesso"),
      h("form", { class: "body", onsubmit: async (ev) => {
        ev.preventDefault();
        const d = f.dados();
        if (!d.posto || !d.guerra || !email.value) return P.toast("Preencha posto, nome de guerra e e-mail.", true);
        if (senha.value.length < 6) return P.toast("Senha provisória com pelo menos 6 caracteres.", true);
        try {
          await EF.criarAcesso({ ...d, email: email.value }, senha.value);
          P.toast("Acesso criado. Envie ao militar o e-mail e a senha provisória: " + senha.value);
          ev.target.reset(); pronto();
        } catch (er) { P.toast(EF.msgErro(er), true); }
      } },
        h("div", { class: "gf" }, f.el, h("label", { class: "f" }, "E-mail (login)", email), h("label", { class: "f" }, "Senha provisória", senha)),
        h("p", { class: "small muted" }, "No primeiro acesso o militar confere os dados e troca a senha."),
        h("div", {}, h("button", { class: "primary" }, "Criar acesso"))));
  }

  /* ---------- permissões ---------- */
  const MATRIZ = [
    ["Ambiente do militar: escala, minhas partes, notificações, solicitações e meus dados", ["militar", "b1", "comando", "sys"]],
    ["Ambiente de gestão", ["b1", "voluntario", "comando", "sys"]],
    ["Lançar escala, alterações, pecúlio e militares externos", ["b1", "voluntario", "comando", "sys"]],
    ["Publicar escala e designar o Livro de Partes", ["b1", "comando", "sys"]],
    ["Ver todas as partes (consulta) e o Banco de dados", ["b1", "comando", "sys"]],
    ["Enviar memorandos e comunicados", ["b1", "comando", "sys"]],
    ["Analisar solicitações (dados, afastamentos, trocas, requerimentos)", ["b1", "comando", "sys"]],
    ["Ciente, despacho e visto", ["comando", "sys"]],
    ["Excluir (partes, alterações, escala, pecúlio, notificações, acessos)", ["comando", "sys"]],
    ["Criar e editar acessos (sem dar perfil Comando)", ["b1", "comando", "sys"]],
    ["Dar perfil Comando e Subcomando", ["comando", "sys"]],
    ["Parâmetros, auditoria, backup e relatórios", ["comando", "sys"]],
    ["Conceder administração do sistema", ["sys"]],
  ];
  async function telaPermissoes(main) {
    const us = (await P.db.list("usuarios")).filter((u) => u.ativo !== false);
    const COLS = [["militar", "Militar"], ["b1", "B1 e auxiliares"], ["voluntario", "Voluntário civil"], ["comando", "Comando e Subcomando"], ["sys", "Adm do sistema"]];
    const conta = (k) => (k === "sys" ? us.filter((u) => u.admin).length : us.filter((u) => P.perfilDe(u) === k).length);
    main.append(h("h2", {}, "Permissões"),
      h("p", { class: "small muted" }, "O perfil de cada login define o que ele vê e faz. Para mudar o perfil de alguém, use Editar em ",
        h("a", { href: "#/usuarios" }, "Usuários e acessos"), ". As regras do banco de dados (Firestore) garantem estas permissões mesmo fora do site."),
      h("section", { class: "panel" }, h("div", { class: "scroll" }, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, h("th", {}, "Função"), COLS.map(([k, t]) => h("th", { style: "text-align:center" }, t, h("div", { class: "small muted" }, conta(k) + " login(s)"))))),
        h("tbody", {}, MATRIZ.map(([t, ks]) => h("tr", {}, h("td", {}, t), COLS.map(([k]) => h("td", { style: "text-align:center" }, ks.includes(k) ? "✓" : "—")))))))));
  }

  /* ---------- parâmetros ---------- */
  async function telaParametros(main) {
    const [esc, sol] = await Promise.all([P.db.get("config", "escala").catch(() => null), P.db.get("config", "solicitacoes").catch(() => null)]);
    const funcoes = h("textarea", { rows: 10 }); funcoes.value = (esc?.funcoes || []).join("\n");
    const tiposAf = h("textarea", { rows: 7 }); tiposAf.value = ((sol?.tiposAfastamento) || P.TIPOS_AFAST).join("\n");
    const link = (href, t, d) => h("div", { class: "row spread" }, h("div", {}, h("b", {}, t), h("div", { class: "small muted" }, d)), h("a", { class: "btn", href }, "Abrir"));
    const linhas = (ta) => ta.value.split("\n").map((x) => x.trim()).filter(Boolean);
    main.append(h("h2", {}, "Parâmetros do sistema"),
      h("section", { class: "panel" }, h("h3", {}, "Nos módulos"), h("div", { class: "lines" },
        link("../livro-de-partes/?amb=gestao#/config", "Livro de Partes", "Funções, viaturas, rádios, armamento, tipos de alteração, emitente e rodapé dos documentos, numeração de memorandos e cópias."),
        link("../alteracoes/?amb=gestao#/oficiais", "Oficiais de Dia", "Lista usada nas Alterações e no CMD DE SOS da Escala."),
        link("../peculio/?amb=gestao#/externos", "Militares externos", "Cadastro dos militares de outras unidades (DGCEP, CFAE) que tiram serviço na escala."))),
      h("section", { class: "panel" }, h("h3", {}, "Escala: funções (linhas da grade)"),
        h("p", { class: "small muted" }, "Uma por linha, na ordem da planilha. Funções que começam com CMD viram o Oficial de Dia e com ADJ o Adjunto no Livro de Partes."),
        funcoes, h("div", { class: "row" }, h("button", { class: "primary", onclick: async () => {
          const fs = linhas(funcoes); if (!fs.length) return P.toast("Informe ao menos uma função.", true);
          await P.db.set("config", "escala", { funcoes: fs }, true); P.toast("Funções da escala salvas.");
        } }, "Salvar funções"))),
      h("section", { class: "panel" }, h("h3", {}, "Solicitações: tipos de afastamento/dispensa"),
        h("p", { class: "small muted" }, "Um por linha. Aparecem para o militar ao pedir afastamento ou dispensa."),
        tiposAf, h("div", { class: "row" }, h("button", { class: "primary", onclick: async () => {
          const ts = linhas(tiposAf); if (!ts.length) return P.toast("Informe ao menos um tipo.", true);
          await P.db.set("config", "solicitacoes", { tiposAfastamento: ts }, true); P.toast("Tipos de afastamento salvos.");
        } }, "Salvar tipos"))));
  }

  /* ---------- auditoria ---------- */
  async function telaAuditoria(main) {
    const ini = h("input", { type: "date", value: P.isoAdd(P.hoje(), -30) }), fim = h("input", { type: "date", value: P.hoje() });
    const busca = h("input", { type: "search", placeholder: "Pessoa, ação ou alvo" });
    const fAcao = h("select", {}, h("option", { value: "" }, "Todas as ações"));
    const res = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    main.append(h("h2", {}, "Auditoria"),
      h("p", { class: "small muted" }, "Registro do que foi feito no portal: entradas, criação e mudança de acessos, parâmetros, publicações, despachos, análises de solicitações, backups e exclusões. O registro não pode ser alterado nem apagado pelo site."),
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "De", ini), h("label", { class: "f" }, "Até", fim), h("label", { class: "f" }, "Ação", fAcao), h("label", { class: "f" }, "Buscar", busca))), res);
    let ls = [];
    async function carregar() {
      res.replaceChildren(h("p", { class: "muted" }, "Carregando…"));
      ls = await P.db.list("auditoria", [["em", ">=", ini.value], ["em", "<=", fim.value + "T23:59:59~"]], ["em", "desc"], 2000).catch((e) => { P.toast(e.message, true); return []; });
      const acoes = [...new Set(ls.map((a) => a.acao))].sort();
      const v = fAcao.value; fAcao.replaceChildren(h("option", { value: "" }, "Todas as ações"), ...acoes.map((a) => h("option", { value: a }, a))); fAcao.value = acoes.includes(v) ? v : "";
      mostrar();
    }
    function mostrar() {
      const t = sa(busca.value);
      const fs = ls.filter((a) => (!fAcao.value || a.acao === fAcao.value) && (!t || sa([a.nome, a.acao, a.alvo, a.detalhe].join(" ")).includes(t)));
      res.replaceChildren(h("div", { class: "row spread" }, h("h3", {}, `${fs.length} registro(s)`),
          h("button", { class: "ghost", onclick: () => csv(`auditoria_${ini.value}_${fim.value}.csv`, ["Data e hora", "Quem", "Ação", "Alvo", "Detalhe"], fs.map((a) => [dtHora(a.em), a.nome, a.acao, a.alvo, a.detalhe])) }, "CSV")),
        !fs.length ? h("p", { class: "muted small" }, "Nada no período.") :
        h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["Data e hora", "Quem", "Ação", "Alvo", "Detalhe"].map((x) => h("th", {}, x)))),
          h("tbody", {}, fs.slice(0, 500).map((a) => h("tr", {}, h("td", { class: "small", style: "white-space:nowrap" }, dtHora(a.em)), h("td", { class: "small" }, a.nome),
            h("td", {}, a.acao), h("td", { class: "small mono" }, a.alvo), h("td", { class: "small muted" }, a.detalhe)))))),
        fs.length > 500 ? h("p", { class: "small muted" }, "Mostrando os 500 mais recentes; o CSV traz todos.") : null);
    }
    ini.onchange = fim.onchange = carregar; busca.oninput = fAcao.onchange = mostrar;
    await carregar();
  }

  /* ---------- backup ---------- */
  const COLECOES = [["usuarios", "Usuários e acessos"], ["peculio", "Pecúlio"], ["externos", "Militares externos"], ["escala", "Escala"], ["servico", "Designações do Livro"],
    ["partes", "Partes do Livro"], ["alteracoes", "Alterações"], ["notificacoes", "Notificações"], ["solicitacoes", "Solicitações"], ["config", "Parâmetros"],
    ["auditoria", "Auditoria"], ["arquivos", "Anexos e PDFs (só a lista)"]];
  async function telaBackup(main) {
    const tb = h("tbody"), st = h("p", { class: "small muted" });
    const bt = h("button", { class: "primary", onclick: async () => {
      bt.disabled = true;
      const out = { portal: "3º GBM", geradoEm: P.agora(), geradoPor: P.nomeMil(P.me), colecoes: {} };
      try {
        for (const [c, t] of COLECOES) {
          st.textContent = `Lendo ${t}…`;
          out.colecoes[c] = await P.db.list(c).catch(() => []);
          tb.querySelector(`[data-c="${c}"]`).textContent = out.colecoes[c].length;
        }
        const txt = JSON.stringify(out);
        P.baixar(new TextEncoder().encode(txt), `backup_portal_3gbm_${P.hoje()}.json`, "application/json");
        P.audit("Backup baixado", "", COLECOES.map(([c]) => `${c}: ${out.colecoes[c].length}`).join(", "));
        st.textContent = `Backup gerado (${(txt.length / 1048576).toFixed(1)} MB).`;
      } catch (e) { st.textContent = "Erro: " + e.message; }
      bt.disabled = false;
    } }, "Gerar e baixar backup");
    main.append(h("h2", {}, "Backup"),
      h("section", { class: "panel" }, h("div", { class: "lines" },
        h("p", {}, "Gera um arquivo (JSON) com todos os dados do portal, para guardar fora do sistema (computador da seção, pendrive ou drive institucional). Faça pelo menos uma vez por mês."),
        h("div", { class: "note warn" }, "O arquivo tem dados pessoais do efetivo (CPF, endereço, telefone). Guarde em local protegido e não envie por aplicativos de mensagem."),
        h("p", { class: "small muted" }, "Os anexos e PDFs não entram (só a lista deles): os PDFs finais das partes já ficam arquivados por quem dá o visto. Para restaurar um backup, fale com a administração do sistema."),
        h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, h("th", {}, "Dados"), h("th", {}, "Registros"))),
          tb)), h("div", { class: "row" }, bt), st)));
    COLECOES.forEach(([c, t]) => tb.append(h("tr", {}, h("td", {}, t), h("td", { "data-c": c, class: "mono" }, "—"))));
  }

  /* ---------- relatórios ---------- */
  async function telaRelatorios(main) {
    const ano = P.hoje().slice(0, 4);
    const ini = h("input", { type: "date", value: ano + "-01-01" }), fim = h("input", { type: "date", value: P.hoje() });
    const res = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    main.append(h("h2", {}, "Relatórios"),
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "De", ini), h("label", { class: "f" }, "Até", fim),
        h("div", {}, h("button", { class: "primary", onclick: () => gerar() }, "Atualizar")))), res);
    const tabela = (titulo, nomeArq, cab, linhas, nota) => h("section", { class: "panel" },
      h("div", { class: "row spread" }, h("h3", {}, titulo), linhas.length ? h("button", { class: "ghost", onclick: () => csv(`${nomeArq}_${ini.value}_${fim.value}.csv`, cab, linhas) }, "CSV") : null),
      nota ? h("p", { class: "small muted" }, nota) : null,
      !linhas.length ? h("p", { class: "muted small" }, "Sem dados no período.") :
      h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, cab.map((c, i) => h("th", { style: i ? "text-align:right" : "" }, c)))),
        h("tbody", {}, linhas.map((l) => h("tr", {}, l.map((v, i) => h("td", { style: i ? "text-align:right" : "" }, v))))))));
    const contar = (arr, f) => { const m = new Map(); for (const x of arr) for (const k of [].concat(f(x))) if (k) m.set(k, (m.get(k) || 0) + 1); return m; };
    async function gerar() {
      res.replaceChildren(h("p", { class: "muted" }, "Gerando…"));
      const de = ini.value, ate = fim.value;
      const [pecs, us, esc, alts, nots, sols] = await Promise.all([
        P.db.list("peculio").catch(() => []), P.db.list("usuarios").catch(() => []),
        P.db.list("escala", [["data", ">=", de], ["data", "<=", ate]]).catch(() => []),
        P.db.list("alteracoes", [["data", ">=", de], ["data", "<=", ate]]).catch(() => []),
        P.db.list("notificacoes").catch(() => []), P.db.list("solicitacoes").catch(() => [])]);
      const noPer = (iso) => iso && iso.slice(0, 10) >= de && iso.slice(0, 10) <= ate;
      // efetivo
      const postos = [...new Set(pecs.map((p) => p.posto || "(sem posto)"))].sort((a, b) => (P.POSTOS.indexOf(a) + 99) % 99 - (P.POSTOS.indexOf(b) + 99) % 99);
      const sits = [...new Set(pecs.map((p) => p.situacao || "—"))];
      const efet = postos.map((po) => [po, ...sits.map((si) => pecs.filter((p) => (p.posto || "(sem posto)") === po && (p.situacao || "—") === si).length),
        pecs.filter((p) => (p.posto || "(sem posto)") === po).length, pecs.filter((p) => (p.posto || "(sem posto)") === po && p.uid).length]);
      // serviços por militar (escala)
      // troca homologada: item com troca + orig {nome, uid}; na autorização (sem permuta) o serviço conta para orig, na permuta para quem tirou
      const ehTroca = (it) => !!(it.troca && it.orig?.nome);
      const chave = (x) => x.uid || x.pec || "n:" + String(x.nome).toUpperCase();
      const serv = new Map(), tr = new Map();
      const pega = (m, x, base) => { const k = chave(x); if (!m.has(k)) m.set(k, { nome: x.nome, ext: !!x.ext, ...base }); return m.get(k); };
      for (const d of esc) for (const it of d.itens || []) {
        const t = ehTroca(it), conta = t && it.mod === "autorizacao" ? it.orig : it;
        const o = pega(serv, conta, { total: 0, cmd: 0, pub: 0 });
        o.total++; if (/^CMD|^ADJ/.test(String(it.f).toUpperCase())) o.cmd++; if (d.publicada) o.pub++;
        if (!d.publicada || it.ext) continue;
        // trocas: quem estava escalado (orig, ou o próprio) e quem tirou
        const dono = pega(tr, t ? it.orig : it, { esc: 0, passouP: 0, passouA: 0, cobriuP: 0, cobriuA: 0 });
        dono.esc++;
        if (t) { const ex = pega(tr, it, { esc: 0, passouP: 0, passouA: 0, cobriuP: 0, cobriuA: 0 });
          if (it.mod === "autorizacao") { dono.passouA++; ex.cobriuA++; } else { dono.passouP++; ex.cobriuP++; } }
      }
      const servL = [...serv.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome)).map((o) => [o.nome + (o.ext ? " (externo)" : ""), o.total, o.pub, o.cmd]);
      const pct = (o) => o.esc ? Math.round(100 * (o.esc - o.passouP - o.passouA) / o.esc) : null;
      const trL = [...tr.values()].filter((o) => o.esc || o.cobriuP || o.cobriuA)
        .sort((a, b) => (pct(a) ?? 101) - (pct(b) ?? 101) || (b.passouP + b.passouA) - (a.passouP + a.passouA) || a.nome.localeCompare(b.nome))
        .map((o) => { const p = pct(o), proprios = o.esc - o.passouP - o.passouA;
          return [o.nome + (o.esc && !proprios ? " · nunca tirou o próprio" : ""), o.esc, proprios, o.passouP, o.passouA, o.cobriuP, o.cobriuA, p == null ? "—" : p + "%"]; });
      const nTr = esc.reduce((s, d) => s + (d.publicada ? (d.itens || []).filter(ehTroca).length : 0), 0);
      // alterações por tipo
      if (window.LC) await LC.carregarCfg().catch(() => {});
      const catDe = (a) => { try { return LC.classificar(a).cat; } catch (_) { return a.cat || "Informe"; } };
      const altL = [...contar(alts, catDe)].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, n]);
      const provs = alts.flatMap((a) => a.providencias || []);
      // notificações
      const mems = nots.filter((n) => n.tipo === "memorando" && noPer(n.criadoEm)), coms = nots.filter((n) => n.tipo === "comunicado" && noPer(n.criadoEm));
      const venc = (n) => !n.resposta && n.prazoAte && n.prazoAte < P.agora();
      const notL = [["Memorandos enviados", mems.length], ["… com ciente do militar", mems.filter((n) => n.cienteEm).length], ["… respondidos (justificativa)", mems.filter((n) => n.resposta).length],
        ["… com prazo vencido sem resposta", mems.filter(venc).length], ["Comunicados enviados", coms.length],
        ["Leituras de comunicados", coms.reduce((s, n) => s + Object.keys(n.leituras || {}).length, 0) + " de " + coms.reduce((s, n) => s + (n.destinatarios || []).length, 0)]];
      // solicitações
      const solsP = sols.filter((s) => noPer(s.criadoEm));
      const TIPOS = { dados: "Atualização de dados", afastamento: "Afastamento/dispensa", troca: "Troca de serviço", requerimento: "Requerimento" };
      const SITS = ["colega", "analise", "deferida", "indeferida", "recusada", "cancelada"];
      const NOMES = { colega: "Aguardando substituto", analise: "Em análise", deferida: "Deferida", indeferida: "Indeferida", recusada: "Recusada pelo substituto", cancelada: "Cancelada" };
      const solL = Object.entries(TIPOS).map(([k, t]) => [t, ...SITS.map((si) => solsP.filter((s) => s.tipo === k && s.status === si).length), solsP.filter((s) => s.tipo === k).length]);
      res.replaceChildren(
        tabela("Efetivo por posto e situação (Pecúlio)", "efetivo", ["Posto/graduação", ...sits, "Total", "Com login"], efet,
          `${pecs.length} no pecúlio · ${us.filter((u) => u.ativo !== false).length} logins ativos. Situação atual (não depende do período).`),
        tabela("Serviços na escala por militar", "servicos_escala", ["Militar", "Serviços", "Publicados", "CMD/ADJ"], servL, `${esc.length} dia(s) de escala lançados no período. Na troca por autorização (sem permuta), o serviço conta para o militar escalado originalmente.`),
        tabela("Trocas de serviço por militar", "trocas_servico", ["Militar", "Escalado", "Tirou os próprios", "Passou (permuta)", "Passou (autorização)", "Cobriu (permuta)", "Cobriu (autorização)", "Tirou o próprio"], nTr ? trL : [],
          `Escalas publicadas no período, sem os militares do Ensino · ${nTr} troca(s) homologada(s). Ordenado de quem menos tira o próprio serviço. "Passou" = outro tirou o serviço dele; "Cobriu" = tirou o serviço de outro.`),
        tabela("Alterações por tipo", "alteracoes_tipo", ["Tipo", "Lançamentos"], altL,
          `${alts.length} alteração(ões) · ${alts.filter((a) => !a.despachado).length} aguardando despacho · ${provs.filter((p) => p.tipo === "Memorando").length} memorando(s) e ${provs.filter((p) => p.tipo === "Cópia autêntica").length} cópia(s) autêntica(s) emitidos.`),
        tabela("Notificações", "notificacoes", ["Indicador", "Quantidade"], notL),
        tabela("Solicitações por tipo e situação", "solicitacoes", ["Tipo", ...SITS.map((s) => NOMES[s]), "Total"], solsP.length ? solL : []));
    }
    await gerar();
  }
})();
