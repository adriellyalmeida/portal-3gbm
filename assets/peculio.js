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
    if (hs[0] === "externos") return externos(main);
    return lista(main);
  }
  // abas: efetivo do 3º GBM | militares externos
  const abas = (atual) => h("div", { class: "row", style: "gap:6px" },
    [["efetivo", "#/", "Efetivo do 3º GBM"], ["externos", "#/externos", "Militares externos"]].map(([k, href, t]) =>
      h("a", { class: "btn" + (k === atual ? " primary" : ""), href }, t)));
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
    main.append(abas("efetivo"),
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

  /* ---------- militares externos (de fora do 3º GBM que tiram serviço na escala) ----------
     externos/{id}: posto, quadro, guerra, nome, unidade (DGCEP | CFAE), mf, telefone, obs. Usados pela Escala (em verde). */
  const UNIDADES = ["DGCEP", "CFAE"];
  async function externos(main) {
    const busca = h("input", { type: "search", placeholder: "Nome, posto, unidade, telefone…" });
    const fUn = h("select", {}, h("option", { value: "" }, "Todas"), UNIDADES.map((u) => h("option", { value: u }, u)), h("option", { value: "-" }, "Sem unidade (a completar)"));
    const res = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    const antigos = h("div", {});
    main.append(abas("externos"),
      h("div", { class: "row spread" }, h("h2", {}, "Militares externos"), h("button", { class: "primary", onclick: () => editarExt(null) }, "+ Novo militar externo")),
      h("p", { class: "small muted" }, "Militares de outras unidades que tiram serviço na escala do 3º GBM. Na Escala aparecem em verde e não recebem avisos do portal."),
      antigos,
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "Buscar", busca), h("label", { class: "f" }, "Unidade", fUn))), res);
    let xs = [];
    async function carregar() {
      xs = (await P.db.list("externos")).sort(P.ordemMil);
      mostrar(); await listaAntiga();
    }
    function mostrar() {
      const q = sa(busca.value.trim());
      const ls = xs.filter((x) => (!fUn.value || (fUn.value === "-" ? !x.unidade : x.unidade === fUn.value)) && (!q || sa([nomeP(x), x.nome, x.unidade, x.telefone].join(" ")).includes(q)));
      const semUn = xs.filter((x) => !x.unidade).length;
      res.replaceChildren(h("h3", {}, `${ls.length} de ${xs.length} militares externos` + (semUn ? ` · ${semUn} sem unidade` : "")),
        !xs.length ? h("p", { class: "muted" }, "Nenhum militar externo cadastrado.") :
        h("div", { class: "scroll" }, h("table", { class: "t" },
          h("thead", {}, h("tr", {}, ["Militar", "Unidade", "MF", "Telefone", "Observações", ""].map((t) => h("th", {}, t)))),
          h("tbody", {}, ls.map((x) => h("tr", {},
            h("td", {}, h("b", {}, nomeP(x)), x.nome ? h("div", { class: "small muted" }, x.nome) : null),
            h("td", {}, x.unidade ? h("span", { class: "chip info" }, x.unidade) : h("span", { class: "chip warn" }, "a completar")),
            h("td", { class: "mono small" }, x.mf || ""), h("td", { class: "small" }, x.telefone || ""), h("td", { class: "small" }, x.obs || ""),
            h("td", {}, h("div", { class: "row", style: "gap:4px;justify-content:flex-end" },
              h("button", { class: "ghost", onclick: () => editarExt(x) }, "Editar"),
              P.isAdmin() ? h("button", { class: "ghost danger", onclick: () => excluirExt(x) }, "Excluir") : null))))))));
    }
    // nomes da lista antiga da Escala (config/externosEscala) que ainda não estão aqui: o Comando traz para cá
    async function listaAntiga() {
      const lista = (await P.db.get("config", "externosEscala").catch(() => null))?.lista || [];
      if (!lista.length) return antigos.replaceChildren();
      antigos.replaceChildren(h("div", { class: "note warn" },
        h("p", {}, h("b", {}, `${lista.length} nome(s) na lista antiga de militares de fora da Escala: `), lista.join(" · ")),
        P.isAdmin() ? h("p", { class: "small" }, "Apague primeiro os que não são de fora (ou ajuste-os depois aqui) e traga os demais para este cadastro. A lista antiga deixa de existir.") :
          h("p", { class: "small" }, "O Comando traz estes nomes para o cadastro de externos."),
        P.isAdmin() ? h("div", { class: "row" }, h("button", { class: "primary", onclick: async () => {
          const ta = h("textarea", { rows: Math.min(14, lista.length + 2) }); ta.value = lista.join("\n");
          const un = h("select", {}, h("option", { value: "" }, "— a completar —"), UNIDADES.map((u) => h("option", { value: u }, u)));
          if ((await P.dialogo("Trazer da lista antiga", h("div", { class: "lines" }, h("p", { class: "small muted" }, "Um por linha (posto e nome de guerra). Apague quem não é de fora."),
            ta, h("label", { class: "f" }, "Unidade de todos (pode ajustar depois)", un)), [["Cancelar", null], ["Trazer", "ok", "primary"]])) !== "ok") return;
          try {
            for (const n of ta.value.split("\n").map((x) => x.trim()).filter(Boolean)) {
              const d = EF.partirNome(n);
              if (xs.some((x) => sa(nomeP(x)) === sa([d.posto, d.quadro, d.guerra].filter(Boolean).join(" ")))) continue;
              await P.db.add("externos", { ...d, unidade: un.value, criadoEm: P.agora(), criadoPor: P.me.id });
            }
            await P.db.set("config", "externosEscala", { lista: [] });
            P.toast("Lista trazida para o cadastro de externos."); carregar();
          } catch (e) { P.toast("Erro: " + e.message, true); }
        } }, "Trazer para o cadastro")) : null));
    }
    async function editarExt(x) {
      const v = x || { unidade: "" };
      const f = { posto: h("select", {}, h("option", { value: "" }, "—"), P.POSTOS.filter((p) => p !== "VOL CIVIL").map((p) => h("option", { value: p }, p))),
        quadro: h("input", { value: v.quadro || "" }), guerra: h("input", { value: v.guerra || "" }), nome: h("input", { value: v.nome || "" }),
        unidade: h("select", {}, h("option", { value: "" }, "— escolha —"), UNIDADES.map((u) => h("option", { value: u }, u))),
        mf: h("input", { value: v.mf || "", placeholder: "0000000/0" }), telefone: h("input", { value: v.telefone || "", placeholder: "(91) 90000-0000" }),
        obs: h("input", { value: v.obs || "" }) };
      f.posto.value = v.posto || ""; f.unidade.value = v.unidade || "";
      const lb = (t, e) => h("label", { class: "f" }, t, e);
      const aviso = h("div", {});
      for (;;) {
        const r = await P.dialogo(x ? "Editar militar externo" : "Novo militar externo", h("div", { class: "lines", style: "min-width:min(560px,85vw)" }, aviso,
          h("div", { class: "gf" }, lb("Posto/graduação", f.posto), lb("Quadro", f.quadro), lb("Nome de guerra", f.guerra)),
          lb("Nome completo", f.nome), h("div", { class: "gf" }, lb("Unidade", f.unidade), lb("MF", f.mf), lb("Telefone", f.telefone)), lb("Observações", f.obs)),
          [["Cancelar", null], ["Salvar", "ok", "primary"]]);
        if (r !== "ok") return;
        const d = Object.fromEntries(Object.entries(f).map(([k, e]) => [k, e.value.trim()]));
        d.guerra = d.guerra.toUpperCase(); d.quadro = d.quadro.toUpperCase();
        if (!d.posto || !d.guerra || !d.unidade) { aviso.replaceChildren(h("div", { class: "note warn" }, "Preencha posto, nome de guerra e unidade.")); continue; }
        try {
          if (x) await P.db.update("externos", x.id, { ...d, atualizadoEm: P.agora(), atualizadoPor: P.me.id });
          else await P.db.add("externos", { ...d, criadoEm: P.agora(), criadoPor: P.me.id });
          P.toast("Salvo."); return carregar();
        } catch (e) { aviso.replaceChildren(h("div", { class: "note warn" }, "Erro ao salvar: " + e.message)); }
      }
    }
    async function excluirExt(x) {
      if ((await P.dialogo("Excluir militar externo", h("p", {}, `Excluir ${nomeP(x)} do cadastro de externos? Nas escalas já lançadas o nome continua, mas deixa de aparecer em verde.`),
        [["Cancelar", null], ["Excluir", "ok", "danger"]])) !== "ok") return;
      await P.db.del("externos", x.id); P.toast("Excluído."); carregar();
    }
    busca.oninput = mostrar; fUn.onchange = mostrar;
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
