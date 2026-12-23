/* Módulo Escala (escala de serviço ordinário).
   escala/{AAAA-MM-DD}: itens [{f: função, nome, uid?, ext?}], membros [uids], publicada, membrosPub (= membros quando publicada).
   config/escala: funcoes (linhas da grade), apelidos {texto normalizado: uid | "EXT"} (como cada nome da planilha foi resolvido).
   externos/{id} (Pecúlio › Militares externos, com unidade DGCEP | CFAE): militares de fora do 3º GBM (aparecem em rosa-claro; na planilha vêm em verde).
   config/externosEscala: lista antiga de nomes, válida até o Comando trazê-la para o cadastro de externos.
   Quem cadastra (B1, voluntário, Comando) importa a planilha ou digita na grade; B1 e Comando publicam:
   a escala fica visível ao efetivo, o CMD DE SOS vira o Oficial de Dia e o ADJ/FISCAL o Adjunto no Livro de Partes,
   e (opcional) sai um comunicado. O militar vê a escala publicada e os seus próximos serviços. */
(function () {
  const { h } = P;
  const E = (window.EscApp = {});
  const FUNCOES_PADRAO = ["CMD DE SOS", "ADJ / FISCAL", "CHEFE INCÊNDIO", "CHEFE SALVAMENTO", "COND ABT-49", "COND AT-15", "COND ABS", "COND UR", "AUX AT-15",
    "COMP ABT 1", "COMP ABT 2", "COMP ABT 3", "COMP ABS 1", "COMP ABS 2", "SOCOR UR 1", "SOCOR UR 2"];
  const VERDE = "#fbe4e1", VERDE_TXT = "#8a1c14"; // militares de fora: tom suave do tema (antes era verde)
  const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[º°ª]/g, "O").replace(/[^A-Z0-9]+/g, " ").trim();
  const ehCmd = (f) => /^CMD/.test(norm(f));
  const ehAdj = (f) => /^ADJ/.test(norm(f));
  let US = [], CFG = { funcoes: FUNCOES_PADRAO, apelidos: {} }, EXT = [], XS = [], OFS = [];

  E.inicio = async function (main) {
    const todos = await P.usuarios();
    US = todos.filter((u) => u.ativo !== false && P.perfilDe(u) !== "voluntario" && u.posto !== "VOL CIVIL");
    // quem cadastra vê também o efetivo do Pecúlio que ainda não tem login (id "pec:..."; gravado como `pec`, sem uid)
    if (P.podeCadastrar()) {
      const ids = new Set(todos.map((u) => u.id));
      for (const p of await P.db.list("peculio").catch(() => [])) {
        if (!p.guerra || p.posto === "VOL CIVIL" || ["TRANSFERIDO", "INATIVO"].includes(p.situacao)) continue;
        const u = p.uid && ids.has(p.uid) ? US.find((x) => x.id === p.uid) : null;
        if (u) { u.pecId = p.id; continue; }
        if (p.uid && ids.has(p.uid)) continue; // login desativado ou de voluntário
        US.push({ id: "pec:" + p.id, posto: p.posto, quadro: p.quadro, guerra: p.guerra, semLogin: true });
      }
      US.sort(P.ordemMil);
    }
    await carregarCfg();
    const go = () => { window.scrollTo(0, 0); rota(main); };
    window.onhashchange = go; go();
  };
  async function carregarCfg() {
    const [c, x, o] = await Promise.all([P.db.get("config", "escala").catch(() => null), P.db.get("config", "externosEscala").catch(() => null),
      P.db.get("config", "oficiaisDia").catch(() => null)]);
    OFS = (o?.lista || []).slice(); // a mesma lista de Oficiais de Dia das Alterações
    CFG = { funcoes: FUNCOES_PADRAO, apelidos: {}, ...(c || {}) };
    // externos: cadastro do Pecúlio (quem cadastra lê) + nomes da lista antiga ainda não trazidos
    XS = P.podeCadastrar() ? (await P.db.list("externos").catch(() => [])).map((d) => ({ ...d, nome: nomeEsc(d),
      alias: [nomeEsc(d), [d.posto, d.quadro, d.guerra].filter(Boolean).join(" "), [ABREV[d.posto] || d.posto, d.quadro, d.guerra].filter(Boolean).join(" ")] })) : [];
    EXT = [...XS.map((d) => d.nome), ...(x?.lista || []).filter((n) => !XS.some((d) => d.alias.some((a) => norm(a) === norm(n))))];
  }
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (hs[0] === "editar" && P.podeCadastrar()) return editor(main, diasDe(hs[1] || inicioSemana(P.hoje()), +hs[2] || 7));
    if (hs[0] === "importar" && P.podeCadastrar()) return importar(main);
    if (hs[0] === "externos" && P.podeCadastrar()) return telaExternos(main);
    if (hs[0] === "afastamentos" && P.podeCadastrar()) return telaAfastamentos(main);
    if (hs[0] === "versoes" && P.podeCadastrar()) return telaVersoes(main, hs[1] || P.hoje(), hs[2]);
    return ver(main, hs[0] === "semana" && hs[1] ? hs[1] : inicioSemana(P.hoje()));
  }

  /* ---------- datas ---------- */
  // a semana da escala começa na sexta-feira (como a planilha)
  const inicioSemana = (iso) => { const d = new Date(iso + "T12:00:00"); return P.isoAdd(iso, -((d.getDay() - 5 + 7) % 7)); };
  const diasDe = (ini, n) => [...Array(n).keys()].map((i) => P.isoAdd(ini, i));
  const ddmm = (iso) => iso.slice(8, 10) + "/" + iso.slice(5, 7);
  const semanaTxt = (ds) => `${P.dataBR(ds[0])} a ${P.dataBR(ds[ds.length - 1])}`;

  /* ---------- nomes: efetivo, externos e o que precisa de resolução ---------- */
  const POSTO_RE = /^(TEN CEL|TC|CEL|MAJ|CAP|[12] ?O? ?TEN|ASP(?: OF)?|SUB ?TEN|ST|[123] ?O? ?SGT|CB|SD)(?: RR)?\b/;
  const POSTO_DE = (t) => { const m = norm(t).match(POSTO_RE); if (!m) return ""; const p = m[1].replace(/\s+/g, "");
    return { TC: "TENCEL", ST: "SUBTEN" }[p] || p.replace(/^([123])O?/, "$1"); };
  const postoUsuario = (u) => norm(u.posto).replace(/\s+/g, "").replace(/^([123])O?/, "$1");
  const semPosto = (t) => norm(t).replace(POSTO_RE, "").trim();
  const nomeExt = (t) => XS.find((d) => d.alias.some((a) => norm(a) === norm(t)))?.nome || EXT.find((x) => norm(x) === norm(t));
  const unidadeExt = (t) => XS.find((d) => d.nome === nomeExt(t))?.unidade || "";
  // nome na escala: posto abreviado + nome de guerra, sem o quadro (SUB TEN → ST, TEN CEL → TCEL)
  const ABREV = { "SUB TEN": "ST", "TEN CEL": "TCEL" };
  const nomeEsc = (u) => [ABREV[u.posto] || u.posto, u.guerra].filter(Boolean).join(" ");
  const QUADRO_RE = /^(QO[A-Z]*BM|QP[A-Z]*BM|QBM|BM)$/i;
  // simplifica nomes já gravados ou vindos da planilha no formato antigo
  const curto = (n) => { let t = String(n || "").replace(/\s+/g, " ").trim();
    for (const [a, b] of Object.entries(ABREV)) if (t.toUpperCase().startsWith(a + " ")) t = b + t.slice(a.length);
    const w = t.split(" "), i = w.findIndex((x, k) => k > 0 && k <= 2 && QUADRO_RE.test(x));
    if (i > 0 && i < w.length - 1) w.splice(i, 1);
    return w.join(" "); };
  const nomeOf = (t) => OFS.find((x) => norm(x) === norm(t)) || OFS.find((x) => semPosto(x) && semPosto(x) === semPosto(t));
  /* devolve {nome, uid} | {nome, ext:true} | {nome, ext:true, of:true} (lista de Oficiais de Dia, só no CMD DE SOS) | {nome, pend:true} | null (vazio / XXX) */
  function casar(txt, f) {
    const t = String(txt || "").replace(/\s+/g, " ").trim();
    if (!t || /^X+$/i.test(t) || t === "-" || t === "—") return null;
    const ap = CFG.apelidos?.[norm(t)];
    // "de fora" só vale enquanto o nome estiver na lista de externos (a lista manda)
    if (ap === "EXT" && nomeExt(t)) return { nome: nomeExt(t), ext: true };
    if (ap) { const u = US.find((x) => x.id === ap); if (u) return { nome: nomeEsc(u), uid: u.id }; }
    const direto = US.find((u) => norm(P.nomeMil(u)) === norm(t) || norm(nomeEsc(u)) === norm(t));
    if (direto) return { nome: nomeEsc(direto), uid: direto.id };
    if (f && ehCmd(f) && nomeOf(t)) return { nome: nomeOf(t), ext: true, of: true };
    if (nomeExt(t)) return { nome: nomeExt(t), ext: true };
    const resto = semPosto(t), restoSemIni = resto.replace(/^([A-Z] )+/, "");
    let cands = US.filter((u) => { const g = norm(u.guerra); return g && (g === resto || g === restoSemIni || g.replace(/^([A-Z] )+/, "") === restoSemIni); });
    if (cands.length > 1) { const p = POSTO_DE(t); const c2 = cands.filter((u) => postoUsuario(u) === p); if (c2.length) cands = c2; }
    if (cands.length === 1) return { nome: nomeEsc(cands[0]), uid: cands[0].id };
    return { nome: t, pend: true };
  }

  /* ---------- leitura (todos) ---------- */
  const CAB = ["CORPO DE BOMBEIROS MILITAR DO PARÁ E", "COORDENADORIA ESTADUAL DE DEFESA CIVIL", "3º GRUPAMENTO BOMBEIRO MILITAR"];
  const TITULO = "ESCALA DE SERVIÇO ORDINÁRIO";
  const DSEM = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];
  const dsem = (iso) => DSEM[new Date(iso + "T12:00:00").getDay()];
  const diaSem = (iso) => P.diaSemana(iso).replace(/^./, (c) => c.toUpperCase());
  // funções da grade: as configuradas + as que aparecerem nos dias
  const funcoesDe = (ds, porDia) => { const fs = [...CFG.funcoes];
    for (const d of ds) for (const it of porDia[d]?.itens || []) if (!fs.some((f) => norm(f) === norm(it.f))) fs.push(it.f);
    return fs; };
  const celula = (porDia, d, f) => (porDia[d]?.itens || []).find((i) => norm(i.f) === norm(f));
  const cabecalhoDoc = (ds) => h("div", { class: "doc-cab" },
    h("img", { class: "doc-l", src: P.ROOT + "img/cbmpa.png", alt: "Brasões do CBMPA e da Defesa Civil" }),
    h("div", { class: "doc-c" }, CAB.map((t) => h("div", {}, t)), h("b", {}, TITULO), h("span", {}, "Período: " + semanaTxt(ds))),
    h("img", { class: "doc-r", src: P.ROOT + "img/3gbm.png?v=2", alt: "Brasão do 3º GBM" }));

  async function ver(main, ini) {
    ini = inicioSemana(ini);
    const ds = diasDe(ini, 7);
    const cad = P.podeCadastrar();
    // quem não cadastra só lê dia publicado (o get falha se não estiver)
    const viz = cad ? [P.isoAdd(ds[0], -1), P.isoAdd(ds[6], 1)] : [];
    const [docs, afs, dviz] = await Promise.all([Promise.all(ds.map((d) => P.db.get("escala", d).catch(() => null))), afastamentosDe(ds),
      Promise.all(viz.map((d) => P.db.get("escala", d).catch(() => null)))]);
    const porDia = Object.fromEntries(ds.map((d, i) => [d, docs[i]]));
    AFS = afs;
    ESC = { ...porDia, ...Object.fromEntries(viz.map((d, i) => [d, dviz[i]])) };
    const visiveis = ds.filter((d) => porDia[d] && (cad || porDia[d].publicada));
    const pub = ds.filter((d) => porDia[d]?.publicada).length, comDados = ds.filter((d) => porDia[d]).length;
    const ultimaPub = docs.map((d) => d?.publicadaEm).filter(Boolean).sort().pop();
    const estaSemana = ini === inicioSemana(P.hoje());
    main.append(
      h("div", { class: "esc-bar" },
        h("div", { class: "esc-nav" },
          h("a", { class: "btn", href: "#/semana/" + P.isoAdd(ini, -7), "aria-label": "Semana anterior" }, P.icone("esq")),
          h("div", { class: "esc-per" }, h("b", {}, `${ddmm(ds[0])} a ${ddmm(ds[6])}`), h("span", {}, estaSemana ? "Esta semana" : ds[0].slice(0, 4))),
          h("a", { class: "btn", href: "#/semana/" + P.isoAdd(ini, 7), "aria-label": "Próxima semana" }, P.icone("dir")),
          !estaSemana ? h("a", { class: "btn ghost", href: "#/" }, "Esta semana") : null,
          cad && comDados ? h("span", { class: "chip " + (pub === comDados ? "ok" : "warn") }, pub === comDados ? "Publicada" : pub ? `Publicada em ${pub} de ${comDados} dias` : "Rascunho") : null),
        h("div", { class: "row" },
          visiveis.length ? h("button", { onclick: () => pdf(visiveis, porDia, rodapeDe(ds, porDia)) }, P.icone("baixar"), "Baixar PDF") : null,
          cad ? h("a", { class: "btn", href: "#/afastamentos" }, P.icone("ficha"), "Afastamentos") : null,
          cad && comDados ? h("button", { onclick: () => editarRodape(ds, porDia) }, P.icone("prancheta"), "Rodapé") : null,
          cad && comDados ? h("a", { class: "btn", href: "#/versoes/" + ini }, P.icone("caixa"), "Versões") : null,
          cad ? h("a", { class: "btn", href: "#/importar" }, "Importar planilha") : null,
          cad ? h("a", { class: "btn primary", href: `#/editar/${ini}/7` }, comDados ? "Editar semana" : "Lançar semana") : null)));
    const doc = h("section", { class: "panel esc-doc" }, cabecalhoDoc(ds));
    if (cad) { const sf = semFolgaLista(visiveis, ESC);
      if (sf.length) main.append(h("details", { class: "note warn", open: sf.length <= 5 }, h("summary", { style: "cursor:pointer" }, h("b", {}, `⚠ ${sf.length} caso(s) sem o dia de folga (militar escalado em dias seguidos)`)),
        h("ul", { style: "margin:6px 0 0" }, sf.map((t) => h("li", {}, t))))); }
    main.append(doc);
    if (!visiveis.length) doc.append(h("p", { class: "esc-vazio" }, cad ? "Nenhum dia lançado nesta semana." : "A escala desta semana ainda não foi publicada."));
    else doc.append(grade(visiveis, porDia), porDias(visiveis, porDia));
    // lista das trocas: controle da B1 (só na gestão, fora do rodapé e do PDF)
    const trs = P.isB1() ? trocasDe(visiveis, porDia) : [];
    if (trs.length) main.append(h("section", { class: "panel rod-b esc-trs" }, h("h4", {}, "Trocas de serviço homologadas (controle da B1)"), h("table", { class: "rod-af" }, h("tbody", {},
      trs.map((t) => h("tr", {}, h("td", {}, `${ddmm(t.d)} · ${t.f}`), h("td", {}, h("b", {}, curto(t.nome)), " no lugar de ", h("b", {}, curto(t.orig.nome))),
        h("td", {}, MODS[t.mod] || "Troca", t.mod === "autorizacao" ? h("div", { class: "small muted" }, "conta para " + curto(t.orig.nome)) : null)))))));
    if (visiveis.length) doc.append(rodapeEl(rodapeDe(ds, porDia)));
    doc.append(h("div", { class: "esc-pe" },
      h("span", {}, h("i", { class: "q eu" }), "Seu serviço"), h("span", {}, h("i", { class: "q ext" }), "Militar do Ensino"),
      h("span", {}, h("sup", { class: "esc-tr" }, "T"), " Troca de serviço"),
      h("span", {}, h("i", { class: "q hoje" }), "Hoje"),
      ultimaPub ? h("span", { class: "esc-pub" }, "Publicada em " + P.dataBR(ultimaPub.slice(0, 10))) : null));
    if (cad && comDados && P.isB1()) main.append(h("div", { class: "sticky-actions row" },
      h("button", { class: "primary", onclick: () => publicar(ds.filter((d) => porDia[d]), porDia) }, pub === comDados ? "Publicar de novo (atualizar)" : "Publicar semana")));
    if (!P.perm.vol()) main.append(await meusServicos());
  }
  // grade da semana (computador): funções nas linhas, dias nas colunas
  function grade(ds, porDia) {
    const funcoes = funcoesDe(ds, porDia), hoje = P.hoje();
    return h("div", { class: "esc-grade" }, h("table", { class: "esc-t" },
      h("thead", {}, h("tr", {}, h("th", { class: "esc-f" }, "Função"), ds.map((d) => h("th", { class: d === hoje ? "hoje" : "" },
        h("span", {}, dsem(d)), h("b", {}, ddmm(d)), porDia[d] && !porDia[d].publicada ? h("small", {}, "rascunho") : null)))),
      h("tbody", {}, funcoes.map((f) => h("tr", {}, h("th", { class: "esc-f" }, f),
        ds.map((d) => h("td", { class: d === hoje ? "hoje" : "" }, nomeCel(celula(porDia, d, f), d))))))));
  }
  // por dia (celular): escolhe o dia nos botões, mostra as funções
  function porDias(ds, porDia) {
    const funcoes = funcoesDe(ds, porDia), hoje = P.hoje();
    let atual = ds.includes(hoje) ? hoje : ds.find((d) => (porDia[d]?.itens || []).some((i) => i.uid === P.me.id && d >= hoje)) || ds[0];
    const lista = h("div", { class: "esc-dia" }), bts = h("div", { class: "esc-dbts", role: "tablist" });
    const mostra = () => {
      bts.replaceChildren(...ds.map((d) => h("button", { role: "tab", "aria-selected": d === atual ? "true" : "false",
        class: (d === atual ? "on" : "") + (d === hoje ? " hoje" : "") + ((porDia[d]?.itens || []).some((i) => i.uid === P.me.id) ? " meu" : ""),
        onclick: () => { atual = d; mostra(); } }, h("span", {}, dsem(d)), h("b", {}, d.slice(8)))));
      lista.replaceChildren(h("div", { class: "esc-dt" }, P.dataBR(atual) + " · " + diaSem(atual) + (atual === hoje ? " (hoje)" : "")),
        ...funcoes.map((f) => { const c = celula(porDia, atual, f); return c ? h("div", { class: "esc-l" }, h("span", {}, f), nomeCel(c, atual)) : null; }).filter(Boolean));
    };
    mostra();
    return h("div", { class: "esc-dias" }, bts, lista);
  }
  /* folga mínima: quem tira um dia não entra no dia seguinte (vale para a escala e para as trocas) */
  let ESC = {}; // dia → doc da escala (semana aberta + vizinhos), para conferir a folga
  // a guarda é escala extra: não entra na regra da folga (nem como serviço do dia, nem do dia vizinho)
  const ehGuarda = (f) => /GUARDA/.test(norm(f));
  const itensFolga = (doc) => (doc?.itens || []).filter((i) => !ehGuarda(i.f));
  const chaveMil = (c) => c.uid || (c.pec ? "pec:" + c.pec : "") || "n:" + norm(curto(c.nome));
  const semFolga = (c, d, esc) => ehGuarda(c.f) ? [] : [P.isoAdd(d, -1), P.isoAdd(d, 1)].filter((x) => itensFolga(esc[x]).some((i) => chaveMil(i) === chaveMil(c)));
  const semFolgaLista = (ds, esc) => {
    const out = [];
    for (const d of ds) { const prox = P.isoAdd(d, 1); for (const c of itensFolga(esc[d])) {
      const o = itensFolga(esc[prox]).find((i) => chaveMil(i) === chaveMil(c));
      if (o && !out.some((t) => t.startsWith(curto(c.nome) + ": " + ddmm(d)))) out.push(`${curto(c.nome)}: ${ddmm(d)} (${c.f}) e ${ddmm(prox)} (${o.f})`);
    } }
    if (ds.length && !ds.includes(P.isoAdd(ds[0], -1))) { const ant = P.isoAdd(ds[0], -1); for (const c of itensFolga(esc[ant])) {
      const o = itensFolga(esc[ds[0]]).find((i) => chaveMil(i) === chaveMil(c));
      if (o) out.unshift(`${curto(c.nome)}: ${ddmm(ant)} (${c.f}) e ${ddmm(ds[0])} (${o.f})`); } }
    return out;
  };
  E.semFolgaLista = semFolgaLista;
  // escalado no dia em que está afastado (aviso só para quem cadastra)
  const afastadoEm = (c, d) => P.podeCadastrar() && c && d ? AFS.find((a) => ((c.uid && a.uid === c.uid) || (c.pec && a.pec === c.pec) || norm(curto(a.nome)) === norm(curto(c.nome)))
    && a.inicio <= d && (!a.fim || a.fim >= d)) : null;
  function nomeCel(c, d) {
    if (!c) return h("span", { class: "esc-x" }, "—");
    const ext = ehExt(c), meu = c.uid === P.me.id, af = afastadoEm(c, d), tr = trocaTxt(c), sf = P.podeCadastrar() && d ? semFolga(c, d, ESC) : [];
    const alerta = [af ? `Atenção: afastado (${af.motivo}, ${periodoAf(af)})` : "", sf.length ? "Sem folga: também escalado em " + sf.map(ddmm).join(" e ") : ""].filter(Boolean).join(" · ");
    const n = h("span", { class: "esc-n" + (ext ? " ext" : "") + (meu ? " eu" : "") + (alerta ? " afast" : "") + (tr ? " tr" : ""),
      title: alerta || tr || (ext ? "Externo" + (unidadeExt(c.nome) ? " · " + unidadeExt(c.nome) : "") : null) }, alerta ? "⚠ " : "", curto(c.nome), tr ? h("sup", { class: "esc-tr" }, "T") : null);
    return tr ? h("span", { class: "esc-cel" }, n, h("small", { class: "esc-orig" }, "no lugar de " + curto(c.orig.nome))) : n;
  }
  /* trocas homologadas (Solicitações): item com troca, mod (permuta | autorizacao) e orig {nome, uid}.
     Na autorização (sem permuta) o serviço conta para orig; na permuta, para quem tirou. */
  const ehTroca = (c) => !!(c?.troca && c.orig?.nome);
  const MODS = { permuta: "Permuta", autorizacao: "Autorização (sem permuta)" };
  const trocaTxt = (c) => ehTroca(c) ? `Troca de serviço homologada · ${MODS[c.mod] || "Troca"}: ${curto(c.nome)} no lugar de ${curto(c.orig.nome)}${c.mod === "autorizacao" ? " (o serviço conta para " + curto(c.orig.nome) + ")" : ""}` : "";
  const trocasDe = (ds, porDia) => ds.flatMap((d) => (porDia[d]?.itens || []).filter(ehTroca).map((c) => ({ d, ...c })));
  /* ---------- versões da semana (escalaVersoes, gravadas por P.versaoEscala no core) ----------
     cada edição, importação, publicação ou troca homologada guarda a semana inteira; aqui se consulta, compara e baixa o PDF de cada uma */
  async function telaVersoes(main, ini, nAberta) {
    ini = inicioSemana(ini);
    const ds = diasDe(ini, 7);
    ESC = {}; AFS = await afastamentosDe(ds);
    const vs = (await P.db.list("escalaVersoes", [["ini", "==", ini]]).catch((e) => { P.toast(e.message, true); return []; })).sort((a, b) => b.n - a.n);
    const porDiaDe = (v) => Object.fromEntries(ds.map((d) => [d, v.dias?.[d] ? { ...v.dias[d], rodape: d === ds.find((x) => v.dias[x]) ? v.rodape : null, versao: v.n } : null]));
    const quando = (iso) => `${P.dataBR(iso.slice(0, 10))} ${iso.slice(11, 16)}`;
    // diferenças para a versão anterior: célula a célula, e dias publicados
    const difs = (v, ant) => {
      if (!ant) return [];
      const out = [];
      for (const d of ds) {
        const a = ant.dias?.[d], b = v.dias?.[d];
        if (!a && !b) continue;
        if (!!a?.publicada !== !!b?.publicada) out.push(`${ddmm(d)}: ${b?.publicada ? "publicada" : "volta a rascunho"}`);
        const fs = [...new Set([...(a?.itens || []), ...(b?.itens || [])].map((i) => i.f))];
        for (const f of fs) { const x = (a?.itens || []).find((i) => i.f === f), y = (b?.itens || []).find((i) => i.f === f);
          if (curto(x?.nome || "") !== curto(y?.nome || "")) out.push(`${ddmm(d)} · ${f}: ${x ? curto(x.nome) : "—"} → ${y ? curto(y.nome) : "—"}`); }
      }
      return out;
    };
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Versões da escala · " + semanaTxt(ds)),
        h("div", { class: "row" }, h("a", { class: "btn", href: "#/versoes/" + P.isoAdd(ini, -7) }, P.icone("esq")), h("a", { class: "btn", href: "#/versoes/" + P.isoAdd(ini, 7) }, P.icone("dir")),
          h("a", { class: "btn", href: "#/semana/" + ini }, "Voltar à escala"))),
      h("p", { class: "small muted" }, "Cada edição, importação, publicação e troca homologada guarda a semana inteira como ficou. As versões não podem ser alteradas nem apagadas. O PDF de cada versão é gerado com os nomes daquela versão."));
    if (!vs.length) return main.append(h("section", { class: "panel" }, h("p", { class: "muted" }, "Nenhuma versão guardada para esta semana. A primeira é criada na próxima edição, publicação ou troca.")));
    const abrir = h("section", { class: "panel", hidden: true });
    const ver = (v) => {
      const pd = porDiaDe(v), vis = ds.filter((d) => pd[d]);
      abrir.hidden = false;
      abrir.replaceChildren(h("div", { class: "row spread" }, h("h3", {}, `Versão ${v.n} · ${v.motivo}`), h("span", { class: "small muted" }, `${quando(v.em)} · ${v.porNome}`)),
        h("div", { class: "esc-doc" }, cabecalhoDoc(ds), grade(vis, pd)));
      abrir.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    main.append(h("section", { class: "panel" }, h("div", { class: "scroll" }, h("table", { class: "t" },
      h("thead", {}, h("tr", {}, ["Versão", "Quando", "Por", "O que mudou", ""].map((x) => h("th", {}, x)))),
      h("tbody", {}, vs.map((v, i) => { const df = difs(v, vs[i + 1]), pd = porDiaDe(v);
        return h("tr", {}, h("td", {}, h("b", {}, "v" + v.n), i === 0 ? h("div", { class: "chip ok" }, "atual") : null),
          h("td", { class: "small", style: "white-space:nowrap" }, quando(v.em)), h("td", { class: "small" }, v.porNome),
          h("td", { class: "small" }, h("b", {}, v.motivo), v.detalhe ? " · " + v.detalhe : "",
            !vs[i + 1] ? h("div", { class: "muted" }, "primeira versão guardada") : !df.length ? h("div", { class: "muted" }, "sem mudança de nomes") :
            h("details", { open: df.length <= 4 }, h("summary", {}, `${df.length} mudança(s)`), h("ul", { style: "margin:4px 0 0;padding-left:18px" }, df.map((t) => h("li", {}, t))))),
          h("td", { style: "white-space:nowrap" }, h("button", { class: "ghost", onclick: () => ver(v) }, "Ver"),
            h("button", { class: "ghost", onclick: () => pdf(ds.filter((d) => pd[d]), pd, rodapeDe(ds, pd), { versao: v.n }) }, "PDF")));
      }))))), abrir);
    const alvo = nAberta && vs.find((v) => String(v.n) === String(nAberta)); if (alvo) ver(alvo);
  }

  /* ---------- cadastro de afastamentos (quem cadastra; só o Comando exclui) ----------
     afastamentos/{id}: nome (como na escala), uid (login) ou pec (Pecúlio sem login), motivo, inicio, fim (vazio = sem data), obs, solId (veio de solicitação) */
  const FA = { q: "", sit: "vigentes" };
  async function telaAfastamentos(main) {
    const cfgSol = await P.db.get("config", "solicitacoes").catch(() => null), tipos = cfgSol?.tiposAfastamento || P.TIPOS_AFAST;
    const busca = h("input", { type: "search", placeholder: "Militar ou motivo", value: FA.q });
    const sit = h("select", {}, [["vigentes", "Vigentes e futuros"], ["vigentes-hoje", "Afastados hoje"], ["encerrados", "Encerrados"], ["", "Todos"]].map(([v, t]) => h("option", { value: v }, t)));
    sit.value = FA.sit;
    const res = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Afastamentos"),
        h("div", { class: "row" }, h("a", { class: "btn", href: "#/" }, "Voltar à escala"), h("button", { class: "primary", onclick: () => editar() }, "+ Novo afastamento"))),
      h("p", { class: "small muted" }, "Férias, dispensas, licenças e outros afastamentos. Cada um aparece sozinho no rodapé de todas as semanas da escala que ele atinge. Afastamentos deferidos em Solicitações entram aqui automaticamente."),
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "Situação", sit), h("label", { class: "f" }, "Buscar", busca),
        h("div", {}, h("button", { onclick: trazer }, "Trazer do Pecúlio e das solicitações")))), res);
    let ls = [];
    const hoje = P.hoje();
    async function carregar() { ls = (await P.db.list("afastamentos").catch(() => [])).sort((a, b) => (b.inicio || "").localeCompare(a.inicio || "")); mostrar(); }
    function mostrar() {
      Object.assign(FA, { q: busca.value, sit: sit.value });
      const t = norm(FA.q);
      const fs = ls.filter((a) => (!t || norm([a.nome, a.motivo, a.obs].join(" ")).includes(t))
        && (FA.sit === "vigentes" ? !a.fim || a.fim >= hoje : FA.sit === "vigentes-hoje" ? a.inicio <= hoje && (!a.fim || a.fim >= hoje) : FA.sit === "encerrados" ? a.fim && a.fim < hoje : true));
      const estado = (a) => a.inicio > hoje ? ["Futuro", "info"] : a.fim && a.fim < hoje ? ["Encerrado", ""] : ["Afastado", "warn"];
      res.replaceChildren(h("h3", {}, `${fs.length} afastamento(s)`), !fs.length ? h("p", { class: "muted small" }, "Nenhum afastamento.") :
        h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, ["Militar", "Motivo", "Período", "Situação", ""].map((x) => h("th", {}, x)))),
          h("tbody", {}, fs.map((a) => h("tr", {}, h("td", {}, h("b", {}, curto(a.nome)), a.obs ? h("div", { class: "small muted" }, a.obs) : null),
            h("td", {}, a.motivo, a.solId ? h("div", { class: "small muted" }, "por solicitação") : null),
            h("td", { class: "small" }, periodoAf(a) || "—", a.fim ? h("div", { class: "muted" }, `${Math.round((new Date(a.fim) - new Date(a.inicio)) / 864e5) + 1} dia(s)`) : null),
            h("td", {}, h("span", { class: "chip " + estado(a)[1] }, estado(a)[0])),
            h("td", { style: "white-space:nowrap" }, h("button", { class: "ghost", onclick: () => editar(a) }, "Editar"),
              P.isAdmin() ? h("button", { class: "ghost danger", onclick: () => excluir(a) }, "Excluir") : null)))))));
    }
    async function editar(a = {}) {
      const mil = h("select", {}, h("option", { value: "" }, "— escolha —"), US.map((u) => h("option", { value: u.id }, nomeEsc(u) + (u.semLogin ? " (sem login)" : ""))));
      const u0 = US.find((u) => u.id === a.uid || (a.pec && u.id === "pec:" + a.pec)) || US.find((u) => norm(nomeEsc(u)) === norm(a.nome));
      mil.value = u0?.id || "";
      const mot = h("select", {}, h("option", { value: "" }, "— escolha —"), tipos.map((t) => h("option", { value: t }, t)));
      if (a.motivo && !tipos.includes(a.motivo)) mot.append(h("option", { value: a.motivo }, a.motivo));
      mot.value = a.motivo || "";
      const ini = h("input", { type: "date", value: a.inicio || "" }), fim = h("input", { type: "date", value: a.fim || "" }), obs = h("input", { value: a.obs || "", placeholder: "Opcional (ex.: nº do documento)" });
      const aviso = h("div", {});
      const corpo = h("div", { class: "lines" }, aviso, h("label", { class: "f" }, "Militar", P.pesquisavel(mil, "Digite parte do nome…")),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Motivo", mot), h("label", { class: "f" }, "Início", ini), h("label", { class: "f" }, "Fim (vazio = sem data)", fim)),
        h("label", { class: "f" }, "Observação", obs));
      for (;;) {
        const r = await P.dialogo(a.id ? "Editar afastamento" : "Novo afastamento", corpo, [["Cancelar", null], ["Salvar", "ok", "primary"]]);
        if (r !== "ok") return;
        const u = US.find((x) => x.id === mil.value);
        const erro = !u ? "Escolha o militar." : !mot.value ? "Escolha o motivo." : !ini.value ? "Informe o início." : fim.value && fim.value < ini.value ? "O fim é antes do início." : "";
        if (erro) { aviso.replaceChildren(h("div", { class: "note warn" }, erro)); continue; }
        const d = { nome: nomeEsc(u), uid: u.semLogin ? P.DEL : u.id, pec: u.semLogin ? u.id.slice(4) : u.pecId || P.DEL, motivo: mot.value, inicio: ini.value, fim: fim.value, obs: obs.value.trim(),
          atualizadoEm: P.agora(), atualizadoPorNome: P.nomeMil(P.me) };
        try {
          if (a.id) await P.db.update("afastamentos", a.id, d);
          else { for (const k of ["uid", "pec"]) if (d[k] === P.DEL) delete d[k]; await P.db.add("afastamentos", { ...d, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) }); }
          P.toast("Afastamento salvo."); return carregar();
        } catch (e) { aviso.replaceChildren(h("div", { class: "note warn" }, "Erro ao salvar: " + e.message)); }
      }
    }
    async function excluir(a) {
      if (!confirm(`Excluir o afastamento de ${curto(a.nome)} (${a.motivo}, ${periodoAf(a)})?`)) return;
      await P.db.del("afastamentos", a.id); P.toast("Excluído."); carregar();
    }
    // solicitações deferidas e situação do Pecúlio (férias, licença, afastado) que ainda não estão no cadastro
    async function trazer() {
      let n = 0;
      const tem = (uid, ini) => ls.some((a) => a.uid === uid && (!ini || a.inicio === ini));
      for (const s0 of await P.db.list("solicitacoes", [["tipo", "==", "afastamento"], ["status", "==", "deferida"]]).catch(() => [])) {
        const u = US.find((x) => x.id === s0.uid);
        if (!u || ls.some((a) => a.solId === s0.id) || tem(u.id, s0.inicio)) continue;
        await P.db.add("afastamentos", { nome: nomeEsc(u), uid: u.id, motivo: s0.motivo, inicio: s0.inicio, fim: s0.fim, obs: "", solId: s0.id, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) }); n++;
      }
      const SIT = { "FÉRIAS": "Férias", "LICENÇA": "Licença", "AFASTADO": "Afastado" };
      const semData = [];
      for (const p of await P.db.list("peculio").catch(() => [])) if (SIT[p.situacao]) {
        const u = US.find((x) => x.pecId === p.id || x.id === "pec:" + p.id || (p.uid && x.id === p.uid));
        if (!u || ls.some((a) => (a.uid && a.uid === u.id || a.pec === p.id) && (!a.fim || a.fim >= hoje))) continue;
        semData.push([u, SIT[p.situacao]]);
      }
      if (semData.length) {
        const r = await P.dialogo("Situação no Pecúlio", h("div", { class: "lines" }, h("p", {}, "Estes militares estão com situação de afastamento no Pecúlio, sem afastamento vigente no cadastro. Lançar com início hoje e sem data de fim? (Depois edite as datas.)"),
          h("ul", {}, semData.map(([u, m]) => h("li", {}, `${nomeEsc(u)} · ${m}`)))), [["Não", null], ["Lançar", "ok", "primary"]]);
        if (r === "ok") for (const [u, m] of semData) { await P.db.add("afastamentos", { nome: nomeEsc(u), ...(u.semLogin ? { pec: u.id.slice(4) } : { uid: u.id }), motivo: m, inicio: hoje, fim: "", obs: "Situação do Pecúlio",
          criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) }); n++; }
      }
      P.toast(n ? `${n} afastamento(s) lançado(s).` : "Nada novo para trazer."); carregar();
    }
    sit.onchange = mostrar; busca.oninput = mostrar;
    await carregar();
  }

  /* ---------- rodapé: afastamentos da semana, observações e assinaturas ----------
     afastamentos ficam no primeiro dia lançado da semana (escala/{dia}.rodape.afast); observações e assinaturas
     vêm de config/escala (obs, assinaturas) e, ao publicar, são guardadas na semana como estavam. */
  let AFS = [];
  // afastamentos do cadastro que atingem os dias (fim vazio = sem data para terminar)
  const afastamentosDe = async (ds) => (await P.db.list("afastamentos").catch(() => []))
    .filter((a) => a.inicio && a.inicio <= ds[ds.length - 1] && (!a.fim || a.fim >= ds[0]));
  const OBS_PADRAO = [
    "Os componentes das guarnições deverão cumprir o horário de guarda do quartel durante as 24h de serviço conforme distribuição estabelecida.",
    "Todos os horários (ronda, sentinela e guarda) deverão ser assinados no mapa de ronda.",
    "O auxiliar do AT-15 não está isento de cumprir TODAS as obrigações dos componentes."];
  const ASSIN_PADRAO = [{ cargo: "CHEFE DO SETOR DE PESSOAL" }];
  function rodapeDe(ds, porDia) {
    const rp = ds.map((d) => porDia[d]?.rodape).find(Boolean) || {};
    const ini = ds[0], fim = ds[ds.length - 1];
    const doCad = AFS.filter((a) => a.inicio <= fim && (!a.fim || a.fim >= ini));
    const chave = (a) => norm(a.nome) + "|" + (a.inicio || "");
    const antigos = (rp.afast || []).filter((a) => !doCad.some((b) => chave(b) === chave(a)));
    const afast = [...doCad, ...antigos].sort((a, b) => (a.inicio || "").localeCompare(b.inicio || "") || String(a.nome).localeCompare(b.nome));
    return { afast, obs: rp.obs || CFG.obs || OBS_PADRAO, assin: rp.assin || CFG.assinaturas || ASSIN_PADRAO };
  }
  const periodoAf = (a) => a.inicio && a.fim ? `${P.dataBR(a.inicio)} a ${P.dataBR(a.fim)}` : a.inicio ? "a partir de " + P.dataBR(a.inicio) : "";
  // nome da assinatura: posto + nome completo com o nome de guerra em maiúsculas e negrito
  function partesAssin(a) {
    if (!a?.nome && !a?.guerra) return null;
    const g = norm(a.guerra).split(" ").filter(Boolean), ws = String(a.nome || a.guerra).split(/\s+/);
    const marcadas = ws.map((w) => ({ t: g.includes(norm(w)) ? w.toUpperCase() : w, b: g.includes(norm(w)) }));
    if (!marcadas.some((m) => m.b)) return [{ t: a.posto || "", b: true }, { t: String(a.guerra || "").toUpperCase(), b: true }];
    return [{ t: a.posto || "", b: true }, ...marcadas];
  }
  function rodapeEl(rp) {
    return h("div", { class: "esc-rod" },
      rp.afast.length ? h("div", { class: "rod-b" }, h("h4", {}, "Afastamentos"), h("table", { class: "rod-af" },
        h("tbody", {}, rp.afast.map((a) => h("tr", {}, h("td", {}, h("b", {}, curto(a.nome))), h("td", {}, a.motivo || ""), h("td", {}, periodoAf(a))))))) : null,
      rp.obs.length ? h("div", { class: "rod-b" }, rp.obs.map((o, i) => h("p", { class: "rod-o" }, h("b", {}, `OBS.${rp.obs.length > 1 ? i + 1 : ""}: `), o))) : null);
    // as assinaturas saem só no PDF
  }
  // diálogo de quem cadastra: afastamentos da semana, observações e assinaturas
  async function editarRodape(ds, porDia) {
    const base = ds.find((d) => porDia[d]);
    if (!base) return P.toast("Lance a semana antes de preencher o rodapé.", true);
    const rp = rodapeDe(ds, porDia), real = US;
    const selMil = (v) => { const s = h("select", {}, h("option", { value: "" }, "—"), real.map((u) => h("option", { value: u.id }, nomeEsc(u)))); s.value = v || ""; return s; };
    const proprios = ds.map((d) => porDia[d]?.rodape).find(Boolean)?.afast || []; // lançados no rodapé antes do cadastro
    // observações e assinaturas
    const obs = h("textarea", { rows: 6 }); obs.value = rp.obs.join("\n");
    const asBox = h("div", { class: "lines" });
    const linhaAs = (a = {}) => {
      const mil = selMil(a.uid), cargo = h("input", { value: a.cargo || "", placeholder: "Cargo (ex.: CHEFE DO SETOR DE PESSOAL)" });
      const el = h("div", { class: "rod-ed as" }, P.pesquisavel(mil, "Militar que assina"), cargo, h("button", { type: "button", class: "ghost danger", "aria-label": "Tirar", onclick: () => el.remove() }, "✕"));
      el.dados = () => { const u = US.find((x) => x.id === mil.value); const c = cargo.value.trim().toUpperCase();
        return u ? { uid: u.semLogin ? "" : u.id, posto: u.posto, guerra: u.guerra, nome: u.nome || u.guerra, cargo: c } : c ? { cargo: c } : null; };
      asBox.append(el);
    };
    rp.assin.forEach(linhaAs);
    const padrao = h("input", { type: "checkbox", checked: true });
    const corpo = h("div", { class: "lines rod-wide", style: "max-height:68vh;overflow:auto" },
      h("p", { class: "note" }, `Afastamentos: ${rp.afast.length ? rp.afast.length + " nesta semana" : "nenhum nesta semana"}. Eles vêm do `,
        h("a", { href: "#/afastamentos" }, "cadastro de afastamentos"), " e aparecem sozinhos em todas as semanas que atingem."),
      h("h4", {}, "Observações (uma por linha)"), obs,
      h("h4", {}, "Assinaturas"), asBox, h("div", { class: "row" }, h("button", { type: "button", onclick: () => linhaAs() }, "+ Assinatura")),
      h("label", { class: "ck" }, padrao, "Usar estas observações e assinaturas como padrão nas próximas semanas"));
    const r = await P.dialogo("Rodapé da escala · " + semanaTxt(ds), corpo, [["Cancelar", null], ["Salvar", "ok", "primary"]]);
    if (r !== "ok") return;
    const novo = { afast: proprios,
      obs: obs.value.split("\n").map((x) => x.trim().replace(/^OBS\.?\s*\d*\s*:\s*/i, "")).filter(Boolean),
      assin: [...asBox.children].map((e) => e.dados()).filter(Boolean) };
    try {
      await P.db.set("escala", base, { rodape: novo }, true);
      if (padrao.checked) { await P.db.set("config", "escala", { obs: novo.obs, assinaturas: novo.assin }, true); CFG.obs = novo.obs; CFG.assinaturas = novo.assin; }
      P.toast("Rodapé salvo."); rota(P.$("#main"));
    } catch (e) { P.toast("Erro ao salvar: " + e.message, true); }
  }

  // PDF da semana (A4 deitado) com o mesmo cabeçalho
  async function pdf(ds, porDia, rp, opt = {}) {
    try {
      await P.load(P.ROOT + "assets/vendor/jspdf.umd.min.js"); await P.load(P.ROOT + "assets/vendor/jspdf.plugin.autotable.min.js");
      const img = (u) => fetch(P.ROOT + u).then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader();
        fr.onload = () => { const im = new Image(); im.onload = () => res({ d: fr.result, w: im.width, h: im.height }); im.src = fr.result; }; fr.readAsDataURL(b); })).catch(() => null);
      const [l1, l2] = await Promise.all([img("img/cbmpa.png"), img("img/3gbm.png?v=2")]);
      const doc = new window.jspdf.jsPDF({ orientation: "landscape", unit: "pt", format: "a4" }), W = doc.internal.pageSize.getWidth(), M = 36;
      const cabecalho = (tit) => {
        if (l1) doc.addImage(l1.d, "PNG", M, 24, 48 * l1.w / l1.h, 48);
        if (l2) doc.addImage(l2.d, "PNG", W - M - 56 * l2.w / l2.h, 20, 56 * l2.w / l2.h, 56);
        doc.setFont("helvetica", "bold"); doc.setFontSize(10); doc.setTextColor(20);
        CAB.forEach((t, i) => doc.text(t, W / 2, 34 + i * 12, { align: "center" }));
        doc.setFontSize(13); doc.text(tit, W / 2, 80, { align: "center" });
        doc.setFont("helvetica", "normal"); doc.setFontSize(10); doc.text((tit === TITULO ? "Período: " : "Escala de serviço ordinário · período: ") + semanaTxt(ds), W / 2, 94, { align: "center" });
        return 106;
      };
      cabecalho(TITULO);
      const funcoes = funcoesDe(ds, porDia), H = doc.internal.pageSize.getHeight();
      // escala, legenda, observações e assinatura cabem na 1ª página: a grade encolhe (fonte e espaçamento) até caber
      const as = rp?.assin || [];
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
      const altObs = (rp?.obs || []).reduce((t, o) => t + doc.splitTextToSize(o, W - 2 * M - 40).length * 10 + 3, 0);
      const altRod = 10 + 12 + altObs + (as.length ? 30 + 34 : 0);
      const grade = (d, fs, pad) => d.autoTable({
        startY: 106, margin: { left: M, right: M, bottom: 34 }, theme: "grid",
        head: [["FUNÇÃO", ...ds.map((d) => `${dsem(d)}\n${ddmm(d)}`)]],
        body: funcoes.map((f) => [f, ...ds.map((d) => { const c = celula(porDia, d, f); return c ? curto(c.nome) + (ehTroca(c) ? " (T)" : "") : "—"; })]),
        styles: { fontSize: fs, cellPadding: pad, halign: "center", valign: "middle", lineColor: [180, 180, 180], lineWidth: 0.5, textColor: [20, 20, 20] },
        headStyles: { fillColor: [200, 22, 29], textColor: 255, fontStyle: "bold" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold", fillColor: [243, 244, 246], cellWidth: 104 } },
        didParseCell: (c) => { if (c.section === "body" && c.column.index > 0) { const it = celula(porDia, ds[c.column.index - 1], funcoes[c.row.index]);
          if (ehExt(it)) c.cell.styles.fillColor = [251, 228, 225]; if (!it) c.cell.styles.textColor = [170, 170, 170]; } },
      });
      const TAM = [[8, 3], [7.5, 2.5], [7, 2], [6.5, 1.6], [6, 1.2], [5.5, 1]];
      let esc = TAM[TAM.length - 1];
      for (const t of TAM) { // ensaio num documento à parte
        const prova = new window.jspdf.jsPDF({ orientation: "landscape", unit: "pt", format: "a4" }); grade(prova, ...t);
        if (prova.getNumberOfPages() === 1 && prova.lastAutoTable.finalY + altRod <= H - 36) { esc = t; break; }
      }
      grade(doc, ...esc);
      let y = doc.lastAutoTable.finalY + 10;
      const precisa = (alt) => { if (y + alt > H - 36) { doc.addPage(); y = 40; } };
      doc.setFontSize(7.5); doc.setTextColor(110); doc.text("Em rosa: Militar do Ensino.   (T): troca de serviço homologada.", M, y); y += 12;
      doc.setTextColor(20);
      for (const [i, o] of (rp?.obs || []).entries()) {
        const rot = `OBS.${rp.obs.length > 1 ? i + 1 : ""}: `, ls = doc.splitTextToSize(o, W - 2 * M - 40);
        precisa(ls.length * 10 + 2); doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.text(rot, M, y);
        doc.setFont("helvetica", "normal"); ls.forEach((l, k) => doc.text(l, M + 40, y + k * 10)); y += ls.length * 10 + 3;
      }
      if (as.length) {
        precisa(64); y += 30;
        const col = (W - 2 * M) / as.length;
        as.forEach((a, i) => {
          const cx = M + col * i + col / 2;
          doc.setDrawColor(60); doc.setLineWidth(0.6); doc.line(cx - 110, y, cx + 110, y);
          const ps = partesAssin(a) || [];
          doc.setFontSize(9);
          const larg = ps.reduce((t, p, k) => { doc.setFont("helvetica", p.b ? "bold" : "normal"); return t + doc.getTextWidth((k ? " " : "") + p.t); }, 0);
          let x = cx - larg / 2;
          ps.forEach((p, k) => { doc.setFont("helvetica", p.b ? "bold" : "normal"); const t = (k ? " " : "") + p.t; doc.text(t, x, y + 12); x += doc.getTextWidth(t); });
          doc.setFont("helvetica", "bold"); doc.setFontSize(8.5); doc.text(a.cargo || "", cx, y + 25, { align: "center" });
        });
        y += 34;
      }
      // afastamentos em página própria, com o cabeçalho da escala
      if (rp?.afast?.length) {
        doc.addPage(); y = cabecalho("AFASTAMENTOS");
        doc.autoTable({ startY: y, margin: { left: M, right: M, bottom: 34 }, theme: "grid",
          head: [["MILITAR", "MOTIVO", "PERÍODO"]], body: rp.afast.map((a) => [curto(a.nome), a.motivo || "", periodoAf(a)]),
          styles: { fontSize: 9, cellPadding: 4, textColor: [20, 20, 20], lineColor: [180, 180, 180], lineWidth: 0.5 },
          headStyles: { fillColor: [200, 22, 29], textColor: 255, fontStyle: "bold" } });
      }
      // numeração e identificação em todas as páginas
      const n = doc.getNumberOfPages(), ger = "Gerado pelo Portal 3º GBM em " + P.dataBR(P.hoje());
      for (let i = 1; i <= n; i++) {
        doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(7.5); doc.setTextColor(110);
        doc.setDrawColor(200); doc.setLineWidth(0.4); doc.line(M, H - 26, W - M, H - 26);
        const ver = opt.versao || Math.max(0, ...ds.map((d) => porDia[d]?.versao || 0));
        doc.text(`${TITULO} · ${semanaTxt(ds)}${ver ? " · versão " + ver : ""}`, M, H - 15);
        doc.text(ger, W / 2, H - 15, { align: "center" });
        doc.setFont("helvetica", "bold"); doc.text(`Página ${i} de ${n}`, W - M, H - 15, { align: "right" });
      }
      P.baixar(new Uint8Array(doc.output("arraybuffer")), `escala_${ds[0]}_a_${ds[ds.length - 1]}.pdf`, "application/pdf");
    } catch (e) { console.error(e); P.toast("Não foi possível gerar o PDF: " + e.message, true); }
  }
  // verde só se o nome ainda estiver na lista de externos (ou na de Oficiais de Dia, no CMD DE SOS)
  // (o militar não lê o cadastro de externos: para ele vale o que foi gravado)
  // o CMD DE SOS (oficiais de dia, de fora do 3º GBM) fica sem cor; só os militares do Ensino ficam em rosa
  const ehExt = (c) => !!c?.ext && !c.of && !ehCmd(c.f || "") && !c.uid && (!P.podeCadastrar() || !!nomeExt(c.nome));
  async function meusServicos() {
    const ls = (await P.db.list("escala", [["membrosPub", "array-contains", P.me.id]]).catch(() => []))
      .filter((d) => d.id >= P.hoje()).sort((a, b) => (a.id > b.id ? 1 : -1)).slice(0, 8);
    return h("section", { class: "panel" }, h("div", { class: "ph" }, P.icone("escala"), h("h3", {}, "Meus próximos serviços")),
      !ls.length ? h("p", { class: "muted small" }, "Nenhum serviço seu nas escalas publicadas.") :
      h("div", { class: "meus" }, ls.map((d) => h("a", { class: "meu-s" + (d.id === P.hoje() ? " hoje" : ""), href: "#/semana/" + d.id },
        h("div", { class: "meu-d" }, h("b", {}, d.id.slice(8)), h("span", {}, P.MESES[+d.id.slice(5, 7) - 1].slice(0, 3))),
        h("div", { class: "meu-t" }, h("b", {}, (d.itens || []).filter((i) => i.uid === P.me.id).map((i) => i.f).join(", ")),
          h("span", {}, diaSem(d.id) + (d.id === P.hoje() ? " · hoje" : ""))),
        P.icone("dir")))));
  }
  E.meusServicos = meusServicos;

  /* ---------- grade de edição (lançar, corrigir, conferir importação) ---------- */
  async function editor(main, ds, importado) {
    const docs = importado ? {} : Object.fromEntries((await Promise.all(ds.map((d) => P.db.get("escala", d).catch(() => null)))).map((x, i) => [ds[i], x]));
    const funcoes = importado ? importado.funcoes : [...CFG.funcoes];
    if (!importado) for (const d of ds) for (const it of docs[d]?.itens || []) if (!funcoes.some((f) => norm(f) === norm(it.f))) funcoes.push(it.f);
    // estado: [função][dia] → {nome, uid?, ext?, pend?}
    const M = {};
    for (const f of funcoes) { M[f] = {}; for (const d of ds) {
      const it = importado ? importado.mapa[f]?.[d] : (docs[d]?.itens || []).find((i) => norm(i.f) === norm(f));
      // gravado sem login (pec): se o militar já ganhou login, passa a valer o login
      const up = it?.pec && !it.uid ? US.find((u) => u.pecId === it.pec || u.id === "pec:" + it.pec) : null;
      M[f][d] = !it ? null : up ? { nome: nomeEsc(up), uid: up.id } : it.pend || it.uid || it.novoExt ? { ...it, nome: curto(it.nome) } : casar(it.nome, f); // externo é conferido de novo com a lista atual
    } }
    const verdes = importado?.verdes || new Set();
    const dl = h("div", {}, h("datalist", { id: "dl-esc" }, [...US.map(nomeEsc), ...EXT].map((n) => h("option", { value: n }))),
      // CMD DE SOS: a lista de Oficiais de Dia das Alterações
      h("datalist", { id: "dl-of" }, OFS.map((n) => h("option", { value: n }))));
    const estilo = (inp, v) => { const cor = v?.ext && !v.of; inp.style.background = cor ? VERDE : v?.pend ? "var(--warn-bg)" : ""; inp.style.color = cor ? VERDE_TXT : ""; inp.title = v?.pend ? "Nome não reconhecido: resolva ao salvar" : v?.ext ? "De fora do 3º GBM" : ""; };
    const tb = h("tbody", {}, funcoes.map((f) => h("tr", {}, h("th", { style: "white-space:nowrap;text-align:left" }, f), ds.map((d) => {
      const inp = h("input", { list: ehCmd(f) ? "dl-of" : "dl-esc", value: M[f][d]?.nome || "", style: "min-width:150px;font-size:.9em" });
      estilo(inp, M[f][d]);
      inp.onchange = () => { M[f][d] = casar(inp.value, f); if (M[f][d] && !M[f][d].pend) inp.value = M[f][d].nome; estilo(inp, M[f][d]); };
      return h("td", {}, inp);
    }))));
    const salvar = h("button", { class: "primary", onclick: async () => {
      salvar.disabled = true;
      try {
        if (!(await resolverPendentes(M, verdes))) { salvar.disabled = false; return; }
        if (!(await conferirFolga(ds, M))) { salvar.disabled = false; return; }
        await P.versaoEscala(ds, "Estado anterior ao controle de versões", { soSeVazia: true }).catch(() => {});
        const n = await gravar(ds, funcoes, M, docs);
        await P.versaoEscala(ds, importado ? "Importação da planilha" : "Edição da escala").catch((e) => P.toast("A escala foi salva, mas a versão não: " + e.message, true));
        P.toast(`${n} dia(s) salvos.`);
        location.hash = "#/semana/" + inicioSemana(ds[0]);
      } catch (er) { console.error(er); P.toast("Erro ao salvar: " + er.message, true); salvar.disabled = false; }
    } }, "Salvar");
    const pend = () => Object.values(M).flatMap((o) => Object.values(o)).filter((v) => v?.pend).length;
    main.append(
      h("div", { class: "row spread" }, h("h2", {}, importado ? "Conferir importação" : "Lançar escala"), h("a", { class: "btn", href: "#/semana/" + inicioSemana(ds[0]) }, "Voltar")),
      h("p", { class: "small muted" }, `${semanaTxt(ds)}. Escolha o militar da lista ou digite o nome. `,
        h("span", { style: `background:${VERDE};color:${VERDE_TXT};padding:0 6px;border-radius:4px` }, "Rosa"), " = Militar do Ensino; ",
        h("span", { style: "background:var(--warn-bg);padding:0 6px;border-radius:4px" }, "amarelo"), " = nome não reconhecido (ao salvar, você diz quem é). ",
        h("a", { href: "../peculio/#/externos" }, "Militares externos (Pecúlio)"), ". No CMD DE SOS, a lista é a de Oficiais de Dia das ",
        P.podeCadastrar() ? h("a", { href: "../alteracoes/#/oficiais" }, "Alterações") : "Alterações", "."),
      pend() ? h("div", { class: "note warn" }, `${pend()} nome(s) não reconhecido(s). Ao salvar, você indica quem é cada um (uma vez só: o site lembra nas próximas importações).`) : "",
      dl, h("section", { class: "panel" }, h("div", { style: "overflow-x:auto" }, h("table", { class: "t" },
        h("thead", {}, h("tr", {}, h("th", {}, "Função"), ds.map((d) => h("th", {}, ddmm(d) + " " + P.diaSemana(d).slice(0, 3))))), tb))),
      h("div", { class: "sticky-actions row" }, salvar));
  }

  // nomes não reconhecidos: quem é do efetivo ou é de fora (fica lembrado em config/escala.apelidos)
  // antes de salvar: avisa quem ficou em dias seguidos (inclui o dia antes e o dia depois da semana)
  async function conferirFolga(ds, M) {
    const viz = [P.isoAdd(ds[0], -1), P.isoAdd(ds[ds.length - 1], 1)];
    const esc = Object.fromEntries(await Promise.all(viz.map(async (d) => [d, await P.db.get("escala", d).catch(() => null)])));
    for (const d of ds) esc[d] = { itens: Object.entries(M).map(([f, o]) => o[d] && !o[d].pend ? { f, nome: o[d].nome, ...(o[d].uid ? { uid: o[d].uid } : {}) } : null).filter(Boolean) };
    const sf = semFolgaLista(ds, esc);
    if (!sf.length) return true;
    const r = await P.dialogo("Militar sem o dia de folga", h("div", { class: "lines", style: "min-width:min(520px,85vw)" },
      h("p", {}, "Estes militares ficaram escalados em dias seguidos (quem tira um dia não pode entrar no dia seguinte):"),
      h("ul", {}, sf.map((t) => h("li", {}, t)))), [["Voltar e corrigir", null], ["Salvar assim mesmo", "ok", "primary"]]);
    return r === "ok";
  }
  async function resolverPendentes(M, verdes) {
    const nomes = [...new Set(Object.values(M).flatMap((o) => Object.values(o)).filter((v) => v?.pend).map((v) => v.nome))];
    const doCmd = new Set(Object.entries(M).filter(([f]) => ehCmd(f)).flatMap(([, o]) => Object.values(o)).filter((v) => v?.pend).map((v) => v.nome));
    if (!nomes.length) return true;
    const opc = (n) => { const s = h("select", {}, h("option", { value: "" }, "— escolha —"),
      doCmd.has(n) ? h("option", { value: "OF" }, "Oficial de Dia (acrescentar à lista)") : null, h("option", { value: "EXT:DGCEP" }, "Externo · DGCEP"), h("option", { value: "EXT:CFAE" }, "Externo · CFAE"),
      verdes.has(norm(n)) ? h("option", { value: "EXT:" }, "Externo · unidade a completar") : null, US.map((u) => h("option", { value: u.id }, nomeEsc(u) + (u.semLogin ? " (sem login)" : ""))));
      // sugestão: verde na planilha → externo; senão, o mais parecido do efetivo
      const r = semPosto(n), sug = verdes.has(norm(n)) ? null : US.find((u) => norm(u.guerra) && (r.includes(norm(u.guerra)) || norm(u.guerra).includes(r)));
      s.value = sug ? sug.id : doCmd.has(n) ? "OF" : verdes.has(norm(n)) ? "EXT:" : ""; return s; };
    const sels = nomes.map((n) => [n, opc(n)]);
    const r = await P.dialogo("Quem é cada nome?", h("div", { class: "lines", style: "min-width:min(620px,85vw);max-height:60vh;overflow:auto" },
      h("p", { class: "small muted" }, "Estes nomes não bateram com o efetivo. Indique o militar do 3º GBM ou marque como externo (com a unidade): ele entra no cadastro de Militares externos do Pecúlio. O site lembra a escolha."),
      sels.map(([n, s]) => h("div", { class: "gf" }, h("b", {}, n), P.pesquisavel(s)))), [["Cancelar", null], ["Confirmar", "ok", "primary"]]);
    if (r !== "ok") return false;
    if (sels.some(([, s]) => !s.value)) { P.toast("Indique quem é cada nome (ou marque como de fora).", true); return false; }
    const apelidos = { ...(CFG.apelidos || {}) }, novosExt = [], novosOf = [];
    for (const [n, s] of sels) {
      if (s.value === "OF") { if (!nomeOf(n)) novosOf.push(n); continue; }
      if (s.value.startsWith("EXT:")) { apelidos[norm(n)] = "EXT"; if (!nomeExt(n)) novosExt.push([n, s.value.slice(4)]); continue; }
      apelidos[norm(n)] = s.value;
    }
    await P.db.set("config", "escala", { apelidos }, true); CFG.apelidos = apelidos;
    if (novosExt.length) await acrescentarExternos(novosExt);
    if (novosOf.length) await acrescentarOficiais(novosOf);
    for (const [f, o] of Object.entries(M)) for (const d of Object.keys(o)) if (o[d]?.pend) o[d] = casar(o[d].nome, f);
    return true;
  }
  async function acrescentarOficiais(nomes) {
    const atual = (await P.db.get("config", "oficiaisDia").catch(() => null))?.lista || [];
    const lista = [...new Set([...atual, ...nomes.map((n) => n.replace(/\s+/g, " ").trim())])].sort((a, b) => a.localeCompare(b, "pt-BR"));
    await P.db.set("config", "oficiaisDia", { lista }); OFS = lista;
  }
  // novos externos entram no cadastro do Pecúlio (externos/{id}); [nome, unidade] ("" = a completar)
  async function acrescentarExternos(pares) {
    for (const [n, unidade] of pares) {
      if (nomeExt(n)) continue;
      await P.db.add("externos", { ...EF.partirNome(n), unidade: unidade || "", criadoEm: P.agora(), criadoPor: P.me.id });
    }
    await carregarCfg();
  }
  async function gravar(ds, funcoes, M, docs) {
    const novosExt = [...new Set(Object.values(M).flatMap((o) => Object.values(o)).filter((v) => v?.novoExt && !nomeExt(v.nome)).map((v) => v.nome))].map((n) => [n, ""]);
    if (novosExt.length) await acrescentarExternos(novosExt);
    if (!CFG.funcoes || funcoes.some((f) => !CFG.funcoes.some((g) => norm(g) === norm(f)))) {
      const fs = [...CFG.funcoes]; for (const f of funcoes) if (!fs.some((g) => norm(g) === norm(f))) fs.push(f);
      await P.db.set("config", "escala", { funcoes: fs }, true); CFG.funcoes = fs;
    }
    let n = 0;
    for (const d of ds) {
      const itens = funcoes.map((f) => M[f][d] && { f, nome: M[f][d].nome, ...(M[f][d].uid ? (M[f][d].uid.startsWith("pec:") ? { pec: M[f][d].uid.slice(4) } : { uid: M[f][d].uid }) : {}), ...(M[f][d].ext ? { ext: true } : {}), ...(M[f][d].of ? { of: true } : {}) }).filter(Boolean);
      const ant = docs[d] || (await P.db.get("escala", d).catch(() => null));
      if (!itens.length && !ant) continue;
      for (const it of itens) { const a = (ant?.itens || []).find((x) => x.f === it.f && ehTroca(x)); if (a && a.uid && a.uid === it.uid) Object.assign(it, { troca: a.troca, mod: a.mod, orig: a.orig }); }
      const membros = [...new Set(itens.map((i) => i.uid).filter(Boolean))];
      const publicada = !!ant?.publicada;
      await P.db.set("escala", d, { data: d, itens, membros, publicada, membrosPub: publicada ? membros : [], atualizadoEm: P.agora(), atualizadoPor: P.me.id, atualizadoPorNome: P.nomeMil(P.me) }, true);
      if (publicada && P.isB1()) await sincronizarLivro(d, itens);
      n++;
    }
    return n;
  }

  /* ---------- publicar: efetivo vê, livro recebe Of de Dia e Adjunto, comunicado opcional ---------- */
  async function publicar(ds, porDia) {
    // já publicada antes (algum dia): a nova publicação é uma retificação, e o comunicado diz isso
    const jaPub = ds.some((d) => porDia[d]?.publicada || porDia[d]?.publicadaEm);
    const aviso = h("input", { type: "checkbox", checked: true });
    const r = await P.dialogo("Publicar escala", h("div", { class: "lines" },
      h("p", {}, `Publicar a escala de ${semanaTxt(ds)}? O efetivo passa a ver a escala, e no Livro de Partes o CMD DE SOS vira o Oficial de Dia e o ADJ/FISCAL o Adjunto de cada dia (o Auxiliar continua em "Designar serviço"; dias com parte já fechada não mudam).`),
      jaPub ? h("p", { class: "note warn" }, "Esta escala já foi publicada: a nova publicação sai como RETIFICAÇÃO, e o comunicado informa o efetivo das mudanças.") : null,
      h("label", { class: "ck" }, aviso, jaPub ? "Avisar o efetivo da retificação (comunicado nas Notificações)" : "Avisar o efetivo (comunicado nas Notificações)")),
      [["Cancelar", null], [jaPub ? "Publicar retificação" : "Publicar", "ok", "primary"]]);
    if (r !== "ok") return;
    const problemas = [];
    try {
      await P.versaoEscala(ds, "Estado anterior ao controle de versões", { soSeVazia: true }).catch(() => {});
      for (const d of ds) {
        const doc = porDia[d];
        await P.db.update("escala", d, { publicada: true, membrosPub: doc.membros || [], publicadaEm: P.agora(), publicadaPorNome: P.nomeMil(P.me) });
        problemas.push(...(await sincronizarLivro(d, doc.itens || [])));
      }
      // observações e assinaturas valem como estavam na publicação (o padrão pode mudar depois)
      const base = ds.find((d) => porDia[d]), rp = rodapeDe(ds, porDia);
      await P.db.set("escala", base, { rodape: { afast: porDia[base]?.rodape?.afast || [], obs: rp.obs, assin: rp.assin } }, true);
      // mudanças desde a última publicação (pelas versões guardadas)
      const ini0 = inicioSemana(ds[0]);
      const antes = jaPub ? (await P.db.list("escalaVersoes", [["ini", "==", ini0]]).catch(() => [])).sort((a, b) => b.n - a.n)
        .find((v) => Object.values(v.dias || {}).some((x) => x.publicada)) : null;
      await P.versaoEscala(ds, jaPub ? "Retificação (nova publicação)" : "Publicação")
        .catch((e) => P.toast("Publicada, mas a versão não foi guardada: " + e.message, true));
      const mud = [];
      if (antes) for (const d of ds) { const a = antes.dias?.[d]?.itens || [], b = porDia[d]?.itens || [];
        for (const f of [...new Set([...a, ...b].map((i) => i.f))]) { const x = a.find((i) => i.f === f), y = b.find((i) => i.f === f);
          if (curto(x?.nome || "") !== curto(y?.nome || "")) mud.push(`${ddmm(d)} (${dsem(d).toLowerCase()}) · ${f}: ${x ? curto(x.nome) : "—"} → ${y ? curto(y.nome) : "—"}`); } }
      const nv = Math.max(0, ...(await Promise.all(ds.map((d) => P.db.get("escala", d).catch(() => null)))).map((x) => x?.versao || 0));
      if (aviso.checked) {
        const dest = US.map((u) => u.id);
        await P.db.add("notificacoes", { tipo: "comunicado",
          titulo: jaPub ? `Escala de serviço RETIFICADA: ${ddmm(ds[0])} a ${ddmm(ds[ds.length - 1])}` : `Escala de serviço publicada: ${ddmm(ds[0])} a ${ddmm(ds[ds.length - 1])}`,
          texto: jaPub
            ? `A escala de serviço ordinário de ${semanaTxt(ds)} foi RETIFICADA${nv ? " (versão " + nv + ")" : ""}. Confira os seus serviços na aba Escala.` +
              (mud.length ? `\n\nMudanças em relação à publicação anterior:\n${mud.slice(0, 30).map((m) => "• " + m).join("\n")}${mud.length > 30 ? `\n… e mais ${mud.length - 30}.` : ""}` : "")
            : `A escala de serviço ordinário de ${semanaTxt(ds)} está publicada no portal, na aba Escala. Confira os seus serviços.`,
          alvoTexto: "Todo o efetivo", destinatarios: dest, leituras: {}, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
      }
      if (problemas.length) await P.dialogo("Publicada, com avisos", h("div", { class: "lines" }, h("p", {}, "A escala foi publicada. No Livro de Partes:"),
        h("ul", {}, problemas.map((p) => h("li", {}, p)))), [["Ok", "ok", "primary"]]);
      else P.toast("Escala publicada.");
      rota(P.$("#main"));
    } catch (er) { console.error(er); P.toast("Erro ao publicar: " + er.message, true); }
  }
  // grava Of de Dia (CMD DE SOS) e Adjunto (ADJ/FISCAL) em servico/{dia}; não mexe em parte já fechada
  async function sincronizarLivro(d, itens) {
    const avisos = [];
    const of = itens.find((i) => ehCmd(i.f)), adj = itens.find((i) => ehAdj(i.f));
    const parte = await P.db.get("partes", d).catch(() => null);
    if (parte && parte.status && parte.status !== "aberta") return [`${P.dataBR(d)}: a parte já está em "${parte.status}", designação não alterada.`];
    const sv = (await P.db.get("servico", d).catch(() => null)) || {};
    // no livro, o nome completo (com o quadro), como nas demais designações
    const pessoa = (i) => { if (!i?.uid) return null; const u = US.find((x) => x.id === i.uid); return { uid: i.uid, nome: u ? P.nomeMil(u) : i.nome }; };
    const doc = { data: d, ofDia: pessoa(of) || sv.ofDia || null, adjunto: pessoa(adj) || sv.adjunto || null, auxiliar: sv.auxiliar || null };
    if (of && !of.uid) avisos.push(`${P.dataBR(d)}: CMD DE SOS (${of.nome}) sem login no portal; designe o Oficial de Dia em "Designar serviço".`);
    if (adj && !adj.uid) avisos.push(`${P.dataBR(d)}: ADJ/FISCAL (${adj.nome}) sem login no portal; designe o Adjunto em "Designar serviço".`);
    const mudou = doc.ofDia?.uid !== sv.ofDia?.uid || doc.adjunto?.uid !== sv.adjunto?.uid;
    if (!mudou) return avisos;
    doc.membros = [doc.ofDia?.uid, doc.adjunto?.uid, doc.auxiliar?.uid].filter(Boolean);
    doc.atualizadoEm = P.agora(); doc.atualizadoPor = P.me.id;
    if (!sv.numero && doc.ofDia) doc.numero = await P.db.proximoNumero(+d.slice(0, 4));
    await P.db.set("servico", d, doc, true);
    return avisos;
  }

  /* ---------- importar a planilha (xlsx, xls ou csv) ---------- */
  async function importar(main) {
    const arq = h("input", { type: "file", accept: ".xlsx,.xls,.csv" });
    const msg = h("div", {});
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Importar planilha da escala"), h("a", { class: "btn", href: "#/" }, "Voltar")),
      h("section", { class: "panel" }, h("div", { class: "lines" },
        h("p", { class: "small muted" }, "Use a planilha da escala ordinária como está: as funções na primeira coluna e as datas (dd/mm/aaaa) numa linha, uma coluna por dia. \"XXX\" fica vazio. Nomes pintados de verde são sugeridos como de fora do 3º GBM. Depois de ler, você confere tudo na grade antes de salvar."),
        h("label", { class: "f" }, "Arquivo (Excel ou CSV)", arq), msg)));
    arq.onchange = async () => {
      const f = arq.files[0]; if (!f) return;
      msg.replaceChildren(h("p", { class: "muted" }, "Lendo…"));
      try {
        const linhas = await lerPlanilha(f);
        const imp = interpretar(linhas);
        main.replaceChildren(); await editor(main, imp.dias, imp);
      } catch (er) { console.error(er); msg.replaceChildren(h("div", { class: "note warn" }, er.message)); }
    };
  }
  // devolve linhas: [[{v: texto|Date, verde: bool}]]
  async function lerPlanilha(f) {
    if (/\.csv$/i.test(f.name)) {
      const txt = new TextDecoder().decode(await P.lerArquivo(f)).replace(/^﻿/, "");
      const sep = (txt.split("\n")[0].match(/;/g) || []).length >= (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
      return txt.split(/\r?\n/).map((l) => l.split(sep).map((c) => ({ v: c.replace(/^"|"$/g, "").trim() })));
    }
    await P.load(P.ROOT + "assets/vendor/xlsx.full.min.js");
    const wb = XLSX.read(await P.lerArquivo(f), { type: "array", cellStyles: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rg = XLSX.utils.decode_range(ws["!ref"]);
    const out = [];
    for (let r = rg.s.r; r <= rg.e.r; r++) {
      const linha = [];
      for (let c = rg.s.c; c <= rg.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        const cor = cell?.s?.fgColor?.rgb || cell?.s?.bgColor?.rgb || "";
        let v = cell ? String(cell.w ?? cell.v ?? "").trim() : "";
        // data: pelo número de série (sem fuso horário)
        if (cell?.t === "n" && cell.z && XLSX.SSF.is_date(cell.z)) { const k = XLSX.SSF.parse_date_code(cell.v); v = `${P.pad(k.d)}/${P.pad(k.m)}/${k.y}`; }
        linha.push({ v, verde: verdeRGB(cor) });
      }
      out.push(linha);
    }
    return out;
  }
  const verdeRGB = (rgb) => { const m = String(rgb).slice(-6).match(/^([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})$/i); if (!m) return false;
    const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16)); return g > 150 && g > r + 40 && g > b + 40; };
  const paraISO = (v) => {
    if (v instanceof Date) return `${v.getFullYear()}-${P.pad(v.getMonth() + 1)}-${P.pad(v.getDate())}`;
    const m = String(v).match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (!m) return null;
    const y = m[3].length === 2 ? "20" + m[3] : m[3];
    return `${y}-${P.pad(+m[2])}-${P.pad(+m[1])}`;
  };
  function interpretar(linhas) {
    // linha das datas: a primeira com 3 ou mais datas
    const iDatas = linhas.findIndex((l) => l.filter((c) => paraISO(c.v)).length >= 3);
    if (iDatas < 0) throw new Error("Não encontrei a linha das datas (dd/mm/aaaa) na planilha.");
    const cols = linhas[iDatas].map((c, j) => [j, paraISO(c.v)]).filter(([, d]) => d);
    const colFunc = Math.max(0, cols[0][0] - 1);
    const dias = cols.map(([, d]) => d);
    const funcoes = [], mapa = {}, verdes = new Set();
    const SEMANA = /^(SEG|TER|QUA|QUI|SEX|SAB|DOM)/;
    for (const l of linhas.slice(iDatas + 1)) {
      const f = String(l[colFunc]?.v || "").replace(/\s+/g, " ").trim();
      const temNome = cols.some(([j]) => String(l[j]?.v || "").trim());
      if (!temNome) continue;
      if (!f && cols.every(([j]) => SEMANA.test(norm(l[j]?.v)))) continue; // linha dos dias da semana
      if (!f) continue;
      const fn = CFG.funcoes.find((g) => norm(g) === norm(f)) || f;
      funcoes.push(fn); mapa[fn] = {};
      for (const [j, d] of cols) {
        const c = l[j] || {};
        const v = casar(c.v instanceof Date ? "" : c.v, fn);
        // pintado de verde e fora do efetivo: entra como externo (vai para a lista ao salvar); no CMD DE SOS, pergunta (lista de Oficiais de Dia)
        if (v && c.verde) { verdes.add(norm(v.nome)); if (v.pend && !ehCmd(fn)) { delete v.pend; v.ext = true; v.novoExt = true; } }
        mapa[fn][d] = v;
      }
    }
    if (!funcoes.length) throw new Error("Não encontrei as funções (primeira coluna) abaixo da linha das datas.");
    return { dias, funcoes, mapa, verdes };
  }

  // a antiga tela da lista de externos agora é a aba do Pecúlio
  function telaExternos() { location.replace("../peculio/#/externos"); }
})();
