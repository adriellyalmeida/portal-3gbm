/* Geração do PDF da parte (jsPDF + autoTable) e anexação da juntada (pdf-lib).
   O PDF sai pronto para assinatura no gov.br: a área de assinatura do Of de Dia fica no fim do texto
   e o campo de VISTO no cabeçalho da primeira página. */
(function () {
  const L = (window.LivroPDF = {});
  const R = P.ROOT;

  async function libs() {
    await P.load(R + "assets/vendor/jspdf.umd.min.js");
    await P.load(R + "assets/vendor/jspdf.plugin.autotable.min.js");
    await P.load(R + "assets/vendor/pdf-lib.min.js");
  }
  let logosP = null;
  function logos() {
    return (logosP ||= Promise.all(["img/cbmpa.png", "img/3gbm.png?v=2"].map((u) =>
      fetch(R + u).then((r) => r.blob()).then((b) => new Promise((res) => {
        const fr = new FileReader();
        fr.onload = () => { const im = new Image(); im.onload = () => res({ d: fr.result, w: im.width, h: im.height }); im.onerror = () => res(null); im.src = fr.result; };
        fr.readAsDataURL(b);
      })).catch(() => null))));
  }

  /* textos padronizados das participações */
  L.textoParticipacao = function (it) {
    const d = it.dados || {};
    if (it.tipo === "substituicao")
      return `O ${d.entrou || "___"} montou o serviço de ${d.funcao || "___"}, em substituição ao ${d.saiu || "___"}, sem prejuízo à escala de serviço.` +
        (d.copia ? " Cópia anexada à juntada de documentos." : "");
    if (it.tipo === "abastecimento")
      return `Informo que foi efetuado o abastecimento de combustível da VTR ${d.vtr || "___"}, com ${d.litros || "___"} litros de ${d.comb || "diesel comum"}, no valor de R$ ${d.valor || "___"}, quilometragem de ${d.km || "___"}, saldo disponível de R$ ${d.saldo || "___"}.`;
    if (it.tipo === "falta") {
      const e = (window.LC?.EXPEDIENTES || []).find(([, n]) => n === d.exped);
      return `O ${d.militar || "___"} faltou ${e ? e[0] : "o"} ${d.exped || "___"} hoje.`;
    }
    if (it.tipo === "reforco") {
      const ms = String(d.militares || "").split(/\n/).map((s) => s.trim()).filter(Boolean);
      return `Por volta das ${d.hora || "___"}, apresentaram-se para montar o serviço de reforço da guarda do 3º GBM os seguintes militares:\n` + ms.map((m) => "- " + m).join("\n");
    }
    return d.texto || "";
  };
  L.recebimento = (c) => `No horário regulamentar recebi o serviço de Oficial de Dia e Comandante do Socorro do 3º GBM do meu antecessor legal, o ${c.antecessor || "___"}, com todas as ordens em vigor.`;
  L.passagem = (c) => `No horário previsto passei o serviço de Oficial de Dia e Comandante do Socorro do 3º GBM ao meu sucessor legal, o ${c.sucessor || "___"}, com todas as ordens em vigor.`;
  /* juntada: agrupa os anexos por tipo → "02 (duas) fichas de APH." */
  L.linhasJuntada = function (juntada, tipos) {
    const cont = new Map();
    for (const j of juntada || []) cont.set(j.tipo, (cont.get(j.tipo) || 0) + 1);
    return [...cont].map(([tipo, n]) => {
      const t = (tipos || []).find((x) => x.s === tipo) || { s: tipo, p: tipo, f: false };
      return `${P.qtdExt(n, t.f)} ${n === 1 ? t.s : t.p}.`;
    });
  };
  L.letra = (i) => "abcdefghijklmnopqrstuvwxyz"[i % 26] + (i >= 26 ? String(Math.floor(i / 26) + 1) : "");

  /* parte: doc de partes · sv: doc de servico · cfg: config do livro · anexos: [{tipo,obs,arquivos:[{bytes,mime}]}] */
  L.gerar = async function (parte, sv, cfg, anexos, dataFech) {
    await libs();
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "a4" });
    const W = 595.28, H = 841.89, M = 50, TW = W - 2 * M, BOT = H - 56;
    const c = parte.conteudo || {};
    const num = `${P.pad(sv.numero || 0)}/${parte.data.slice(0, 4)}`;
    let y = 40;
    const need = (hh) => { if (y + hh > BOT) { doc.addPage(); y = 50; } };
    const font = (st, sz) => { doc.setFont("helvetica", st); doc.setFontSize(sz); };

    // cabeçalho
    const [lg1, lg2] = await logos();
    try {
      if (lg1) doc.addImage(lg1.d, "PNG", M, y, 50 * lg1.w / lg1.h, 50);
      if (lg2) doc.addImage(lg2.d, "PNG", W - M - 54 * lg2.w / lg2.h, y - 2, 54 * lg2.w / lg2.h, 54);
    } catch (_) {}
    font("bold", 11);
    ["CORPO DE BOMBEIROS MILITAR DO PARÁ E", "COORDENADORIA ESTADUAL DE DEFESA CIVIL", "3º GRUPAMENTO BOMBEIRO MILITAR"]
      .forEach((t, i) => doc.text(t, W / 2 + 20, y + 14 + i * 14, { align: "center" }));
    y += 66;

    // quadro: VISTO | identificação da parte
    const bx = M, bw = TW, vw = 150, bh = 92;
    doc.setDrawColor(0); doc.setLineWidth(0.8);
    doc.rect(bx, y, bw, bh); doc.line(bx + vw, y, bx + vw, y + bh);
    font("bold", 9); doc.text("VISTO", bx + 6, y + 12);
    font("normal", 7); doc.setTextColor(110);
    doc.text(doc.splitTextToSize("Subcomandante do 3º GBM — assinatura digital gov.br", vw - 12), bx + 6, y + bh - 16);
    doc.setTextColor(0);
    const rx = bx + vw + 8, rw = bw - vw - 16;
    font("bold", 11); doc.text(`PARTE Nº ${num}`, rx, y + 16);
    font("normal", 10);
    doc.text(`de ${P.dataExt(parte.data)} (${P.diaSemana(parte.data)})`, rx, y + 30);
    const de = doc.splitTextToSize(`Do: ${sv.ofDia?.nome || "___"} – Oficial de Dia e Cmt do SOS`, rw);
    const a = doc.splitTextToSize(`A: ${cfg.destinatario || "Subcomandante do 3º GBM"}`, rw);
    doc.text(de, rx, y + 48); doc.text(a, rx, y + 48 + de.length * 12 + 4);
    y += bh + 18;

    const titulo = (n, t) => { need(40); font("bold", 11); doc.text(`${n} – ${t}`, M, y); y += 16; };
    const para = (t, opt = {}) => {
      font(opt.bold ? "bold" : "normal", 10.5);
      const ind = opt.ind || 0;
      for (const bloco of String(t || "").split("\n")) {
        const ls = doc.splitTextToSize(bloco || " ", TW - ind - (opt.hang || 0));
        ls.forEach((l, i) => { need(14); doc.text(l, M + ind + (i ? opt.hang || 0 : 0), y); y += 14; });
      }
      y += opt.after ?? 6;
    };
    const tabela = (head, body, colStyles) => {
      if (!body.length) return para("Sem registro.");
      doc.autoTable({
        startY: y, margin: { left: M, right: M, bottom: 60 }, head: [head], body, theme: "grid",
        styles: { font: "helvetica", fontSize: 9.5, cellPadding: 4, textColor: 20, lineColor: 120, lineWidth: 0.4, overflow: "linebreak" },
        headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: "bold" },
        columnStyles: colStyles || {},
      });
      y = doc.lastAutoTable.finalY + 14;
    };

    titulo("I", "RECEBIMENTO DO SERVIÇO"); para(L.recebimento(c), { ind: 20 });
    titulo("II", "ESCALA DE SERVIÇO");
    tabela(["Função", "Militar"], (c.escala || []).filter((e) => e.funcao || e.nome).map((e) => [e.funcao, e.nome || "—"]), { 0: { cellWidth: 190 } });
    titulo("III", "RÁDIOS PARA COMUNICAÇÃO TIPO HT");
    tabela(["RP", "Destino", "Situação"], (c.radios || []).filter((r) => r.rp || r.destino).map((r) => [r.rp, r.destino, r.situacao || ""]), { 0: { cellWidth: 60 } });
    titulo("IV", "REFLETOR DO HELIPONTO"); para(c.refletor || "Sem alteração.", { ind: 20 });
    titulo("V", "COMBUSTÍVEL PARA EQUIPAMENTOS"); para(c.combustivel || "Não foi utilizado.", { ind: 20 });
    titulo("VI", "ARMAMENTO E MUNIÇÃO");
    tabela(["Ordem", "Quantidade", "Descrição"], (c.armamento || []).filter((x) => x.desc).map((x, i) => [P.pad(i + 1), P.pad(+x.qtd || 0), x.desc]), { 0: { cellWidth: 50 }, 1: { cellWidth: 75 } });
    titulo("VII", "PARTICIPAÇÃO");
    const parts = c.participacoes || [];
    if (!parts.length) para("Sem alteração.", { ind: 20 });
    else {
      para("Participo a V.Sª que:", { ind: 20 });
      parts.forEach((it, i) => para(`${L.letra(i)})  ${L.textoParticipacao(it)}`, { ind: 10, hang: 18 }));
    }
    titulo("VIII", "REGISTRO DE OCORRÊNCIAS");
    tabela(["VTR", "Endereço / natureza", "PPE"], (c.ocorrencias || []).filter((o) => o.vtr || o.endereco).map((o) => [o.vtr, o.endereco, o.ppe || "—"]), { 0: { cellWidth: 60 }, 2: { cellWidth: 80 } });
    titulo("IX", "JUNTADA DE DOCUMENTOS");
    const lj = L.linhasJuntada(parte.juntada, cfg.tiposDoc);
    if (!lj.length) para("Sem documentos.", { ind: 20 }); else lj.forEach((l) => para(l, { ind: 20, after: 2 }));
    y += 4;
    titulo("X", "PASSAGEM DO SERVIÇO"); para(L.passagem(c), { ind: 20 });

    // local, data e espaço para a assinatura gov.br
    need(150);
    y += 6; font("normal", 10.5);
    doc.text(`${cfg.cidade || "Ananindeua-PA"}, ${P.dataExt(dataFech)}.`, W / 2, y, { align: "center" });
    y += 78;
    doc.setLineWidth(0.5); doc.line(W / 2 - 140, y, W / 2 + 140, y); y += 13;
    font("bold", 10.5); doc.text(String(sv.ofDia?.nome || "").toUpperCase(), W / 2, y, { align: "center" }); y += 13;
    font("normal", 10); doc.text("Oficial de Dia e Comandante do Socorro do 3º GBM", W / 2, y, { align: "center" }); y += 12;
    font("italic", 8); doc.setTextColor(110); doc.text("Assinatura eletrônica gov.br", W / 2, y, { align: "center" }); y += 16;
    if (sv.adjunto?.nome) { font("normal", 8.5); doc.text(`Redigida pelo Adjunto: ${sv.adjunto.nome}`, M, y); }
    doc.setTextColor(0);

    // anexos: junta tudo num PDF só (pdf-lib)
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const out = await PDFDocument.load(doc.output("arraybuffer"));
    const helv = await out.embedFont(StandardFonts.Helvetica), helvB = await out.embedFont(StandardFonts.HelveticaBold);
    let nAnexo = 0;
    for (const ax of anexos || []) {
      nAnexo++;
      const rot = `ANEXO ${nAnexo} – ${String(ax.tipo || "").toUpperCase()}${ax.obs ? " – " + ax.obs : ""}`;
      for (let k = 0; k < ax.arquivos.length; k++) {
        const f = ax.arquivos[k], suf = ax.arquivos.length > 1 ? ` (${k + 1}/${ax.arquivos.length})` : "";
        if (f.mime === "application/pdf") {
          let src;
          try { src = await PDFDocument.load(f.bytes, { ignoreEncryption: true }); } catch (_) { src = null; }
          if (!src) { const pg = out.addPage([W, H]); pg.drawText(rot + suf + ": PDF não pôde ser lido.", { x: M, y: H - 60, size: 10, font: helvB }); continue; }
          const pages = await out.copyPages(src, src.getPageIndices());
          pages.forEach((pg, i) => { out.addPage(pg); const { height } = pg.getSize(); pg.drawText(rot + suf + (pages.length > 1 ? ` – pág. ${i + 1}` : ""), { x: 20, y: height - 14, size: 7, font: helvB, color: rgb(0.75, 0.07, 0.05) }); });
        } else {
          const img = await out.embedJpg(f.bytes);
          const pg = out.addPage([W, H]);
          pg.drawText(rot + suf, { x: M, y: H - 40, size: 10, font: helvB });
          const mw = W - 2 * 30, mh = H - 90;
          const k2 = Math.min(mw / img.width, mh / img.height);
          const iw = img.width * k2, ih = img.height * k2;
          pg.drawImage(img, { x: (W - iw) / 2, y: (H - 52 - ih) / 2 + 8, width: iw, height: ih });
        }
      }
    }
    // rodapé em todas as páginas
    const pages = out.getPages(), tot = pages.length;
    pages.forEach((pg, i) => {
      const { width } = pg.getSize();
      const t = `3º GBM · Parte nº ${num} de ${P.dataBR(parte.data)} · página ${i + 1} de ${tot}`;
      pg.drawText(t, { x: width / 2 - helv.widthOfTextAtSize(t, 8) / 2, y: 22, size: 8, font: helv, color: rgb(0.4, 0.4, 0.4) });
    });
    out.setTitle(`Parte nº ${num} – 3º GBM – ${P.dataBR(parte.data)}`);
    out.setAuthor(sv.ofDia?.nome || "");
    out.setSubject("Livro de Partes do 3º GBM");
    out.setCreator("Portal 3º GBM");
    out.setProducer("Portal 3º GBM");
    return { bytes: await out.save({ useObjectStreams: false }), paginas: tot };
  };

  /* conferência do arquivo assinado: o assinador gov.br acrescenta a assinatura ao fim do arquivo
     (atualização incremental), então o começo do assinado é idêntico ao arquivo enviado. */
  L.conferirAssinatura = function (base, assinado) {
    const txt = new TextDecoder("latin1").decode(assinado);
    const temAssinatura = /\/ByteRange\s*\[/.test(txt) && /\/(Sig|DocTimeStamp)\b/.test(txt);
    const sigsBase = (new TextDecoder("latin1").decode(base).match(/\/ByteRange\s*\[/g) || []).length;
    const sigs = (txt.match(/\/ByteRange\s*\[/g) || []).length;
    let mesmo = assinado.length > base.length;
    if (mesmo) for (let i = 0; i < base.length; i++) if (base[i] !== assinado[i]) { mesmo = false; break; }
    return { temAssinatura, novaAssinatura: sigs > sigsBase, mesmoDocumento: mesmo };
  };
})();
