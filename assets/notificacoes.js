/* Módulo Notificações.
   notificacoes/{id}, dois tipos:
   - memorando: o memorando emitido nas Alterações, enviado ao militar. Ele dá ciente (o prazo conta daí),
     baixa o PDF e responde com a justificativa (texto + anexos). O sistema só registra; a decisão é fora do portal.
   - comunicado: aviso do Comando/B1 para todo o efetivo ou por posto/graduação, com confirmação de leitura.
   Comando e B1 enviam e acompanham; o militar vê só as suas (campo destinatarios). Depende de P, LC, PV. */
(function () {
  const { h } = P;
  const NT = (window.NotApp = {});
  let US = [], TEL = null;

  NT.inicio = async function (main) {
    if (P.isVol()) return main.append(h("div", { class: "note warn" }, "Este módulo é do efetivo, do Comando e da B1."));
    await LC.carregarCfg();
    US = await P.usuarios();
    LC.setUsers(US); LC.datalists(US);
    const go = () => { window.scrollTo(0, 0); rota(main); };
    window.onhashchange = go; go();
  };
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (hs[0] === "n" && hs[1]) return detalhe(main, hs[1]);
    if (hs[0] === "novo" && P.isB1()) return novoComunicado(main);
    if (hs[0] === "memorandos" && P.isB1()) return listaStaff(main, "memorando");
    if (hs[0] === "comunicados" && P.isB1()) return listaStaff(main, "comunicado");
    return minhas(main);
  }

  /* ---------- utilitários ---------- */
  const agora = () => new Date().toISOString();
  const somaHoras = (iso, hrs) => new Date(new Date(iso).getTime() + hrs * 3600e3).toISOString();
  const urlPortal = () => new URL(P.ROOT + "notificacoes/", location.href).href;
  // situação do memorando
  NT.situacao = (n) => !n.cienteEm ? ["Aguardando ciente", "warn"]
    : n.resposta ? [n.prazoAte && n.resposta.em > n.prazoAte ? "Respondido fora do prazo" : "Respondido", "ok"]
    : n.prazoAte && agora() > n.prazoAte ? ["Prazo vencido", "red"]
    : ["Aguardando justificativa", "warn"];
  const pendenteParaMim = (n) => n.tipo === "memorando" ? !n.resposta : !(n.leituras || {})[P.me.id];
  const chipSit = (n) => {
    if (n.tipo === "comunicado") {
      const lidos = Object.keys(n.leituras || {}).length, tot = (n.destinatarios || []).length;
      return h("span", { class: "chip " + (lidos >= tot ? "ok" : "info") }, `Lido por ${lidos} de ${tot}`);
    }
    const [t, c] = NT.situacao(n); return h("span", { class: "chip " + c }, t);
  };
  const abas = (atual) => !P.isB1() ? "" : h("div", { class: "row", style: "gap:6px" },
    [["minhas", "#/", "Minhas"], ["memorandos", "#/memorandos", "Memorandos enviados"], ["comunicados", "#/comunicados", "Comunicados"]]
      .map(([k, href, t]) => h("a", { class: "btn" + (k === atual ? " primary" : ""), href }, t)));
  // telefones (pecúlio, só B1 e Comando leem)
  async function telefones() {
    if (!TEL) TEL = Object.fromEntries((await P.db.list("peculio").catch(() => [])).filter((p) => p.uid && p.telefone).map((p) => [p.uid, p.telefone]));
    return TEL;
  }
  const linkZap = (tel, msg) => {
    let d = String(tel || "").replace(/\D/g, "");
    if (!d) return null;
    if (!d.startsWith("55")) d = "55" + d;
    return h("a", { class: "btn ghost", href: `https://wa.me/${d}?text=${encodeURIComponent(msg)}`, target: "_blank", rel: "noopener" }, "Avisar no WhatsApp");
  };
  const msgZap = (n) => n.tipo === "memorando"
    ? `Portal do 3º GBM: você recebeu o Memorando nº ${n.numero} (${n.assunto || "notificação"}). Entre no portal, dê o ciente e responda no prazo: ${urlPortal()}`
    : `Portal do 3º GBM: novo comunicado "${n.titulo}". Leia e confirme a leitura no portal: ${urlPortal()}`;
  // texto do memorando (o mesmo do PDF)
  NT.corpoMemorando = (n) => {
    const prazo = +n.prazo || 48, c = n.ctx || {};
    return `Solicita-se a Vossa Senhoria que forneça, no prazo de ${prazo} (${P.extenso(prazo, false)}) horas, informações acerca ${n.acerca || "___"}, conforme registrado no Livro de Partes do Oficial de Dia, na Parte nº ${c.numeroParte || "___"}, de ${P.dataExt(c.data).replace(/ de \d{4}$/, "")}.`;
  };

  /* ---------- envio do memorando (chamado pelas Alterações) ---------- */
  NT.enviarMemorando = async function (p, a) {
    const u = LC.acharUsuario(p.destino);
    if (!u) throw new Error("O destinatário do memorando não tem login no portal. Use a via em papel.");
    const n = {
      tipo: "memorando", para: u.id, paraNome: P.nomeMil(u), destinatarios: [u.id],
      numero: p.numero, assunto: p.assunto, acerca: p.acerca, prazo: +p.prazo || 48, data: p.data,
      prov: p, alteracaoId: a.id, provId: p.id,
      ctx: { data: a.data, numeroParte: a.numeroParte, ofDia: a.ofDia, letra: a.letra, texto: a.texto },
      criadoEm: agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me),
    };
    const r = await P.db.add("notificacoes", n);
    return { id: r?.id || r, usuario: u };
  };

  /* ---------- minhas notificações ---------- */
  async function minhas(main) {
    main.append(abas("minhas"), h("h2", {}, "Minhas notificações"));
    const box = h("div", {}, h("p", { class: "muted" }, "Carregando…"));
    main.append(box);
    const ls = (await P.db.list("notificacoes", [["destinatarios", "array-contains", P.me.id]]).catch(() => []))
      .sort((a, b) => (pendenteParaMim(a) !== pendenteParaMim(b) ? (pendenteParaMim(a) ? -1 : 1) : a.criadoEm < b.criadoEm ? 1 : -1));
    if (!ls.length) return box.replaceChildren(h("section", { class: "panel" }, h("p", { class: "muted" }, "Você não tem notificações.")));
    box.replaceChildren(h("section", { class: "panel" }, h("div", { class: "lines" }, ls.map((n) => {
      const pend = pendenteParaMim(n);
      const sit = n.tipo === "comunicado" ? h("span", { class: "chip " + (pend ? "warn" : "ok") }, pend ? "Não lido" : "Lido") : chipSit(n);
      return h("a", { class: "item", href: "#/n/" + n.id, style: "text-decoration:none;color:inherit" + (pend ? ";border-left:4px solid var(--brand)" : "") },
        h("div", { class: "row spread" },
          h("div", {}, h("b", {}, n.tipo === "memorando" ? `Memorando nº ${n.numero} · ${n.assunto || ""}` : n.titulo),
            h("div", { class: "small muted" }, `${P.horaBR(n.criadoEm)} · ${n.criadoPorNome}`)),
          sit));
    }))));
  }

  /* ---------- listas do Comando e da B1 ---------- */
  async function listaStaff(main, tipo) {
    main.append(abas(tipo === "memorando" ? "memorandos" : "comunicados"),
      h("div", { class: "row spread" }, h("h2", {}, tipo === "memorando" ? "Memorandos enviados" : "Comunicados"),
        tipo === "comunicado" ? h("a", { class: "btn primary", href: "#/novo" }, "+ Novo comunicado") : null),
      tipo === "memorando" ? h("p", { class: "small muted" }, "O memorando é emitido nas Alterações e enviado ao militar pelo botão \"Enviar ao militar\" na providência.") : "");
    const box = h("div", {}, h("p", { class: "muted" }, "Carregando…"));
    main.append(box);
    const todas = (await P.db.list("notificacoes", [["tipo", "==", tipo]])).sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
    const fSit = h("select", {}, ["", "Aguardando ciente", "Aguardando justificativa", "Prazo vencido", "Respondido"].map((s) => h("option", { value: s }, s || "Todas")));
    const fTxt = h("input", { type: "search", placeholder: tipo === "memorando" ? "Nº, militar, assunto…" : "Título ou texto" });
    const tab = h("div", {});
    const mostrar = () => {
      const t = LC.semAcento(fTxt.value.trim());
      const ls = todas.filter((n) => (!fSit.value || NT.situacao(n)[0].startsWith(fSit.value))
        && (!t || LC.semAcento([n.numero, n.paraNome, n.assunto, n.acerca, n.titulo, n.texto].join(" ")).includes(t)));
      tab.replaceChildren(!ls.length ? h("p", { class: "muted" }, "Nada encontrado.") : h("div", { style: "overflow-x:auto" }, h("table", {},
        h("thead", {}, h("tr", {}, (tipo === "memorando" ? ["Nº", "Militar", "Enviado", "Ciente", "Prazo até", "Situação"] : ["Título", "Para", "Enviado", "Leitura"]).map((c) => h("th", {}, c)))),
        h("tbody", {}, ls.map((n) => h("tr", { style: "cursor:pointer", onclick: () => (location.hash = "#/n/" + n.id) },
          ...(tipo === "memorando"
            ? [h("td", { class: "mono" }, h("a", { href: "#/n/" + n.id }, n.numero)), h("td", {}, n.paraNome), h("td", { class: "small" }, P.horaBR(n.criadoEm)),
               h("td", { class: "small" }, n.cienteEm ? P.horaBR(n.cienteEm) : "—"), h("td", { class: "small" }, n.prazoAte ? P.horaBR(n.prazoAte) : "—"), h("td", {}, chipSit(n))]
            : [h("td", {}, h("a", { href: "#/n/" + n.id }, n.titulo)), h("td", { class: "small" }, n.alvoTexto || ""), h("td", { class: "small" }, P.horaBR(n.criadoEm)), h("td", {}, chipSit(n))])))))));
    };
    fSit.onchange = mostrar; fTxt.oninput = mostrar;
    box.replaceChildren(h("section", { class: "panel" }, h("div", { class: "gf" },
      tipo === "memorando" ? h("label", { class: "f" }, "Situação", fSit) : null, h("label", { class: "f" }, "Buscar", fTxt)), tab));
    mostrar();
  }

  /* ---------- novo comunicado ---------- */
  async function novoComunicado(main) {
    const titulo = h("input", { placeholder: "Ex.: Instrução de APH na sexta-feira" });
    const texto = h("textarea", { rows: 8 });
    const efetivo = US.filter((u) => P.perfilDe(u) !== "voluntario" && u.posto !== "VOL CIVIL");
    const postos = P.POSTOS.filter((p) => p !== "VOL CIVIL" && efetivo.some((u) => u.posto === p));
    const rTodos = h("input", { type: "radio", name: "alvo", checked: true }), rPostos = h("input", { type: "radio", name: "alvo" });
    const cks = postos.map((p) => [p, h("input", { type: "checkbox" })]);
    const grupos = [["Oficiais", (p) => P.POSTOS.indexOf(p) <= P.POSTOS.indexOf("ASP OF")], ["Praças", (p) => P.POSTOS.indexOf(p) > P.POSTOS.indexOf("ASP OF")]];
    const conta = h("p", { class: "small muted" });
    const dest = () => rTodos.checked ? efetivo : efetivo.filter((u) => cks.some(([p, c]) => c.checked && u.posto === p));
    const upd = () => { conta.textContent = `Será enviado a ${dest().length} militar(es) com login.`; };
    [rTodos, rPostos, ...cks.map(([, c]) => c)].forEach((e) => (e.onchange = () => { if (e.type === "checkbox" && e.checked) rPostos.checked = true; upd(); }));
    upd();
    main.append(abas("comunicados"),
      h("div", { class: "row spread" }, h("h2", {}, "Novo comunicado"), h("a", { class: "btn", href: "#/comunicados" }, "Voltar")),
      h("section", { class: "panel" }, h("div", { class: "lines" },
        h("label", { class: "f" }, "Título", titulo), h("label", { class: "f" }, "Texto", texto),
        h("div", {}, h("b", {}, "Para"),
          h("label", { class: "ck" }, rTodos, "Todo o efetivo"),
          h("label", { class: "ck" }, rPostos, "Por posto/graduação:"),
          h("div", { class: "row", style: "gap:6px;margin-left:24px" },
            grupos.map(([g, f]) => h("button", { type: "button", class: "ghost", onclick: () => { cks.forEach(([p, c]) => (c.checked = f(p))); rPostos.checked = true; upd(); } }, "Só " + g.toLowerCase())),
            cks.map(([p, c]) => h("label", { class: "ck" }, c, p)))),
        conta)),
      h("div", { class: "sticky-actions row" }, h("button", { class: "primary", onclick: async () => {
        const us = dest();
        if (!titulo.value.trim() || !texto.value.trim()) return P.toast("Preencha o título e o texto.", true);
        if (!us.length) return P.toast("Escolha para quem enviar.", true);
        if (!confirm(`Enviar o comunicado a ${us.length} militar(es)?`)) return;
        try {
          const alvoTexto = rTodos.checked ? "Todo o efetivo" : cks.filter(([, c]) => c.checked).map(([p]) => p).join(", ");
          const r = await P.db.add("notificacoes", { tipo: "comunicado", titulo: titulo.value.trim(), texto: texto.value.trim(), alvoTexto,
            destinatarios: us.map((u) => u.id), leituras: {}, criadoEm: agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
          P.toast("Comunicado enviado."); location.hash = "#/n/" + (r?.id || r);
        } catch (er) { P.toast("Erro ao enviar: " + er.message, true); }
      } }, "Enviar comunicado")));
  }

  /* ---------- detalhe ---------- */
  async function detalhe(main, id) {
    const n = await P.db.get("notificacoes", id).catch(() => null);
    if (!n) return main.append(h("div", { class: "note warn" }, "Notificação não encontrada."), h("a", { class: "btn", href: "#" }, "Voltar"));
    const souDest = (n.destinatarios || []).includes(P.me.id);
    const recarregar = () => rota(main.parentNode);
    main.append(h("div", { class: "row spread" }, h("h2", {}, n.tipo === "memorando" ? "Memorando nº " + n.numero : "Comunicado"),
      h("a", { class: "btn", href: souDest || !P.isB1() ? "#" : n.tipo === "memorando" ? "#/memorandos" : "#/comunicados" }, "Voltar")));
    if (n.tipo === "comunicado") return comunicado(main, n, souDest, recarregar);
    return memorando(main, n, souDest, recarregar);
  }

  function comunicado(main, n, souDest, recarregar) {
    const lido = (n.leituras || {})[P.me.id];
    main.append(h("section", { class: "panel" },
      h("h3", {}, n.titulo), h("div", { class: "small muted" }, `${P.horaBR(n.criadoEm)} · ${n.criadoPorNome}` + (P.isB1() ? ` · para: ${n.alvoTexto || ""}` : "")),
      h("div", { style: "white-space:pre-wrap;margin-top:12px;font-size:1.05em" }, n.texto)));
    if (souDest) main.append(lido ? h("div", { class: "note" }, `Você confirmou a leitura em ${P.horaBR(lido)}.`)
      : h("div", { class: "sticky-actions row" }, h("button", { class: "primary", onclick: async () => {
          try { await P.db.update("notificacoes", n.id, { ["leituras." + P.me.id]: agora() }); P.toast("Leitura confirmada."); recarregar(); }
          catch (er) { P.toast("Erro: " + er.message, true); }
        } }, "Li e estou ciente")));
    if (P.isB1()) acompanharComunicado(main, n);
  }
  async function acompanharComunicado(main, n) {
    const tel = await telefones();
    const ls = (n.destinatarios || []).map((uid) => ({ uid, u: US.find((x) => x.id === uid), em: (n.leituras || {})[uid] }))
      .sort((a, b) => (!!a.em === !!b.em ? P.ordemMil(a.u || {}, b.u || {}) : a.em ? 1 : -1));
    main.append(h("section", { class: "panel" }, h("h3", {}, `Leitura: ${ls.filter((x) => x.em).length} de ${ls.length}`),
      h("div", { style: "overflow-x:auto" }, h("table", {}, h("tbody", {}, ls.map((x) => h("tr", {},
        h("td", {}, x.u ? P.nomeMil(x.u) : "(acesso excluído)"),
        h("td", {}, x.em ? h("span", { class: "chip ok" }, "Lido " + P.horaBR(x.em)) : h("span", { class: "chip warn" }, "Não lido")),
        h("td", {}, !x.em ? linkZap(tel[x.uid], msgZap(n)) : null)))))),
      P.isAdmin() ? h("div", { class: "row", style: "margin-top:10px" }, botaoExcluir(n)) : null));
  }

  function memorando(main, n, souDest, recarregar) {
    const em = LC.cfg().docEmitente || {};
    const [sit, cor] = NT.situacao(n);
    main.append(
      h("section", { class: "panel" },
        h("div", { class: "row spread" }, h("h3", {}, `Assunto: ${n.assunto || ""}`), h("span", { class: "chip " + cor }, sit)),
        h("div", { class: "small muted" }, `Da: ${[em.posto, em.nome].filter(Boolean).join(" ")}${em.funcao ? " – " + em.funcao : ""} · Ao: ${n.paraNome} · ${P.dataBR(n.data)}`),
        h("p", { style: "margin-top:12px;font-size:1.05em" }, NT.corpoMemorando(n)),
        n.ctx?.texto ? h("div", { class: "note small" }, h("b", {}, `Item ${n.ctx.letra ? n.ctx.letra + ") " : ""}registrado na parte: `), n.ctx.texto) : null,
        h("div", { class: "small muted" }, n.cienteEm ? `Ciente em ${P.horaBR(n.cienteEm)} · prazo até ${P.horaBR(n.prazoAte)}` : `Prazo: ${n.prazo} horas a partir do ciente.`)));
    // o militar notificado
    if (souDest) {
      if (!n.cienteEm) main.append(h("div", { class: "note warn" }, "Confirme o recebimento. O prazo de ", h("b", {}, `${n.prazo} horas`), " começa a contar a partir do ciente."),
        h("div", { class: "sticky-actions row" }, h("button", { class: "primary", onclick: async () => {
          if (!confirm(`Dar ciente do Memorando nº ${n.numero}? O prazo de ${n.prazo} horas começa agora.`)) return;
          const t = agora();
          try { await P.db.update("notificacoes", n.id, { cienteEm: t, prazoAte: somaHoras(t, +n.prazo || 48) }); P.toast("Ciente registrado."); recarregar(); }
          catch (er) { P.toast("Erro: " + er.message, true); }
        } }, "Dar ciente (recebi o memorando)")));
      else {
        main.append(h("div", { class: "row" }, h("button", { onclick: () => PV.gerar(n.prov, { ...n.ctx, cienteEm: n.cienteEm }, { leitura: true }) }, "Baixar memorando (PDF)")));
        main.append(n.resposta ? resposta(n) : formResposta(n, recarregar));
      }
    } else if (n.resposta) main.append(resposta(n));
    if (P.isB1()) acompanharMemorando(main, n);
  }
  function formResposta(n, recarregar) {
    const txt = h("textarea", { rows: 7, placeholder: "Escreva sua justificativa." });
    const arq = h("input", { type: "file", accept: "image/*,application/pdf", multiple: true });
    const vencido = n.prazoAte && agora() > n.prazoAte;
    return h("section", { class: "panel" }, h("h3", {}, "Justificativa"),
      vencido ? h("div", { class: "note warn" }, "O prazo venceu. Você ainda pode enviar; ficará registrado como fora do prazo.") : null,
      h("div", { class: "lines" }, h("label", { class: "f" }, "Texto", txt),
        h("label", { class: "f" }, "Anexos (opcional: foto ou PDF, ex.: atestado)", arq),
        h("p", { class: "small muted" }, "Depois de enviada, a justificativa não pode ser alterada. Só o Comando e a B1 a leem."),
        h("div", { class: "row" }, h("button", { class: "primary", onclick: async (ev) => {
          if (!txt.value.trim()) return P.toast("Escreva a justificativa.", true);
          if (!confirm("Enviar a justificativa? Depois não dá para alterar.")) return;
          ev.target.disabled = true;
          try {
            P.toast("Enviando…");
            const anexos = [];
            for (const f of arq.files) {
              if (f.type === "application/pdf") {
                const bytes = await P.lerArquivo(f);
                if (bytes.length > 6e6) throw new Error(`${f.name}: PDF maior que 6 MB.`);
                anexos.push({ blob: await P.db.putBlob(bytes, { notif: n.id, nome: f.name, mime: "application/pdf", tipo: "justificativa" }), nome: f.name, mime: "application/pdf" });
              } else {
                const im = await P.comprimirImagem(f);
                anexos.push({ blob: await P.db.putBlob(im.bytes, { notif: n.id, nome: f.name, mime: "image/jpeg", tipo: "justificativa" }), nome: f.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg" });
              }
            }
            await P.db.update("notificacoes", n.id, { resposta: { texto: txt.value.trim(), anexos, em: agora() } });
            P.toast("Justificativa enviada."); recarregar();
          } catch (er) { console.error(er); ev.target.disabled = false; P.toast("Erro ao enviar: " + er.message, true); }
        } }, "Enviar justificativa"))));
  }
  function resposta(n) {
    const r = n.resposta;
    return h("section", { class: "panel" }, h("h3", {}, "Justificativa"),
      h("div", { class: "small muted" }, `Enviada em ${P.horaBR(r.em)}` + (n.prazoAte && r.em > n.prazoAte ? " (fora do prazo)" : "")),
      h("div", { style: "white-space:pre-wrap;margin-top:10px" }, r.texto),
      (r.anexos || []).length ? h("div", { class: "row", style: "margin-top:10px" }, r.anexos.map((f) => h("button", { class: "ghost", onclick: async () => {
        try { P.toast("Abrindo…"); P.baixar(await P.db.getBlob(f.blob), f.nome, f.mime); } catch (er) { P.toast("Erro: " + er.message, true); }
      } }, "📎 " + f.nome))) : null);
  }
  async function acompanharMemorando(main, n) {
    const tel = await telefones();
    main.append(h("section", { class: "panel" }, h("h3", {}, "Acompanhamento"),
      h("div", { class: "small" }, `Enviado por ${n.criadoPorNome} em ${P.horaBR(n.criadoEm)}.`),
      h("div", { class: "row", style: "margin-top:10px" },
        !n.resposta ? linkZap(tel[n.para], msgZap(n)) || h("span", { class: "small muted" }, "Sem telefone no pecúlio para o aviso por WhatsApp.") : null,
        n.alteracaoId && P.podeCadastrar() ? h("a", { class: "btn ghost", href: P.ROOT + "alteracoes/#/ver/" + n.alteracaoId }, "Ver a alteração") : null,
        P.isAdmin() ? botaoExcluir(n) : null)));
  }
  function botaoExcluir(n) {
    return h("button", { class: "ghost danger", onclick: async () => {
      if (!confirm("Excluir esta notificação? Ela some para o militar.")) return;
      const conf = prompt('Para confirmar, digite EXCLUIR');
      if ((conf || "").trim().toUpperCase() !== "EXCLUIR") return P.toast("Exclusão cancelada.", true);
      try {
        for (const f of n.resposta?.anexos || []) await P.db.delBlob(f.blob).catch(() => {});
        await P.db.del("notificacoes", n.id); P.toast("Excluída."); location.hash = n.tipo === "memorando" ? "#/memorandos" : "#/comunicados";
      } catch (er) { P.toast("Erro: " + er.message, true); }
    } }, "Excluir");
  }

  /* pendências do militar (para o Início) */
  NT.pendentes = async () => (await P.db.list("notificacoes", [["destinatarios", "array-contains", P.me.id]]).catch(() => [])).filter(pendenteParaMim);
})();
