/* Partes comuns do Livro de Partes e do módulo Alterações:
   configuração do livro (config/livro), classificação automática das alterações (tipo, viaturas, militares)
   e o bloco de "Classificação" dos formulários. Depende de core.js (P) e livro-pdf.js (LivroPDF). */
(function () {
  const { h } = P;
  const LC = (window.LC = {});
  const CFG_PADRAO = (LC.CFG_PADRAO = {
    cidade: "Ananindeua-PA",
    destinatario: "Subcomandante do 3º GBM",
    funcoes: ["Of de Dia e Cmt do SOS", "Adjunto e Fiscal de Dia", "Chefe GU de Incêndio", "Chefe GU de Salvamento", "Condutor ABT 49", "Condutor AT 15", "Condutor AR 132",
      "Condutor UR", "Auxiliar ATP", "Componente ABT 1", "Componente ABT 2", "Componente ABT 3", "Componente AR 1", "Componente AR 2", "Socorrista UR 1", "Socorrista UR 2"],
    viaturas: ["ABT 49", "AT 15", "AR 132", "AR 96", "APS 98", "UR 112"],
    radios: [["", "Of de Dia e Cmt do SOS"], ["", "Adjunto e Fiscal de Dia"], ["", "Chefe da Guarnição"], ["", "Condutor ABT 49"], ["", "Condutor AT 15"], ["", "Condutor UR"], ["", "Comunicação"], ["", "Ponto a ponto"]].map(([rp, destino]) => ({ rp, destino })),
    situacoesRadio: ["Recolhido", "À disposição do Of de Dia", "Base, bateria e microfone"],
    armamento: [{ qtd: 1, desc: "Pistola Taurus PT840" }, { qtd: 50, desc: "Munição PT840" }, { qtd: 3, desc: "Carregadores" }, { qtd: 1, desc: "Colete balístico" }],
    tiposDoc: [
      { s: "mapa de atividade diária", p: "mapas de atividade diária", f: false },
      { s: "mapa de controle", p: "mapas de controle", f: false },
      { s: "autorização de serviço", p: "autorizações de serviço", f: true },
      { s: "permuta de serviço", p: "permutas de serviço", f: true },
      { s: "ticket de abastecimento de combustível", p: "tickets de abastecimento de combustível", f: false },
      { s: "ficha de APH", p: "fichas de APH", f: true },
      { s: "outro documento", p: "outros documentos", f: false },
    ],
    tiposAlteracao: ["Substituição", "Abastecimento", "Reforço da guarda", "Falta de serviço", "Falta de expediente", "Atestado médico", "Avaria / manutenção de viatura",
      "Material e equipamento", "Deslocamento / apresentação", "Informe", "Outros"],
  });
  let CFG = CFG_PADRAO, USERS = [];
  const TIPOS_NOVOS = ["Falta de serviço", "Falta de expediente", "Atestado médico"];
  LC.cfg = () => CFG;
  LC.setCfg = (c) => (CFG = c);
  LC.setUsers = (u) => (USERS = u);
  LC.carregarCfg = async () => {
    const c = await P.db.get("config", "livro").catch(() => null);
    CFG = { ...CFG_PADRAO, ...(c || {}) };
    // tipos acrescentados depois: entram mesmo se a lista já foi salva nas Configurações
    const ta = [...CFG.tiposAlteracao];
    for (const t of TIPOS_NOVOS) if (!ta.some((x) => semAcento(x) === semAcento(t))) { const i = ta.findIndex((x) => /avaria|informe|outros/i.test(x)); ta.splice(i < 0 ? ta.length : i, 0, t); }
    return (CFG = { ...CFG, tiposAlteracao: ta });
  };

  /* Cada alteração tem tipo (cat), viaturas (vtrs) e militares (mils).
     O que não foi marcado à mão é deduzido do texto, então registros antigos também entram nos filtros. */
  const CAT_TIPO = { substituicao: "Substituição", abastecimento: "Abastecimento", reforco: "Reforço da guarda", falta: "Falta de expediente" };
  const semAcento = (LC.semAcento = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase());
  const normVtr = (LC.normVtr = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim().replace(/^([A-Z]+)\s*(\d+)$/, "$1 $2"));
  const REGRAS_CAT = [
    [/abasteci/, "Abastecimento"],
    [/atestado|dispensa medica|licenca medica|licenca para tratamento|baixa medica/, "Atestado médico"],
    [/falt(ou|a|aram) (ao?|a|o|de) (tfm|expediente|palestra|instrucao|missao)/, "Falta de expediente"],
    [/falt(ou|a|aram) (ao|de|o) servico|nao (compareceu|se apresentou)|ausente ao servico|faltoso/, "Falta de serviço"],
    [/substitui/, "Substituição"], [/reforco da guarda/, "Reforço da guarda"],
    [/avaria|quebr|defeit|manutenc|oficina|pane|danific|rasgad|vazament|nao funciona|cman/, "Avaria / manutenção de viatura"],
    [/recolhid|entreg|material|equipament|cautel|devolu|recebid/, "Material e equipamento"],
    [/desloc|apresent|compareceu/, "Deslocamento / apresentação"],
  ];
  function detectarVtrs(txt) {
    const out = new Set(), t = String(txt || "").toUpperCase();
    for (const v of CFG.viaturas) {
      const m = normVtr(v).match(/^([A-Z]+) (\d+)$/);
      if (m && new RegExp(`\\b${m[1]}\\s*-?\\s*${m[2]}\\b`).test(t)) out.add(m[1] + " " + m[2]);
    }
    for (const m of t.matchAll(/\b(ABTS|ABT|ATP|AT|AR|APS|UR|AF|ASE|AEM|ABS|AV)\s*-?\s*(\d{2,3})\b/g)) out.add(m[1] + " " + m[2]);
    return [...out];
  }
  function detectarMils(txt) {
    const t = " " + semAcento(txt).replace(/[^a-z0-9]+/g, " ") + " ";
    return USERS.filter((u) => { const g = semAcento(u.guerra).replace(/[^a-z0-9]+/g, " ").trim(); return g.length >= 3 && t.includes(" " + g + " "); }).map(P.nomeMil);
  }
  /* it: {tipo, dados, cat?, vtrs?, mils?} (mesmo formato das participações do livro) */
  LC.classificar = function (it) {
    const d = it.dados || {}, txt = LivroPDF.textoParticipacao(it);
    const cat = it.cat || CAT_TIPO[it.tipo] || (REGRAS_CAT.find(([r]) => r.test(semAcento(txt))) || [0, "Informe"])[1];
    const vtrs = it.vtrs || [...new Set([...(d.vtr ? [normVtr(d.vtr)] : []), ...detectarVtrs(txt)])];
    const mils = it.mils || (it.tipo === "substituicao" ? [d.entrou, d.saiu].filter(Boolean)
      : it.tipo === "falta" ? [d.militar].filter(Boolean)
      : it.tipo === "reforco" ? String(d.militares || "").split("\n").map((x) => x.trim()).filter(Boolean) : detectarMils(txt));
    return { cat, vtrs, mils };
  };
  LC.chips = (c) => h("div", { class: "row", style: "gap:6px" }, h("span", { class: "chip info" }, c.cat),
    c.vtrs.map((v) => h("span", { class: "chip" }, "VTR " + v)), c.mils.map((m) => h("span", { class: "chip" }, m)));

  /* bloco de classificação de um formulário: atual() devolve {tipo, dados} com o texto do momento.
     Campos que a pessoa não mexeu acompanham o texto; guardar(it) grava só o que foi marcado à mão. */
  LC.blocoClassif = function (it, atual) {
    const auto = { cat: !it.cat, vtrs: !it.vtrs, mils: !it.mils };
    const catSel = h("select", {}, CFG.tiposAlteracao.map((c) => h("option", { value: c }, c)));
    const vtrIn = h("input", { list: "dl-vtr", placeholder: "Ex.: AR 132, ABT 49" });
    const milTa = h("textarea", { rows: 2, placeholder: "Um militar por linha" });
    catSel.onchange = () => (auto.cat = false); vtrIn.oninput = () => (auto.vtrs = false); milTa.oninput = () => (auto.mils = false);
    const setCat = (c) => { if (![...catSel.options].some((o) => o.value === c)) catSel.append(h("option", { value: c }, c)); catSel.value = c; };
    const c0 = LC.classificar(it); setCat(c0.cat); vtrIn.value = c0.vtrs.join(", "); milTa.value = c0.mils.join("\n");
    return {
      catSel, vtrIn, milTa,
      campos: [h("label", { class: "f" }, "Tipo de alteração", catSel), h("label", { class: "f" }, "Viaturas envolvidas (separe por vírgula)", vtrIn),
        h("label", { class: "f" }, "Militares envolvidos", milTa)],
      upd() {
        const c = LC.classificar({ ...atual(), cat: auto.cat ? null : catSel.value });
        if (auto.cat) setCat(c.cat);
        if (auto.vtrs) vtrIn.value = c.vtrs.join(", ");
        if (auto.mils) milTa.value = c.mils.join("\n");
      },
      guardar(o) {
        if (auto.cat) delete o.cat; else o.cat = catSel.value;
        if (auto.vtrs) delete o.vtrs; else o.vtrs = vtrIn.value.split(/[,;\n]/).map(normVtr).filter(Boolean);
        if (auto.mils) delete o.mils; else o.mils = milTa.value.split("\n").map((x) => x.trim()).filter(Boolean);
      },
    };
  };

  /* modelos de participação (iguais ao livro): campos do tipo escolhido; d = dados (alterado no lugar), aoMudar() a cada digitação */
  LC.MODELOS = [["substituicao", "Substituição"], ["abastecimento", "Abastecimento"], ["reforco", "Reforço da guarda"], ["falta", "Falta de expediente"], ["livre", "Texto livre"]];
  LC.EXPEDIENTES = [["o", "TFM"], ["o", "expediente administrativo"], ["a", "palestra"], ["a", "instrução"], ["a", "missão"]];
  LC.dadosIniciais = (tipo) => (tipo === "substituicao" ? { copia: true } : tipo === "abastecimento" ? { comb: "diesel comum" } : {});
  LC.camposParticipacao = function (tipo, d, aoMudar) {
    const inp = (k, lbl, at) => { const e = h(at?.tag || "input", { ...at, tag: null, value: d[k] ?? "" }); e.oninput = () => { d[k] = e.value; aoMudar(); }; return h("label", { class: "f" }, lbl, e); };
    if (tipo === "substituicao") {
      const ck = h("input", { type: "checkbox", checked: d.copia });
      ck.onchange = () => { d.copia = ck.checked; aoMudar(); };
      return [h("div", { class: "gf" }, inp("entrou", "Quem montou o serviço", { list: "dl-mil" }), inp("funcao", "Função", { list: "dl-func" }), inp("saiu", "Em substituição a", { list: "dl-mil" })),
        h("label", { class: "ck" }, ck, "Cópia anexada à juntada de documentos")];
    }
    if (tipo === "abastecimento")
      return [h("div", { class: "gf" }, inp("vtr", "VTR", { list: "dl-vtr" }), inp("litros", "Litros", { inputmode: "decimal" }), inp("comb", "Combustível"),
        inp("valor", "Valor (R$)", { inputmode: "decimal" }), inp("km", "Quilometragem", { inputmode: "numeric" }), inp("saldo", "Saldo disponível (R$)", { inputmode: "decimal" }))];
    if (tipo === "falta") {
      const sel = h("select", {}, h("option", { value: "" }, "— escolha —"), LC.EXPEDIENTES.map(([, n]) => h("option", { value: n, selected: d.exped === n }, n === "TFM" ? n : n[0].toUpperCase() + n.slice(1))));
      sel.onchange = () => { d.exped = sel.value; aoMudar(); };
      return [h("div", { class: "gf" }, inp("militar", "Militar que faltou", { list: "dl-mil" }), h("label", { class: "f" }, "Faltou", sel))];
    }
    if (tipo === "reforco") return [h("div", { class: "gf" }, inp("hora", "Horário (ex.: 18h00)")), inp("militares", "Militares (um por linha)", { tag: "textarea", rows: 4, list: null })];
    return [inp("texto", "Texto", { tag: "textarea", rows: 6 })];
  };
  LC.acharUsuario = (nome) => USERS.find((u) => semAcento(P.nomeMil(u)) === semAcento(String(nome || "").trim())) || null;

  LC.datalists = function (us) {
    us = us.filter((u) => u.posto !== "VOL CIVIL"); // voluntários não tiram serviço nem recebem memorando
    document.querySelectorAll("datalist.dl").forEach((d) => d.remove());
    document.body.append(
      h("datalist", { id: "dl-mil", class: "dl" }, us.map((u) => h("option", { value: P.nomeMil(u) }))),
      h("datalist", { id: "dl-of", class: "dl" }, us.filter(P.ehOficial).map((u) => h("option", { value: P.nomeMil(u) }))),
      h("datalist", { id: "dl-vtr", class: "dl" }, CFG.viaturas.map((v) => h("option", { value: v }))),
      h("datalist", { id: "dl-func", class: "dl" }, CFG.funcoes.map((v) => h("option", { value: v }))),
      h("datalist", { id: "dl-sit", class: "dl" }, CFG.situacoesRadio.map((v) => h("option", { value: v }))));
  };
})();
