/* Solicitações do militar e Meus dados.
   solicitacoes/{id}: tipo (dados | afastamento | troca | requerimento), uid/nome (quem pede), status
   (colega → analise → deferida | indeferida; recusada pelo colega; cancelada pelo militar), criadoEm, historico [{em, por, acao}],
   resposta {texto, porNome, porUid, em}, vistoEm (o militar leu a resposta).
   dados: pecId, alteracoes {campo: novo}, atual {campo: antigo} · afastamento: motivo, inicio, fim, texto, anexos
   troca: modalidade (permuta | autorizacao), data/funcao (meu serviço), colegaUid/colegaNome, dataColega/funcaoColega (permuta: eu tiro o dele), texto, colegaResp, colegaEm.
     Autorização (sem permuta): o colega tira o serviço, mas ele conta para quem pediu (item da escala com mod "autorizacao" e orig).
   requerimento: assunto, texto, anexos. Anexos: [{blob, nome, mime}] em arquivos (com sol: true).
   Ambiente do militar: abre, acompanha, cancela; responde pedidos de troca. Gestão (B1 e Comando): analisa, defere ou indefere;
   deferir atualização de dados grava no Pecúlio; deferir troca troca os nomes na escala. A resposta vai ao militar nas Notificações. */
(function () {
  const { h } = P;
  const S = (window.SolApp = {});
  const TIPOS = { dados: "Atualização de dados", afastamento: "Afastamento/dispensa", troca: "Troca de serviço", requerimento: "Requerimento" };
  const SIT = { colega: ["Aguardando o substituto", "warn"], analise: ["Em análise", "info"], deferida: ["Deferida", "ok"], indeferida: ["Indeferida", "red"],
    recusada: ["Recusada pelo substituto", "red"], cancelada: ["Cancelada", ""] };
  const chip = (st) => h("span", { class: "chip " + (SIT[st]?.[1] || "") }, SIT[st]?.[0] || st);
  const dtHora = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? iso : `${P.pad(d.getDate())}/${P.pad(d.getMonth() + 1)}/${d.getFullYear()} ${P.pad(d.getHours())}:${P.pad(d.getMinutes())}`; };
  const sa = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const ABREV = { "SUB TEN": "ST", "TEN CEL": "TCEL" };
  const modTroca = (x) => x.modalidade || (x.dataColega ? "permuta" : "autorizacao");
  const nomeEsc = (u) => [ABREV[u.posto] || u.posto, u.guerra].filter(Boolean).join(" ");
  const gestao = () => P.isB1();
  const hist = (acao) => ({ em: P.agora(), por: P.nomeMil(P.me), acao });

  // campos do Pecúlio que o militar vê (Meus dados) e pode pedir para corrigir
  const CAMPOS = [
    ["Identificação", [["posto", "Posto/graduação"], ["quadro", "Quadro"], ["guerra", "Nome de guerra"], ["nome", "Nome completo"], ["mf", "MF"], ["situacao", "Situação"]]],
    ["Datas funcionais", [["inclusao", "Inclusão", "date"], ["promocao", "Última promoção", "date"], ["nascimento", "Nascimento", "date"]]],
    ["Contato e endereço", [["telefone", "Telefone"], ["email", "E-mail"], ["cep", "CEP"], ["logradouro", "Logradouro"], ["numero", "Número"], ["complemento", "Complemento"],
      ["bairro", "Bairro"], ["cidade", "Cidade"], ["uf", "UF"]]],
    ["Documentos", [["cpf", "CPF"], ["rg", "RG"]]],
  ];
  const ROTULO = Object.fromEntries(CAMPOS.flatMap(([, cs]) => cs.map(([k, t, ty]) => [k, [t, ty]])));
  const valor = (k, v) => (ROTULO[k]?.[1] === "date" && v ? P.dataBR(v) : v || "—");

  S.inicio = async function (main) {
    const go = () => { window.scrollTo(0, 0); rota(main); };
    window.onhashchange = go; go();
  };
  function rota(root) {
    const main = h("div", { style: "display:flex;flex-direction:column;gap:18px" });
    root.replaceChildren(main);
    const hs = location.hash.replace(/^#\/?/, "").split("/");
    if (hs[0] === "ver" && hs[1]) return ver(main, hs[1]);
    if (gestao()) return listaGestao(main);
    if (hs[0] === "nova" && TIPOS[hs[1]]) return nova(main, hs[1]);
    if (hs[0] === "trocas") return pedidosTroca(main);
    return minhas(main);
  }

  /* ---------- militar: minhas solicitações ---------- */
  async function minhas(main) {
    const [ls, trocas] = await Promise.all([P.db.list("solicitacoes", [["uid", "==", P.me.id]]).catch(() => []),
      P.db.list("solicitacoes", [["colegaUid", "==", P.me.id], ["status", "==", "colega"]]).catch(() => [])]);
    ls.sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
    main.append(h("h2", {}, "Solicitações"),
      trocas.length ? h("a", { class: "note warn", href: "#/trocas", style: "display:block;text-decoration:none;color:inherit" },
        h("b", {}, `${trocas.length} pedido(s) de troca de serviço aguardando a sua resposta.`), " Toque para responder.") : "",
      h("section", { class: "panel" }, h("h3", {}, "Nova solicitação"), h("div", { class: "tiles" },
        Object.entries({ dados: "Corrigir telefone, endereço, e-mail ou outro dado do seu cadastro.", afastamento: "Férias, dispensa, atestado médico e outros afastamentos.",
          troca: "Trocar um serviço da escala publicada com outro militar.", requerimento: "Qualquer outro assunto, com anexo." })
          .map(([k, d]) => h("a", { class: "tile", href: k === "dados" ? "../meus-dados/" : "#/nova/" + k }, h("b", {}, TIPOS[k]), h("span", { class: "muted small" }, d))))),
      h("section", { class: "panel" }, h("h3", {}, "Minhas solicitações"),
        !ls.length ? h("p", { class: "muted small" }, "Você ainda não fez nenhuma solicitação.") :
          h("div", { class: "lines" }, ls.map((x) => h("a", { href: "#/ver/" + x.id, class: "item", style: "color:inherit;text-decoration:none" },
            h("div", { class: "row spread" }, h("b", {}, TIPOS[x.tipo] + resumo(x)), chip(x.status)),
            h("span", { class: "muted small" }, "Aberta em " + dtHora(x.criadoEm) + (x.resposta && !x.vistoEm ? " · resposta nova" : "")))))));
  }
  const resumo = (x) => x.tipo === "afastamento" ? ` · ${x.motivo} (${P.dataBR(x.inicio)} a ${P.dataBR(x.fim)})`
    : x.tipo === "troca" ? ` · ${P.dataBR(x.data)} com ${x.colegaNome}` : x.tipo === "requerimento" ? " · " + (x.assunto || "")
    : x.tipo === "dados" ? " · " + Object.keys(x.alteracoes || {}).map((k) => ROTULO[k]?.[0] || k).join(", ") : "";

  // anexos (PDF ou imagem) → [{blob, nome, mime}]
  async function enviarAnexos(files) {
    const out = [];
    for (const f of files) {
      if (f.type === "application/pdf") {
        const bytes = await P.lerArquivo(f);
        if (bytes.length > 6e6) throw new Error(`${f.name}: PDF maior que 6 MB.`);
        out.push({ blob: await P.db.putBlob(bytes, { sol: true, nome: f.name, mime: "application/pdf" }), nome: f.name, mime: "application/pdf" });
      } else {
        const im = await P.comprimirImagem(f);
        out.push({ blob: await P.db.putBlob(im.bytes, { sol: true, nome: f.name, mime: "image/jpeg" }), nome: f.name.replace(/\.\w+$/, "") + ".jpg", mime: "image/jpeg" });
      }
    }
    return out;
  }
  const lb = (t, e) => h("label", { class: "f" }, t, e);

  /* ---------- militar: nova solicitação (afastamento, troca, requerimento) ---------- */
  async function nova(main, tipo) {
    main.append(h("div", { class: "row spread" }, h("h2", {}, TIPOS[tipo]), h("a", { class: "btn", href: "#/" }, "Voltar")));
    const aviso = h("div", {}), corpo = h("div", { class: "lines" });
    const sec = h("section", { class: "panel" }, aviso, corpo);
    main.append(sec);
    const arq = h("input", { type: "file", accept: "application/pdf,image/*", multiple: true });
    const texto = h("textarea", { rows: 5 });
    let coletar;
    if (tipo === "afastamento") {
      const cfg = await P.db.get("config", "solicitacoes").catch(() => null);
      const motivo = h("select", {}, h("option", { value: "" }, "— escolha —"), (cfg?.tiposAfastamento || P.TIPOS_AFAST).map((t) => h("option", { value: t }, t)));
      const ini = h("input", { type: "date" }), fim = h("input", { type: "date" });
      corpo.append(h("div", { class: "gf" }, lb("Tipo", motivo), lb("Início", ini), lb("Fim", fim)),
        lb("Explicação", texto), lb("Anexos (atestado, documento; PDF ou foto)", arq),
        h("p", { class: "small muted" }, "Atestados e documentos de saúde só são vistos pela B1 e pelo Comando."));
      coletar = () => {
        if (!motivo.value || !ini.value || !fim.value) throw new Error("Informe o tipo, o início e o fim.");
        if (fim.value < ini.value) throw new Error("O fim é antes do início.");
        return { motivo: motivo.value, inicio: ini.value, fim: fim.value, texto: texto.value.trim() };
      };
    } else if (tipo === "requerimento") {
      const assunto = h("input", { placeholder: "Ex.: certidão de tempo de serviço" });
      corpo.append(lb("Assunto", assunto), lb("Texto", texto), lb("Anexos (PDF ou foto)", arq));
      coletar = () => { if (!assunto.value.trim() || !texto.value.trim()) throw new Error("Informe o assunto e o texto."); return { assunto: assunto.value.trim(), texto: texto.value.trim() }; };
    } else if (tipo === "troca") {
      // meus serviços publicados daqui para a frente
      const meus = (await P.db.list("escala", [["membrosPub", "array-contains", P.me.id]]).catch(() => [])).filter((d) => d.id >= P.hoje()).sort((a, b) => (a.id > b.id ? 1 : -1));
      if (!meus.length) { corpo.append(h("p", { class: "muted" }, "Você não tem serviço nas escalas publicadas daqui para a frente.")); return; }
      const opMeus = meus.flatMap((d) => (d.itens || []).filter((i) => i.uid === P.me.id).map((i) => [d.id + "|" + i.f, `${P.dataBR(d.id)} · ${P.diaSemana(d.id)} · ${i.f}`]));
      const meu = h("select", {}, opMeus.map(([v, t]) => h("option", { value: v }, t)));
      const us = (await P.usuarios()).filter((u) => u.id !== P.me.id && P.perfilDe(u) !== "voluntario" && u.posto !== "VOL CIVIL");
      const colega = h("select", {}, h("option", { value: "" }, "— escolha —"), us.map((u) => h("option", { value: u.id }, nomeEsc(u))));
      const mod = h("select", {}, h("option", { value: "permuta" }, "Permuta: eu tiro um serviço do substituto em troca"), h("option", { value: "autorizacao" }, "Autorização (sem permuta): o substituto só tira o meu serviço"));
      const dele = h("select", {}, h("option", { value: "" }, "Escolha primeiro o substituto"));
      const ajuda = h("p", { class: "small muted" });
      const boxDele = lb("Serviço do substituto que eu vou tirar", dele);
      mod.onchange = () => { boxDele.hidden = mod.value !== "permuta";
        ajuda.textContent = mod.value === "permuta" ? "Na permuta, cada um tira o serviço do outro e cada serviço conta para quem o tirou."
          : "Na autorização, o substituto tira o seu serviço no seu lugar, mas o serviço continua contando para você."; };
      mod.onchange();
      colega.onchange = async () => {
        dele.replaceChildren(h("option", { value: "" }, "Carregando os serviços do substituto…"));
        const dias = [...Array(60).keys()].map((i) => P.isoAdd(P.hoje(), i));
        const docs = (await Promise.all(dias.map((d) => P.db.get("escala", d).catch(() => null)))).filter((d) => d?.publicada);
        const ops = docs.flatMap((d) => (d.itens || []).filter((i) => i.uid === colega.value).map((i) => [d.id + "|" + i.f, `${P.dataBR(d.id)} · ${P.diaSemana(d.id)} · ${i.f}`]));
        dele.replaceChildren(h("option", { value: "" }, ops.length ? "— escolha —" : "O substituto não tem serviço publicado nos próximos 60 dias"), ...ops.map(([v, t]) => h("option", { value: v }, t)));
      };
      corpo.append(lb("Modalidade", mod), ajuda, lb("Meu serviço", meu), lb("Substituto que vai tirar o meu serviço", P.pesquisavel(colega)), boxDele, lb("Motivo (opcional)", texto),
        h("p", { class: "small muted" }, "O substituto recebe o pedido e aceita ou recusa. Depois a B1 ou o Comando homologam, e a escala é atualizada."));
      coletar = () => {
        if (!colega.value) throw new Error("Escolha o colega.");
        const [data, funcao] = meu.value.split("|"), u = us.find((x) => x.id === colega.value), [dataColega, funcaoColega] = (dele.value || "|").split("|");
        if (mod.value === "permuta" && !dataColega) throw new Error("Na permuta, escolha o serviço do substituto que você vai tirar (ou mude para Autorização).");
        if (dataColega && dataColega === data) throw new Error("Escolha datas diferentes.");
        const perm = mod.value === "permuta";
        return { modalidade: mod.value, data, funcao, colegaUid: u.id, colegaNome: nomeEsc(u), dataColega: perm ? dataColega : "", funcaoColega: perm ? funcaoColega : "", texto: texto.value.trim() };
      };
      arq.style.display = "none";
    }
    const bt = h("button", { class: "primary", onclick: async () => {
      aviso.replaceChildren();
      let d;
      try { d = coletar(); } catch (e) { return aviso.replaceChildren(h("div", { class: "note warn" }, e.message)); }
      bt.disabled = true;
      try {
        const anexos = tipo === "troca" ? [] : await enviarAnexos(arq.files);
        const id = await P.db.add("solicitacoes", { tipo, uid: P.me.id, nome: P.nomeMil(P.me), ...d, anexos, status: tipo === "troca" ? "colega" : "analise",
          criadoEm: P.agora(), historico: [hist("Solicitação aberta")] });
        P.toast("Solicitação enviada."); location.hash = "#/ver/" + id;
      } catch (e) { console.error(e); bt.disabled = false; aviso.replaceChildren(h("div", { class: "note warn" }, "Erro ao enviar: " + e.message)); }
    } }, "Enviar solicitação");
    sec.append(h("div", { class: "row" }, bt));
  }

  /* ---------- militar: pedidos de troca para mim ---------- */
  async function pedidosTroca(main) {
    const ls = await P.db.list("solicitacoes", [["colegaUid", "==", P.me.id], ["status", "==", "colega"]]).catch(() => []);
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Pedidos de troca para você"), h("a", { class: "btn", href: "#/" }, "Voltar")));
    if (!ls.length) return main.append(h("p", { class: "muted" }, "Nenhum pedido aguardando a sua resposta."));
    for (const x of ls) main.append(h("section", { class: "panel" }, h("div", { class: "lines" },
      h("p", {}, h("b", {}, x.nome), ` pede que você tire o serviço de ${P.dataBR(x.data)} (${P.diaSemana(x.data)}) · ${x.funcao}.`),
      x.dataColega ? h("p", {}, `Permuta: em troca, ${x.nome} tira o seu serviço de ${P.dataBR(x.dataColega)} (${P.diaSemana(x.dataColega)}) · ${x.funcaoColega}.`) : h("p", { class: "muted small" }, "Autorização (sem permuta): você tira o serviço, mas ele conta para quem pediu."),
      x.texto ? h("p", { class: "small" }, "Motivo: " + x.texto) : null,
      h("div", { class: "row" },
        h("button", { class: "primary", onclick: () => responder(x, true) }, "Aceitar"),
        h("button", { class: "ghost danger", onclick: () => responder(x, false) }, "Recusar")))));
    async function responder(x, aceita) {
      if (!confirm(aceita ? "Aceitar a troca? Ela ainda passa pela homologação da B1 ou do Comando." : "Recusar o pedido de troca?")) return;
      await P.db.update("solicitacoes", x.id, { status: aceita ? "analise" : "recusada", colegaResp: aceita ? "aceita" : "recusada", colegaEm: P.agora(),
        historico: [...(x.historico || []), hist(aceita ? "Substituto aceitou a troca" : "Substituto recusou a troca")] });
      P.toast(aceita ? "Troca aceita. Aguarde a homologação." : "Pedido recusado."); rota(P.$("#main"));
    }
  }

  /* ---------- detalhe (militar e gestão) ---------- */
  async function ver(main, id) {
    const x = await P.db.get("solicitacoes", id).catch(() => null);
    main.append(h("div", { class: "row spread" }, h("h2", {}, "Solicitação"), h("a", { class: "btn", href: "#/" }, "Voltar")));
    if (!x) return main.append(h("div", { class: "note warn" }, "Solicitação não encontrada ou sem permissão."));
    const minha = x.uid === P.me.id;
    if (minha && x.resposta && !x.vistoEm && ["deferida", "indeferida"].includes(x.status)) P.db.update("solicitacoes", x.id, { vistoEm: P.agora() }).catch(() => {});
    if (minha && x.status === "recusada" && !x.vistoEm) P.db.update("solicitacoes", x.id, { vistoEm: P.agora() }).catch(() => {});
    const linha = (t, v) => v ? h("div", { class: "row", style: "gap:8px;align-items:baseline" }, h("span", { class: "muted small", style: "min-width:150px" }, t), h("span", {}, v)) : null;
    const det = h("div", { class: "lines" },
      h("div", { class: "row spread" }, h("h3", {}, TIPOS[x.tipo]), chip(x.status)),
      linha("Militar", x.nome), linha("Aberta em", dtHora(x.criadoEm)),
      x.tipo === "afastamento" ? [linha("Tipo", x.motivo), linha("Período", `${P.dataBR(x.inicio)} a ${P.dataBR(x.fim)} (${Math.round((new Date(x.fim) - new Date(x.inicio)) / 864e5) + 1} dia(s))`)] : null,
      x.tipo === "requerimento" ? linha("Assunto", x.assunto) : null,
      x.tipo === "troca" ? [linha("Serviço", `${P.dataBR(x.data)} (${P.diaSemana(x.data)}) · ${x.funcao}`), linha("Quem tira", x.colegaNome),
        linha("Modalidade", modTroca(x) === "permuta" ? "Permuta" : "Autorização (sem permuta): o serviço conta para " + x.nome),
        x.dataColega ? linha("Em troca", `${x.nome} tira ${P.dataBR(x.dataColega)} (${P.diaSemana(x.dataColega)}) · ${x.funcaoColega}`) : null,
        linha("Substituto", x.colegaResp ? (x.colegaResp === "aceita" ? "Aceitou" : "Recusou") + " em " + dtHora(x.colegaEm) : "Ainda não respondeu")] : null,
      x.tipo === "dados" ? h("div", { class: "scroll" }, h("table", { class: "t" }, h("thead", {}, h("tr", {}, h("th", {}, "Campo"), h("th", {}, "Atual"), h("th", {}, "Pedido"))),
        h("tbody", {}, Object.entries(x.alteracoes || {}).map(([k, v]) => h("tr", {}, h("td", {}, ROTULO[k]?.[0] || k), h("td", { class: "muted" }, valor(k, x.atual?.[k])), h("td", {}, h("b", {}, valor(k, v)))))))) : null,
      x.texto ? h("div", {}, h("div", { class: "muted small" }, x.tipo === "troca" ? "Motivo" : x.tipo === "dados" ? "Observação" : "Texto"), h("p", { style: "white-space:pre-wrap" }, x.texto)) : null,
      (x.anexos || []).length ? h("div", { class: "row" }, (x.anexos || []).map((a) => h("button", { class: "ghost", onclick: async () => {
        try { P.baixar(await P.db.getBlob(a.blob), a.nome, a.mime); } catch (e) { P.toast(e.message, true); } } }, "Baixar " + a.nome))) : null,
      x.resposta ? h("div", { class: "note " + (x.status === "deferida" ? "ok" : "warn") }, h("b", {}, (SIT[x.status]?.[0] || "") + " por " + x.resposta.porNome + " em " + dtHora(x.resposta.em)),
        x.resposta.texto ? h("p", { style: "white-space:pre-wrap;margin:6px 0 0" }, x.resposta.texto) : null) : null);
    const sec = h("section", { class: "panel" }, det);
    main.append(sec);
    // ações
    const acoes = h("div", { class: "row" });
    if (minha && ["colega", "analise"].includes(x.status) && !gestao()) acoes.append(h("button", { class: "ghost danger", onclick: async () => {
      if (!confirm("Cancelar esta solicitação?")) return;
      await P.db.update("solicitacoes", x.id, { status: "cancelada", canceladaEm: P.agora(), historico: [...(x.historico || []), hist("Cancelada pelo militar")] });
      P.toast("Solicitação cancelada."); rota(P.$("#main"));
    } }, "Cancelar solicitação"));
    if (gestao() && x.status === "analise") acoes.append(
      h("button", { class: "primary", onclick: () => analisar(x, true) }, x.tipo === "dados" ? "Deferir e atualizar o Pecúlio" : x.tipo === "troca" ? "Homologar e atualizar a escala" : "Deferir"),
      h("button", { class: "ghost danger", onclick: () => analisar(x, false) }, "Indeferir"));
    if (gestao() && x.tipo === "troca" && ["colega", "analise"].includes(x.status)) {
      const folga = await folgaTroca(x).catch(() => []);
      if (folga.length) sec.append(h("div", { class: "note warn" }, h("b", {}, "Atenção B1: a troca não respeita o dia de folga."), folga.map((t) => h("div", { class: "small" }, t))));
    }
    if (acoes.children.length) sec.append(acoes);
    if ((x.historico || []).length) main.append(h("section", { class: "panel" }, h("h3", {}, "Histórico"),
      h("div", { class: "lines" }, x.historico.map((e) => h("div", { class: "small" }, h("b", {}, dtHora(e.em)), ` · ${e.por} · ${e.acao}`)))));
  }

  /* ---------- folga mínima na troca: quem tira um dia não entra no dia seguinte ----------
     simula a troca na escala e confere o dia anterior e o seguinte de cada serviço trocado */
  async function folgaTroca(x) {
    if (x.tipo !== "troca") return [];
    const dias = [...new Set([x.data, x.dataColega].filter(Boolean).flatMap((d) => [P.isoAdd(d, -1), d, P.isoAdd(d, 1)]))];
    const esc = Object.fromEntries(await Promise.all(dias.map(async (d) => [d, (await P.db.get("escala", d).catch(() => null))?.itens || []])));
    const guarda = (f) => /GUARDA/i.test(String(f || "")); // escala extra: fora da regra da folga
    const quem = (uid, d) => (esc[d] || []).some((i) => i.uid === uid && !guarda(i.f));
    const troca = (d, f, de, para) => { esc[d] = (esc[d] || []).map((i) => (i.f === f && i.uid === de ? { ...i, uid: para } : i)); };
    troca(x.data, x.funcao, x.uid, x.colegaUid);
    if (x.dataColega) troca(x.dataColega, x.funcaoColega, x.colegaUid, x.uid);
    const out = [], ddmm = (d) => d.slice(8) + "/" + d.slice(5, 7);
    const conf = (uid, nome, d) => { for (const v of [P.isoAdd(d, -1), P.isoAdd(d, 1)]) if (quem(uid, v)) out.push(`${nome} tiraria ${ddmm(d)} e também está escalado em ${ddmm(v)}: sem o dia de folga.`); };
    if (!guarda(x.funcao)) conf(x.colegaUid, x.colegaNome + " (substituto)", x.data);
    if (x.dataColega && !guarda(x.funcaoColega)) conf(x.uid, x.nome, x.dataColega);
    return out;
  }

  /* ---------- gestão: deferir / indeferir ---------- */
  async function analisar(x, defere) {
    const txt = h("textarea", { rows: 4, placeholder: defere ? "Observação para o militar (opcional)" : "Motivo do indeferimento" });
    const avisos = [], folga = defere ? await folgaTroca(x).catch(() => []) : [];
    if (defere && x.tipo === "troca") avisos.push(`Os nomes serão trocados na escala, com a troca sinalizada. ${modTroca(x) === "autorizacao" ? "Autorização (sem permuta): o serviço continua contando para " + x.nome + "." : "Permuta: cada serviço conta para quem o tirar."} Se o serviço for CMD DE SOS ou ADJ/FISCAL, confira também o Designar serviço do Livro de Partes.`);
    if (defere && x.tipo === "dados") avisos.push("Os dados pedidos serão gravados no Pecúlio do militar.");
    const r = await P.dialogo(defere ? (x.tipo === "troca" ? "Homologar troca" : "Deferir solicitação") : "Indeferir solicitação",
      h("div", { class: "lines", style: "min-width:min(520px,85vw)" }, folga.length ? h("div", { class: "note warn" }, h("b", {}, "Atenção: a troca não respeita o dia de folga."), folga.map((t) => h("div", { class: "small" }, t))) : null,
        avisos.map((a) => h("p", { class: "small muted" }, a)), txt), [["Cancelar", null], [defere ? "Confirmar" : "Indeferir", "ok", defere ? "primary" : "danger"]]);
    if (r !== "ok") return;
    if (!defere && !txt.value.trim()) return P.toast("Informe o motivo do indeferimento.", true);
    try {
      if (defere && x.tipo === "dados") await aplicarDados(x);
      if (defere && x.tipo === "troca") await aplicarTroca(x);
      // afastamento deferido entra no cadastro de afastamentos da Escala (aparece no rodapé da escala)
      if (defere && x.tipo === "afastamento") await P.db.add("afastamentos", { nome: nomeEsc(P.me.id === x.uid ? P.me : (await P.usuarios()).find((u) => u.id === x.uid) || { guerra: x.nome }),
        uid: x.uid, motivo: x.motivo, inicio: x.inicio, fim: x.fim, obs: "", solId: x.id, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
      const status = defere ? "deferida" : "indeferida";
      await P.db.update("solicitacoes", x.id, { status, resposta: { texto: txt.value.trim(), porNome: P.nomeMil(P.me), porUid: P.me.id, em: P.agora() },
        historico: [...(x.historico || []), hist(defere ? (x.tipo === "troca" ? "Troca homologada" : "Deferida") : "Indeferida")] });
      // aviso ao militar (e ao colega, na troca) pelas Notificações
      const dest = [x.uid, ...(x.tipo === "troca" && defere ? [x.colegaUid] : [])];
      await P.db.add("notificacoes", { tipo: "comunicado", titulo: `Solicitação ${defere ? "deferida" : "indeferida"}: ${TIPOS[x.tipo]}${resumo(x)}`,
        texto: (txt.value.trim() || (defere ? "Sua solicitação foi deferida." : "")) + "\n\nVeja os detalhes em Solicitações.", alvoTexto: x.nome,
        destinatarios: dest, leituras: {}, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) }).catch(() => {});
      P.audit(defere ? "Solicitação deferida" : "Solicitação indeferida", "solicitacoes/" + x.id, `${TIPOS[x.tipo]} · ${x.nome}${resumo(x)}`);
      P.toast(defere ? "Deferida." : "Indeferida."); rota(P.$("#main"));
    } catch (e) { console.error(e); P.toast("Erro: " + e.message, true); }
  }
  async function aplicarDados(x) {
    let pec = x.pecId ? await P.db.get("peculio", x.pecId).catch(() => null) : null;
    if (!pec) pec = (await P.db.list("peculio", [["uid", "==", x.uid]]))[0];
    if (!pec) throw new Error("O militar não tem cadastro no Pecúlio ligado ao login.");
    await P.db.update("peculio", pec.id, { ...x.alteracoes, atualizadoEm: P.agora(), atualizadoPor: P.me.id });
  }
  // troca os nomes na escala: no dia do pedido, o colega entra no lugar do militar; no dia do colega (se houver), o contrário
  async function aplicarTroca(x) {
    const us = await P.usuarios(true), eu = us.find((u) => u.id === x.uid), ele = us.find((u) => u.id === x.colegaUid);
    if (!eu || !ele) throw new Error("Militar ou substituto sem login ativo.");
    const mod = modTroca(x);
    const trocar = async (data, funcao, de, para) => {
      const d = await P.db.get("escala", data);
      const it = (d?.itens || []).find((i) => i.uid === de.id && i.f === funcao);
      if (!it) throw new Error(`${P.dataBR(data)}: ${nomeEsc(de)} não está mais em ${funcao} na escala.`);
      // sinalizada na escala: quem tira (nome/uid), quem estava (orig) e a modalidade; na autorização o serviço conta para orig
      const orig = it.orig && it.troca ? it.orig : { nome: it.nome, uid: de.id };
      const itens = d.itens.map((i) => (i === it ? { f: i.f, nome: nomeEsc(para), uid: para.id, troca: x.id, mod, orig } : i));
      const membros = [...new Set(itens.map((i) => i.uid).filter(Boolean))];
      await P.db.update("escala", data, { itens, membros, membrosPub: d.publicada ? membros : [], atualizadoEm: P.agora(), atualizadoPor: P.me.id, atualizadoPorNome: P.nomeMil(P.me) });
    };
    const datas = [x.data, x.dataColega].filter(Boolean);
    await P.versaoEscala(datas, "Estado anterior ao controle de versões", { soSeVazia: true }).catch(() => {});
    await trocar(x.data, x.funcao, eu, ele);
    if (x.dataColega) await trocar(x.dataColega, x.funcaoColega, ele, eu);
    await P.versaoEscala(datas, "Troca de serviço homologada", { detalhe: `${x.colegaNome} no lugar de ${x.nome} (${modTroca(x) === "permuta" ? "permuta" : "autorização"})` }).catch(() => {});
  }

  /* ---------- gestão: lista para análise ---------- */
  const F = { st: "abertas", tipo: "", q: "" };
  async function listaGestao(main) {
    const fSt = h("select", {}, [["abertas", "Em aberto (análise e aguardando substituto)"], ["analise", "Em análise"], ["colega", "Aguardando substituto"], ["deferida", "Deferidas"],
      ["indeferida", "Indeferidas"], ["recusada", "Recusadas pelo substituto"], ["cancelada", "Canceladas"], ["", "Todas"]].map(([v, t]) => h("option", { value: v }, t)));
    const fTipo = h("select", {}, h("option", { value: "" }, "Todos os tipos"), Object.entries(TIPOS).map(([k, t]) => h("option", { value: k }, t)));
    const busca = h("input", { type: "search", placeholder: "Militar, assunto…" });
    fSt.value = F.st; fTipo.value = F.tipo; busca.value = F.q;
    const res = h("section", { class: "panel" }, h("p", { class: "muted" }, "Carregando…"));
    main.append(h("h2", {}, "Solicitações do efetivo"),
      h("section", { class: "panel" }, h("div", { class: "gf" }, h("label", { class: "f" }, "Situação", fSt), h("label", { class: "f" }, "Tipo", fTipo), h("label", { class: "f" }, "Buscar", busca))), res);
    const ls = (await P.db.list("solicitacoes")).sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
    const mostrar = () => {
      Object.assign(F, { st: fSt.value, tipo: fTipo.value, q: busca.value });
      const t = sa(F.q);
      const fs = ls.filter((x) => (!F.st || (F.st === "abertas" ? ["analise", "colega"].includes(x.status) : x.status === F.st)) && (!F.tipo || x.tipo === F.tipo)
        && (!t || sa([x.nome, x.colegaNome, x.assunto, x.motivo, x.texto].join(" ")).includes(t)));
      res.replaceChildren(h("h3", {}, `${fs.length} solicitação(ões)`),
        !fs.length ? h("p", { class: "muted small" }, "Nenhuma solicitação.") :
        h("div", { class: "lines" }, fs.map((x) => h("a", { href: "#/ver/" + x.id, class: "item", style: "color:inherit;text-decoration:none" },
          h("div", { class: "row spread" }, h("b", {}, `${x.nome} · ${TIPOS[x.tipo]}`), chip(x.status)),
          h("span", { class: "muted small" }, resumo(x).replace(/^ · /, "") + " · aberta em " + dtHora(x.criadoEm))))));
    };
    fSt.onchange = fTipo.onchange = mostrar; busca.oninput = mostrar;
    mostrar();
  }

  /* ---------- Meus dados (ambiente do militar) ---------- */
  S.meusDados = async function (main) {
    const pec = (await P.db.list("peculio", [["uid", "==", P.me.id]]).catch(() => []))[0];
    main.append(h("h2", {}, "Meus dados"));
    if (!pec) return main.append(h("div", { class: "note warn" }, "Seu cadastro no Pecúlio ainda não está ligado ao seu login. Procure a B1."));
    const abertas = (await P.db.list("solicitacoes", [["uid", "==", P.me.id]]).catch(() => [])).filter((x) => x.tipo === "dados" && x.status === "analise");
    if (abertas.length) main.append(h("a", { class: "note info", href: "../solicitacoes/#/ver/" + abertas[0].id, style: "display:block;text-decoration:none;color:inherit" },
      "Você tem um pedido de atualização de dados em análise. Toque para ver."));
    for (const [g, cs] of CAMPOS) main.append(h("section", { class: "panel" }, h("h3", {}, g),
      h("div", { class: "lines" }, cs.map(([k, t]) => h("div", { class: "row", style: "gap:8px;align-items:baseline" },
        h("span", { class: "muted small", style: "min-width:150px" }, t), h("span", {}, valor(k, pec[k])))))));
    main.append(h("div", { class: "sticky-actions row" }, h("button", { class: "primary", onclick: () => pedirCorrecao(pec) }, "Pedir correção dos meus dados")));
  };
  async function pedirCorrecao(pec) {
    const ins = {};
    const obs = h("textarea", { rows: 3, placeholder: "Observação (opcional)" });
    const aviso = h("div", {});
    const corpo = h("div", { class: "lines", style: "min-width:min(620px,88vw);max-height:65vh;overflow:auto" },
      h("p", { class: "small muted" }, "Altere só o que está errado ou desatualizado. A B1 confere e atualiza o seu cadastro."), aviso,
      CAMPOS.map(([g, cs]) => h("div", {}, h("b", {}, g), h("div", { class: "gf" }, cs.map(([k, t, ty]) => {
        ins[k] = h("input", { type: ty || "text", value: pec[k] || "" }); return lb(t, ins[k]); })))),
      lb("Observação", obs));
    for (;;) {
      const r = await P.dialogo("Pedir correção dos meus dados", corpo, [["Cancelar", null], ["Enviar pedido", "ok", "primary"]]);
      if (r !== "ok") return;
      const alteracoes = {}, atual = {};
      for (const [k, el] of Object.entries(ins)) { const v = el.value.trim(); if (v !== String(pec[k] || "")) { alteracoes[k] = v; atual[k] = pec[k] || ""; } }
      if (!Object.keys(alteracoes).length) { aviso.replaceChildren(h("div", { class: "note warn" }, "Nenhum dado foi alterado.")); continue; }
      try {
        const id = await P.db.add("solicitacoes", { tipo: "dados", uid: P.me.id, nome: P.nomeMil(P.me), pecId: pec.id, alteracoes, atual, texto: obs.value.trim(), anexos: [],
          status: "analise", criadoEm: P.agora(), historico: [hist("Solicitação aberta")] });
        P.toast("Pedido enviado à B1."); location.href = "../solicitacoes/#/ver/" + id; return;
      } catch (e) { aviso.replaceChildren(h("div", { class: "note warn" }, "Erro ao enviar: " + e.message)); }
    }
  }
})();
