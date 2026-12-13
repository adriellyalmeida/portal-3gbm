/* Módulo Alterações (teste, enquanto o Livro de Partes digital não entra em uso):
   o auxiliar administrativo transcreve as participações (seção VII) do livro físico,
   cada uma com classificação (tipo, viaturas, militares) e providências (despacho, memorando, cópia autêntica).
   Coleção: alteracoes/{id}. Acesso: administração e quem tem o perfil auxAdm. */
(function () {
  const { h } = P;
  const PROV = ["Despacho", "Memorando", "Cópia autêntica"];
  const SIT = ["Pendente", "Concluída"];
  const { semAcento, normVtr } = LC;
  const it0 = (a) => ({ tipo: "livre", dados: { texto: a.texto || "" }, cat: a.cat, vtrs: a.vtrs, mils: a.mils });

  window.AltApp = {
    async inicio(main) {
      if (!P.isAuxAdm()) return main.append(h("div", { class: "note warn" }, "Este módulo é do perfil Aux. administrativo e da administração."));
      await LC.carregarCfg();
      const us = await P.usuarios();
      LC.setUsers(us); LC.datalists(us);
      const go = () => { window.scrollTo(0, 0); rota(main); };
      window.onhashchange = go; go();
    },
  };
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (hs[0] === "nova") return form(main, null);
    if (hs[0] === "editar" && hs[1]) return form(main, hs[1]);
    return lista(main);
  }

  /* ---------- formulário ---------- */
  let ultimo = {}; // data, nº e Of de Dia do último lançamento, para lançar vários itens da mesma parte
  async function form(main, id) {
    const a = id ? await P.db.get("alteracoes", id) : { data: ultimo.data || P.hoje(), numeroParte: ultimo.numeroParte || "", ofDia: ultimo.ofDia || "", texto: "", providencias: [] };
    if (!a) return main.append(h("div", { class: "note warn" }, "Alteração não encontrada."), h("a", { class: "btn", href: "#" }, "Voltar"));
    const data = h("input", { type: "date", value: a.data, required: true });
    const num = h("input", { inputmode: "numeric", value: a.numeroParte || "", placeholder: "Ex.: 319" });
    const of = h("input", { list: "dl-of", value: a.ofDia || "", placeholder: "Posto, quadro e nome" });
    const texto = h("textarea", { rows: 6, value: a.texto || "", placeholder: "Ex.: Informo que foi efetuado o abastecimento de combustível da VTR AR 132…" });
    const cl = LC.blocoClassif(it0(a), () => ({ tipo: "livre", dados: { texto: texto.value } }));
    texto.oninput = () => cl.upd();
    const provs = (a.providencias || []).map((p) => ({ ...p }));
    const boxProv = h("div", { class: "lines" });
    const drawProv = () => {
      boxProv.replaceChildren();
      if (!provs.length) boxProv.append(h("p", { class: "muted small" }, "Nenhuma providência."));
      provs.forEach((p, i) => {
        const campo = (k, el) => { el.value = p[k] ?? ""; el.oninput = el.onchange = () => (p[k] = el.value); return el; };
        boxProv.append(h("div", { class: "item" },
          h("div", { class: "gf" },
            h("label", { class: "f" }, "Providência", campo("tipo", h("select", {}, PROV.map((t) => h("option", { value: t }, t))))),
            h("label", { class: "f" }, "Nº do documento", campo("numero", h("input", { placeholder: "Ex.: 012/2026" }))),
            h("label", { class: "f" }, "Data", campo("data", h("input", { type: "date" }))),
            h("label", { class: "f" }, "Situação", campo("situacao", h("select", {}, SIT.map((t) => h("option", { value: t }, t)))))),
          h("label", { class: "f" }, "Destinatário / encaminhado a", campo("destino", h("input", { placeholder: "Ex.: 2º SGT BM Fulano; Seção B4; Comando" }))),
          h("label", { class: "f" }, "Teor / observação", campo("descricao", h("textarea", { rows: 2 }))),
          h("div", {}, h("button", { class: "ghost danger", onclick: () => { provs.splice(i, 1); drawProv(); } }, "Remover providência"))));
      });
      boxProv.append(h("div", { class: "row" }, PROV.map((t) => h("button", { onclick: () => { provs.push({ id: P.uid(), tipo: t, numero: "", data: P.hoje(), situacao: "Pendente", destino: "", descricao: "" }); drawProv(); } }, "+ " + t))));
    };
    drawProv();

    const salvar = async (outra) => {
      if (!data.value) return P.toast("Informe a data da parte.", true);
      if (!texto.value.trim()) return P.toast("Escreva o texto da alteração.", true);
      const o = { data: data.value, numeroParte: num.value.trim(), ofDia: of.value.trim(), texto: texto.value.trim(), cat: a.cat, vtrs: a.vtrs, mils: a.mils,
        providencias: provs, atualizadoEm: P.agora(), atualizadoPor: P.me.id, atualizadoPorNome: P.nomeMil(P.me) };
      cl.guardar(o);
      for (const k of ["cat", "vtrs", "mils"]) if (o[k] === undefined) o[k] = P.DEL;
      try {
        if (id) await P.db.update("alteracoes", id, o);
        else {
          for (const k of ["cat", "vtrs", "mils"]) if (o[k] === P.DEL) delete o[k];
          await P.db.add("alteracoes", { ...o, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
        }
        ultimo = { data: o.data, numeroParte: o.numeroParte, ofDia: o.ofDia };
        P.toast("Alteração salva.");
        if (outra) { if (location.hash === "#/nova") rota(P.$("#main")); else location.hash = "#/nova"; }
        else location.hash = "#/";
      } catch (er) { console.error(er); P.toast("Erro ao salvar: " + er.message, true); }
    };
    main.append(...[
      h("div", { class: "row spread" }, h("h2", {}, id ? "Editar alteração" : "Lançar alteração"), h("a", { class: "btn", href: "#" }, "Voltar")),
      h("section", { class: "panel" }, h("h3", {}, "Parte"),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Data da parte", data), h("label", { class: "f" }, "Nº da parte", num), h("label", { class: "f" }, "Oficial de Dia", of))),
      h("section", { class: "panel" }, h("h3", {}, "VII – Participação"),
        h("p", { class: "small muted" }, "Copie o texto de um item da participação do livro (um item por lançamento). \"Participo a V.Sª que:\" não precisa ser copiado."),
        texto,
        h("div", { class: "note small" }, h("b", {}, "Classificação para os filtros "), h("span", { class: "muted" }, "(preenchida sozinha a partir do texto; corrija se precisar)"),
          h("div", { class: "gf", style: "margin-top:10px;align-items:start" }, cl.campos))),
      h("section", { class: "panel" }, h("h3", {}, "Providências"), boxProv),
      a.criadoPorNome ? h("p", { class: "small muted" }, `Lançada por ${a.criadoPorNome} em ${P.horaBR(a.criadoEm)}` + (a.atualizadoPorNome ? ` · última alteração por ${a.atualizadoPorNome} em ${P.horaBR(a.atualizadoEm)}` : "")) : null,
      h("div", { class: "sticky-actions row" },
        h("button", { class: "primary", onclick: () => salvar(false) }, "Salvar"),
        id ? null : h("button", { onclick: () => salvar(true) }, "Salvar e lançar outra da mesma parte"),
        id && (P.isAdmin() || a.criadoPor === P.me.id) ? h("button", { class: "ghost danger", onclick: async () => {
          if (!confirm("Excluir esta alteração?")) return;
          await P.db.del("alteracoes", id); P.toast("Excluída."); location.hash = "#/";
        } }, "Excluir") : null)].filter(Boolean));
    if (!id) texto.focus();
  }

  /* ---------- lista com filtros ---------- */
  const filtros = { de: P.hoje().slice(0, 4) + "-01-01", ate: P.hoje(), tipo: "", vtr: "", mil: "", txt: "", prov: "" };
  async function lista(main) {
    const F = filtros;
    const de = h("input", { type: "date", value: F.de }), ate = h("input", { type: "date", value: F.ate });
    const fTipo = h("select", {}, h("option", { value: "" }, "Todos"), LC.cfg().tiposAlteracao.map((c) => h("option", { value: c }, c)));
    const fVtr = h("select", {}, h("option", { value: "" }, "Todas"));
    const fMil = h("input", { list: "dl-mil", placeholder: "Nome de guerra", value: F.mil });
    const fTxt = h("input", { type: "search", placeholder: "Palavra no texto", value: F.txt });
    const fProv = h("select", {}, [["", "Todas"], ["sem", "Sem providência"], ["pendente", "Com providência pendente"], ...PROV.map((p) => [p, p])].map(([v, t]) => h("option", { value: v }, t)));
    fTipo.value = F.tipo; fProv.value = F.prov;
    const res = h("div", { class: "lines" });
    let linhas = [];
    main.append(
      h("div", { class: "row spread" }, h("h2", {}, "Alterações"), h("a", { class: "btn primary", href: "#/nova" }, "+ Lançar alteração")),
      h("p", { class: "muted small" }, "Lançamento manual das participações do livro de partes, com providências. Módulo de teste enquanto o Livro de Partes digital não está em uso."),
      h("section", { class: "panel" }, h("div", { class: "gf" },
        h("label", { class: "f" }, "De (data da parte)", de), h("label", { class: "f" }, "Até", ate),
        h("label", { class: "f" }, "Tipo de alteração", fTipo), h("label", { class: "f" }, "Viatura", fVtr),
        h("label", { class: "f" }, "Militar", fMil), h("label", { class: "f" }, "Providência", fProv),
        h("label", { class: "f" }, "Texto", fTxt))),
      res);
    async function carregar() {
      F.de = de.value; F.ate = ate.value;
      res.replaceChildren(h("p", { class: "muted" }, "Carregando…"));
      const as = await P.db.list("alteracoes", [["data", ">=", F.de], ["data", "<=", F.ate]]);
      linhas = as.sort((a, b) => (a.data === b.data ? (a.criadoEm < b.criadoEm ? -1 : 1) : a.data < b.data ? 1 : -1))
        .map((a) => ({ ...a, k: LC.classificar(it0(a)) }));
      const vs = [...new Set([...LC.cfg().viaturas.map(normVtr), ...linhas.flatMap((l) => l.k.vtrs)])].sort();
      fVtr.replaceChildren(h("option", { value: "" }, "Todas"), ...vs.map((v) => h("option", { value: v }, v)));
      fVtr.value = vs.includes(F.vtr) ? F.vtr : "";
      mostrar();
    }
    function filtradas() {
      Object.assign(F, { tipo: fTipo.value, vtr: fVtr.value, mil: fMil.value, txt: fTxt.value, prov: fProv.value });
      const m = semAcento(F.mil.trim()), t = semAcento(F.txt.trim());
      return linhas.filter((l) => {
        const ps = l.providencias || [];
        return (!F.tipo || l.k.cat === F.tipo) && (!F.vtr || l.k.vtrs.includes(F.vtr))
          && (!m || semAcento(l.k.mils.join(" ") + " " + l.texto).includes(m)) && (!t || semAcento(l.texto).includes(t))
          && (!F.prov || (F.prov === "sem" ? !ps.length : F.prov === "pendente" ? ps.some((p) => p.situacao !== "Concluída") : ps.some((p) => p.tipo === F.prov)));
      });
    }
    const provChip = (p) => h("span", { class: "chip " + (p.situacao === "Concluída" ? "ok" : "warn"), title: [p.destino, p.descricao].filter(Boolean).join(" · ") },
      p.tipo + (p.numero ? " " + p.numero : "") + (p.situacao === "Concluída" ? " ✓" : ""));
    function mostrar() {
      const ls = filtradas();
      const cont = (f) => { const m = new Map(); ls.forEach((l) => [].concat(f(l)).forEach((k) => k && m.set(k, (m.get(k) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]); };
      const resumo = (titulo, pares, sel) => h("div", { class: "row", style: "gap:6px" }, h("span", { class: "small muted", style: "min-width:100px" }, titulo),
        pares.slice(0, 12).map(([k, n]) => h("button", { class: "chip", style: "border:0;cursor:pointer", onclick: () => { sel.value = k; mostrar(); } }, `${k} · ${n}`)));
      const pend = ls.filter((l) => (l.providencias || []).some((p) => p.situacao !== "Concluída")).length;
      const tb = h("tbody", {}, ls.map((l) => h("tr", { style: "cursor:pointer", onclick: (ev) => { if (!ev.target.closest("a")) location.hash = "#/editar/" + l.id; } },
        h("td", { style: "white-space:nowrap" }, h("a", { href: "#/editar/" + l.id }, P.dataBR(l.data)), h("div", { class: "small muted mono" }, l.numeroParte ? "nº " + l.numeroParte : "")),
        h("td", {}, h("span", { class: "chip info" }, l.k.cat)),
        h("td", { class: "small", style: "white-space:nowrap" }, l.k.vtrs.join(", ")),
        h("td", { class: "small" }, l.k.mils.join("; ")),
        h("td", { class: "small", style: "white-space:pre-wrap;min-width:240px" }, l.texto),
        h("td", {}, h("div", { class: "row", style: "gap:4px" }, (l.providencias || []).length ? l.providencias.map(provChip) : h("span", { class: "small muted" }, "—"))))));
      res.replaceChildren(h("section", { class: "panel" },
        h("div", { class: "row spread" }, h("h3", {}, `${ls.length} alteração(ões)` + (pend ? ` · ${pend} com providência pendente` : "")),
          h("div", { class: "row" },
            h("button", { onclick: () => { fTipo.value = fVtr.value = fProv.value = ""; fMil.value = fTxt.value = ""; mostrar(); } }, "Limpar filtros"),
            h("button", { onclick: () => exportar(ls) }, "Exportar planilha (CSV)"))),
        resumo("Por tipo", cont((l) => l.k.cat), fTipo),
        resumo("Por viatura", cont((l) => l.k.vtrs), fVtr),
        resumo("Providências", cont((l) => (l.providencias || []).map((p) => p.tipo)), fProv),
        ls.length ? h("div", { class: "scroll" }, h("table", { class: "t" },
          h("thead", {}, h("tr", {}, ["Data", "Tipo", "VTR", "Militares", "Alteração", "Providência"].map((x) => h("th", {}, x)))), tb))
          : h("p", { class: "muted" }, linhas.length ? "Nada encontrado com esses filtros." : "Nenhuma alteração lançada neste período.")));
    }
    function exportar(ls) {
      const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const linhasCsv = [["Data da parte", "Parte nº", "Oficial de Dia", "Tipo", "Viaturas", "Militares", "Alteração", "Providências", "Lançada por"].map(q).join(";")];
      for (const l of ls) linhasCsv.push([P.dataBR(l.data), l.numeroParte, l.ofDia, l.k.cat, l.k.vtrs.join(", "), l.k.mils.join("; "), l.texto,
        (l.providencias || []).map((p) => [p.tipo, p.numero, P.dataBR(p.data), p.destino, p.situacao, p.descricao].filter(Boolean).join(" – ")).join(" | "), l.criadoPorNome].map(q).join(";"));
      P.baixar(new TextEncoder().encode("﻿" + linhasCsv.join("\r\n")), `alteracoes_${F.de}_a_${F.ate}.csv`, "text/csv;charset=utf-8");
    }
    [fTipo, fVtr, fProv].forEach((e) => (e.onchange = mostrar));
    [fMil, fTxt].forEach((e) => (e.oninput = mostrar));
    [de, ate].forEach((e) => (e.onchange = carregar));
    await carregar();
  }
})();
