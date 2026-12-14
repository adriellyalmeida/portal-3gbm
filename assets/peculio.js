/* Pecúlio do efetivo (B1 e administração): dados pessoais e funcionais, com edição e campos padronizados.
   Coleção peculio/{id} (uid liga ao login em usuarios/{uid}). Dados sensíveis: só B1 e administração leem (firestore.rules). */
(function () {
  const { h } = P;
  const sa = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  window.PecApp = {
    async inicio(main) {
      if (!P.podeCadastrar()) return main.append(h("div", { class: "note warn" }, "O pecúlio é do Comando, da B1 e auxiliares e dos voluntários."));
      const go = () => { window.scrollTo(0, 0); rota(main); };
      window.onhashchange = go; go();
    },
  };
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (hs[0] === "novo") return ficha(main, null);
    if (hs[0] === "editar" && hs[1]) return ficha(main, hs[1]);
    return lista(main);
  }
  const nomeP = (p) => [p.posto, p.quadro, p.guerra].filter(Boolean).join(" ");
  const ordem = (a, b) => (a.antiguidade || 999) - (b.antiguidade || 999) || P.ordemMil(a, b);

  /* ---------- lista ---------- */
  const F = { q: "", sit: "", pend: "" };
  async function lista(main) {
    const busca = h("input", { type: "search", placeholder: "Nome, posto, MF, CPF, telefone…", value: F.q });
    const fSit = h("select", {}, h("option", { value: "" }, "Todas"), EF.SITUACOES.map((s) => h("option", { value: s }, s)));
    const fPend = h("select", {}, [["", "Todos"], ["sim", "Com campos a completar"], ["nao", "Completos"], ["login", "Sem login"]].map(([v, t]) => h("option", { value: v }, t)));
    fSit.value = F.sit; fPend.value = F.pend;
    const res = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    main.append(
      h("div", { class: "row spread" }, h("h2", {}, "Pecúlio"), h("div", { class: "row" }, h("a", { class: "btn primary", href: "#/novo" }, "+ Novo militar"))),
      EF.formImportar(() => carregar()),
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "Buscar", busca), h("label", { class: "f" }, "Situação", fSit), h("label", { class: "f" }, "Cadastro", fPend))),
      res);
    let ps = [];
    async function carregar() { ps = (await P.db.list("peculio")).sort(ordem); mostrar(); }
    function mostrar() {
      Object.assign(F, { q: busca.value, sit: fSit.value, pend: fPend.value });
      const q = sa(F.q.trim()), qd = q.replace(/\D/g, "");
      const ls = ps.filter((p) => {
        const pend = EF.pendencias(p).length;
        return (!F.sit || p.situacao === F.sit) && (!F.pend || (F.pend === "sim" ? pend : F.pend === "nao" ? !pend : !p.uid))
          && (!q || sa([nomeP(p), p.nome, p.email].join(" ")).includes(q) || (qd.length >= 3 && [p.mf, p.cpf, p.telefone, p.rg].some((x) => String(x || "").replace(/\D/g, "").includes(qd))));
      });
      const pend = ps.filter((p) => EF.pendencias(p).length).length;
      res.replaceChildren(
        h("div", { class: "row spread" }, h("h3", {}, `${ls.length} de ${ps.length} militares` + (pend ? ` · ${pend} com campos a completar` : "")),
          h("button", { onclick: () => exportar(ls) }, "Exportar planilha (CSV)")),
        ps.length ? h("div", { class: "scroll" }, h("table", { class: "t" },
          h("thead", {}, h("tr", {}, ["Nº", "Militar", "MF", "CPF", "Telefone", "E-mail", "Situação", "Cadastro"].map((x) => h("th", {}, x)))),
          h("tbody", {}, ls.map((p) => {
            const pe = EF.pendencias(p);
            return h("tr", { style: "cursor:pointer", onclick: () => (location.hash = "#/editar/" + p.id) },
              h("td", { class: "mono small" }, p.antiguidade || ""),
              h("td", {}, h("a", { href: "#/editar/" + p.id }, h("b", {}, nomeP(p))), h("div", { class: "small muted" }, p.nome)),
              h("td", { class: "mono small", style: "white-space:nowrap" }, p.mf || falta()),
              h("td", { class: "mono small", style: "white-space:nowrap" }, p.cpf || falta()),
              h("td", { class: "small", style: "white-space:nowrap" }, p.telefone || falta()),
              h("td", { class: "small" }, p.email || falta()),
              h("td", {}, h("span", { class: "chip" + (p.situacao === "ATIVO" ? " ok" : "") }, p.situacao || "—")),
              h("td", {}, h("div", { class: "row", style: "gap:4px" },
                pe.length ? h("span", { class: "chip warn", title: "Completar: " + pe.join(", ") }, pe.length + " a completar") : h("span", { class: "chip ok" }, "Completo"),
                p.uid ? h("span", { class: "chip info" }, "Login") : null)));
          }))))
          : h("p", { class: "muted" }, "Nenhum militar no pecúlio. Use \"Importar planilha do efetivo\" acima."));
    }
    const falta = () => h("span", { class: "chip warn" }, "corrigir");
    function exportar(ls) {
      const cols = [["antiguidade", "Nº"], ["posto", "Posto/graduação"], ["quadro", "Quadro"], ["guerra", "Nome de guerra"], ["nome", "Nome completo"], ["mf", "MF"],
        ["situacao", "Situação"], ["cpf", "CPF"], ["rg", "RG"], ["telefone", "Telefone"], ["email", "E-mail"], ["cep", "CEP"], ["logradouro", "Logradouro"],
        ["numero", "Número"], ["complemento", "Complemento"], ["bairro", "Bairro"], ["cidade", "Cidade"], ["uf", "UF"],
        ["nascimento", "Nascimento"], ["inclusao", "Inclusão"], ["promocao", "Última promoção"], ["obs", "Observações"]];
      const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const dt = (k, v) => (["nascimento", "inclusao", "promocao"].includes(k) && v ? P.dataBR(v) : v);
      const linhas = [cols.map(([, t]) => q(t)).concat(q("A completar")).join(";"),
        ...ls.map((p) => cols.map(([k]) => q(dt(k, p[k]))).concat(q(EF.pendencias(p).join(", "))).join(";"))];
      P.baixar(new TextEncoder().encode("﻿" + linhas.join("\r\n")), `peculio_3gbm_${P.hoje()}.csv`, "text/csv;charset=utf-8");
    }
    busca.oninput = mostrar; fSit.onchange = fPend.onchange = mostrar;
    await carregar();
  }

  /* ---------- ficha ---------- */
  async function ficha(main, id) {
    const p = id ? await P.db.get("peculio", id) : { situacao: "ATIVO", uf: "PA", orig: {} };
    if (!p) return main.append(h("div", { class: "note warn" }, "Militar não encontrado."), h("a", { class: "btn", href: "#" }, "Voltar"));
    const orig = p.orig || {};
    const u = p.uid ? await P.db.get("usuarios", p.uid).catch(() => null) : null;
    const el = {}, erros = h("div", { class: "note warn small", style: "display:none" });
    const campo = (k, rot, at = {}) => {
      let e;
      if (at.opts) { e = h("select", {}, h("option", { value: "" }, "—"), at.opts.map((o) => h("option", { value: o }, o))); if (p[k] && !at.opts.includes(p[k])) e.append(h("option", { value: p[k] }, p[k])); }
      else e = h("input", { ...at, value: "" });
      e.value = p[k] ?? "";
      el[k] = e;
      if (at.fmt) e.addEventListener("blur", () => { const v = at.fmt(e.value); if (v) e.value = v; });
      if (at.upper) e.addEventListener("blur", () => (e.value = e.value.replace(/\s+/g, " ").trim().toUpperCase()));
      const dica = orig[k] && !p[k] ? h("span", { class: "small", style: "color:var(--warn)" }, "Na planilha: " + orig[k]) : null;
      return h("label", { class: "f" + (at.larga ? " larga" : "") }, rot, e, dica);
    };
    const F = EF.fmt;
    const secao = (t, ...c) => h("section", { class: "panel" }, h("h3", {}, t), ...c);
    main.append(...[
      h("div", { class: "row spread" }, h("h2", {}, id ? nomeP(p) : "Novo militar"), h("a", { class: "btn", href: "#" }, "Voltar")),
      u ? h("div", { class: "note small" }, `Tem login no portal (${u.email}). Posto, quadro e nomes salvos aqui também atualizam o login.`) : null,
      secao("Identificação", h("div", { class: "gf" },
        campo("antiguidade", "Nº (antiguidade)", { type: "number", min: 1 }), campo("posto", "Posto/graduação", { opts: P.POSTOS.filter((x) => x !== "VOL CIVIL") }),
        campo("quadro", "Quadro", { placeholder: "QOBM, QPBM, COV RR…", upper: 1 }), campo("guerra", "Nome de guerra", { upper: 1 }),
        campo("nome", "Nome completo", { upper: 1 }), campo("situacao", "Situação", { opts: EF.SITUACOES }))),
      secao("Documentos", h("div", { class: "gf" },
        campo("mf", "MF", { placeholder: "0000000/0", fmt: F.mf, inputmode: "numeric" }), campo("cpf", "CPF", { placeholder: "000.000.000-00", fmt: F.cpf, inputmode: "numeric" }),
        campo("rg", "RG", { inputmode: "numeric" }))),
      secao("Contato", h("div", { class: "gf" },
        campo("telefone", "Telefone (celular com DDD)", { placeholder: "(91) 90000-0000", fmt: F.telefone, inputmode: "tel" }),
        campo("email", "E-mail", { type: "email", fmt: F.email }))),
      secao("Endereço",
        orig.endereco && !p.logradouro ? h("div", { class: "note warn small" }, h("b", {}, "Na planilha: "), orig.endereco, h("div", { class: "muted" }, "Preencha nos campos abaixo, no padrão.")) : null,
        h("div", { class: "gf" },
          campo("cep", "CEP", { placeholder: "00000-000", fmt: F.cep, inputmode: "numeric" }), campo("logradouro", "Logradouro (rua, avenida, travessa…)"),
          campo("numero", "Número", { placeholder: "S/N se não houver" }), campo("complemento", "Complemento (conjunto, quadra, bloco, apto)"),
          campo("bairro", "Bairro"), campo("cidade", "Cidade", { list: "dl-cid" }), campo("uf", "UF", { maxlength: 2, upper: 1 })),
        h("datalist", { id: "dl-cid" }, ["Ananindeua", "Belém", "Marituba", "Benevides", "Santa Bárbara do Pará", "Santa Izabel do Pará", "Castanhal"].map((c) => h("option", { value: c })))),
      secao("Datas", h("div", { class: "gf" },
        campo("nascimento", "Nascimento", { type: "date" }), campo("inclusao", "Inclusão", { type: "date" }), campo("promocao", "Última promoção", { type: "date" }))),
      secao("Observações", (el.obs = h("textarea", { rows: 3, value: p.obs || "" }))),
      erros,
      h("div", { class: "sticky-actions row" },
        h("button", { class: "primary", onclick: () => salvar() }, "Salvar"),
        !u && P.isB1() ? h("button", { onclick: () => salvar(true) }, "Salvar e criar login") : null,
        id && P.isAdmin() ? h("button", { class: "ghost danger", onclick: async () => {
          if (!confirm("Excluir este militar do pecúlio? (o login não é apagado)")) return;
          await P.db.del("peculio", id); P.toast("Excluído."); location.hash = "#/";
        } }, "Excluir") : null)].filter(Boolean));

    async function salvar(criarLogin) {
      const d = {}, ruins = [];
      for (const [k, e] of Object.entries(el)) d[k] = e.value.trim();
      d.antiguidade = +d.antiguidade || null;
      for (const k of ["guerra", "nome", "quadro", "uf"]) d[k] = d[k].replace(/\s+/g, " ").toUpperCase();
      for (const [k, f, r] of [["mf", F.mf, "MF"], ["cpf", F.cpf, "CPF"], ["rg", F.rg, "RG"], ["telefone", F.telefone, "Telefone"], ["email", F.email, "E-mail"], ["cep", F.cep, "CEP"]])
        if (d[k]) { const v = f(d[k]); if (v) d[k] = el[k].value = v; else ruins.push(r); }
      for (const [k, r] of [["nascimento", "Nascimento"], ["inclusao", "Inclusão"], ["promocao", "Última promoção"]]) if (d[k] && !F.data(d[k])) ruins.push(r);
      if (!d.posto || !d.guerra) ruins.push("Posto e nome de guerra são obrigatórios");
      // repetidos em outro militar
      const outros = (await P.db.list("peculio")).filter((x) => x.id !== id);
      for (const [k, r] of [["mf", "MF"], ["cpf", "CPF"], ["email", "E-mail"]]) {
        const o = d[k] && outros.find((x) => x[k] === d[k]);
        if (o) ruins.push(`${r} já cadastrado para ${nomeP(o)}`);
      }
      if (ruins.length) { erros.style.display = ""; erros.textContent = "Confira: " + ruins.join(" · "); erros.scrollIntoView({ block: "center" }); return; }
      erros.style.display = "none";
      d.orig = { ...orig };
      for (const k of Object.keys(d.orig)) if (d[k] || (k === "endereco" && d.logradouro)) delete d.orig[k];
      d.atualizadoEm = P.agora(); d.atualizadoPor = P.me.id;
      try {
        if (criarLogin) {
          if (!d.email) throw new Error("Informe um e-mail válido para criar o login.");
          const senha = prompt("Senha provisória do login (o militar troca no primeiro acesso):", "3gbm" + Math.floor(1000 + Math.random() * 9000));
          if (!senha) return;
          if (senha.length < 6) throw new Error("Senha provisória com pelo menos 6 caracteres.");
          const ja = (await P.db.list("usuarios", [["email", "==", d.email]]))[0];
          d.uid = ja ? ja.id : await EF.criarAcesso(d, senha);
          P.toast(ja ? "Ligado ao login que já existia." : `Login criado: ${d.email} · senha provisória ${senha}`);
        }
        if (id) await P.db.update("peculio", id, d);
        else { d.criadoEm = P.agora(); id = await P.db.add("peculio", d); }
        if (u && (u.posto !== d.posto || u.quadro !== d.quadro || u.guerra !== d.guerra || u.nome !== d.nome))
          await P.db.update("usuarios", u.id, { posto: d.posto, quadro: d.quadro, guerra: d.guerra, nome: d.nome })
            .catch(() => P.toast("Pecúlio salvo; o login deste militar só a administração altera.", true));
        P.usuarios(true);
        if (!criarLogin) P.toast("Salvo.");
        location.hash = "#/";
      } catch (er) { console.error(er); P.toast(EF.msgErro(er), true); }
    }
  }
})();
