/* Módulo Alterações (teste, enquanto o Livro de Partes digital não entra em uso):
   o auxiliar administrativo transcreve as participações (seção VII) do livro físico,
   cada uma com classificação (tipo, viaturas, militares) e providências (ciente, despacho, memorando, cópia autêntica).
   Coleção: alteracoes/{id}. Acesso: administração e quem tem o perfil auxAdm. */
(function () {
  const { h } = P;
  const PROV = PV.TIPOS;
  const { semAcento, normVtr } = LC;
  const it0 = (a) => (a.tipo ? { tipo: a.tipo, dados: a.dados || {}, cat: a.cat, vtrs: a.vtrs, mils: a.mils } : { tipo: "livre", dados: { texto: a.texto || "" }, cat: a.cat, vtrs: a.vtrs, mils: a.mils });

  window.AltApp = {
    async inicio(main) {
      if (!P.podeCadastrar()) return main.append(h("div", { class: "note warn" }, "Este módulo é do Comando, da B1 e auxiliares e dos voluntários."));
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
    if (hs[0] === "oficiais") return telaOficiais(main);
    return lista(main);
  }

  /* ---------- formulário ---------- */
  let ultimo = {}; // data, nº e Of de Dia do último lançamento, para lançar vários itens da mesma parte
  async function form(main, id) {
    const a = id ? await P.db.get("alteracoes", id)
      : { data: ultimo.data || P.hoje(), numeroParte: ultimo.numeroParte || "", ofDia: ultimo.ofDia || "", letra: "", tipo: "livre", dados: {}, providencias: [] };
    if (!a) return main.append(h("div", { class: "note warn" }, "Alteração não encontrada."), h("a", { class: "btn", href: "#" }, "Voltar"));
    // depois do despacho da administração, o aux. administrativo só consulta
    const travada = !P.isAdmin() && !!a.despachado;
    const data = h("input", { type: "date", value: a.data, required: true });
    const num = h("input", { inputmode: "numeric", value: a.numeroParte || "", placeholder: "Ex.: 319" });
    // Oficial de Dia: lista própria (os oficiais são de fora do efetivo)
    const ofs = await oficiais();
    const of = h("select", {});
    const opcoesOf = (sel) => {
      const nomes = [...ofs]; if (sel && !nomes.includes(sel)) nomes.unshift(sel);
      of.replaceChildren(h("option", { value: "" }, "— escolha —"), ...nomes.map((n) => h("option", { value: n, selected: n === sel }, n)),
        travada ? null : h("option", { value: "+" }, "+ Acrescentar à lista…"));
      of.value = sel || "";
    };
    opcoesOf(a.ofDia || "");
    let ofAnt = of.value;
    of.onchange = async () => {
      if (of.value !== "+") return (ofAnt = of.value);
      const n = (prompt("Posto, quadro e nome do Oficial de Dia (ex.: 1º TEN QOBM Fulano):") || "").replace(/\s+/g, " ").trim();
      if (!n) return (of.value = ofAnt);
      try { if (!ofs.includes(n)) await acrescentarOficial(n); } catch (e) { P.toast("Erro ao salvar a lista: " + e.message, true); }
      opcoesOf(n); ofAnt = n;
    };
    // letra do item: a próxima da mesma parte (data), em ordem crescente; pode ser trocada à mão
    const letra = h("input", { value: a.letra || "", maxlength: 3, placeholder: "a", style: "max-width:90px" });
    let letraManual = !!id;
    letra.oninput = () => (letraManual = !!letra.value.trim());
    const sugerirLetra = async () => {
      if (letraManual || !data.value) return;
      const doDia = await P.db.list("alteracoes", [["data", "==", data.value]]).catch(() => []);
      const usadas = doDia.map((x) => String(x.letra || "").trim().toLowerCase()).filter((l) => /^[a-z]$/.test(l));
      if (!letraManual) letra.value = usadas.length ? proxLetra(usadas.sort().pop()) : "a";
    };
    data.addEventListener("change", sugerirLetra);
    sugerirLetra();
    // modelo (igual ao livro digital); lançamentos antigos só têm texto → texto livre
    let tipo = a.tipo || "livre", d = a.dados ? { ...a.dados } : { texto: a.texto || "" };
    const atual = () => ({ tipo, dados: d });
    const prev = h("div", { class: "note small", style: "white-space:pre-wrap" });
    const cl = LC.blocoClassif(it0(a), atual);
    const caixa = h("div", { class: "lines" });
    const upd = () => { prev.textContent = LivroPDF.textoParticipacao(atual()) || "—"; cl.upd(); };
    const botoes = h("div", { class: "row" });
    const desenhar = () => {
      botoes.replaceChildren(...LC.MODELOS.map(([t, n]) => h("button", { type: "button", class: t === tipo ? "primary" : "", onclick: () => {
        if (t === tipo) return;
        const txt = LivroPDF.textoParticipacao(atual());
        tipo = t; d = t === "livre" ? { texto: txt } : LC.dadosIniciais(t); desenhar();
      } }, n)));
      caixa.replaceChildren(...LC.camposParticipacao(tipo, d, upd));
      upd();
      caixa.querySelector("input,textarea")?.focus();
    };
    const provs = (a.providencias || []).map((p) => ({ ...p }));
    const montar = () => {
      const o = { data: data.value, numeroParte: num.value.trim(), ofDia: of.value.trim(), letra: letra.value.trim(), tipo, dados: { ...d },
        texto: LivroPDF.textoParticipacao(atual()).trim(), cat: a.cat, vtrs: a.vtrs, mils: a.mils,
        providencias: provs, atualizadoEm: P.agora(), atualizadoPor: P.me.id, atualizadoPorNome: P.nomeMil(P.me) };
      const u = LC.acharUsuario(o.ofDia); o.ofDiaUid = u ? u.id : "";
      // militares citados (e o Of de Dia) veem a alteração em "Minhas partes"
      const mils = o.mils || LC.classificar(it0(o)).mils;
      o.envolvidos = [...new Set([o.ofDiaUid, ...mils.map((m) => LC.acharUsuario(m)?.id)].filter(Boolean))];
      o.despachado = provs.some((p) => p.porAdmin);
      if (o.despachado && !a.despachoEm) Object.assign(o, { despachoEm: P.agora(), despachoPor: P.me.id, despachoPorNome: P.nomeMil(P.me) });
      if (!o.despachado) Object.assign(o, { despachoEm: P.DEL, despachoPor: P.DEL, despachoPorNome: P.DEL });
      cl.guardar(o);
      return o;
    };
    const gravar = async () => {
      const o = montar();
      if (!o.data) throw new Error("Informe a data da parte.");
      if (!o.texto) throw new Error("Preencha a alteração.");
      for (const k of ["cat", "vtrs", "mils"]) if (o[k] === undefined) o[k] = P.DEL;
      if (id) { await P.db.update("alteracoes", id, o); for (const k of Object.keys(o)) if (o[k] === P.DEL) delete a[k]; else a[k] = o[k]; }
      else {
        for (const k of Object.keys(o)) if (o[k] === P.DEL) delete o[k];
        const r = await P.db.add("alteracoes", { ...o, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
        id = r?.id || r; Object.assign(a, { criadoPor: P.me.id });
        history.replaceState(null, "", "#/editar/" + id);
      }
      ultimo = { data: o.data, numeroParte: o.numeroParte, ofDia: o.ofDia };
      return o;
    };
    const ctx = () => { const o = montar(); return { data: o.data, numeroParte: o.numeroParte, ofDia: o.ofDia, letra: o.letra, texto: o.texto }; };
    const boxProv = PV.editor(provs, ctx, { persistir: gravar, leitura: travada,
      tipos: P.isAdmin() ? PV.TIPOS : PV.TIPOS.filter((t) => t !== "Despacho" && t !== "Ciente") }); // ciente e despacho são do Comando
    const salvar = async (outra) => {
      try {
        await gravar();
        P.toast("Alteração salva.");
        if (outra) location.hash = "#/nova"; else location.hash = "#/";
      } catch (er) { console.error(er); P.toast(er.message.startsWith("Informe") || er.message.startsWith("Preencha") ? er.message : "Erro ao salvar: " + er.message, true); }
    };
    const aviso = travada ? h("div", { class: "note" }, h("b", {}, "Despachada pela administração"), a.despachoPorNome ? ` (${a.despachoPorNome}, ${P.horaBR(a.despachoEm)})` : "",
        ". Só consulta: daqui em diante, só a administração muda este lançamento.")
      : !P.isAdmin() && id ? h("p", { class: "small muted" }, "Você pode corrigir este lançamento até o despacho da administração.") : null;
    const corpo = h("fieldset", { style: "border:0;padding:0;margin:0;min-width:0;display:flex;flex-direction:column;gap:18px", disabled: travada },
      h("section", { class: "panel" }, h("h3", {}, "Parte"),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Data da parte", data), h("label", { class: "f" }, "Nº da parte", num),
          h("label", { class: "f" }, h("span", {}, "Oficial de Dia ", h("a", { href: "#/oficiais", class: "small" }, "(lista)")), of),
          h("label", { class: "f" }, "Letra do item", letra)),
        h("p", { class: "small muted" }, "A letra segue sozinha a ordem dos itens já lançados na mesma parte (mesma data); troque se precisar.")),
      h("section", { class: "panel" }, h("h3", {}, "VII – Participação"),
        h("p", { class: "small muted" }, "Escolha o modelo (igual ao do livro) e preencha os campos; o texto padrão é montado sozinho. Para outros casos, use \"Texto livre\" e copie o item do livro. \"Participo a V.Sª que:\" não precisa ser copiado."),
        botoes, caixa,
        h("h3", {}, "Como fica no livro"), prev,
        h("div", { class: "note small" }, h("b", {}, "Classificação para os filtros "), h("span", { class: "muted" }, "(preenchida sozinha a partir do texto; corrija se precisar)"),
          h("div", { class: "gf", style: "margin-top:10px;align-items:start" }, cl.campos))));
    main.append(...[
      h("div", { class: "row spread" }, h("h2", {}, !id ? "Lançar alteração" : travada ? "Alteração" : "Editar alteração"), h("a", { class: "btn", href: "#" }, "Voltar")),
      aviso, corpo,
      h("section", { class: "panel" }, h("h3", {}, "Providências"),
        h("p", { class: "small muted" }, (P.isAdmin() ? "Ciente, despacho, memorando ou cópia autêntica. " : "Memorando ou cópia autêntica (ciente e despacho são do Comando). ") + "O memorando e a cópia autêntica saem prontos em PDF com os dados desta alteração e a numeração do ano."),
        boxProv),
      a.criadoPorNome ? h("p", { class: "small muted" }, `Lançada por ${a.criadoPorNome} em ${P.horaBR(a.criadoEm)}` + (a.atualizadoPorNome ? ` · última alteração por ${a.atualizadoPorNome} em ${P.horaBR(a.atualizadoEm)}` : "")) : null,
      travada ? null : h("div", { class: "sticky-actions row" },
        h("button", { class: "primary", onclick: () => salvar(false) }, "Salvar"),
        h("button", { onclick: () => salvar(true) }, "Salvar e lançar outra da mesma parte"),
        id && P.isAdmin() ? h("button", { class: "ghost danger", onclick: async () => {
          if (!confirm("Excluir esta alteração?")) return;
          await P.db.del("alteracoes", id); P.toast("Excluída."); location.hash = "#/";
        } }, "Excluir") : null)].filter(Boolean));
    desenhar();
    if (travada) document.activeElement?.blur();
  }
  const proxLetra = (l) => (/^[a-y]$/i.test(l) ? String.fromCharCode(l.charCodeAt(0) + 1) : "");

  /* ---------- lista de Oficiais de Dia (config/oficiaisDia) ---------- */
  let OFS = null;
  const ordenar = (l) => [...new Set(l.map((n) => n.replace(/\s+/g, " ").trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, "pt-BR"));
  async function oficiais() {
    if (!OFS) OFS = ((await P.db.get("config", "oficiaisDia").catch(() => null))?.lista || []).slice();
    return OFS;
  }
  async function acrescentarOficial(n) {
    const atual = ((await P.db.get("config", "oficiaisDia").catch(() => null))?.lista) || [];
    const lista = ordenar([...atual, n]);
    await P.db.set("config", "oficiaisDia", { lista });
    OFS = lista;
  }
  async function telaOficiais(main) {
    const ofs = await oficiais();
    const ta = h("textarea", { rows: Math.max(8, ofs.length + 3), value: ofs.join("\n"), placeholder: "1º TEN QOBM Fulano\nCAP QOBM Beltrano" });
    ta.value = ofs.join("\n");
    main.append(
      h("div", { class: "row spread" }, h("h2", {}, "Oficiais de Dia"), h("a", { class: "btn", href: "#/nova" }, "Voltar")),
      h("section", { class: "panel" },
        h("p", { class: "small muted" }, "Lista usada no campo \"Oficial de Dia\" das alterações (os oficiais são de fora do efetivo). Um por linha: posto, quadro e nome. "
          + (P.isAdmin() ? "" : "Você pode acrescentar e corrigir a grafia acrescentando a nova; só o Comando remove nomes.")),
        h("label", { class: "f" }, "Oficiais", ta),
        h("div", { class: "row" }, h("button", { class: "primary", onclick: async () => {
          try {
            const atual = ((await P.db.get("config", "oficiaisDia").catch(() => null))?.lista) || [];
            const lista = ordenar(ta.value.split("\n"));
            if (!P.isAdmin() && atual.some((n) => !lista.includes(n))) throw new Error("Só o Comando remove nomes da lista. Restaure os nomes apagados.");
            await P.db.set("config", "oficiaisDia", { lista }); OFS = lista;
            P.toast("Lista salva."); history.back();
          } catch (e) { P.toast(e.message, true); }
        } }, "Salvar lista"))));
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
    const fProv = h("select", {}, [["", "Todas"], ["aguardando", "Aguardando despacho"], ["despachada", "Despachadas"], ["sem", "Sem providência"], ["pendente", "Com providência pendente"], ...PROV.map((p) => [p, p])].map(([v, t]) => h("option", { value: v }, t)));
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
      // lançamentos antigos: grava quem aparece, para o militar citado ver em "Minhas partes"
      for (const l of linhas) if (!l.envolvidos && (P.isAdmin() || !l.despachado)) {
        const u = LC.acharUsuario(l.ofDia), env = [...new Set([u?.id, ...l.k.mils.map((m) => LC.acharUsuario(m)?.id)].filter(Boolean))];
        P.db.update("alteracoes", l.id, { envolvidos: env, ofDiaUid: u ? u.id : "" }).catch(() => {});
      }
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
          && (!F.prov || (F.prov === "aguardando" ? !l.despachado : F.prov === "despachada" ? !!l.despachado : F.prov === "sem" ? !ps.length : F.prov === "pendente" ? ps.some((p) => p.tipo !== "Ciente" && p.situacao !== "Concluída") : ps.some((p) => p.tipo === F.prov)));
      });
    }
    function mostrar() {
      const ls = filtradas();
      const cont = (f) => { const m = new Map(); ls.forEach((l) => [].concat(f(l)).forEach((k) => k && m.set(k, (m.get(k) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]); };
      const resumo = (titulo, pares, sel) => h("div", { class: "row", style: "gap:6px" }, h("span", { class: "small muted", style: "min-width:100px" }, titulo),
        pares.slice(0, 12).map(([k, n]) => h("button", { class: "chip", style: "border:0;cursor:pointer", onclick: () => { sel.value = k; mostrar(); } }, `${k} · ${n}`)));
      const aguard = ls.filter((l) => !l.despachado).length;
      const pend = ls.filter((l) => (l.providencias || []).some((p) => p.tipo !== "Ciente" && p.situacao !== "Concluída")).length;
      const tb = h("tbody", {}, ls.map((l) => h("tr", { style: "cursor:pointer", onclick: (ev) => { if (!ev.target.closest("a")) location.hash = "#/editar/" + l.id; } },
        h("td", { style: "white-space:nowrap" }, h("a", { href: "#/editar/" + l.id }, P.dataBR(l.data)), h("div", { class: "small muted mono" }, l.numeroParte ? "nº " + l.numeroParte : "")),
        h("td", {}, h("span", { class: "chip info" }, l.k.cat)),
        h("td", { class: "small", style: "white-space:nowrap" }, l.k.vtrs.join(", ")),
        h("td", { class: "small" }, l.k.mils.join("; ")),
        h("td", { class: "small", style: "white-space:pre-wrap;min-width:240px" }, l.texto),
        h("td", {}, h("div", { class: "row", style: "gap:4px" }, l.despachado ? null : h("span", { class: "chip warn" }, "Aguardando despacho"),
          (l.providencias || []).length ? PV.chips(l.providencias) : null)))));
      res.replaceChildren(h("section", { class: "panel" },
        h("div", { class: "row spread" }, h("h3", {}, `${ls.length} alteração(ões)` + (aguard ? ` · ${aguard} aguardando despacho` : "") + (pend ? ` · ${pend} com providência pendente` : "")),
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
        (l.providencias || []).map((p) => [p.tipo, p.numero, P.dataBR(p.data), p.por, p.destino, p.tipo === "Ciente" ? "" : p.situacao, p.descricao].filter(Boolean).join(" – ")).join(" | "), l.criadoPorNome].map(q).join(";"));
      P.baixar(new TextEncoder().encode("﻿" + linhasCsv.join("\r\n")), `alteracoes_${F.de}_a_${F.ate}.csv`, "text/csv;charset=utf-8");
    }
    [fTipo, fVtr, fProv].forEach((e) => (e.onchange = mostrar));
    [fMil, fTxt].forEach((e) => (e.oninput = mostrar));
    [de, ate].forEach((e) => (e.onchange = carregar));
    await carregar();
  }
})();
