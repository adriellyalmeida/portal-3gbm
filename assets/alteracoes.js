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
    if (hs[0] === "ver" && hs[1]) return ver(main, hs[1]);
    if (hs[0] === "oficiais") return telaOficiais(main);
    if (hs[0] === "documentos") return telaDocumentos(main);
    return lista(main);
  }

  /* ---------- formulário ---------- */
  let ultimo = {}; // data, nº e Of de Dia do último lançamento, para lançar vários itens da mesma parte
  async function form(main, id) {
    const a = id ? await P.db.get("alteracoes", id)
      : { data: ultimo.data || P.hoje(), numeroParte: ultimo.numeroParte || "", ofDia: ultimo.ofDia || "", letra: "", tipo: "livre", dados: {}, providencias: [] };
    if (!a) return main.append(h("div", { class: "note warn" }, "Alteração não encontrada."), h("a", { class: "btn", href: "#" }, "Voltar"));
    // depois do despacho da administração, o aux. administrativo só consulta
    const travada = id && !podeEditar(a);
    if (travada) { location.replace("#/ver/" + id); return; }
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
    const montar = () => {
      const o = { data: data.value, numeroParte: num.value.trim(), ofDia: of.value.trim(), letra: letra.value.trim(), tipo, dados: { ...d },
        texto: LivroPDF.textoParticipacao(atual()).trim(), cat: a.cat, vtrs: a.vtrs, mils: a.mils,
        atualizadoEm: P.agora(), atualizadoPor: P.me.id, atualizadoPorNome: P.nomeMil(P.me) };
      const u = LC.acharUsuario(o.ofDia); o.ofDiaUid = u ? u.id : "";
      // militares citados (e o Of de Dia) veem a alteração em "Minhas partes"
      const mils = o.mils || LC.classificar(it0(o)).mils;
      o.envolvidos = [...new Set([o.ofDiaUid, ...mils.map((m) => LC.acharUsuario(m)?.id)].filter(Boolean))];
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
        const r = await P.db.add("alteracoes", { ...o, providencias: [], despachado: false, criadoEm: P.agora(), criadoPor: P.me.id, criadoPorNome: P.nomeMil(P.me) });
        id = r?.id || r; Object.assign(a, { criadoPor: P.me.id });
        history.replaceState(null, "", "#/editar/" + id);
      }
      ultimo = { data: o.data, numeroParte: o.numeroParte, ofDia: o.ofDia };
      return o;
    };
    const salvar = async (outra) => {
      try {
        await gravar();
        P.toast("Alteração salva.");
        if (outra) location.hash = "#/nova"; else location.hash = "#/ver/" + id;
      } catch (er) { console.error(er); P.toast(er.message.startsWith("Informe") || er.message.startsWith("Preencha") ? er.message : "Erro ao salvar: " + er.message, true); }
    };
    const aviso = !P.isAdmin() && id ? h("p", { class: "small muted" }, "Você pode corrigir este lançamento até o despacho do Comando.") : null;
    const corpo = h("fieldset", { style: "border:0;padding:0;margin:0;min-width:0;display:flex;flex-direction:column;gap:18px", disabled: travada },
      h("section", { class: "panel" }, h("h3", {}, "Parte"),
        h("div", { class: "gf" }, h("label", { class: "f" }, "Data da parte", data), h("label", { class: "f" }, "Nº da parte", num),
          h("label", { class: "f" }, h("span", {}, "Oficial de Dia ", h("a", { href: "#/oficiais", class: "small" }, "(lista)")), P.pesquisavel(of, "Digite parte do nome…")),
          h("label", { class: "f" }, "Letra do item", letra)),
        h("p", { class: "small muted" }, "A letra segue sozinha a ordem dos itens já lançados na mesma parte (mesma data); troque se precisar.")),
      h("section", { class: "panel" }, h("h3", {}, "VII – Participação"),
        h("p", { class: "small muted" }, "Escolha o modelo (igual ao do livro) e preencha os campos; o texto padrão é montado sozinho. Para outros casos, use \"Texto livre\" e copie o item do livro. \"Participo a V.Sª que:\" não precisa ser copiado."),
        botoes, caixa,
        h("h3", {}, "Como fica no livro"), prev,
        h("div", { class: "note small" }, h("b", {}, "Classificação para os filtros "), h("span", { class: "muted" }, "(preenchida sozinha a partir do texto; corrija se precisar)"),
          h("div", { class: "gf", style: "margin-top:10px;align-items:start" }, cl.campos))));
    main.append(...[
      h("div", { class: "row spread" }, h("h2", {}, !id ? "Lançar alteração" : "Editar alteração"), h("a", { class: "btn", href: id ? "#/ver/" + id : "#" }, "Voltar")),
      aviso, corpo,
      a.criadoPorNome ? h("p", { class: "small muted" }, `Lançada por ${a.criadoPorNome} em ${P.horaBR(a.criadoEm)}` + (a.atualizadoPorNome ? ` · última alteração por ${a.atualizadoPorNome} em ${P.horaBR(a.atualizadoEm)}` : "")) : null,
      h("div", { class: "sticky-actions row" },
        h("button", { class: "primary", onclick: () => salvar(false) }, "Salvar"),
        h("button", { onclick: () => salvar(true) }, "Salvar e lançar outra da mesma parte"))].filter(Boolean));
    desenhar();
  }

  /* ---------- leitura da alteração, com as ações em botões ---------- */
  async function ver(main, id) {
    const a = await P.db.get("alteracoes", id);
    if (!a) return main.append(h("div", { class: "note warn" }, "Alteração não encontrada."), h("a", { class: "btn", href: "#" }, "Voltar"));
    const provs = (a.providencias || []).map((p) => ({ ...p }));
    const k = LC.classificar(it0(a));
    const ctx = { data: a.data, numeroParte: a.numeroParte, ofDia: a.ofDia, letra: a.letra, texto: a.texto };
    const us = await P.usuarios();
    const recarregar = () => rota(main.parentNode);
    // grava só as providências (quem cadastra pode acrescentar mesmo depois do despacho)
    // grava só as providências: a "última alteração" do rodapé fica para a edição do lançamento
    const gravarProvs = async (extra = {}) => { await P.db.update("alteracoes", id, { providencias: provs, ...extra }); };
    const resolvida = (extra = {}) => ({ despachado: true, despachoEm: a.despachoEm || P.agora(), despachoPor: a.despachoPor || P.me.id, despachoPorNome: a.despachoPorNome || P.nomeMil(P.me), ...extra });
    const dl = (idDl, nomes) => h("datalist", { id: idDl }, nomes.map((n) => h("option", { value: n })));
    const campo = (rot, el) => h("label", { class: "f" }, rot, el);
    // formulário em diálogo: reabre com o aviso dentro da janela enquanto faltar campo obrigatório
    // (o aviso comum fica atrás da janela e não aparece)
    const pedir = async (titulo, campos, ok, validar) => {
      let erro = "";
      for (;;) {
        const aviso = erro ? h("div", { class: "note warn" }, erro) : null;
        const r = await P.dialogo(titulo, h("div", { class: "lines", style: "min-width:min(560px,80vw)" }, aviso, campos), [["Cancelar", null], [ok, "ok", "primary"]]);
        if (r !== "ok") return false;
        erro = validar();
        if (!erro) return true;
      }
    };

    const despachar = async () => {
      const adm = us.filter((u) => ["comando", "b1", "voluntario"].includes(P.perfilDe(u))).map(P.nomeMil);
      const dest = h("input", { list: "dl-adm", placeholder: "Quem da administração vai tratar (ou a seção)" });
      const teor = h("textarea", { rows: 3, placeholder: "Ex.: Notificar o militar; providenciar a manutenção da VTR." });
      const dt = h("input", { type: "date", value: P.hoje() });
      if (!(await pedir("Despachar", [dl("dl-adm", adm), campo("Encaminhar a", dest), campo("Teor do despacho", teor), campo("Data", dt)], "Despachar",
        () => (!dest.value.trim() ? "Informe a quem despachar." : "")))) return;
      const u = us.find((x) => P.nomeMil(x) === dest.value.trim());
      const p = { ...PV.nova("Despacho", ctx), destino: dest.value.trim(), destinoUid: u ? u.id : "", descricao: teor.value.trim(), data: dt.value || P.hoje() };
      provs.push(p);
      await gravarProvs(resolvida());
      P.toast("Despachado a " + p.destino + "."); recarregar();
    };

    // ciente: para a alteração que não precisa de despacho (tira de "aguardando despacho")
    const ciente = async () => {
      const obs = h("input", { placeholder: "Opcional" });
      if (!(await pedir("Dar ciente", [h("p", {}, "Registrar o ciente do Comando nesta alteração, sem despacho."), campo("Observação", obs)], "Dar ciente", () => ""))) return;
      provs.push({ ...PV.nova("Ciente", ctx), por: P.nomeMil(P.me), descricao: obs.value.trim() });
      await gravarProvs(resolvida());
      P.toast("Ciente registrado."); recarregar();
    };

    const memorando = async () => {
      const d = a.dados || {};
      const e = LC.EXPEDIENTES.find(([, n]) => n === d.exped);
      const ao = h("input", { list: "dl-mil", value: a.tipo === "falta" ? d.militar || "" : k.mils.length === 1 ? k.mils[0] : "", placeholder: "Posto, quadro e nome" });
      const assunto = h("input", { value: "JUSTIFICATIVA" });
      const prazo = h("input", { type: "number", min: 1, value: 48 });
      const acerca = h("textarea", { rows: 2, placeholder: "Descreva o fato. Ex.: do desaparecimento do kit de estepe da VTR AR-132" });
      acerca.value = a.tipo === "falta" && e ? `da sua falta ${e[0] === "o" ? "ao" : "à"} ${d.exped} do dia ${P.dataBR(a.data)}`
        // parte com número: descreve o que diz o item; avulsa: fica em branco para quem emite escrever o fato
        : String(a.numeroParte || "").trim() ? `do fato registrado no item ${a.letra ? a.letra + ")" : "VII"}, que diz: "${String(a.texto || "").trim().replace(/[.;:\s]+$/, "")}"` : "";
      if (!(await pedir("Emitir memorando (notificação)", [campo("Ao (militar)", ao),
        h("div", { class: "gf" }, campo("Assunto", assunto), campo("Prazo (horas)", prazo)),
        campo("Informações acerca… (complete a frase)", acerca),
        h("p", { class: "small muted" }, "Sai em PDF com duas vias e a folha de justificativa, com o número do ano.")], "Emitir PDF",
        () => (!ao.value.trim() ? "Informe o militar." : !acerca.value.trim() ? "Complete o \"acerca de\"." : "")))) return;
      const p = { ...PV.nova("Memorando", ctx), destino: ao.value.trim(), assunto: assunto.value.trim(), prazo: +prazo.value || 48, acerca: acerca.value.trim() };
      await PV.gerar(p, ctx, { persistir: async () => { provs.push(p); await gravarProvs(); } });
      recarregar();
    };

    const copia = async () => {
      // cópia autêntica é de item do livro: parte sem número (alteração avulsa) não tem o que copiar
      if (!String(a.numeroParte || "").trim()) return P.dialogo("Cópia autêntica", h("p", {}, "A cópia autêntica só pode ser emitida de parte com número. Esta alteração está sem nº da parte (avulsa). Se ela foi lançada no livro, informe o número em Editar."), [["Entendi", "ok", "primary"]]);
      const cfg = LC.cfg();
      const ao = h("input", { value: cfg.copiaDestino || "", placeholder: "Ex.: CEL QOBM Fulano - Comandante Operacional do CBMPA" });
      const letra = h("input", { value: (a.letra || "").toUpperCase(), maxlength: 3, style: "max-width:90px" });
      const texto = h("textarea", { rows: 4 }); texto.value = a.texto || "";
      if (!(await pedir("Extrair cópia autêntica", [h("div", { class: "gf" }, campo("Ao", ao), campo("Letra do item", letra)), campo("Texto copiado do item", texto)], "Emitir PDF",
        () => (!ao.value.trim() ? "Informe o destinatário." : "")))) return;
      const p = { ...PV.nova("Cópia autêntica", ctx), destino: ao.value.trim(), letra: letra.value.trim(), texto: texto.value.trim() };
      await PV.gerar(p, ctx, { persistir: async () => { provs.push(p); await gravarProvs(); } });
      recarregar();
    };

    const excluir = async () => {
      if ((await P.dialogo("Excluir alteração", h("p", {}, `Excluir a alteração de ${P.dataBR(a.data)}${a.letra ? ", item " + a.letra + ")" : ""}? As providências registradas também serão apagadas.`),
        [["Cancelar", null], ["Continuar", "ok", "danger"]])) !== "ok") return;
      const conf = h("input", { autocomplete: "off", placeholder: "EXCLUIR" });
      if ((await P.dialogo("Confirme a exclusão", h("div", { class: "lines" }, h("p", {}, "Esta ação não pode ser desfeita. Para confirmar, digite ", h("b", {}, "EXCLUIR"), "."), conf),
        [["Cancelar", null], ["Excluir definitivamente", "ok", "danger"]])) !== "ok") return;
      if (conf.value.trim().toUpperCase() !== "EXCLUIR") return P.toast("Exclusão cancelada: a confirmação não confere.", true);
      try { await P.db.del("alteracoes", id); P.toast("Alteração excluída."); location.hash = "#/"; }
      catch (er) { P.toast("Erro ao excluir: " + er.message, true); }
    };

    const itemProv = (p, i) => {
      const acoes = [];
      if (p.tipo === "Memorando" || p.tipo === "Cópia autêntica") acoes.push(h("button", { class: "ghost", onclick: () => PV.gerar(p, ctx, { leitura: true }) }, "Baixar PDF"));
      // memorando: Comando e B1 enviam ao militar (vira notificação no portal dele)
      if (p.tipo === "Memorando" && !p.notifId && P.isB1() && window.NotApp) acoes.push(h("button", { class: "primary", onclick: async () => {
        if (!confirm(`Enviar o Memorando nº ${p.numero} ao ${p.destino} pelo portal?`)) return;
        try {
          const r = await NotApp.enviarMemorando(p, a);
          provs[i] = { ...p, notifId: r.id, enviadoEm: P.agora(), enviadoPorNome: P.nomeMil(P.me) };
          await gravarProvs(); P.toast("Enviado ao militar."); recarregar();
        } catch (er) { P.toast(er.message, true); }
      } }, "Enviar ao militar"));
      // despacho: conclui o destinatário ou o Comando
      const podeConcluir = p.tipo === "Despacho" ? P.isAdmin() || (p.destinoUid && p.destinoUid === P.me.id) : P.podeCadastrar();
      if (p.tipo !== "Ciente" && p.situacao !== "Concluída" && podeConcluir)
        acoes.push(h("button", { class: "ghost", onclick: async () => { provs[i] = { ...p, situacao: "Concluída", concluidaEm: P.agora(), concluidaPorNome: P.nomeMil(P.me) }; await gravarProvs(); recarregar(); } }, "Marcar concluída"));
      if (P.isAdmin()) acoes.push(h("button", { class: "ghost danger", onclick: async () => {
        if (!confirm(`Remover ${PV.rotulo(p)} desta alteração?`)) return;
        provs.splice(i, 1);
        const desp = provs.some((x) => x.tipo === "Despacho" || (x.tipo === "Ciente" && x.porAdmin));
        await gravarProvs(desp ? {} : { despachado: false, despachoEm: P.DEL, despachoPor: P.DEL, despachoPorNome: P.DEL }); recarregar();
      } }, "Remover"));
      return h("div", { class: "item" }, h("div", { class: "row spread" },
        h("div", { class: "row", style: "gap:8px" }, PV.chips([p]), h("span", { class: "small muted" }, P.dataBR(p.data) + (p.porNome ? " · por " + p.porNome : ""))), h("div", { class: "row" }, acoes)),
        h("div", { class: "small" }, p.tipo === "Despacho" ? ["Encaminhado a ", h("b", {}, p.destino || "—"), p.descricao ? ": " + p.descricao : ""]
          : p.tipo === "Memorando" ? ["Ao ", h("b", {}, p.destino || "—"), ` · ${p.assunto || ""} · prazo ${p.prazo || 48} h · acerca ${p.acerca || "—"}`]
          : p.tipo === "Cópia autêntica" ? ["Ao ", h("b", {}, p.destino || "—")] : PV.resumo(p)),
        p.notifId ? h("div", { class: "small muted" }, `Enviado ao militar pelo portal em ${P.horaBR(p.enviadoEm)} por ${p.enviadoPorNome || ""} `,
          P.isB1() ? h("a", { href: P.ROOT + "notificacoes/#/n/" + p.notifId }, "acompanhar") : null) : null,
        p.concluidaPorNome ? h("div", { class: "small muted" }, `Concluída por ${p.concluidaPorNome} em ${P.horaBR(p.concluidaEm)}`) : null);
    };

    const info = (rot, v) => h("div", {}, h("div", { class: "small muted" }, rot), h("div", {}, v || "—"));
    const soCiente = a.despachado && !provs.some((x) => x.tipo === "Despacho");
    main.append(...[
      h("div", { class: "row spread" }, h("h2", {}, "Alteração"), h("a", { class: "btn", href: "#" }, "Voltar")),
      a.despachado ? h("div", { class: "note" }, h("b", {}, soCiente ? "Ciente do Comando" : "Despachada"), a.despachoPorNome ? ` por ${a.despachoPorNome} em ${P.horaBR(a.despachoEm)}` : "",
          P.isAdmin() ? "." : ". Só o Comando corrige o lançamento; memorando e cópia autêntica continuam liberados.")
        : h("div", { class: "note warn" }, h("b", {}, "Aguardando despacho do Comando.")),
      h("section", { class: "panel" }, h("h3", {}, "Parte"),
        h("div", { class: "gf" }, info("Data da parte", P.dataBR(a.data)), info("Nº da parte", a.numeroParte), info("Oficial de Dia", a.ofDia), info("Letra do item", a.letra))),
      h("section", { class: "panel" }, h("h3", {}, "VII – Participação"),
        LC.chips(k),
        h("div", { style: "white-space:pre-wrap;margin-top:12px;font-size:1.05em" }, a.texto || "—")),
      h("section", { class: "panel" }, h("h3", {}, "Providências"),
        provs.length ? h("div", { class: "lines" }, provs.map(itemProv)) : h("p", { class: "muted small" }, "Nenhuma providência ainda.")),
      a.criadoPorNome ? h("p", { class: "small muted" }, `Lançada por ${a.criadoPorNome} em ${P.horaBR(a.criadoEm)}` + (a.atualizadoPorNome ? ` · última alteração por ${a.atualizadoPorNome} em ${P.horaBR(a.atualizadoEm)}` : "")) : null,
      h("div", { class: "sticky-actions row" },
        podeEditar(a) ? h("a", { class: "btn", href: "#/editar/" + id }, "Editar") : null,
        P.isAdmin() && !a.despachado ? h("button", { onclick: ciente }, "Dar ciente") : null,
        P.isAdmin() ? h("button", { class: "primary", onclick: despachar }, provs.some((x) => x.tipo === "Despacho") ? "Despachar novamente" : "Despachar") : null,
        h("button", { onclick: memorando }, "Emitir memorando"),
        h("button", { onclick: copia }, "Extrair cópia autêntica"),
        P.isAdmin() ? h("button", { class: "ghost danger", onclick: excluir }, "Excluir") : null),
    ].filter(Boolean));
  }
  // Comando sempre; B1 até o despacho; voluntário só o que ele lançou, até o despacho
  const podeEditar = (a) => P.isAdmin() || (!a.despachado && (!P.isVol() || a.criadoPor === P.me.id));
  // abas do módulo: lançamentos | memorandos e cópias
  const abas = (atual) => !P.isAdmin() ? "" : h("div", { class: "row", style: "gap:6px" },
    [["lista", "#/", "Lançamentos"], ["docs", "#/documentos", "Memorandos e cópias autênticas"]].filter(([k]) => k === "lista" || P.isAdmin()).map(([k, href, t]) =>
      h("a", { class: "btn" + (k === atual ? " primary" : ""), href }, t)));

  /* ---------- memorandos e cópias autênticas emitidos (vêm das providências das alterações) ---------- */
  const filtDocs = { ano: P.hoje().slice(0, 4), tipo: "", sit: "", txt: "" };
  async function telaDocumentos(main) {
    if (!P.isAdmin()) return main.append(h("div", { class: "note warn" }, "Esta aba é só do Comando."), h("a", { class: "btn", href: "#" }, "Voltar"));
    const F = filtDocs;
    const res = h("div", {});
    main.append(abas("docs"), h("div", { class: "row spread" }, h("h2", {}, "Memorandos e cópias autênticas")), res);
    res.append(h("p", { class: "muted" }, "Carregando…"));
    const als = await P.db.list("alteracoes");
    const docs = als.flatMap((a) => (a.providencias || []).filter((p) => p.tipo === "Memorando" || p.tipo === "Cópia autêntica").map((p) => ({ p, a })));
    const anos = [...new Set([F.ano, ...docs.map((x) => String(x.p.data || "").slice(0, 4)).filter(Boolean)])].sort().reverse();
    const fAno = h("select", {}, anos.map((y) => h("option", { value: y, selected: y === F.ano }, y)));
    const fTipo = h("select", {}, [["", "Todos"], ["Memorando", "Memorandos"], ["Cópia autêntica", "Cópias autênticas"]].map(([v, t]) => h("option", { value: v, selected: v === F.tipo }, t)));
    const fSit = h("select", {}, [["", "Todas"], ["Pendente", "Pendentes"], ["Concluída", "Concluídas"]].map(([v, t]) => h("option", { value: v, selected: v === F.sit }, t)));
    const fTxt = h("input", { type: "search", placeholder: "Nº, militar, assunto…", value: F.txt });
    const tabela = h("div", {});
    const ctxDe = (a) => ({ data: a.data, numeroParte: a.numeroParte, ofDia: a.ofDia, letra: a.letra, texto: a.texto });
    const concluir = async (x) => {
      const a = await P.db.get("alteracoes", x.a.id);
      const provs = (a.providencias || []).map((p) => (p.id === x.p.id ? { ...p, situacao: "Concluída", concluidaEm: P.agora(), concluidaPorNome: P.nomeMil(P.me) } : p));
      await P.db.update("alteracoes", a.id, { providencias: provs });
      Object.assign(x.p, { situacao: "Concluída", concluidaPorNome: P.nomeMil(P.me), concluidaEm: P.agora() }); mostrar();
    };
    const num = (p) => { const [n, y] = String(p.numero || "").split("/"); return (+y || 0) * 1e4 + (+n || 0); };
    function mostrar() {
      Object.assign(F, { ano: fAno.value, tipo: fTipo.value, sit: fSit.value, txt: fTxt.value });
      const t = LC.semAcento(F.txt.trim());
      const ls = docs.filter(({ p, a }) => String(p.data || "").startsWith(F.ano) && (!F.tipo || p.tipo === F.tipo) && (!F.sit || p.situacao === F.sit)
          && (!t || LC.semAcento([p.numero, p.destino, p.assunto, p.acerca, a.texto, p.porNome].join(" ")).includes(t)))
        .sort((x, y) => (x.p.tipo === y.p.tipo ? num(y.p) - num(x.p) : x.p.tipo < y.p.tipo ? 1 : -1));
      const nM = ls.filter((x) => x.p.tipo === "Memorando").length, nC = ls.length - nM, pend = ls.filter((x) => x.p.situacao !== "Concluída").length;
      tabela.replaceChildren(h("section", { class: "panel" },
        h("div", { class: "row spread" }, h("h3", {}, `${nM} memorando(s) · ${nC} cópia(s) autêntica(s)` + (pend ? ` · ${pend} pendente(s)` : "")),
          h("button", { onclick: () => exportar(ls) }, "Exportar planilha (CSV)")),
        !ls.length ? h("p", { class: "muted" }, "Nenhum documento neste filtro.") :
        h("div", { style: "overflow-x:auto" }, h("table", {},
          h("thead", {}, h("tr", {}, ["Nº", "Data", "Tipo", "Destinatário", "Assunto", "Alteração", "Situação", ""].map((c) => h("th", {}, c)))),
          h("tbody", {}, ls.map((x) => { const { p, a } = x; return h("tr", {},
            h("td", { class: "mono", style: "white-space:nowrap" }, p.numero || "—"),
            h("td", { style: "white-space:nowrap" }, P.dataBR(p.data), p.porNome ? h("div", { class: "small muted" }, p.porNome) : null),
            h("td", {}, h("span", { class: "chip info" }, p.tipo)),
            h("td", { class: "small" }, p.destino || "—"),
            h("td", { class: "small", style: "min-width:200px" }, p.tipo === "Memorando" ? [h("b", {}, p.assunto || ""), p.acerca ? " · acerca " + p.acerca : ""] : `Item ${p.letra || a.letra || ""}`),
            h("td", { class: "small", style: "min-width:200px" }, h("a", { href: "#/ver/" + a.id }, `${P.dataBR(a.data)}${a.numeroParte ? " · parte " + a.numeroParte : ""}${a.letra ? " · " + a.letra + ")" : ""}`),
              h("div", { class: "muted", style: "max-height:3.6em;overflow:hidden" }, a.texto)),
            h("td", {}, h("span", { class: "chip " + (p.situacao === "Concluída" ? "ok" : "warn") }, p.situacao || "Pendente"),
              p.concluidaPorNome ? h("div", { class: "small muted" }, p.concluidaPorNome) : null),
            h("td", {}, h("div", { style: "display:flex;flex-direction:column;gap:4px;white-space:nowrap" },
              h("button", { class: "ghost", onclick: () => PV.gerar(p, ctxDe(a), { leitura: true }) }, "Baixar PDF"),
              p.situacao !== "Concluída" ? h("button", { class: "ghost", onclick: () => concluir(x).catch((e) => P.toast("Erro: " + e.message, true)) }, "Concluir") : null))); }))))));
    }
    function exportar(ls) {
      const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"';
      const l = [["Tipo", "Nº", "Data", "Destinatário", "Assunto", "Acerca de", "Situação", "Emitido por", "Data da parte", "Parte nº", "Item", "Alteração"].map(q).join(";")];
      for (const { p, a } of ls) l.push([p.tipo, p.numero, P.dataBR(p.data), p.destino, p.assunto, p.acerca, p.situacao, p.porNome, P.dataBR(a.data), a.numeroParte, p.letra || a.letra, a.texto].map(q).join(";"));
      P.baixar(new TextEncoder().encode("\ufeff" + l.join("\r\n")), `documentos_${F.ano}.csv`, "text/csv;charset=utf-8");
    }
    [fAno, fTipo, fSit].forEach((e) => (e.onchange = mostrar)); fTxt.oninput = mostrar;
    res.replaceChildren(h("section", { class: "panel" }, h("div", { class: "gf" },
      h("label", { class: "f" }, "Ano", fAno), h("label", { class: "f" }, "Tipo", fTipo), h("label", { class: "f" }, "Situação", fSit), h("label", { class: "f" }, "Buscar", fTxt))), tabela);
    mostrar();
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
      abas("lista"),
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
      const tb = h("tbody", {}, ls.map((l) => h("tr", { style: "cursor:pointer", onclick: (ev) => { if (!ev.target.closest("a")) location.hash = "#/ver/" + l.id; } },
        h("td", { style: "white-space:nowrap" }, h("a", { href: "#/ver/" + l.id }, P.dataBR(l.data)), h("div", { class: "small muted mono" }, l.numeroParte ? "nº " + l.numeroParte : "")),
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
