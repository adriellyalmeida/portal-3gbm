/* Providências de uma alteração: Ciente, Despacho, Memorando, Cópia autêntica.
   Memorando e Cópia autêntica geram PDF no modelo do 3º GBM, preenchido com os dados da alteração,
   com numeração anual automática (config/numMemorando, config/numCopia).
   Usado pelo módulo Alterações (livro físico) e pelo Livro de Partes digital. Depende de P, LC e LivroPDF. */
(function () {
  const { h } = P;
  const PV = (window.PV = {});
  PV.TIPOS = ["Ciente", "Despacho", "Memorando", "Cópia autêntica"];
  const SIT = ["Pendente", "Concluída"];
  const MES = (iso) => { const d = new Date(iso + "T12:00:00"); const m = P.MESES[d.getMonth()]; return `${d.getDate()} de ${m[0].toUpperCase() + m.slice(1)} de ${d.getFullYear()}`; };

  PV.nova = (tipo, ctx) => {
    const cfg = LC.cfg(), p = { id: P.uid(), tipo, data: P.hoje(), situacao: tipo === "Ciente" ? "Concluída" : "Pendente", numero: "", destino: "", descricao: "", porUid: P.me.id, porNome: P.nomeMil(P.me), porAdmin: P.isAdmin() };
    if (tipo === "Ciente") { const em = cfg.docEmitente || {}; p.por = P.isAdmin() ? P.nomeMil(P.me) : [em.posto, em.nome].filter(Boolean).join(" "); }
    if (tipo === "Memorando") Object.assign(p, { assunto: "JUSTIFICATIVA", prazo: 48, acerca: "" });
    if (tipo === "Cópia autêntica") Object.assign(p, { destino: cfg.copiaDestino || "", letra: (ctx.letra || "").toUpperCase(), texto: ctx.texto || "" });
    return p;
  };
  PV.rotulo = (p) => p.tipo + (p.numero ? " " + p.numero : "") + (p.tipo !== "Ciente" && p.situacao === "Concluída" ? " ✓" : "");
  PV.resumo = (p) => [p.tipo === "Ciente" ? p.por : p.destino, p.assunto && p.tipo === "Memorando" ? p.assunto : "", p.descricao || p.acerca || ""].filter(Boolean).join(" · ");
  PV.chips = (provs) => (provs || []).map((p) => h("span", { class: "chip " + (p.tipo === "Ciente" || p.situacao === "Concluída" ? "ok" : "warn"),
    title: PV.resumo(p) }, PV.rotulo(p)));

  /* editor: provs (array, alterado no lugar) · ctx: {data, numeroParte, ofDia, letra, texto}
     opts.persistir(): grava a alteração (chamado depois de numerar um documento) · opts.leitura: só mostra */
  PV.editor = function (provs, ctxFn, opts = {}) {
    const box = h("div", { class: "lines" });
    const draw = () => {
      box.replaceChildren();
      if (!provs.length) box.append(h("p", { class: "muted small" }, "Nenhuma providência."));
      provs.forEach((p, i) => box.append(item(p, i)));
      if (!opts.leitura) box.append(h("div", { class: "row" }, (opts.tipos || PV.TIPOS).map((t) => h("button", { type: "button", onclick: () => { provs.push(PV.nova(t, ctxFn())); draw(); opts.onChange?.(); } }, "+ " + t))));
    };
    const item = (p, i) => {
      const ro = !!opts.leitura;
      const campo = (k, el) => { el.value = p[k] ?? ""; el.disabled = ro; el.oninput = el.onchange = () => { p[k] = el.type === "number" ? +el.value : el.value; opts.onChange?.(); }; return el; };
      const lb = (t, el) => h("label", { class: "f" }, t, el);
      const corpo = [];
      if (p.tipo === "Ciente") {
        corpo.push(h("div", { class: "gf" }, lb("Data", campo("data", h("input", { type: "date" }))), lb("Ciente de", campo("por", h("input", { list: "dl-of" })))),
          lb("Observação", campo("descricao", h("input", {}))));
      } else {
        const g = [lb("Data", campo("data", h("input", { type: "date" }))), lb("Situação", campo("situacao", h("select", {}, SIT.map((t) => h("option", { value: t }, t)))))];
        if (p.tipo !== "Despacho") g.unshift(lb("Nº", campo("numero", h("input", { placeholder: "Automático ao gerar" }))));
        corpo.push(h("div", { class: "gf" }, g));
        if (p.tipo === "Despacho") corpo.push(lb("Encaminhado a", campo("destino", h("input", { list: "dl-mil", placeholder: "Ex.: Seção B4; 2º SGT BM Fulano" }))), lb("Teor do despacho", campo("descricao", h("textarea", { rows: 2 }))));
        if (p.tipo === "Memorando") corpo.push(
          h("div", { class: "gf" }, lb("Ao (militar)", campo("destino", h("input", { list: "dl-mil", placeholder: "Posto, quadro e nome" }))), lb("Assunto", campo("assunto", h("input", {}))), lb("Prazo (horas)", campo("prazo", h("input", { type: "number", min: 1 })))),
          lb("Informações acerca de… (complete a frase)", campo("acerca", h("textarea", { rows: 2, placeholder: "Ex.: do desaparecimento do kit de estepe da VTR AR-132" }))));
        if (p.tipo === "Cópia autêntica") corpo.push(
          h("div", { class: "gf" }, lb("Ao", campo("destino", h("input", { placeholder: "Ex.: CEL QOBM Fulano - Comandante Operacional do CBMPA" }))), lb("Letra do item", campo("letra", h("input", { maxlength: 3 })))),
          lb("Texto copiado do item (vem da alteração)", campo("texto", h("textarea", { rows: 3 }))));
      }
      const acoes = [];
      if (p.tipo === "Memorando" || p.tipo === "Cópia autêntica")
        acoes.push(h("button", { type: "button", class: ro ? "" : "primary", onclick: () => PV.gerar(p, ctxFn(), opts).then(draw) }, ro ? "Baixar PDF" : "Gerar PDF"));
      if (!ro) acoes.push(h("button", { type: "button", class: "ghost danger", onclick: () => { if (confirm("Remover esta providência?")) { provs.splice(i, 1); draw(); opts.onChange?.(); } } }, "Remover"));
      return h("div", { class: "item" }, h("div", { class: "row spread" }, h("b", {}, PV.rotulo(p)), h("div", { class: "row" }, acoes)), corpo);
    };
    draw();
    return box;
  };

  /* ---------- documentos em PDF ---------- */
  PV.gerar = async function (p, ctx, opts = {}) {
    try {
      const cfg = LC.cfg(), em = cfg.docEmitente || {};
      if (!em.nome) return P.toast("Cadastre o emitente dos documentos em Livro de Partes > Configurações (administração).", true);
      if (p.tipo === "Memorando" && !p.destino) return P.toast("Informe o destinatário do memorando.", true);
      if (!p.numero && !opts.leitura) {
        const ano = +(p.data || P.hoje()).slice(0, 4);
        const n = await P.db.proximoNumero(ano, p.tipo === "Memorando" ? "numMemorando" : "numCopia");
        p.numero = `${String(n).padStart(p.tipo === "Memorando" ? 3 : 2, "0")}/${ano}`;
        await opts.persistir?.();
      }
      P.toast("Gerando PDF…");
      await P.load(P.ROOT + "assets/vendor/jspdf.umd.min.js");
      const bytes = p.tipo === "Memorando" ? await memorando(p, ctx, cfg, em) : await copia(p, ctx, cfg, em);
      P.baixar(bytes, `${p.tipo === "Memorando" ? "Memorando" : "Copia_autentica"}_${p.numero.replace("/", "-")}.pdf`);
    } catch (er) { console.error(er); P.toast("Erro ao gerar: " + er.message, true); }
  };

  let logosP;
  const logos = () => (logosP ||= Promise.all(["img/cbmpa.png", "img/3gbm.png"].map((u) =>
    fetch(P.ROOT + u).then((r) => r.blob()).then((b) => new Promise((res) => { const fr = new FileReader(); fr.onload = () => { const im = new Image(); im.onload = () => res({ d: fr.result, w: im.width, h: im.height }); im.src = fr.result; }; fr.readAsDataURL(b); })).catch(() => null))));
  const W = 595.28, M = 50, TW = W - 2 * M;

  async function cabecalho(doc) {
    const [l1] = await logos();
    try { if (l1) doc.addImage(l1.d, "PNG", M, 36, 46 * l1.w / l1.h, 46); } catch (_) {}
    doc.setFont("helvetica", "bold"); doc.setFontSize(11);
    ["CORPO DE BOMBEIROS MILITAR DO PARÁ E", "COORDENADORIA ESTADUAL DE DEFESA CIVIL", "3° GRUPAMENTO BOMBEIRO MILITAR"].forEach((t, i) => doc.text(t, W / 2 + 30, 50 + i * 13, { align: "center" }));
    return 120;
  }
  /* escreve linhas e devolve a altura usada */
  function bloco(doc, linhas, x, y, w, { font = "times", style = "normal", size = 11, lh = 14, align = "left", indent = 0 } = {}) {
    doc.setFont(font, style); doc.setFontSize(size);
    let yy = y;
    for (const par of [].concat(linhas)) {
      const ls = doc.splitTextToSize(String(par), w - indent);
      ls.forEach((l, i) => { doc.text(l, align === "center" ? x + w / 2 : x + (i === 0 ? indent : 0), yy, { align }); yy += lh; });
    }
    return yy - y;
  }

  async function copia(p, ctx, cfg, em) {
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    let y = await cabecalho(doc);
    const half = TW * 0.55, x2 = M + half;
    doc.setLineWidth(0.8);
    // linha 1
    const y0 = y;
    doc.setFont("times", "normal"); doc.setFontSize(12);
    doc.text(`CÓPIA AUTÊNTICA  Nº ${p.numero}`, M + 8, y + 16);
    doc.text(`${cfg.cidade || "Ananindeua-PA"}, ${MES(p.data || P.hoje())}`, x2 + 6, y + 16);
    y += 24; doc.line(M, y, M + TW, y);
    // linha 2
    const esq = [`LIVRO DO 3º GBM - PARTE Nº ${ctx.numeroParte || "___"}`, `CMT do S.O.S.: ${ctx.ofDia || "___"}`, `DATA: ${P.dataBR(ctx.data)}`, "ITEM VII - Participação: Participo a V. Sª. que,"];
    const hE = bloco(doc, esq, M + 8, y + 14, half - 14, { style: "bold", size: 10, lh: 12.5 });
    const hD1 = bloco(doc, `Da: ${em.posto || ""} ${em.nome}`.trim(), x2 + 6, y + 14, TW - half - 12, { size: 10.5, lh: 12.5 });
    const hD2 = bloco(doc, `Ao: ${p.destino || "___"}`, x2 + 6, y + 14 + hD1 + 10, TW - half - 12, { size: 10.5, lh: 12.5 });
    const h2 = Math.max(hE, hD1 + 10 + hD2) + 10;
    doc.line(x2, y0, x2, y + h2); y += h2; doc.line(M, y, M + TW, y);
    // corpo
    y += 20;
    y += bloco(doc, `${(p.letra || ctx.letra || "").toUpperCase()}) "${p.texto || ctx.texto || ""}"`, M + 8, y, TW - 16, { style: "italic", size: 11.5, lh: 17 });
    y += 12;
    y += bloco(doc, `Eu, ${em.posto || ""} ${em.nome}, ${String(em.funcao || "").replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase())}, mandei digitar e conferir.`.replace(/\s+/g, " "), M + 8, y, TW - 16, { size: 11.5, lh: 17 });
    y += 40;
    doc.setFont("times", "bold"); doc.setFontSize(11.5);
    doc.text(`${String(em.nome).toUpperCase()} - ${em.posto || ""}`, W / 2, y, { align: "center" }); y += 15;
    if (em.funcao) doc.text(String(em.funcao).toUpperCase(), W / 2, y, { align: "center" });
    y += 14; doc.line(M, y, M + TW, y);
    // rodapé
    const [, l2] = await logos();
    try { if (l2) doc.addImage(l2.d, "PNG", M + 10, y + 6, 46 * l2.w / l2.h, 46); } catch (_) {}
    const rod = String(cfg.docRodape || "").split("\n").filter(Boolean);
    bloco(doc, rod, M, y + 26, TW, { size: 10.5, lh: 13, align: "center" });
    y += 60;
    doc.rect(M, y0, TW, y - y0);
    return new Uint8Array(doc.output("arraybuffer"));
  }

  async function memorando(p, ctx, cfg, em) {
    const doc = new window.jspdf.jsPDF({ unit: "pt", format: "a4" });
    const u = LC.acharUsuario(p.destino);
    const ao = u ? `${u.posto} ${u.quadro || ""} ${String(u.nome || u.guerra).toUpperCase()}`.replace(/\s+/g, " ") : p.destino;
    const recibo = u ? `${u.posto} ${u.quadro || ""} ${String(u.guerra).toUpperCase()}`.replace(/\s+/g, " ") : p.destino;
    const prazo = +p.prazo || 48;
    const corpo = `Solicita-se a Vossa Senhoria que forneça, no prazo de ${prazo} (${P.extenso(prazo, false)}) horas, informações acerca ${p.acerca || "___"}, conforme registrado no Livro de Partes do Oficial de Dia, na Parte nº ${ctx.numeroParte || "___"}, de ${P.dataExt(ctx.data).replace(/ de \d{4}$/, "")}.`;
    let y = await cabecalho(doc);
    const via = (y0) => {
      const half = TW * 0.55, x2 = M + half;
      let y = y0;
      doc.setFont("times", "italic"); doc.setFontSize(12);
      doc.text(`MEMORANDO  Nº ${p.numero}`, M + 20, y + 16);
      doc.text(`${cfg.cidade || "Ananindeua-PA"}, ${MES(p.data || P.hoje())}`, x2 + 6, y + 16);
      y += 24; doc.line(M, y, M + TW, y);
      const yb = y;
      const hDa = bloco(doc, `Da: ${String(em.nome).toUpperCase()} - ${em.posto || ""} ${String(em.funcao || "").toUpperCase()}`, M + 8, y + 24, half - 14, { font: "helvetica", style: "bold", size: 9.5, lh: 12 });
      bloco(doc, `Ao: ${ao}`, M + 8, y + 24 + hDa + 16, half - 14, { font: "helvetica", style: "bold", size: 9.5, lh: 12 });
      doc.setFont("times", "normal"); doc.setFontSize(10.5);
      doc.text("Assunto: ", x2 + 6, y + 20); doc.setFont("times", "bold"); doc.text(String(p.assunto || "").toUpperCase(), x2 + 6 + doc.getTextWidth("Assunto: "), y + 20);
      const cx = x2 + (TW - half) / 2;
      doc.setLineWidth(0.5); doc.line(cx - 75, y + 48, cx + 75, y + 48);
      doc.setFont("times", "bold"); doc.setFontSize(11); doc.text(recibo, cx, y + 61, { align: "center" });
      doc.setFont("times", "normal"); doc.setFontSize(10.5); doc.text("Data:_____/_____/_________", x2 + 6, y + 84);
      y += 96; doc.setLineWidth(0.8); doc.line(x2, yb - 24, x2, y); doc.line(M, y, M + TW, y);
      y += 22;
      y += bloco(doc, corpo, M + 8, y, TW - 16, { style: "italic", size: 11.5, lh: 17, indent: 24 });
      y += 10; bloco(doc, "Atenciosamente,", M + 8, y, TW, { size: 11.5 }); y += 34;
      doc.setFont("times", "bold"); doc.setFontSize(11.5); doc.text(String(em.nome).toUpperCase(), W / 2, y, { align: "center" }); y += 15;
      if (em.funcao) doc.text(String(em.funcao).toUpperCase(), W / 2, y, { align: "center" });
      y += 12;
      doc.rect(M, y0, TW, y - y0);
      return y;
    };
    // duas vias na mesma folha (uma fica com o militar); se não couber, a segunda vai para outra folha
    const y1 = via(y);
    const altura = y1 - y;
    let y2 = y1 + 40;
    if (y2 + altura > 815) { doc.addPage(); y2 = await cabecalho(doc); }
    via(y2);
    // folha da justificativa
    doc.addPage();
    const yj = await cabecalho(doc);
    doc.setFont("times", "bolditalic"); doc.setFontSize(18); doc.text("Justificativa", W / 2, yj + 10, { align: "center" });
    doc.setDrawColor(130); doc.setLineWidth(0.6);
    for (let yy = yj + 60; yy < 800; yy += 32) doc.line(M - 15, yy, W - M + 15, yy);
    return new Uint8Array(doc.output("arraybuffer"));
  }
})();
