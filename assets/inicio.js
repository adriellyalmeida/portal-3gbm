/* Página inicial (painel): saudação, próximo serviço, contadores, calendário da escala, notificações, comunicados,
   acesso rápido. Ambiente do militar: o que é dele. Ambiente de gestão: pendências do quartel. */
(function () {
  const { h } = P;
  const PAPEL = { ofDia: "Oficial de Dia", adjunto: "Adjunto", auxiliar: "Auxiliar" };
  const STATUS = { aberta: "Em preenchimento", revisao: "Em revisão", fechada: "Aguardando assinatura", assinada: "Aguardando visto", visada: "Concluída" };
  const ok = (p) => Promise.resolve(p).catch(() => []);
  const hoje = () => P.hoje();
  const titulo = (s) => String(s || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  const mesDe = (iso) => iso.slice(0, 7);
  const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const dataRel = (iso) => {
    if (!iso) return "";
    const d = new Date(iso), dia = `${d.getFullYear()}-${P.pad(d.getMonth() + 1)}-${P.pad(d.getDate())}`, hr = `${P.pad(d.getHours())}:${P.pad(d.getMinutes())}`;
    return dia === hoje() ? "Hoje, " + hr : dia === P.isoAdd(hoje(), -1) ? "Ontem, " + hr : P.dataBR(dia);
  };
  const pendente = (n) => (n.tipo === "memorando" ? !n.resposta : !(n.leituras || {})[P.me.id]);
  const cab = (ico, t, href, link) => h("div", { class: "ph" }, P.icone(ico), h("h3", {}, t), href ? h("a", { href }, link || "Ver todos", P.icone("seta")) : null);

  window.Inicio = {
    async inicio(main) {
      window.onhashchange = () => rota(main);
      rota(main);
    },
  };
  function rota(root) {
    const main = h("div", { class: "dash" });
    root.replaceChildren(main);
    if (location.hash === "#/usuarios") return location.replace("admin/#/usuarios"); // endereço antigo
    return P.amb === "gestao" ? gestao(main) : militar(main);
  }

  /* ---------- peças ---------- */
  function hero(sub, texto) {
    return h("section", { class: "hero" },
      h("div", { class: "hero-t" }, h("h2", {}, "Olá, " + titulo(P.me.guerra) + "!"), h("p", { class: "hero-s" }, sub), h("p", {}, texto)),
      h("div", { class: "hero-art", "aria-hidden": "true" }, h("img", { src: "img/3gbm.png?v=2", alt: "" })));
  }
  function proximo(sv, vazio) {
    const c = h("section", { class: "prox" }, P.icone("escala", "big"));
    if (!sv) c.append(h("div", {}, h("h3", {}, "Próximo serviço"), h("p", { class: "muted" }, vazio), h("a", { href: "escalas/" }, "Ver escala", P.icone("seta"))));
    else c.append(h("div", {}, h("h3", {}, "Próximo serviço"), h("b", { class: "prox-d" }, P.dataBR(sv.data)),
      h("span", { class: "muted" }, titulo(P.diaSemana(sv.data)) + (sv.funcoes ? " • " + sv.funcoes : "")),
      h("a", { href: "escalas/#/semana/" + sv.data }, "Ver escala completa", P.icone("seta"))));
    return c;
  }
  function stat(ico, n, txt, cor, href) {
    return h("a", { class: "stat " + cor, href }, P.icone(ico, "big"), h("div", {}, h("b", {}, n == null ? "…" : String(n)), h("span", {}, txt)));
  }
  function acesso(itens) {
    return h("section", { class: "panel" }, cab("raio", "Acesso rápido"),
      h("div", { class: "rapido" }, itens.filter(Boolean).map(([ico, t, href]) => /^livro-de-partes\//.test(href) && P.inativo("livro")
        ? h("span", { class: "off", title: "Módulo inativo por enquanto" }, P.icone(ico), h("span", {}, t), h("small", { class: "em-breve" }, "inativo"))
        : h("a", { href }, P.icone(ico), h("span", {}, t)))));
  }
  const lema = () => h("div", { class: "lema" }, h("span", {}, "Disciplina • Compromisso • Serviço"), h("img", { src: "img/3gbm.png?v=2", alt: "" }));

  /* calendário: marca(dia) → {cls, dot, title}; ao clicar abre a semana da escala */
  function calendario(carregar) {
    let mes = mesDe(hoje());
    const corpo = h("div", { class: "cal" }), rotulo = h("b", { class: "cal-m" });
    const ir = (d) => { const [a, m] = mes.split("-").map(Number); const x = new Date(a, m - 1 + d, 1); mes = `${x.getFullYear()}-${P.pad(x.getMonth() + 1)}`; desenha(); };
    async function desenha() {
      const [a, m] = mes.split("-").map(Number);
      rotulo.textContent = P.MESES[m - 1].replace(/^./, (c) => c.toUpperCase()) + " de " + a;
      const ini = new Date(a, m - 1, 1), off = ini.getDay(), fim = new Date(a, m, 0).getDate();
      const primeiro = P.isoAdd(`${mes}-01`, -off);
      const marcas = await carregar(primeiro, P.isoAdd(primeiro, 41));
      corpo.replaceChildren(...DIAS.map((d) => h("div", { class: "cal-h" }, d)), ...[...Array(Math.ceil((off + fim) / 7) * 7).keys()].map((i) => {
        const d = P.isoAdd(primeiro, i), mk = marcas[d] || {};
        return h("a", { class: "cal-d" + (mesDe(d) !== mes ? " fora" : "") + (d === hoje() ? " hoje" : "") + (mk.cls ? " " + mk.cls : ""), href: "escalas/#/semana/" + d, title: mk.title || "" },
          h("span", {}, String(+d.slice(8))), mk.dot ? h("i", { class: "dot " + mk.dot }) : null);
      }));
    }
    desenha();
    return h("div", {}, h("div", { class: "cal-nav" }, h("button", { class: "ghost", "aria-label": "Mês anterior", onclick: () => ir(-1) }, P.icone("esq")), rotulo,
      h("div", { class: "row", style: "gap:4px" }, h("button", { class: "cal-hoje", onclick: () => { mes = mesDe(hoje()); desenha(); } }, P.icone("escala"), "Hoje"),
        h("button", { class: "ghost", "aria-label": "Próximo mês", onclick: () => ir(1) }, P.icone("dir")))), corpo);
  }
  function listaNotif(ls, vazio) {
    if (!ls.length) return h("p", { class: "muted small" }, vazio);
    return h("div", { class: "nl" }, ls.map((n) => {
      const pend = pendente(n), prazo = n.tipo === "memorando" && !n.resposta && n.prazoAte;
      return h("a", { class: "nl-i", href: "notificacoes/#/n/" + n.id },
        h("i", { class: "dot " + (pend ? (prazo ? "laranja" : "verm") : "cinza") }),
        h("div", { class: "nl-t" }, h("b", {}, n.tipo === "memorando" ? `Memorando nº ${n.numero}${n.assunto ? ": " + n.assunto : ""}` : n.titulo || "Comunicado"),
          h("span", {}, n.tipo === "memorando" ? (n.resposta ? "Justificativa enviada." : n.prazoAte ? "Responder até " + P.dataBR(n.prazoAte.slice(0, 10)) + "." : "Dê o ciente para começar o prazo de resposta.")
            : String(n.texto || "").split("\n")[0].slice(0, 90))),
        h("span", { class: "quando " + (pend ? (prazo ? "laranja" : "verm") : "") }, dataRel(n.criadoEm)));
    }));
  }
  function listaComunicados(ls, vazio) {
    if (!ls.length) return h("p", { class: "muted small" }, vazio);
    return h("div", { class: "nl" }, ls.map((n) => {
      const lido = !!(n.leituras || {})[P.me.id];
      return h("a", { class: "nl-i", href: "notificacoes/#/n/" + n.id }, h("i", { class: "dot " + (lido ? "cinza" : "verm") }),
        h("div", { class: "nl-t" }, h("b", {}, n.titulo || "Comunicado"), h("span", {}, "Publicado em " + P.dataBR(String(n.criadoEm).slice(0, 10)) + (n.criadoPorNome ? " · " + n.criadoPorNome : ""))),
        h("span", { class: "chip " + (lido ? "ok" : "red") }, lido ? "Ciente" : "Aguardando ciência"));
    }));
  }
  // serviços do Livro de Partes que ainda pedem algo de mim
  async function meuLivro() {
    const desde = P.isoAdd(hoje(), -7);
    const svs = (await ok(P.db.list("servico", [["membros", "array-contains", P.me.id]]))).filter((s) => s.data >= desde).sort((a, b) => (a.data > b.data ? 1 : -1));
    const itens = [];
    for (const sv of svs) { const p = await P.db.get("partes", sv.id).catch(() => null); if (p?.status !== "visada") itens.push([sv, p]); }
    if (!itens.length) return null;
    return h("section", { class: "panel" }, cab("livro", "Meu serviço no Livro de Partes", "livro-de-partes/", "Abrir"),
      h("div", { class: "nl" }, itens.map(([sv, p]) => {
        const papeis = Object.keys(PAPEL).filter((k) => sv[k]?.uid === P.me.id).map((k) => PAPEL[k]).join(", ");
        const st = p ? STATUS[p.status] : sv.data > hoje() ? "Futura" : "Não iniciada";
        return h("a", { class: "nl-i", href: "livro-de-partes/#/parte/" + sv.id }, h("i", { class: "dot " + (!p || p.status === "aberta" ? "laranja" : "azul") }),
          h("div", { class: "nl-t" }, h("b", {}, P.dataBR(sv.data) + " · " + P.diaSemana(sv.data) + (sv.data === hoje() ? " (hoje)" : "")),
            h("span", {}, "Você é " + papeis + (sv.numero ? " · Parte nº " + P.pad(sv.numero) : ""))),
          h("span", { class: "chip" + (!p || p.status === "aberta" ? " warn" : " info") }, st));
      })));
  }
  const funcoesDe = (d) => (d.itens || []).filter((i) => i.uid === P.me.id).map((i) => i.f).join(", ");

  /* ---------- ambiente do militar ---------- */
  async function militar(main) {
    const [esc, nots, sols, trocas] = await Promise.all([
      ok(P.db.list("escala", [["membrosPub", "array-contains", P.me.id]])),
      ok(P.db.list("notificacoes", [["destinatarios", "array-contains", P.me.id]])),
      ok(P.db.list("solicitacoes", [["uid", "==", P.me.id]])),
      ok(P.db.list("solicitacoes", [["colegaUid", "==", P.me.id], ["status", "==", "colega"]]))]);
    const meus = esc.filter((d) => d.publicada !== false).sort((a, b) => (a.id > b.id ? 1 : -1));
    const prox = meus.find((d) => d.id >= hoje());
    nots.sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1));
    const coms = nots.filter((n) => n.tipo === "comunicado");
    const avisos = [];
    if (trocas.length) avisos.push(h("a", { class: "note warn aviso", href: "solicitacoes/#/trocas" }, h("b", {}, `${trocas.length} pedido(s) de troca de serviço aguardando a sua resposta.`), " Toque para responder."));
    const resp = sols.filter((x) => ["deferida", "indeferida", "recusada"].includes(x.status) && !x.vistoEm).length;
    if (resp) avisos.push(h("a", { class: "note info aviso", href: "solicitacoes/" }, h("b", {}, `${resp} solicitação(ões) com resposta nova.`), " Toque para ver."));

    const marcas = (ini, fim) => {
      const m = {};
      for (const d of meus) if (d.id >= ini && d.id <= fim) m[d.id] = { cls: "serv", title: "Serviço: " + funcoesDe(d) };
      for (const n of nots) if (n.tipo === "memorando" && !n.resposta && n.prazoAte) { const d = n.prazoAte.slice(0, 10); m[d] = { ...(m[d] || {}), dot: "laranja", title: ((m[d]?.title || "") + " Prazo do memorando nº " + n.numero).trim() }; }
      for (const s of sols) if (s.tipo === "afastamento" && s.status === "deferida") for (let d = s.inicio; d && d <= s.fim; d = P.isoAdd(d, 1)) m[d] = { ...(m[d] || {}), dot: m[d]?.dot || "verde", title: ((m[d]?.title || "") + " " + s.motivo).trim() };
      return m;
    };
    const livro = h("div", { class: "dash-col" });
    main.append(...avisos,
      h("div", { class: "dash-top" }, hero("Bem-vindo ao Portal 3º GBM.", "Acompanhe sua escala, responda às notificações e fique por dentro das informações do quartel."),
        proximo(prox && { data: prox.id, funcoes: funcoesDe(prox) }, "Nenhum serviço nas escalas publicadas.")),
      h("div", { class: "stats" },
        stat("escala", meus.filter((d) => mesDe(d.id) === mesDe(hoje())).length, "Serviços no mês", "laranja", "escalas/"),
        stat("sino", nots.filter(pendente).length, "Notificações pendentes", "amarelo", "notificacoes/"),
        stat("troca", sols.filter((x) => ["colega", "analise"].includes(x.status)).length, "Solicitações em análise", "azul", "solicitacoes/"),
        stat("doc", coms.filter((n) => !(n.leituras || {})[P.me.id]).length, "Novos comunicados", "verde", "notificacoes/")),
      h("div", { class: "dash-grid" },
        h("div", { class: "dash-col" },
          h("section", { class: "panel" }, cab("escala", "Escala de Serviço", "escalas/", "Ver escala completa"), calendario(async (a, b) => marcas(a, b)),
            h("div", { class: "cal-leg" }, h("span", {}, h("i", { class: "q serv" }), "Meu serviço"), h("span", {}, h("i", { class: "dot laranja" }), "Prazo de memorando"), h("span", {}, h("i", { class: "dot verde" }), "Afastamento"))),
          h("section", { class: "panel" }, cab("megafone", "Últimos comunicados", "notificacoes/"), listaComunicados(coms.slice(0, 3), "Nenhum comunicado.")),
          livro),
        h("div", { class: "dash-col" },
          h("section", { class: "panel" }, cab("sino", "Notificações", "notificacoes/", "Ver todas"), listaNotif(nots.slice(0, 4), "Nenhuma notificação.")),
          acesso([["escala", "Minha escala", "escalas/"], ["troca", "Troca de serviço", "solicitacoes/#/nova/troca"], ["sino", "Responder notificações", "notificacoes/"],
            ["livro", "Minhas partes", "livro-de-partes/"], ["ficha", "Meu cadastro", "meus-dados/"], ["doc", "Afastamento", "solicitacoes/#/nova/afastamento"],
            ["caixa", "Requerimento", "solicitacoes/#/nova/requerimento"], ["prancheta", "Solicitações", "solicitacoes/"]]),
          lema())));
    const lv = P.inativo("livro") ? null : await meuLivro(); if (lv) livro.append(lv);
  }

  /* ---------- ambiente de gestão ---------- */
  async function gestao(main) {
    const R = P.perm, b1 = R.b1(), adm = R.admin();
    const semana = (iso) => { const d = new Date(iso + "T12:00:00"); return P.isoAdd(iso, -((d.getDay() - 5 + 7) % 7)); }; // a semana da escala começa na sexta
    const semAtual = semana(hoje()), semProx = P.isoAdd(semAtual, 7);
    const [sols, alts, nots, esc, partes, pecs, exts, meusEsc, minhas] = await Promise.all([
      b1 ? ok(P.db.list("solicitacoes", [["status", "==", "analise"]])) : [],
      ok(P.db.list("alteracoes")).then((l) => l.filter((a) => !a.despachado)),
      b1 ? ok(P.db.list("notificacoes", [["tipo", "==", "memorando"]])) : [],
      ok(P.db.list("escala", [["data", ">=", semAtual], ["data", "<=", P.isoAdd(semProx, 6)]])),
      b1 ? ok(P.db.list("partes", [["status", "in", ["revisao", "fechada", "assinada"]]])) : [],
      ok(P.db.list("peculio")), ok(P.db.list("externos")),
      R.vol() ? [] : ok(P.db.list("escala", [["membrosPub", "array-contains", P.me.id]])),
      R.vol() ? [] : ok(P.db.list("notificacoes", [["destinatarios", "array-contains", P.me.id]]))]);
    const memPend = nots.filter((n) => !n.resposta);
    const naoPub = esc.filter((d) => !d.publicada).length;
    const prox = meusEsc.filter((d) => d.id >= hoje()).sort((a, b) => (a.id > b.id ? 1 : -1))[0];

    // pendências
    const itens = [];
    const item = (n, txt, href, cls) => n ? itens.push(h("a", { href, class: "nl-i" }, h("i", { class: "dot " + ({ red: "verm", info: "azul" }[cls] || "laranja") }),
      h("div", { class: "nl-t" }, h("b", {}, txt)), h("span", { class: "chip " + (cls || "warn") }, String(n)))) : null;
    const dias = (ini) => esc.filter((d) => d.data >= ini && d.data <= P.isoAdd(ini, 6));
    item(sols.length, "Solicitações aguardando análise", "solicitacoes/");
    item(alts.length, adm ? "Alterações aguardando seu despacho ou ciente" : "Alterações aguardando despacho do Comando", "alteracoes/");
    item(nots.filter((n) => !n.resposta && n.prazoAte && n.prazoAte < P.agora()).length, "Memorandos com prazo vencido sem justificativa", "notificacoes/#/memorandos", "red");
    item(nots.filter((n) => !n.cienteEm).length, "Memorandos sem ciente do militar", "notificacoes/#/memorandos");
    if (!dias(semProx).length) itens.push(h("a", { href: "escalas/#/semana/" + semProx, class: "nl-i" }, h("i", { class: "dot laranja" }),
      h("div", { class: "nl-t" }, h("b", {}, `Escala de ${P.dataBR(semProx)} a ${P.dataBR(P.isoAdd(semProx, 6))} ainda não lançada`)), h("span", { class: "chip warn" }, "lançar")));
    for (const ini of [semAtual, semProx]) item(dias(ini).filter((d) => !d.publicada).length, `Dias não publicados na escala de ${P.dataBR(ini)} a ${P.dataBR(P.isoAdd(ini, 6))}`, "escalas/#/semana/" + ini);
    if (adm && !P.inativo("livro")) item(partes.filter((p) => p.status === "assinada").length, "Partes aguardando seu visto", "livro-de-partes/", "red");
    if (!P.inativo("livro")) item(partes.filter((p) => p.status !== "assinada").length, "Partes em revisão ou aguardando assinatura do Of de Dia", "livro-de-partes/", "info");
    if (window.EF) item(pecs.filter((p) => EF.pendencias(p).length).length, "Militares do Pecúlio com campos a completar", "peculio/");
    item(pecs.filter((p) => !p.uid && p.posto !== "VOL CIVIL" && !["TRANSFERIDO", "INATIVO"].includes(p.situacao)).length, "Militares do Pecúlio sem login", b1 ? "admin/#/usuarios" : "peculio/", "info");
    item(exts.filter((x) => !x.unidade).length, "Militares externos sem unidade", "peculio/#/externos");

    const marcas = async (ini, fim) => {
      const ds = await ok(P.db.list("escala", [["data", ">=", ini], ["data", "<=", fim]]));
      const m = {};
      for (const d of ds) m[d.data] = { dot: d.publicada ? "verde" : "laranja", title: d.publicada ? "Escala publicada" : "Escala em rascunho" };
      for (const d of meusEsc) if (d.id >= ini && d.id <= fim) m[d.id] = { ...(m[d.id] || {}), cls: "serv", title: "Meu serviço: " + funcoesDe(d) };
      return m;
    };
    main.append(
      h("div", { class: "dash-top" }, hero("Gestão do 3º GBM.", "Acompanhe as pendências, publique a escala, analise as solicitações e envie as notificações ao efetivo."),
        R.vol() ? h("section", { class: "prox" }, P.icone("escala", "big"), h("div", {}, h("h3", {}, "Escala desta semana"),
          h("b", { class: "prox-d" }, `${dias(semAtual).filter((d) => d.publicada).length}/7`), h("span", { class: "muted" }, "dias publicados"),
          h("a", { href: "escalas/#/semana/" + semAtual }, "Abrir a semana", P.icone("seta"))))
          : proximo(prox && { data: prox.id, funcoes: funcoesDe(prox) }, "Você não tem serviço nas escalas publicadas.")),
      h("div", { class: "stats" },
        b1 ? stat("caixa", sols.length, "Solicitações em análise", "laranja", "solicitacoes/") : stat("efetivo", pecs.length, "Militares no Pecúlio", "laranja", "peculio/"),
        stat("troca", alts.length, "Alterações sem despacho", "amarelo", "alteracoes/"),
        b1 ? stat("sino", memPend.length, "Memorandos sem resposta", "azul", "notificacoes/#/memorandos") : stat("efetivo", exts.length, "Militares externos", "azul", "peculio/#/externos"),
        stat("escala", naoPub, "Dias de escala a publicar", "verde", "escalas/")),
      h("div", { class: "dash-grid" },
        h("div", { class: "dash-col" },
          h("section", { class: "panel" }, cab("escala", "Escala de Serviço", "escalas/", "Abrir a escala"), calendario(marcas),
            h("div", { class: "cal-leg" }, R.vol() ? null : h("span", {}, h("i", { class: "q serv" }), "Meu serviço"), h("span", {}, h("i", { class: "dot verde" }), "Publicada"), h("span", {}, h("i", { class: "dot laranja" }), "Rascunho"))),
          h("section", { class: "panel" }, cab("prancheta", "Pendências"), itens.length ? h("div", { class: "nl" }, itens) : h("p", { class: "muted" }, "Nenhuma pendência. ✓"))),
        h("div", { class: "dash-col" },
          R.vol() ? null : h("section", { class: "panel" }, cab("sino", "Minhas notificações", "notificacoes/", "Ver todas"),
            listaNotif(minhas.sort((a, b) => (a.criadoEm < b.criadoEm ? 1 : -1)).slice(0, 3), "Nenhuma notificação para você.")),
          acesso([["escala", "Escala", "escalas/"], R.vol() ? ["prancheta", "Designar serviço", "livro-de-partes/#/designar"] : ["livro", "Livro de Partes", "livro-de-partes/"],
            ["troca", "Alterações", "alteracoes/"], ["efetivo", "Efetivo", "peculio/"],
            b1 ? ["caixa", "Solicitações", "solicitacoes/"] : ["efetivo", "Militares externos", "peculio/#/externos"],
            b1 ? ["megafone", "Novo comunicado", "notificacoes/#/novo"] : ["doc", "Nova alteração", "alteracoes/#/nova"],
            adm ? ["doc", "Documentos", "alteracoes/#/documentos"] : b1 ? ["ficha", "Usuários e acessos", "admin/#/usuarios"] : null,
            adm ? ["grafico", "Relatórios", "admin/#/relatorios"] : null, adm ? ["config", "Configurações", "admin/#/parametros"] : null].slice(0, 8)),
          lema())));
  }
})();
