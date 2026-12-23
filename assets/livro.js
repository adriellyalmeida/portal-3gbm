/* Livro de Partes do 3º GBM.
   Fluxo: B1 designa o serviço do dia (Of de Dia, Adjunto, Auxiliar) → Adjunto redige → Of de Dia revisa e fecha (gera o PDF)
   → Of de Dia assina no gov.br e envia o arquivo assinado → Administração dá ciente nos itens e o visto (gov.br) → PDF final.
   Coleções: servico/{AAAA-MM-DD} (designação e nº da parte), partes/{AAAA-MM-DD} (conteúdo), config/livro, arquivos (PDFs e anexos). */
(function () {
  const { h } = P;
  const L = LivroPDF;
  const STATUS = {
    aberta: ["Em preenchimento", "warn"], revisao: ["Revisão do Of de Dia", "info"], fechada: ["Aguardando assinatura", "info"],
    assinada: ["Aguardando visto", "red"], visada: ["Concluída", "ok"],
  };
  const ETAPAS = [["aberta", "Adjunto redige"], ["revisao", "Of de Dia revisa"], ["fechada", "Assinatura gov.br"], ["assinada", "Visto"], ["visada", "Concluída"]];
  const CFG_PADRAO = LC.CFG_PADRAO;
  let CFG = CFG_PADRAO;
  const PAPEL = { ofDia: "Oficial de Dia", adjunto: "Adjunto", auxiliar: "Auxiliar" };

  /* classificação das alterações: assets/livro-comum.js (compartilhada com o módulo Alterações) */
  const { semAcento, normVtr } = LC;
  const classificar = (it) => LC.classificar(it);
  const chipsClass = (c) => LC.chips(c);
  let USERS = [];

  async function carregarCfg() { CFG = await LC.carregarCfg(); }
  const datalists = (us) => LC.datalists(us);

  window.LivroApp = {
    async inicio(main) {
      await carregarCfg();
      USERS = await P.usuarios();
      LC.setUsers(USERS);
      datalists(USERS);
      const go = () => { window.scrollTo(0, 0); rota(main); };
      window.onhashchange = go; go();
    },
  };
  function rota(root) {
    // cada navegação usa um contêiner novo: telas antigas ainda carregando não escrevem na tela atual
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (P.inativo("livro") && !(hs[0] === "config" && P.isAdmin())) return main.append(h("section", { class: "panel" }, h("h2", {}, "Livro de Partes"),
      h("p", {}, "O Livro de Partes digital está inativo por enquanto. As alterações continuam sendo lançadas na aba Alterações."),
      h("a", { class: "btn", href: P.ROOT }, "Voltar ao início")));
    if (P.isVol()) return telaDesignar(main, hs[0] === "designar" || hs[0] === "mes" ? hs[1] : null); // voluntário: só a escala de serviço
    if (hs[0] === "parte" && /^\d{4}-\d\d-\d\d$/.test(hs[1] || "")) return telaParte(main, hs[1]);
    if (hs[0] === "designar" && P.isB1()) return telaDesignar(main, hs[1]);
    if (hs[0] === "config" && P.isAdmin()) return telaConfig(main);
    if (hs[0] === "dados" && P.isB1()) return telaDados(main);
    return telaLista(main, hs[0] === "mes" ? hs[1] : null);
  }
  const mesAtual = () => P.hoje().slice(0, 7);
  const mesNav = (mes, base) => {
    const [a, m] = mes.split("-").map(Number);
    const prox = (d) => { const x = new Date(a, m - 1 + d, 1); return `${x.getFullYear()}-${P.pad(x.getMonth() + 1)}`; };
    return h("div", { class: "row" }, h("a", { class: "btn", href: base + prox(-1), "aria-label": "Mês anterior" }, "‹"),
      h("b", { style: "min-width:150px;text-align:center;text-transform:capitalize" }, P.MESES[m - 1] + " " + a),
      h("a", { class: "btn", href: base + prox(1), "aria-label": "Próximo mês" }, "›"));
  };
  const diasDoMes = (mes) => { const [a, m] = mes.split("-").map(Number); const n = new Date(a, m, 0).getDate(); return [...Array(n).keys()].map((i) => `${mes}-${P.pad(i + 1)}`); };
  const chip = (st) => h("span", { class: "chip " + (STATUS[st]?.[1] || "") }, STATUS[st]?.[0] || "Não iniciada");

  /* ---------- lista ---------- */
  async function telaLista(main, mes) {
    mes = mes || mesAtual();
    const topo = h("div", { class: "row spread" }, h("h2", {}, "Livro de Partes"),
      h("div", { class: "row" },
        P.isB1() ? h("a", { class: "btn", href: "#/designar/" + mes }, "Designar serviço") : null,
        P.isB1() ? h("a", { class: "btn primary", href: "#/dados" }, "Banco de dados") : null,
        P.isAdmin() ? h("a", { class: "btn", href: "#/config" }, "Configurações") : null));
    main.append(topo);
    const hoje = P.hoje();
    if (P.isB1()) { // comando, B1 e auxiliares: todas as partes (B1 só consulta)
      main.append(mesNav(mes, "#/mes/"));
      const [svs, ps] = await Promise.all([
        P.db.list("servico", [["data", ">=", mes + "-01"], ["data", "<=", mes + "-31"]]),
        P.db.list("partes", [["data", ">=", mes + "-01"], ["data", "<=", mes + "-31"]])]);
      const pm = Object.fromEntries(ps.map((p) => [p.id, p]));
      const pend = ps.filter((p) => p.status === "assinada").length;
      if (pend && P.isAdmin()) main.append(h("div", { class: "note warn" }, `${pend} parte(s) aguardando o seu visto.`));
      const tb = h("tbody");
      for (const sv of svs.sort((a, b) => (a.data < b.data ? 1 : -1))) {
        const p = pm[sv.id];
        tb.append(h("tr", {},
          h("td", {}, h("a", { href: "#/parte/" + sv.id }, h("b", {}, P.dataBR(sv.data))), h("div", { class: "small muted" }, P.diaSemana(sv.data))),
          h("td", { class: "mono" }, sv.numero ? P.pad(sv.numero) : "—"),
          h("td", {}, sv.ofDia?.nome || "—", h("div", { class: "small muted" }, "Adj: " + (sv.adjunto?.nome || "—"))),
          h("td", {}, p ? chip(p.status) : sv.data > hoje ? h("span", { class: "chip" }, "Futura") : chip(null)),
          h("td", {}, h("a", { class: "btn", href: "#/parte/" + sv.id }, p?.status === "assinada" && P.isAdmin() ? "Dar visto" : "Abrir"))));
      }
      main.append(h("section", { class: "panel" }, svs.length
        ? h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["Data", "Nº", "Of de Dia / Adjunto", "Situação", ""].map((t) => h("th", {}, t)))), tb))
        : h("p", { class: "muted" }, "Nenhum serviço designado neste mês. ", P.isB1() ? h("a", { href: "#/designar/" + mes }, "Designar serviço") : null)));
      return;
    }
    // militar: só as partes em que está designado
    const svs = (await P.db.list("servico", [["membros", "array-contains", P.me.id]])).sort((a, b) => (a.data < b.data ? 1 : -1));
    const box = h("section", { class: "panel" }, h("h3", {}, "Minhas partes"));
    main.append(box);
    if (!svs.length) box.append(h("p", { class: "muted" }, "Você ainda não foi designado para nenhum serviço."));
    for (const sv of svs.slice(0, 60)) {
      const papeis = Object.keys(PAPEL).filter((k) => sv[k]?.uid === P.me.id).map((k) => PAPEL[k]).join(", ");
      const st = h("span", {});
      P.db.get("partes", sv.id).then((p) => st.append(p ? chip(p.status) : sv.data > hoje ? h("span", { class: "chip" }, "Futura") : chip(null))).catch(() => {});
      box.append(h("a", { class: "item", href: "#/parte/" + sv.id, style: "color:inherit;text-decoration:none" },
        h("div", { class: "row spread" }, h("b", {}, P.dataBR(sv.data) + " · " + P.diaSemana(sv.data)), st),
        h("span", { class: "small muted" }, papeis + (sv.numero ? " · Parte nº " + P.pad(sv.numero) : ""))));
    }
    // oficial: alterações do livro físico em que foi Of de Dia, com ciente e providências da administração
    const [a1, a2] = await Promise.all([P.db.list("alteracoes", [["ofDiaUid", "==", P.me.id]]).catch(() => []),
      P.db.list("alteracoes", [["envolvidos", "array-contains", P.me.id]]).catch(() => [])]);
    const alts = [...new Map([...a1, ...a2].map((x) => [x.id, x])).values()].sort((a, b) => (a.data < b.data ? 1 : -1));
    if (!alts.length) return;
    main.append(h("section", { class: "panel" }, h("h3", {}, "Livro físico: alterações em que você aparece"),
      h("p", { class: "small muted" }, "Participações em que você foi Oficial de Dia ou é citado, com o ciente e as providências tomadas."),
      h("div", { class: "lines" }, alts.slice(0, 100).map((a) => h("div", { class: "item" },
        h("div", { class: "row spread" }, h("b", {}, P.dataBR(a.data) + (a.numeroParte ? " · Parte nº " + a.numeroParte : "") + (a.letra ? " · item " + a.letra + ")" : "")),
          h("div", { class: "row", style: "gap:4px" }, (a.providencias || []).length ? PV.chips(a.providencias) : h("span", { class: "chip" }, "Sem providência"))),
        h("div", { class: "txt small" }, a.texto),
        (a.providencias || []).map((p) => h("div", { class: "small muted" }, `${p.tipo}${p.numero ? " " + p.numero : ""} · ${P.dataBR(p.data)}` + (PV.resumo(p) ? " · " + PV.resumo(p) : ""))))))));
  }

  /* ---------- designação do serviço (B1) ---------- */
  async function telaDesignar(main, mes) {
    mes = mes || mesAtual();
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Designar serviço"), h("a", { class: "btn", href: "#/mes/" + mes }, "Voltar")),
      mesNav(mes, "#/designar/"),
      h("p", { class: "muted small" }, "Para cada dia, indique o Oficial de Dia, o Adjunto (redige a parte) e o Auxiliar mais antigo (anexa os mapas). Só quem está designado no dia consegue abrir e preencher a parte. O número da parte é dado na ordem em que os dias são salvos pela primeira vez."));
    const us = await P.usuarios();
    const ofs = us.filter(P.ehOficial), pracas = us.filter((u) => !P.ehVoluntario(u));
    const svs = Object.fromEntries((await P.db.list("servico", [["data", ">=", mes + "-01"], ["data", "<=", mes + "-31"]])).map((s) => [s.id, s]));
    const sel = (lista, val) => { const s = h("select", {}, h("option", { value: "" }, "—"), lista.map((u) => h("option", { value: u.id }, P.nomeMil(u)))); s.value = val || ""; return s; };
    const linhas = [];
    const tb = h("tbody");
    for (const d of diasDoMes(mes)) {
      const sv = svs[d] || {};
      const r = { d, sv, of: sel(ofs, sv.ofDia?.uid), adj: sel(pracas, sv.adjunto?.uid), aux: sel(pracas, sv.auxiliar?.uid) };
      linhas.push(r);
      tb.append(h("tr", {}, h("td", {}, h("b", {}, d.slice(8)), h("div", { class: "small muted" }, P.diaSemana(d).slice(0, 3))),
        h("td", { class: "mono" }, sv.numero ? P.pad(sv.numero) : ""), h("td", {}, P.pesquisavel(r.of, "—")), h("td", {}, P.pesquisavel(r.adj, "—")), h("td", {}, P.pesquisavel(r.aux, "—"))));
    }
    const salvar = h("button", { class: "primary", onclick: async () => {
      salvar.disabled = true;
      let n = 0;
      try {
        for (const r of linhas) {
          const v = { of: r.of.value, adj: r.adj.value, aux: r.aux.value };
          const ant = { of: r.sv.ofDia?.uid || "", adj: r.sv.adjunto?.uid || "", aux: r.sv.auxiliar?.uid || "" };
          if (v.of === ant.of && v.adj === ant.adj && v.aux === ant.aux) continue;
          if (!v.of && !v.adj && !v.aux && !r.sv.data) continue;
          const pessoa = (id) => { const u = us.find((x) => x.id === id); return u ? { uid: u.id, nome: P.nomeMil(u) } : null; };
          const doc = { data: r.d, ofDia: pessoa(v.of), adjunto: pessoa(v.adj), auxiliar: pessoa(v.aux), membros: [v.of, v.adj, v.aux].filter(Boolean),
            atualizadoEm: P.agora(), atualizadoPor: P.me.id };
          if (!r.sv.numero && v.of) doc.numero = await P.db.proximoNumero(+r.d.slice(0, 4));
          await P.db.set("servico", r.d, doc, true);
          n++;
        }
        P.toast(n ? `${n} dia(s) salvos.` : "Nada mudou.");
        rota(P.$("#main"));
      } catch (er) { console.error(er); P.toast("Erro ao salvar: " + er.message, true); salvar.disabled = false; }
    } }, "Salvar mês");
    // quem está no Pecúlio mas não tem login não pode ser designado (a parte só abre para quem tem login): avisa quem são
    const aviso = h("div", {});
    P.db.list("peculio").then((pecs) => {
      const ids = new Set(us.map((u) => u.id));
      const sem = pecs.filter((p) => p.guerra && p.posto !== "VOL CIVIL" && !["TRANSFERIDO", "INATIVO"].includes(p.situacao) && !(p.uid && ids.has(p.uid))).sort(P.ordemMil);
      if (sem.length) aviso.replaceChildren(h("details", { class: "note warn" },
        h("summary", {}, `${sem.length} militar(es) do Pecúlio não aparecem nas listas porque não têm login ativo`),
        h("p", { class: "small" }, sem.map((p) => `${p.posto} ${p.guerra}` + (!p.email ? " (sem e-mail)" : p.uid ? " (login desativado)" : "")).join(" · ")),
        h("p", { class: "small" }, P.isB1() ? ["Corrija o e-mail no ", h("a", { href: "../peculio/" }, "Pecúlio"), " e crie o acesso em ", h("a", { href: "../admin/#/usuarios" }, "Administração › Usuários e acessos"), "."]
          : "Peça à B1 para criar o acesso (o e-mail precisa estar correto no Pecúlio).")));
    }).catch(() => {});
    main.append(aviso, h("section", { class: "panel" }, h("div", { class: "scroll" }, h("table", { class: "t" },
      h("thead", {}, h("tr", {}, ["Dia", "Nº", "Oficial de Dia", "Adjunto", "Auxiliar"].map((t) => h("th", {}, t)))), tb))),
      h("div", { class: "sticky-actions" }, salvar));
  }

  /* ---------- configurações (administração) ---------- */
  async function telaConfig(main) {
    const linhas = (a) => a.join("\n");
    const ta = (v, rows) => h("textarea", { rows: rows || 6, value: v });
    const ano = +P.hoje().slice(0, 4);
    const [nM, nC] = await Promise.all(["numMemorando", "numCopia"].map((d) => P.db.get("config", d).catch(() => null)));
    const prox = (n) => (n?.ano === ano ? n.proximo || 1 : 1);
    const f = {
      proxMemo: h("input", { type: "number", min: 1, value: prox(nM) }), proxCopia: h("input", { type: "number", min: 1, value: prox(nC) }),
      cidade: h("input", { value: CFG.cidade }), destinatario: h("input", { value: CFG.destinatario }),
      funcoes: ta(linhas(CFG.funcoes), 10), viaturas: ta(linhas(CFG.viaturas)),
      radios: ta(linhas(CFG.radios.map((r) => `${r.rp} ; ${r.destino}`)), 8), situacoesRadio: ta(linhas(CFG.situacoesRadio), 4),
      armamento: ta(linhas(CFG.armamento.map((a) => `${a.qtd} ; ${a.desc}`))),
      tiposDoc: ta(linhas(CFG.tiposDoc.map((t) => `${t.s} ; ${t.p} ; ${t.f ? "f" : "m"}`)), 8),
      tiposAlteracao: ta(linhas(CFG.tiposAlteracao), 8),
      emNome: h("input", { value: CFG.docEmitente?.nome || "", placeholder: "Nome completo" }),
      emPosto: h("input", { value: CFG.docEmitente?.posto || "", placeholder: "Ex.: 1º TEN QOBM" }),
      emFuncao: h("input", { value: CFG.docEmitente?.funcao || "", placeholder: "Ex.: SUBCOMANDANTE DO 3º GBM" }),
      copiaDestino: h("input", { value: CFG.copiaDestino || "", placeholder: "Ex.: CEL QOBM Fulano - Comandante Operacional do CBMPA" }),
      docRodape: ta(CFG.docRodape || "", 2),
    };
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Configurações do livro"), h("a", { class: "btn", href: "#" }, "Voltar")),
      h("section", { class: "panel" },
        h("p", { class: "small muted" }, "Estas listas preenchem cada parte nova. Uma linha por item. Mudanças valem para as partes criadas depois."),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Cidade (local da assinatura)", f.cidade), h("label", { class: "f" }, "Destinatário (campo \"A:\")", f.destinatario)),
        h("div", { class: "gf", style: "align-items:start" },
          h("label", { class: "f" }, "II – Funções da escala de serviço", f.funcoes),
          h("label", { class: "f" }, "Viaturas", f.viaturas),
          h("label", { class: "f" }, "III – Rádios HT (RP ; destino)", f.radios),
          h("label", { class: "f" }, "Situações sugeridas dos rádios", f.situacoesRadio),
          h("label", { class: "f" }, "VI – Armamento (quantidade ; descrição)", f.armamento),
          h("label", { class: "f" }, "IX – Tipos de documento (singular ; plural ; f ou m)", f.tiposDoc),
          h("label", { class: "f" }, "VII – Tipos de alteração (filtro do banco de dados)", f.tiposAlteracao)),
        h("h3", {}, "Memorandos e cópias autênticas"),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Emitente: nome completo", f.emNome), h("label", { class: "f" }, "Emitente: posto e quadro", f.emPosto),
          h("label", { class: "f" }, "Emitente: função", f.emFuncao), h("label", { class: "f" }, "Cópia autêntica: destinatário padrão (Ao)", f.copiaDestino)),
        h("label", { class: "f" }, "Rodapé da cópia autêntica (endereço, CNPJ; uma linha cada)", f.docRodape),
        h("div", { class: "gf" }, h("label", { class: "f" }, `Próximo nº de memorando (${ano})`, f.proxMemo), h("label", { class: "f" }, `Próxima cópia autêntica (${ano})`, f.proxCopia)),
        h("div", {}, h("button", { class: "primary", onclick: async () => {
          const ls = (t) => t.value.split("\n").map((s) => s.trim()).filter(Boolean);
          const cols = (t) => ls(t).map((l) => l.split(";").map((x) => x.trim()));
          const nova = {
            cidade: f.cidade.value.trim(), destinatario: f.destinatario.value.trim(),
            funcoes: ls(f.funcoes), viaturas: ls(f.viaturas), situacoesRadio: ls(f.situacoesRadio),
            radios: cols(f.radios).map(([rp, destino]) => ({ rp: rp || "", destino: destino || "" })),
            armamento: cols(f.armamento).map(([q, d]) => ({ qtd: +q || 0, desc: d || "" })),
            tiposDoc: cols(f.tiposDoc).map(([s, p, g]) => ({ s, p: p || s, f: /^f/i.test(g || "") })),
            tiposAlteracao: ls(f.tiposAlteracao),
            docEmitente: { nome: f.emNome.value.trim(), posto: f.emPosto.value.trim(), funcao: f.emFuncao.value.trim() },
            copiaDestino: f.copiaDestino.value.trim(), docRodape: f.docRodape.value.trim(),
          };
          await P.db.set("config", "livro", nova);
          if (+f.proxMemo.value !== prox(nM)) await P.db.set("config", "numMemorando", { ano, proximo: +f.proxMemo.value || 1 });
          if (+f.proxCopia.value !== prox(nC)) await P.db.set("config", "numCopia", { ano, proximo: +f.proxCopia.value || 1 });
          CFG = LC.setCfg({ ...CFG_PADRAO, ...nova }); datalists(await P.usuarios());
          P.toast("Configurações salvas.");
        } }, "Salvar"))));
  }

  /* ---------- banco de dados de alterações (administração) ---------- */
  async function telaDados(main) {
    const hoje = P.hoje();
    const de = h("input", { type: "date", value: P.isoAdd(hoje, -30) }), ate = h("input", { type: "date", value: hoje });
    const fTipo = h("select", {}, h("option", { value: "" }, "Todos"), [...CFG.tiposAlteracao, "Ocorrência"].map((c) => h("option", { value: c }, c)));
    const fVtr = h("select", {}, h("option", { value: "" }, "Todas"));
    const fMil = h("input", { list: "dl-mil", placeholder: "Nome de guerra" });
    const fTxt = h("input", { type: "search", placeholder: "Palavra no texto" });
    const res = h("div", { class: "lines" });
    let linhas = [];
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Banco de dados"), h("a", { class: "btn", href: "#" }, "Voltar")),
      h("p", { class: "muted small" }, "Todas as participações (VII) e ocorrências (VIII) das partes do período. A classificação de cada participação pode ser corrigida no próprio item da parte (Editar > Classificação)."),
      h("section", { class: "panel" }, h("div", { class: "gf" },
        h("label", { class: "f" }, "De", de), h("label", { class: "f" }, "Até", ate),
        h("label", { class: "f" }, "Tipo de alteração", fTipo), h("label", { class: "f" }, "Viatura", fVtr),
        h("label", { class: "f" }, "Militar", fMil), h("label", { class: "f" }, "Texto", fTxt))),
      res);
    async function carregar() {
      res.replaceChildren(h("p", { class: "muted" }, "Carregando…"));
      const [ps, svs, alts] = await Promise.all([
        P.db.list("partes", [["data", ">=", de.value], ["data", "<=", ate.value]]),
        P.db.list("servico", [["data", ">=", de.value], ["data", "<=", ate.value]]),
        P.db.list("alteracoes", [["data", ">=", de.value], ["data", "<=", ate.value]]).catch(() => [])]);
      const num = Object.fromEntries(svs.map((s) => [s.id, s.numero]));
      linhas = [];
      for (const p of ps.sort((a, b) => (a.data < b.data ? 1 : -1))) {
        const c = p.conteudo || {}, base = { data: p.data, numero: num[p.id], status: p.status };
        (c.participacoes || []).forEach((it, i) => {
          const k = classificar(it);
          linhas.push({ ...base, tipo: k.cat, vtrs: k.vtrs, mils: k.mils, texto: L.letra(i) + ") " + L.textoParticipacao(it), ciente: !!p.cientes?.[it.id],
            prov: (p.providencias?.[it.id] || []).map(PV.rotulo).join(", ") });
        });
        for (const o of c.ocorrencias || []) if (o.vtr || o.endereco)
          linhas.push({ ...base, tipo: "Ocorrência", vtrs: o.vtr ? [normVtr(o.vtr)] : [], mils: [], texto: (o.endereco || "") + (o.ppe ? " · PPE " + o.ppe : "") });
      }
      // lançamentos manuais do módulo Alterações (livro físico)
      for (const a of alts) {
        const k = classificar({ tipo: a.tipo || "livre", dados: a.tipo ? a.dados || {} : { texto: a.texto }, cat: a.cat, vtrs: a.vtrs, mils: a.mils });
        linhas.push({ data: a.data, numero: a.numeroParte, status: null, manual: a.id, tipo: k.cat, vtrs: k.vtrs, mils: k.mils, texto: a.texto,
          ciente: (a.providencias || []).some((p) => p.tipo === "Ciente"),
          prov: (a.providencias || []).filter((p) => p.tipo !== "Ciente").map(PV.rotulo).join(", ") });
      }
      linhas.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
      const vs = [...new Set([...CFG.viaturas.map(normVtr), ...linhas.flatMap((l) => l.vtrs)])].sort();
      const atual = fVtr.value;
      fVtr.replaceChildren(h("option", { value: "" }, "Todas"), ...vs.map((v) => h("option", { value: v }, v)));
      fVtr.value = vs.includes(atual) ? atual : "";
      mostrar();
    }
    function filtradas() {
      const m = semAcento(fMil.value.trim()), t = semAcento(fTxt.value.trim());
      return linhas.filter((l) => (!fTipo.value || l.tipo === fTipo.value) && (!fVtr.value || l.vtrs.includes(fVtr.value))
        && (!m || semAcento(l.mils.join(" ") + " " + l.texto).includes(m)) && (!t || semAcento(l.texto).includes(t)));
    }
    function mostrar() {
      const ls = filtradas();
      const cont = (f) => { const m = new Map(); ls.forEach((l) => [].concat(f(l)).forEach((k) => k && m.set(k, (m.get(k) || 0) + 1))); return [...m].sort((a, b) => b[1] - a[1]); };
      const resumo = (titulo, pares, sel) => h("div", { class: "row", style: "gap:6px" }, h("span", { class: "small muted", style: "min-width:90px" }, titulo),
        pares.slice(0, 12).map(([k, n]) => h("button", { class: "chip", style: "border:0;cursor:pointer", onclick: () => { sel.value = k; mostrar(); } }, `${k} · ${n}`)));
      const tb = h("tbody", {}, ls.map((l) => h("tr", {},
        h("td", { style: "white-space:nowrap" }, h("a", { href: l.manual ? "../alteracoes/#/editar/" + l.manual : "#/parte/" + l.data }, P.dataBR(l.data)),
          h("div", { class: "small muted mono" }, l.numero ? "nº " + (l.manual ? l.numero : P.pad(l.numero)) : ""), l.manual ? h("div", { class: "small muted" }, "livro físico") : null),
        h("td", {}, h("span", { class: "chip " + (l.tipo === "Ocorrência" ? "" : "info") }, l.tipo)),
        h("td", { class: "small", style: "white-space:nowrap" }, l.vtrs.join(", ")),
        h("td", { class: "small" }, l.mils.join("; ")),
        h("td", { class: "small", style: "white-space:pre-wrap;min-width:260px" }, l.texto, l.ciente ? h("span", { class: "chip ok", style: "margin-left:6px" }, "ciente") : null,
          l.prov ? h("div", {}, h("span", { class: "chip warn" }, "Providência: " + l.prov)) : null))));
      res.replaceChildren(
        h("section", { class: "panel" },
          h("div", { class: "row spread" }, h("h3", {}, `${ls.length} registro(s)`),
            h("div", { class: "row" },
              h("button", { onclick: () => { fTipo.value = ""; fVtr.value = ""; fMil.value = ""; fTxt.value = ""; mostrar(); } }, "Limpar filtros"),
              h("button", { onclick: () => exportar(ls) }, "Exportar planilha (CSV)"))),
          resumo("Por tipo", cont((l) => l.tipo), fTipo),
          resumo("Por viatura", cont((l) => l.vtrs), fVtr),
          ls.length ? h("div", { class: "scroll" }, h("table", { class: "t" },
            h("thead", {}, h("tr", {}, ["Data", "Tipo", "VTR", "Militares", "Alteração"].map((x) => h("th", {}, x)))), tb))
            : h("p", { class: "muted" }, "Nada encontrado com esses filtros.")));
    }
    function exportar(ls) {
      const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const csv = [["Data", "Parte nº", "Origem", "Situação", "Tipo", "Viaturas", "Militares", "Alteração", "Ciente", "Providências"].map(q).join(";"),
        ...ls.map((l) => [P.dataBR(l.data), l.numero || "", l.manual ? "Livro físico (lançamento manual)" : "Livro digital", STATUS[l.status]?.[0] || "", l.tipo, l.vtrs.join(", "), l.mils.join("; "), l.texto, l.ciente ? "sim" : "", l.prov || ""].map(q).join(";"))].join("\r\n");
      P.baixar(new TextEncoder().encode("\ufeff" + csv), `alteracoes_${de.value}_a_${ate.value}.csv`, "text/csv;charset=utf-8");
    }
    [fTipo, fVtr].forEach((e) => (e.onchange = mostrar));
    [fMil, fTxt].forEach((e) => (e.oninput = mostrar));
    [de, ate].forEach((e) => (e.onchange = carregar));
    await carregar();
  }

  /* ---------- parte ---------- */
  function conteudoInicial(sv, ant, prox) {
    const esc = CFG.funcoes.map((funcao) => ({ funcao, nome: "" }));
    if (esc[0]) esc[0].nome = sv.ofDia?.nome || "";
    const adj = esc.find((e) => /adjunto/i.test(e.funcao)); if (adj) adj.nome = sv.adjunto?.nome || "";
    return {
      antecessor: ant?.ofDia?.nome || "", sucessor: prox?.ofDia?.nome || "",
      escala: esc,
      radios: CFG.radios.map((r) => ({ ...r, situacao: "" })),
      refletor: "Sem alteração.", combustivel: "Não foi utilizado.",
      armamento: CFG.armamento.map((a) => ({ ...a })),
      participacoes: [], ocorrencias: [],
    };
  }

  async function telaParte(main, data) {
    const sv = await P.db.get("servico", data);
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Parte de " + P.dataBR(data)), h("a", { class: "btn", href: "#/mes/" + data.slice(0, 7) }, "Voltar")));
    if (!sv || !sv.ofDia) return main.append(h("div", { class: "note warn" }, "Este dia ainda não tem Oficial de Dia designado. A B1 faz isso em \"Designar serviço\"."));
    const eu = P.me.id;
    const R = { ofDia: sv.ofDia?.uid === eu, adjunto: sv.adjunto?.uid === eu, auxiliar: sv.auxiliar?.uid === eu, admin: P.isAdmin(), ver: P.isB1() };
    if (!R.ofDia && !R.adjunto && !R.auxiliar && !R.ver) return main.append(h("div", { class: "note warn" }, "Você não está designado para este serviço."));
    let p = await P.db.get("partes", data);
    if (!p) {
      if (data > P.hoje() && !R.admin) return main.append(h("div", { class: "note" }, "A parte deste dia poderá ser preenchida a partir de " + P.dataBR(data) + "."));
      if (!(R.adjunto || R.ofDia || R.admin)) return main.append(h("div", { class: "note" }, "O Adjunto ainda não começou a parte deste dia."));
      const [ant, prox] = await Promise.all([P.db.get("servico", P.isoAdd(data, -1)), P.db.get("servico", P.isoAdd(data, 1))]);
      p = { data, status: "aberta", versao: 1, conteudo: conteudoInicial(sv, ant, prox), juntada: [], cientes: {}, pdf: {},
        criadoEm: P.agora(), criadoPor: eu, historico: [{ em: P.agora(), por: P.nomeMil(P.me), acao: "Parte iniciada" }] };
      await P.db.set("partes", data, p);
      p.id = data;
    }
    new Editor(main, sv, p, R).render();
  }

  class Editor {
    constructor(main, sv, p, R) { this.main = main; this.sv = sv; this.p = p; this.R = R; this.salvando = null; this.sujo = false; }
    get st() { return this.p.status; }
    get podeTexto() { const { R, st } = this; return (st === "aberta" && (R.adjunto || R.ofDia || R.admin)) || (st === "revisao" && (R.ofDia || R.admin)); }
    get podeJuntada() { return this.podeTexto || (["aberta", "revisao"].includes(this.st) && this.R.auxiliar); }
    get c() { return this.p.conteudo; }

    render() {
      const { main, sv, p, R } = this;
      this.resumos = [];
      while (main.children.length > 1) main.lastChild.remove();
      const papeis = Object.keys(PAPEL).filter((k) => R[k]).map((k) => PAPEL[k]);
      if (R.admin) papeis.push("Administração"); else if (R.ver) papeis.push("Consulta (B1)");
      const idx = ETAPAS.findIndex((e) => e[0] === p.status);
      main.append(
        h("section", { class: "panel hl" },
          h("div", { class: "row spread" }, h("div", {}, h("b", { style: "font:700 22px/1.1 var(--f-display)" }, `PARTE Nº ${P.pad(sv.numero || 0)}/${p.data.slice(0, 4)}`),
            h("div", { class: "muted small" }, P.dataExt(p.data) + " · " + P.diaSemana(p.data))), chip(p.status)),
          h("div", { class: "steps" }, ETAPAS.map(([k, t], i) => h("span", { class: i < idx ? "done" : i === idx ? "on" : "" }, t))),
          h("div", { class: "gf small" },
            h("div", {}, h("span", { class: "muted" }, "Oficial de Dia"), h("br"), h("b", {}, sv.ofDia?.nome || "—")),
            h("div", {}, h("span", { class: "muted" }, "Adjunto"), h("br"), h("b", {}, sv.adjunto?.nome || "—")),
            h("div", {}, h("span", { class: "muted" }, "Auxiliar"), h("br"), h("b", {}, sv.auxiliar?.nome || "—")),
            h("div", {}, h("span", { class: "muted" }, "Você"), h("br"), h("b", {}, papeis.join(", ")))),
          this.avisoEtapa()));
      this.status = h("span", { class: "small muted" });
      const secoes = this.secoes();
      main.append(...secoes, this.acoes());
    }

    avisoEtapa() {
      const { R, st } = this;
      const m = {
        aberta: R.adjunto ? "Preencha a parte durante o serviço. Tudo é salvo automaticamente. Ao terminar, envie para a revisão do Oficial de Dia."
          : R.auxiliar ? "Anexe os mapas e demais documentos na seção IX – Juntada de documentos."
          : "O Adjunto está preenchendo. O Oficial de Dia também pode editar.",
        revisao: R.ofDia ? "Revise e corrija o que precisar. Depois clique em \"Fechar e gerar PDF\"." : "Com o Oficial de Dia para revisão.",
        fechada: R.ofDia ? "Baixe o PDF, assine no gov.br e envie aqui o arquivo assinado." : "Aguardando o Oficial de Dia assinar no gov.br.",
        assinada: R.admin ? "Dê o ciente nas participações, baixe o PDF assinado, assine o visto no gov.br e envie aqui." : "Assinada. Aguardando o visto da administração.",
        visada: "Parte concluída, com assinatura do Oficial de Dia e visto.",
      }[st];
      return h("div", { class: "note" + (st === "assinada" && R.admin ? " warn" : "") }, m);
    }

    /* salva o conteúdo (com conferência de versão para não sobrescrever outra pessoa) */
    agendar() {
      this.atualizar();
      this.sujo = true;
      this.status.textContent = "Alterações não salvas…";
      clearTimeout(this.t);
      this.t = setTimeout(() => this.salvar(), 1200);
    }
    async salvar() {
      if (!this.sujo) return;
      if (this.salvando) return this.salvando.then(() => this.salvar());
      this.sujo = false;
      this.salvando = (async () => {
        try {
          const atual = await P.db.get("partes", this.p.id);
          if (atual.versao !== this.p.versao) {
            const r = await P.dialogo("Parte alterada por outra pessoa", h("p", {}, "Alguém salvou esta parte enquanto você editava. Recarregar mostra a versão mais nova (suas últimas alterações se perdem). Sobrescrever mantém a sua versão."),
              [["Recarregar", "rec"], ["Sobrescrever", "ok", "primary"]]);
            if (r !== "ok") { this.p = atual; return this.render(); }
          }
          const v = (atual.versao || 0) + 1;
          await P.db.update("partes", this.p.id, { conteudo: this.c, versao: v, atualizadoEm: P.agora(), atualizadoPor: P.me.id });
          this.p.versao = v;
          this.status.textContent = "Salvo às " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        } catch (er) { this.sujo = true; this.status.textContent = "Erro ao salvar"; P.toast("Não foi possível salvar: " + er.message, true); }
      })();
      await this.salvando; this.salvando = null;
    }

    campo(obj, k, attrs) {
      const tag = attrs?.tag || "input";
      const el = h(tag, { ...attrs, tag: null, value: obj[k] ?? "", disabled: !this.podeTexto });
      el.addEventListener("input", () => { obj[k] = attrs?.type === "number" ? +el.value : el.value; this.agendar(); attrs?.onchange?.(); });
      return el;
    }
    /* resumo: texto ou função (recalculada a cada alteração) */
    sec(n, titulo, resumo, corpo, aberta) {
      const r = h("span", { class: "r" });
      const f = typeof resumo === "function" ? resumo : () => resumo || "";
      r.textContent = f();
      (this.resumos ||= []).push(() => (r.textContent = f()));
      return h("details", { class: "sec", open: aberta }, h("summary", {}, h("span", { class: "n" }, n), titulo, r), h("div", { class: "body" }, corpo));
    }
    atualizar() { (this.resumos || []).forEach((f) => f()); }
    linhas(arr, cols, novo, grid) {
      const wrap = h("div", { class: "lines" });
      const draw = () => {
        wrap.innerHTML = "";
        arr.forEach((row, i) => wrap.append(h("div", { class: "line", style: "grid-template-columns:" + grid },
          cols.map(([k, at]) => this.campo(row, k, at)),
          this.podeTexto ? h("button", { class: "ghost", title: "Remover linha", "aria-label": "Remover linha", onclick: () => { arr.splice(i, 1); this.agendar(); draw(); } }, "✕") : h("span"))));
        if (this.podeTexto) wrap.append(h("div", {}, h("button", { onclick: () => { arr.push(novo()); this.agendar(); draw(); } }, "+ Linha")));
      };
      draw();
      return wrap;
    }

    secoes() {
      const c = this.c, ed = this.podeTexto;
      const abrir = ed && this.st === "aberta";
      const out = [];
      out.push(this.sec("I", "Recebimento do serviço", "", [
        h("label", { class: "f" }, "Antecessor (Of de Dia que passou o serviço)", this.campo(c, "antecessor", { list: "dl-mil" })),
        h("p", { class: "small muted" }, L.recebimento({ antecessor: "[antecessor]" }))], false));
      out.push(this.sec("II", "Escala de serviço", () => c.escala.filter((e) => e.nome).length + " militares",
        this.linhas(c.escala, [["funcao", { list: "dl-func", placeholder: "Função", "aria-label": "Função" }], ["nome", { list: "dl-mil", placeholder: "Posto, quadro e nome", "aria-label": "Militar" }]],
          () => ({ funcao: "", nome: "" }), "minmax(0,1fr) minmax(0,1.3fr) auto"), abrir));
      out.push(this.sec("III", "Rádios HT", "",
        this.linhas(c.radios, [["rp", { placeholder: "RP", "aria-label": "RP", class: "mono" }], ["destino", { placeholder: "Destino", "aria-label": "Destino" }], ["situacao", { list: "dl-sit", placeholder: "Situação", "aria-label": "Situação" }]],
          () => ({ rp: "", destino: "", situacao: "" }), "90px minmax(0,1fr) minmax(0,1fr) auto"), abrir));
      out.push(this.sec("IV", "Refletor do heliponto", () => c.refletor, this.campo(c, "refletor", { tag: "textarea", rows: 2 })));
      out.push(this.sec("V", "Combustível para equipamentos", () => c.combustivel, this.campo(c, "combustivel", { tag: "textarea", rows: 2 })));
      out.push(this.sec("VI", "Armamento e munição", "",
        this.linhas(c.armamento, [["qtd", { type: "number", min: 0, "aria-label": "Quantidade" }], ["desc", { placeholder: "Descrição", "aria-label": "Descrição" }]],
          () => ({ qtd: 1, desc: "" }), "90px minmax(0,1fr) auto")));
      out.push(this.secParticipacoes());
      out.push(this.sec("VIII", "Registro de ocorrências", () => c.ocorrencias.length + " ocorrência(s)",
        [this.linhas(c.ocorrencias, [["vtr", { list: "dl-vtr", placeholder: "VTR", "aria-label": "Viatura" }], ["endereco", { placeholder: "Endereço / natureza", "aria-label": "Endereço" }], ["ppe", { placeholder: "PPE", "aria-label": "PPE", class: "mono" }]],
          () => ({ vtr: "", endereco: "", ppe: "" }), "100px minmax(0,1fr) 120px auto")], abrir));
      out.push(this.secJuntada());
      out.push(this.sec("X", "Passagem do serviço", "", [
        h("label", { class: "f" }, "Sucessor (Of de Dia que recebe o serviço)", this.campo(c, "sucessor", { list: "dl-mil" })),
        h("p", { class: "small muted" }, L.passagem({ sucessor: "[sucessor]" }))]));
      out.push(h("div", { class: "row" }, this.status));
      return out;
    }

    secParticipacoes() {
      const c = this.c, lista = h("div", { class: "lines" });
      const podeCiente = this.R.admin && ["fechada", "assinada", "visada"].includes(this.st);
      const draw = () => {
        lista.innerHTML = "";
        if (!c.participacoes.length) lista.append(h("p", { class: "muted small" }, "Nenhuma participação. No PDF sai \"Sem alteração\"."));
        c.participacoes.forEach((it, i) => {
          const ci = this.p.cientes?.[it.id], provs = this.p.providencias?.[it.id] || [];
          lista.append(h("div", { class: "item" },
            h("div", { class: "row spread" }, h("b", {}, L.letra(i) + ")"),
              h("div", { class: "row" },
                ci ? h("span", { class: "chip ok", title: "Ciente da administração em " + P.horaBR(ci.em) }, "ciente ✓") : null,
                this.R.admin ? h("button", { onclick: () => this.providencias(it, i, draw) }, "Providências") : null,
                podeCiente ? h("button", { onclick: async () => {
                  const cientes = { ...(this.p.cientes || {}) };
                  if (ci) delete cientes[it.id]; else cientes[it.id] = { em: P.agora(), por: P.me.id };
                  await P.db.update("partes", this.p.id, { cientes }); this.p.cientes = cientes; draw(); this.atualizar();
                } }, ci ? "Desfazer ciente" : "Ciente") : null,
                this.podeTexto ? [
                  h("button", { class: "ghost", "aria-label": "Subir", onclick: () => { if (i) { c.participacoes.splice(i - 1, 0, c.participacoes.splice(i, 1)[0]); this.agendar(); draw(); } } }, "↑"),
                  h("button", { class: "ghost", onclick: () => this.editarParticipacao(it, draw) }, "Editar"),
                  h("button", { class: "ghost danger", onclick: async () => { if (confirm("Remover este item?")) { c.participacoes.splice(i, 1); this.agendar(); draw(); } } }, "Remover")] : null)),
            h("div", { class: "txt" }, L.textoParticipacao(it)), chipsClass(classificar(it)),
            provs.length ? h("div", { class: "lines small", style: "gap:4px" }, provs.map((p) => h("div", { class: "row", style: "gap:6px" },
              PV.chips([p]), h("span", { class: "muted" }, [P.dataBR(p.data), PV.resumo(p)].filter(Boolean).join(" · "))))) : null));
        });
        if (this.podeTexto) lista.append(h("div", { class: "row" },
          [["substituicao", "+ Substituição"], ["abastecimento", "+ Abastecimento"], ["reforco", "+ Reforço da guarda"], ["falta", "+ Falta de expediente"], ["livre", "+ Texto livre"]]
            .map(([t, n]) => h("button", { onclick: () => this.editarParticipacao({ id: P.uid(), tipo: t, dados: t === "substituicao" ? { copia: true } : t === "abastecimento" ? { comb: "diesel comum" } : {} }, draw, true) }, n))));
      };
      draw();
      const resumo = () => {
        const n = c.participacoes.length, ci = c.participacoes.filter((x) => this.p.cientes?.[x.id]).length,
          pv = c.participacoes.reduce((t, x) => t + (this.p.providencias?.[x.id]?.length || 0), 0);
        return [n + " item(ns)", ci ? ci + " com ciente" : "", pv ? pv + " providência(s)" : ""].filter(Boolean).join(" · ");
      };
      return this.sec("VII", "Participação", resumo, [h("p", { class: "small muted" }, "Participo a V.Sª que:"), lista], true);
    }

    /* providências da administração sobre um item (despacho, memorando, cópia autêntica); o Of de Dia vê */
    async providencias(it, i, draw) {
      const todas = { ...(this.p.providencias || {}) }, provs = (todas[it.id] || []).map((p) => ({ ...p }));
      const ctx = () => ({ data: this.p.data, numeroParte: `${P.pad(this.sv.numero || 0)}/${this.p.data.slice(0, 4)}`, ofDia: this.sv.ofDia?.nome || "",
        letra: L.letra(i), texto: L.textoParticipacao(it) });
      const gravar = async () => {
        if (provs.length) todas[it.id] = provs; else delete todas[it.id];
        await P.db.update("partes", this.p.id, { providencias: todas }); this.p.providencias = todas;
      };
      const ed = PV.editor(provs, ctx, { persistir: gravar, tipos: PV.TIPOS.filter((t) => t !== "Ciente") });
      await P.dialogo(`Providências – item ${L.letra(i)})`, h("div", { class: "lines" },
        h("div", { class: "note small", style: "white-space:pre-wrap" }, L.textoParticipacao(it)),
        h("p", { class: "small muted" }, "O ciente é dado no botão \"Ciente\" do item. O Oficial de Dia vê as providências na parte."), ed), [["Salvar", "ok", "primary"]]);
      try { await gravar(); P.toast("Providências salvas."); } catch (er) { P.toast("Erro ao salvar: " + er.message, true); }
      draw(); this.atualizar();
    }

    async editarParticipacao(it, draw, novo) {
      const d = { ...it.dados };
      // classificação: campos não mexidos à mão acompanham o texto
      const auto = { cat: !it.cat, vtrs: !it.vtrs, mils: !it.mils };
      const catSel = h("select", {}, CFG.tiposAlteracao.map((c) => h("option", { value: c }, c)));
      const vtrIn = h("input", { list: "dl-vtr", placeholder: "Ex.: AR 132, ABT 49" });
      const milTa = h("textarea", { rows: 2, placeholder: "Um militar por linha" });
      catSel.onchange = () => (auto.cat = false); vtrIn.oninput = () => (auto.vtrs = false); milTa.oninput = () => (auto.mils = false);
      const setCat = (c) => { if (![...catSel.options].some((o) => o.value === c)) catSel.append(h("option", { value: c }, c)); catSel.value = c; };
      const upd = () => {
        prev.textContent = L.textoParticipacao({ tipo: it.tipo, dados: d });
        const c = classificar({ tipo: it.tipo, dados: d, cat: auto.cat ? null : catSel.value });
        if (auto.cat) setCat(c.cat);
        if (auto.vtrs) vtrIn.value = c.vtrs.join(", ");
        if (auto.mils) milTa.value = c.mils.join("\n");
      };
      const prev = h("div", { class: "note small", style: "white-space:pre-wrap" });
      const campos = LC.camposParticipacao(it.tipo, d, upd);
      { const c0 = classificar(it); setCat(c0.cat); vtrIn.value = c0.vtrs.join(", "); milTa.value = c0.mils.join("\n"); }
      upd();
      const classif = h("details", { class: "note small" }, h("summary", {}, "Classificação para o banco de dados (preenchida sozinha; corrija se precisar)"),
        h("div", { class: "lines", style: "margin-top:10px" },
          h("label", { class: "f" }, "Tipo de alteração", catSel), h("label", { class: "f" }, "Viaturas envolvidas (separe por vírgula)", vtrIn),
          h("label", { class: "f" }, "Militares envolvidos", milTa)));
      const guardar = () => {
        if (auto.cat) delete it.cat; else it.cat = catSel.value;
        if (auto.vtrs) delete it.vtrs; else it.vtrs = vtrIn.value.split(/[,;\n]/).map(normVtr).filter(Boolean);
        if (auto.mils) delete it.mils; else it.mils = milTa.value.split("\n").map((x) => x.trim()).filter(Boolean);
      };
      const titulo = { substituicao: "Substituição", abastecimento: "Abastecimento", reforco: "Reforço da guarda", falta: "Falta de expediente", livre: "Participação" }[it.tipo];
      const r = await P.dialogo(titulo, h("div", { class: "lines" }, campos, h("h3", {}, "Como fica no livro"), prev, classif),
        [["Cancelar"], ...(it.tipo !== "livre" ? [["Editar como texto livre", "livre"]] : []), ["Salvar", "ok", "primary"]]);
      if (!r) return;
      if (r === "livre") { const t = L.textoParticipacao({ tipo: it.tipo, dados: d }); guardar(); if (!it.cat) it.cat = catSel.value; it.tipo = "livre"; it.dados = { texto: t }; if (novo) this.c.participacoes.push(it); this.agendar(); draw(); return this.editarParticipacao(it, draw); }
      it.dados = d; guardar();
      if (novo) this.c.participacoes.push(it);
      this.agendar(); draw();
    }

    secJuntada() {
      const lista = h("div", { class: "lines" }), resumo = h("div", { class: "note small" });
      const draw = () => {
        lista.innerHTML = "";
        const j = this.p.juntada || [];
        const ls = L.linhasJuntada(j, CFG.tiposDoc);
        resumo.innerHTML = ""; resumo.append(ls.length ? h("div", {}, h("b", {}, "No livro: "), ls.join(" ")) : "Nenhum documento anexado.");
        j.forEach((it, i) => lista.append(h("div", { class: "item" },
          h("div", { class: "row spread" }, h("div", {}, h("b", {}, `Anexo ${i + 1} – ${it.tipo}`), it.obs ? h("span", { class: "muted" }, " · " + it.obs) : null,
            h("div", { class: "small muted" }, `${it.arquivos.length} arquivo(s) · enviado por ${it.porNome || ""}`)),
            h("div", { class: "row" },
              h("button", { class: "ghost", onclick: () => this.verAnexo(it) }, "Ver"),
              this.podeJuntada && (this.podeTexto || it.por === P.me.id) ? h("button", { class: "ghost danger", onclick: () => this.removerAnexo(i, draw) }, "Remover") : null)),
          h("div", { class: "thumbs" }, it.arquivos.map((f) => h("div", { class: "th" }, f.thumb ? h("img", { src: f.thumb, alt: "" }) : "PDF"))))));
        if (this.podeJuntada) lista.append(h("div", {}, h("button", { class: "primary", onclick: () => this.anexar(draw) }, "+ Anexar documento")));
      };
      draw();
      return this.sec("IX", "Juntada de documentos", () => (this.p.juntada || []).length + " anexo(s)", [resumo, lista], this.podeJuntada);
    }

    async anexar(draw) {
      const tipo = h("select", {}, CFG.tiposDoc.map((t) => h("option", { value: t.s }, t.s)));
      const obs = h("input", { placeholder: "Opcional (ex.: VTR AR 132)" });
      const arq = h("input", { type: "file", accept: "image/*,application/pdf", multiple: true });
      const r = await P.dialogo("Anexar documento", h("div", { class: "lines" },
        h("label", { class: "f" }, "Tipo de documento", tipo), h("label", { class: "f" }, "Observação", obs),
        h("label", { class: "f" }, "Fotos ou PDF (um documento pode ter várias páginas)", arq),
        h("p", { class: "small muted" }, "No celular, dá para tirar a foto na hora. Fotografe o documento inteiro, de cima, com boa luz.")),
        [["Cancelar"], ["Anexar", "ok", "primary"]]);
      if (r !== "ok") return;
      if (!arq.files.length) return P.toast("Escolha pelo menos um arquivo.", true);
      P.toast("Enviando…");
      try {
        const arquivos = [];
        for (const f of arq.files) {
          if (f.type === "application/pdf") {
            const bytes = await P.lerArquivo(f);
            if (bytes.length > 6e6) throw new Error(`${f.name}: PDF maior que 6 MB.`);
            arquivos.push({ blob: await P.db.putBlob(bytes, { parte: this.p.id, nome: f.name, mime: "application/pdf", tipo: "anexo" }), nome: f.name, mime: "application/pdf" });
          } else {
            const im = await P.comprimirImagem(f);
            const th = await P.comprimirImagem(f, 160, 0.6);
            const thumb = "data:image/jpeg;base64," + btoa(String.fromCharCode(...th.bytes));
            arquivos.push({ blob: await P.db.putBlob(im.bytes, { parte: this.p.id, nome: f.name, mime: "image/jpeg", tipo: "anexo" }), nome: f.name, mime: "image/jpeg", thumb });
          }
        }
        const atual = await P.db.get("partes", this.p.id);
        const juntada = [...(atual.juntada || []), { id: P.uid(), tipo: tipo.value, obs: obs.value.trim(), arquivos, por: P.me.id, porNome: P.nomeMil(P.me), em: P.agora() }];
        await P.db.update("partes", this.p.id, { juntada });
        this.p.juntada = juntada; draw(); this.atualizar(); P.toast("Anexado.");
      } catch (er) { console.error(er); P.toast("Erro ao anexar: " + er.message, true); }
    }
    async removerAnexo(i, draw) {
      if (!confirm("Remover este anexo?")) return;
      const atual = await P.db.get("partes", this.p.id);
      const j = [...(atual.juntada || [])]; const alvo = this.p.juntada[i];
      const k = j.findIndex((x) => x.id === alvo.id); if (k >= 0) j.splice(k, 1);
      await P.db.update("partes", this.p.id, { juntada: j });
      for (const f of alvo.arquivos) await P.db.delBlob(f.blob).catch(() => {});
      this.p.juntada = j; draw(); this.atualizar();
    }
    async verAnexo(it) {
      try {
        for (const f of it.arquivos) {
          const b = await P.db.getBlob(f.blob);
          window.open(URL.createObjectURL(new Blob([b], { type: f.mime })), "_blank");
        }
      } catch (er) { P.toast(er.message, true); }
    }

    /* ---------- ações por etapa ---------- */
    async mudar(status, extra, acao) {
      await this.salvar();
      const hist = [...(this.p.historico || []), { em: P.agora(), por: P.nomeMil(P.me), acao }];
      const v = (this.p.versao || 0) + 1;
      await P.db.update("partes", this.p.id, { status, versao: v, historico: hist, atualizadoEm: P.agora(), atualizadoPor: P.me.id, ...extra });
      Object.assign(this.p, { status, versao: v, historico: hist }, extra);
      this.render(); window.scrollTo(0, 0);
    }
    nomeArq(suf) { return `Parte_${P.pad(this.sv.numero || 0)}-${this.p.data.slice(0, 4)}_${this.p.data}_${suf}.pdf`; }
    async baixar(k, suf) {
      try { P.toast("Preparando o arquivo…"); P.baixar(await P.db.getBlob(this.p.pdf[k].blob), this.nomeArq(suf)); }
      catch (er) { P.toast(er.message, true); }
    }
    async gerarPDF(previa) {
      await this.salvar();
      P.toast(previa ? "Gerando prévia…" : "Gerando o PDF…");
      const anexos = [];
      for (const it of this.p.juntada || []) {
        const arquivos = [];
        for (const f of it.arquivos) arquivos.push({ mime: f.mime, bytes: await P.db.getBlob(f.blob) });
        anexos.push({ tipo: it.tipo, obs: it.obs, arquivos });
      }
      return L.gerar(this.p, this.sv, CFG, anexos, previa ? P.hoje() : P.hoje());
    }
    enviarArquivo(rotulo, aoEscolher) {
      const inp = h("input", { type: "file", accept: "application/pdf", style: "display:none" });
      inp.onchange = async () => { const f = inp.files[0]; if (f) await aoEscolher(await P.lerArquivo(f)); inp.value = ""; };
      return [inp, h("button", { class: "primary", onclick: () => inp.click() }, rotulo)];
    }
    async conferir(baseKey, bytes) {
      const base = await P.db.getBlob(this.p.pdf[baseKey].blob);
      const r = L.conferirAssinatura(base, bytes);
      if (!r.temAssinatura || !r.novaAssinatura) {
        await P.dialogo("Arquivo sem assinatura nova", h("p", {}, "Este PDF não tem uma assinatura digital nova. Assine o arquivo no gov.br (assinador.iti.br) e envie o arquivo que o gov.br devolve."), [["Entendi", "ok", "primary"]]);
        return null;
      }
      if (!r.mesmoDocumento) {
        const ok = await P.dialogo("Conferência do arquivo", h("p", {}, "O arquivo assinado não parece ser exatamente o PDF gerado por esta parte. Confira se você assinou o arquivo certo. Enviar mesmo assim?"), [["Cancelar"], ["Enviar mesmo assim", "ok", "primary"]]);
        if (ok !== "ok") return null;
      }
      return r;
    }

    acoes() {
      const { R, st, p } = this;
      const bar = h("div", { class: "sticky-actions row" });
      const prev = h("button", { onclick: async () => { try { const { bytes } = await this.gerarPDF(true); window.open(URL.createObjectURL(new Blob([bytes], { type: "application/pdf" })), "_blank"); } catch (er) { console.error(er); P.toast("Erro ao gerar: " + er.message, true); } } }, "Prévia do PDF");
      const hist = h("details", { class: "small muted", style: "width:100%" }, h("summary", {}, "Histórico"), (p.historico || []).map((x) => h("div", {}, `${P.horaBR(x.em)} · ${x.por} · ${x.acao}`)));

      if (st === "aberta") {
        if (R.adjunto || R.ofDia || R.admin) bar.append(h("button", { class: "primary", onclick: async () => {
          if (await P.dialogo("Enviar para revisão", h("p", {}, "O Oficial de Dia vai revisar e fechar a parte. Depois disso o Adjunto não edita mais (o Of de Dia pode devolver se precisar)."), [["Cancelar"], ["Enviar", "ok", "primary"]]) === "ok")
            this.mudar("revisao", {}, "Enviada para revisão do Of de Dia");
        } }, "Enviar para revisão do Of de Dia"));
        bar.append(prev);
      }
      if (st === "revisao") {
        if (R.ofDia || R.admin) {
          bar.append(h("button", { class: "primary", onclick: () => this.fechar() }, "Fechar e gerar PDF"),
            h("button", { onclick: () => this.mudar("aberta", {}, "Devolvida ao Adjunto") }, "Devolver ao Adjunto"));
        }
        bar.append(prev);
      }
      if (st === "fechada") {
        if (R.ofDia || R.admin) {
          bar.append(h("button", { onclick: () => this.baixar("original", "para_assinar") }, "1. Baixar PDF para assinar"),
            h("a", { class: "btn", href: "https://assinador.iti.br/", target: "_blank", rel: "noopener" }, "2. Abrir assinador gov.br ↗"),
            ...this.enviarArquivo("3. Enviar PDF assinado", async (bytes) => {
              try {
                const r = await this.conferir("original", bytes); if (!r) return;
                P.toast("Enviando…");
                const blob = await P.db.putBlob(bytes, { parte: p.id, nome: this.nomeArq("assinada"), mime: "application/pdf", tipo: "assinada" });
                const h2 = await P.sha256(bytes);
                await this.mudar("assinada", { "pdf.assinado": { blob, hash: h2, em: P.agora(), conferido: r.mesmoDocumento } }, "Assinada pelo Of de Dia (gov.br)");
                this.p.pdf.assinado = { blob, hash: h2, em: P.agora(), conferido: r.mesmoDocumento };
              } catch (er) { console.error(er); P.toast("Erro: " + er.message, true); }
            }),
            h("button", { class: "ghost", onclick: () => this.reabrir() }, "Reabrir para correção"));
          bar.append(h("details", { class: "note small", style: "width:100%" }, h("summary", {}, "Como assinar no gov.br"),
            h("ol", {}, h("li", {}, "Baixe o PDF (botão 1)."), h("li", {}, "Abra o assinador gov.br (botão 2) e entre com sua conta gov.br (nível prata ou ouro)."),
              h("li", {}, "Escolha o arquivo baixado, posicione a assinatura no espaço acima do seu nome (no fim do texto) e assine."),
              h("li", {}, "Baixe o arquivo assinado que o gov.br gera e envie aqui (botão 3)."))));
        } else bar.append(h("span", { class: "muted" }, "Aguardando a assinatura do Oficial de Dia."));
      }
      if (st === "assinada") {
        if (R.admin) {
          const total = this.c.participacoes.length;
          const sp = h("span", { class: "small" });
          const f = () => (sp.textContent = `Ciente em ${this.c.participacoes.filter((x) => this.p.cientes?.[x.id]).length} de ${total} participações.`);
          f(); this.resumos.push(f);
          bar.append(sp,
            h("button", { onclick: () => this.baixar("assinado", "assinada") }, "1. Baixar PDF assinado"),
            h("a", { class: "btn", href: "https://assinador.iti.br/", target: "_blank", rel: "noopener" }, "2. Assinar visto no gov.br ↗"),
            ...this.enviarArquivo("3. Enviar PDF com visto", async (bytes) => {
              try {
                const r = await this.conferir("assinado", bytes); if (!r) return;
                P.toast("Enviando…");
                const blob = await P.db.putBlob(bytes, { parte: p.id, nome: this.nomeArq("final"), mime: "application/pdf", tipo: "final" });
                const h2 = await P.sha256(bytes);
                await this.mudar("visada", { "pdf.final": { blob, hash: h2, em: P.agora(), conferido: r.mesmoDocumento } }, "Visto da administração (gov.br)");
                this.p.pdf.final = { blob, hash: h2, em: P.agora(), conferido: r.mesmoDocumento };
                await this.limpar(["original", "assinado"], true);
                this.render();
              } catch (er) { console.error(er); P.toast("Erro: " + er.message, true); }
            }),
            h("button", { class: "ghost", onclick: () => this.reabrir() }, "Devolver ao Of de Dia"));
          bar.append(h("p", { class: "small muted", style: "width:100%" }, "No gov.br, posicione o seu visto no quadro VISTO do cabeçalho da primeira página."));
        } else if (R.ofDia) bar.append(h("button", { onclick: () => this.baixar("assinado", "assinada") }, "Baixar PDF assinado"));
      }
      if (st === "visada") {
        if (p.pdf?.final?.apagado) bar.append(h("span", { class: "muted" }, "O PDF final foi baixado e retirado do site para liberar espaço" + (p.pdf.final.apagadoEm ? " em " + P.horaBR(p.pdf.final.apagadoEm) : "") + "."));
        else {
          if (R.admin || R.ofDia) bar.append(h("button", { class: "primary", onclick: () => this.baixar("final", "final") }, "Baixar PDF final"));
          if (R.admin) bar.append(h("button", { class: "ghost", onclick: async () => {
            if (await P.dialogo("Retirar o PDF do site", h("p", {}, "Faça isso só depois de baixar e arquivar o PDF final. O texto da parte continua no site, mas o arquivo assinado e os anexos são apagados para liberar espaço."), [["Cancelar"], ["Apagar arquivos", "ok", "primary"]]) !== "ok") return;
            await this.limpar(["final"], false);
            await P.db.update("partes", p.id, { "pdf.final.apagado": true, "pdf.final.apagadoEm": P.agora() });
            p.pdf.final.apagado = true; p.pdf.final.apagadoEm = P.agora(); this.render();
          } }, "Já arquivei: liberar espaço"));
        }
      }
      return h("div", {}, bar, hist);
    }

    async fechar() {
      const c = this.c, falta = [];
      if (!c.antecessor) falta.push("antecessor (I)");
      if (!c.sucessor) falta.push("sucessor (X)");
      if (!c.escala.some((e) => e.nome)) falta.push("escala de serviço (II)");
      const ok = await P.dialogo("Fechar a parte", h("div", { class: "lines" },
        falta.length ? h("div", { class: "note warn" }, "Ainda sem preencher: " + falta.join(", ") + ".") : null,
        h("p", {}, "O PDF será gerado com a data de hoje (" + P.dataBR(P.hoje()) + ") e a parte fica travada. Depois você baixa o PDF, assina no gov.br e envia aqui o arquivo assinado.")),
        [["Cancelar"], ["Fechar e gerar PDF", "ok", "primary"]]);
      if (ok !== "ok") return;
      try {
        const { bytes, paginas } = await this.gerarPDF(false);
        const blob = await P.db.putBlob(bytes, { parte: this.p.id, nome: this.nomeArq("para_assinar"), mime: "application/pdf", tipo: "original" });
        const hash = await P.sha256(bytes);
        const pdf = { original: { blob, hash, em: P.agora(), paginas } };
        await this.mudar("fechada", { pdf, fechadaEm: P.agora() }, `Fechada pelo Of de Dia · PDF com ${paginas} página(s)`);
        this.baixar("original", "para_assinar");
      } catch (er) { console.error(er); P.toast("Erro ao gerar o PDF: " + er.message, true); }
    }
    async reabrir() {
      const ok = await P.dialogo("Reabrir a parte", h("p", {}, "Os PDFs gerados e assinados desta parte serão descartados e ela volta para a revisão do Oficial de Dia. Depois será preciso fechar e assinar de novo."), [["Cancelar"], ["Reabrir", "ok", "primary"]]);
      if (ok !== "ok") return;
      await this.limpar(["original", "assinado"], false);
      await this.mudar("revisao", { pdf: {}, cientes: this.p.cientes || {} }, "Reaberta para correção");
    }
    /* apaga PDFs intermediários; com anexos=true apaga também as fotos da juntada (já estão dentro do PDF final) */
    async limpar(chaves, anexos) {
      for (const k of chaves) if (this.p.pdf?.[k]?.blob) await P.db.delBlob(this.p.pdf[k].blob).catch(() => {});
      if (anexos) for (const it of this.p.juntada || []) for (const f of it.arquivos) await P.db.delBlob(f.blob).catch(() => {});
      if (anexos) { await P.db.update("partes", this.p.id, { anexosApagados: true }).catch(() => {}); this.p.anexosApagados = true; }
      if (chaves.includes("final") && this.p.pdf?.final?.blob) {
        for (const it of this.p.juntada || []) for (const f of it.arquivos) await P.db.delBlob(f.blob).catch(() => {});
      }
    }
  }
})();
