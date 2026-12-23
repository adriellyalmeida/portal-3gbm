/* Efetivo: leitura da planilha do pecúlio (padroniza e deixa em branco o que precisa de correção),
   importação para peculio/{id} e criação dos acessos (usuarios/{uid}).
   Usado pela página Pecúlio e por Administração › Usuários e acessos. Só B1 e administração. */
(function () {
  const { h } = P;
  const EF = (window.EF = {});
  const sa = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const limpa = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
  const dig = (s) => String(s ?? "").replace(/\D/g, "");

  EF.SITUACOES = ["ATIVO", "FÉRIAS", "LICENÇA", "AFASTADO", "AGREGADO", "TRANSFERIDO", "INATIVO"];
  EF.CAMPOS = [ // [chave, rótulo, obrigatório para não ficar pendente]
    ["mf", "MF", 1], ["cpf", "CPF", 1], ["rg", "RG", 1], ["telefone", "Telefone", 1], ["email", "E-mail", 1],
    ["cep", "CEP", 1], ["logradouro", "Logradouro", 1], ["numero", "Número", 1], ["bairro", "Bairro", 1], ["cidade", "Cidade", 1],
    ["nascimento", "Nascimento", 1], ["inclusao", "Inclusão", 1], ["promocao", "Última promoção", 0],
  ];
  EF.pendencias = (p) => EF.CAMPOS.filter(([k, , ob]) => ob && !p[k]).map(([, r]) => r)
    .concat(!p.posto ? ["Posto"] : [], !p.guerra ? ["Nome de guerra"] : [], !p.nome ? ["Nome completo"] : []);

  /* ---------- validação e formato padrão ---------- */
  EF.fmt = {
    cpf(v) {
      const d = dig(v);
      if (d.length !== 11 || /^(\d)\1+$/.test(d)) return "";
      for (const n of [9, 10]) {
        let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i);
        if (((s * 10) % 11) % 10 !== +d[n]) return "";
      }
      return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    },
    mf(v) { const m = String(v ?? "").replace(/\s/g, "").match(/^(\d{7,8})[\/-](\d)$/); return m ? `${m[1]}/${m[2]}` : ""; },
    rg(v) { const d = dig(v); return d.length >= 6 && d.length <= 10 ? d : ""; },
    telefone(v) {
      let d = dig(v).replace(/^0+/, "");
      if (d.length === 13 && d.startsWith("55")) d = d.slice(2);
      if (d.length === 11 && d[2] === "9") return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
      if (d.length === 10 && /[2-5]/.test(d[2])) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
      return "";
    },
    email(v) {
      const e = String(v ?? "").trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(e)) return "";
      const dom = e.split("@")[1];
      if (/^(gmail|hotmail|outlook|yahoo|live|icloud)\./.test(dom) && !/^(gmail\.com|(hotmail|outlook|live)\.com(\.br)?|yahoo\.com(\.br)?|icloud\.com)$/.test(dom)) return "";
      return e;
    },
    cep(v) { const d = dig(v); return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : ""; },
    data(v) { // dd/mm/aaaa ou aaaa-mm-dd → aaaa-mm-dd
      const s = String(v ?? "").trim();
      let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/), y, mo, d;
      if (m) [, d, mo, y] = m; else if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) [, y, mo, d] = m; else return "";
      const iso = `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const dt = new Date(iso + "T12:00:00");
      return !isNaN(dt) && dt.getDate() === +d && +y > 1930 && iso <= P.hoje() ? iso : "";
    },
  };
  EF.posto = function (txt) { // "2° SGT QPBM/COV" → {posto: "2º SGT", quadro: "QPBM/COV"}
    const s = limpa(txt).toUpperCase().replace(/[°ª]/g, "º").replace(/^(\d)\s*O\b/, "$1º").replace(/^(\d)\s*º?\s*/, "$1º ");
    const R = [[/^(TCEL|TEN ?CEL|TC)\b/, "TEN CEL"], [/^CEL\b/, "CEL"], [/^MAJ\b/, "MAJ"], [/^CAP\b/, "CAP"], [/^1º TEN\b/, "1º TEN"], [/^2º TEN\b/, "2º TEN"],
      [/^ASP( OF)?\b/, "ASP OF"], [/^(ST|SUB ?TEN)\b/, "SUB TEN"], [/^1º SGT\b/, "1º SGT"], [/^2º SGT\b/, "2º SGT"], [/^3º SGT\b/, "3º SGT"],
      [/^CB\b/, "CB"], [/^SD\b/, "SD"], [/^VOL( CIVIL)?\b/, "VOL CIVIL"]];
    for (const [r, p] of R) { const m = s.match(r); if (m) return { posto: p, quadro: s.slice(m[0].length).trim() }; }
    return { posto: "", quadro: "" };
  };
  // "ST RR FULANO DE TAL" → {posto: "SUB TEN", quadro: "RR", guerra: "FULANO DE TAL"} (nomes digitados na escala)
  EF.partirNome = function (txt) {
    const pq = EF.posto(txt);
    const w = (pq.posto ? pq.quadro : limpa(txt).toUpperCase()).split(/\s+/).filter(Boolean);
    let k = 0; while (k < w.length - 1 && /^(RR|COV|BM|QBM|QO[A-Z]*BM|QP[A-Z]*BM|Q[A-Z]+\/[A-Z]+)$/.test(w[k])) k++;
    return { posto: pq.posto, quadro: w.slice(0, k).join(" "), guerra: w.slice(k).join(" ") };
  };

  /* ---------- CSV ---------- */
  EF.csv = function (txt) {
    txt = String(txt).replace(/^﻿/, "");
    const l1 = txt.split("\n")[0];
    const sep = [";", "\t", ","].map((c) => [c, l1.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = []; let row = [], cel = "", q = false;
    for (let i = 0; i < txt.length; i++) {
      const c = txt[i];
      if (q) { if (c === '"') { if (txt[i + 1] === '"') { cel += '"'; i++; } else q = false; } else cel += c; }
      else if (c === '"') q = true;
      else if (c === sep) { row.push(cel); cel = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && txt[i + 1] === "\n") i++; row.push(cel); rows.push(row); row = []; cel = ""; }
      else cel += c;
    }
    if (cel || row.length) { row.push(cel); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  };
  EF.lerArquivo = async (file) => {
    const buf = await file.arrayBuffer();
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (_) { return new TextDecoder("windows-1252").decode(buf); }
  };

  const COLS = [["guerra", /guerra/], ["nome", /^nome( completo)?$/], ["posto", /posto|graduacao/], ["quadro", /^quadro/], ["mf", /^mf$|matricula/],
    ["situacao", /situacao/], ["cpf", /^cpf/], ["rg", /^rg$|identidade/], ["telefone", /contato|telefone|celular/], ["email", /e-?mail/],
    ["endereco", /endereco/], ["nascimento", /nascimento/], ["inclusao", /inclusao/], ["promocao", /promocao/]];
  const VAZIO = /^(x+\s*)+$|^n[aã]o se aplica$|^-+$|^—$/i;

  /* lê a planilha (pecúlio completo, ou só posto;quadro;guerra;nome;e-mail) e devolve os militares padronizados */
  EF.ler = function (txt) {
    const rows = EF.csv(txt);
    let hi = rows.findIndex((r) => r.filter((c) => COLS.some(([, re]) => re.test(sa(limpa(c))))).length >= 3);
    let map;
    if (hi >= 0) {
      map = {};
      rows[hi].forEach((c, i) => { const k = COLS.find(([, re]) => re.test(sa(limpa(c))))?.[0]; if (k && map[k] == null) map[k] = i; });
    } else { hi = -1; map = { posto: 0, quadro: 1, guerra: 2, nome: 3, email: 4 }; }
    const out = [];
    for (const r of rows.slice(hi + 1)) {
      const g = (k) => (map[k] == null ? "" : limpa(r[map[k]]));
      if (!g("guerra") && !g("nome")) continue;
      const p = { antiguidade: out.length + 1, orig: {} };
      const pq = EF.posto(g("posto"));
      p.posto = pq.posto; p.quadro = limpa(map.quadro != null ? g("quadro") : pq.quadro).toUpperCase();
      if (!p.posto && g("posto")) p.orig.posto = g("posto");
      p.guerra = g("guerra").toUpperCase(); p.nome = g("nome").toUpperCase();
      p.situacao = g("situacao").toUpperCase() || "ATIVO";
      const campo = (k, f, de = k) => { const v = g(de); p[k] = VAZIO.test(v) ? "" : f(v); if (!p[k] && v && !VAZIO.test(v)) p.orig[k] = v; };
      campo("mf", EF.fmt.mf); campo("cpf", EF.fmt.cpf); campo("rg", EF.fmt.rg); campo("telefone", EF.fmt.telefone); campo("email", EF.fmt.email);
      campo("nascimento", EF.fmt.data); campo("inclusao", EF.fmt.data); campo("promocao", EF.fmt.data);
      // endereço: fica em branco para ser preenchido no padrão (CEP, logradouro, nº, bairro, cidade); o texto da planilha fica de referência
      for (const k of ["cep", "logradouro", "numero", "complemento", "bairro", "cidade"]) p[k] = "";
      p.uf = "PA";
      if (g("endereco")) p.orig.endereco = g("endereco");
      // datas incoerentes
      const anos = (a, b) => (new Date(b) - new Date(a)) / 31557600000;
      if (p.nascimento && p.inclusao && anos(p.nascimento, p.inclusao) < 16) { p.orig.nascimento = g("nascimento"); p.orig.inclusao = g("inclusao"); p.nascimento = p.inclusao = ""; }
      if (p.inclusao && p.promocao && p.promocao < p.inclusao) { p.orig.inclusao = g("inclusao"); p.orig.promocao = g("promocao"); p.inclusao = p.promocao = ""; }
      out.push(p);
    }
    // repetidos entre militares diferentes: ninguém sabe qual está certo
    for (const k of ["email", "cpf", "mf", "rg"]) {
      const cont = {}; out.forEach((p) => p[k] && (cont[p[k]] = (cont[p[k]] || 0) + 1));
      out.forEach((p) => { if (p[k] && cont[p[k]] > 1) { p.orig[k] = p[k] + " (repetido em outro militar)"; p[k] = ""; } });
    }
    const ch = (p) => p.nascimento && p.orig.endereco ? p.nascimento + "|" + sa(p.orig.endereco) : "";
    const cont = {}; out.forEach((p) => ch(p) && (cont[ch(p)] = (cont[ch(p)] || 0) + 1));
    out.forEach((p) => { if (ch(p) && cont[ch(p)] > 1) { p.orig.nascimento = P.dataBR(p.nascimento) + " (igual ao de outro militar, com o mesmo endereço)"; p.nascimento = ""; } });
    return out;
  };

  /* ---------- gravação ---------- */
  const chave = (p) => [dig(p.mf) && "mf:" + dig(p.mf), dig(p.cpf) && "cpf:" + dig(p.cpf), p.nome && "nome:" + sa(p.nome)].filter(Boolean);
  EF.criarAcesso = async function (d, senha) {
    const email = d.email.trim().toLowerCase();
    const ja = await P.db.list("usuarios", [["email", "==", email]]);
    if (ja.length) throw new Error("Já existe usuário com o e-mail " + email);
    const uid = await P.db.criarConta(email, senha);
    await P.db.set("usuarios", uid, { email, posto: d.posto, quadro: d.quadro || "", guerra: d.guerra, nome: d.nome || "",
      perfil: d.perfil || (d.posto === "VOL CIVIL" ? "voluntario" : "militar"), admin: P.isSys() && !!d.admin, ativo: true, trocarSenha: true, criadoEm: P.agora(), criadoPor: P.me.id });
    return uid;
  };
  EF.msgErro = function (er) {
    const c = er.code || "";
    if (c.includes("email-already-in-use")) return "Este e-mail ainda tem conta de login no Firebase (acesso excluído antes?). Apague a conta em Firebase › Authentication e tente de novo.";
    if (c.includes("invalid-email")) return "E-mail inválido.";
    if (c.includes("too-many-requests")) return "O Firebase limitou a criação de contas por agora; tente de novo em 1 hora.";
    if (c.includes("permission")) return "Sem permissão para esta ação.";
    return er.message || String(er);
  };
  /* importa: atualiza o pecúlio (sem apagar o que já foi corrigido à mão) e, se pedido, cria ou liga o acesso */
  EF.importar = async function (lidos, { acesso, senha, log }) {
    const [pecs, us] = await Promise.all([P.db.list("peculio"), P.db.list("usuarios")]);
    const idx = new Map(); pecs.forEach((p) => chave(p).forEach((k) => idx.set(k, p)));
    const porEmail = new Map(us.map((u) => [u.email, u]));
    const r = { novos: 0, atualizados: 0, acessos: 0, ligados: 0, semEmail: 0, erros: 0 };
    for (const n of lidos) {
      const nome = `${n.posto} ${n.guerra}`.trim();
      try {
        const ex = chave(n).map((k) => idx.get(k)).find(Boolean);
        const d = { ...(ex || {}) }; delete d.id;
        for (const [k, v] of Object.entries(n)) if (k !== "orig" && (v || !ex)) d[k] = v; // o que veio vazio não apaga o que já existe
        d.orig = { ...(ex?.orig || {}) };
        for (const [k, v] of Object.entries(n.orig)) if (!d[k]) d.orig[k] = v;
        for (const k of Object.keys(d.orig)) if (d[k] && k !== "endereco") delete d.orig[k];
        if (d.logradouro) delete d.orig.endereco;
        let u = d.uid ? us.find((x) => x.id === d.uid) : null;
        if (!u && d.email) u = porEmail.get(d.email);
        if (u && !d.uid) { d.uid = u.id; r.ligados++; }
        if (acesso && !u) {
          if (!d.email) { r.semEmail++; log?.(`• ${nome}: sem login (e-mail a corrigir)`); }
          else { d.uid = await EF.criarAcesso(d, senha); r.acessos++; log?.(`✓ ${nome}: login criado`); }
        } else if (u && (u.posto !== d.posto || u.quadro !== d.quadro || u.guerra !== d.guerra || u.nome !== d.nome)) {
          await P.db.update("usuarios", u.id, { posto: d.posto, quadro: d.quadro, guerra: d.guerra, nome: d.nome }).catch(() => log?.(`• ${nome}: dados do login não atualizados (perfil da administração)`));
        }
        d.atualizadoEm = P.agora(); d.atualizadoPor = P.me.id;
        if (ex) { await P.db.set("peculio", ex.id, d); r.atualizados++; }
        else { d.criadoEm = P.agora(); const id = await P.db.add("peculio", d); chave(d).forEach((k) => idx.set(k, { ...d, id })); r.novos++; }
      } catch (er) { r.erros++; log?.(`✗ ${nome}: ${EF.msgErro(er)}`); }
    }
    P.usuarios?.(true);
    return r;
  };

  /* ---------- formulário de importação (usado nas duas páginas) ---------- */
  EF.formImportar = function (pronto, { aberto } = {}) {
    const arq = h("input", { type: "file", accept: ".csv,.txt,.tsv,text/csv" });
    const ta = h("textarea", { rows: 5, placeholder: "Ou cole aqui as linhas copiadas da planilha (com a linha de títulos).\nSem títulos, a ordem é: posto ; quadro ; nome de guerra ; nome completo ; e-mail" });
    const acesso = h("input", { type: "checkbox", checked: P.isB1() }); // voluntário cadastra o pecúlio, mas não dá acessos
    const senha = h("input", { value: "3gbm" + Math.floor(1000 + Math.random() * 9000) });
    const prev = h("div", { class: "lines" }), log = h("div", { class: "small mono", style: "white-space:pre-wrap;max-height:320px;overflow:auto" });
    let lidos = [];
    const conferir = async () => {
      const txt = arq.files[0] ? await EF.lerArquivo(arq.files[0]) : ta.value;
      lidos = txt.trim() ? EF.ler(txt) : [];
      prev.replaceChildren();
      if (!lidos.length) return prev.append(h("p", { class: "muted small" }, "Nenhum militar encontrado."));
      const comPend = lidos.filter((p) => EF.pendencias(p).length);
      const emails = lidos.filter((p) => p.email).length;
      const corr = lidos.map((p) => [p, Object.keys(p.orig).filter((k) => k !== "endereco")]).filter(([, ks]) => ks.length);
      prev.append(
        h("div", { class: "note small" }, `${lidos.length} militares lidos · ${emails} com e-mail válido (podem ter login) · ${lidos.length - emails} sem e-mail válido. `,
          "O endereço fica em branco para ser preenchido no padrão (CEP, logradouro, nº, bairro, cidade); o texto da planilha aparece como referência. ",
          `${comPend.length} ficam com campos a completar.`),
        corr.length ? h("details", { class: "note warn small" }, h("summary", {}, `${corr.length} militares com dados que ficaram em branco por precisarem de correção`),
          h("div", { class: "lines", style: "margin-top:8px" }, corr.map(([p, ks]) => h("div", {}, h("b", {}, `${p.posto} ${p.guerra}: `),
            ks.map((k) => `${(EF.CAMPOS.find((c) => c[0] === k) || [0, k])[1]} (planilha: ${p.orig[k]})`).join(" · "))))) : null);
      bt.disabled = false;
    };
    arq.onchange = conferir;
    const bt = h("button", { class: "primary", disabled: true, onclick: async () => {
      if (acesso.checked && senha.value.length < 6) return P.toast("Senha provisória com pelo menos 6 caracteres.", true);
      bt.disabled = true; log.textContent = "Importando…\n";
      const r = await EF.importar(lidos, { acesso: acesso.checked, senha: senha.value, log: (t) => (log.textContent += t + "\n") });
      log.textContent += `\nPecúlio: ${r.novos} novos, ${r.atualizados} atualizados. Logins: ${r.acessos} criados, ${r.ligados} já existiam e foram ligados` +
        (r.semEmail ? `, ${r.semEmail} sem e-mail válido` : "") + (r.erros ? `. ${r.erros} erro(s).` : ".") + (r.acessos ? `\nSenha provisória: ${senha.value}` : "");
      bt.disabled = false; pronto?.();
    } }, "Importar");
    return h("details", { class: "sec", open: aberto }, h("summary", {}, "+ Importar planilha do efetivo (pecúlio)"),
      h("div", { class: "body lines" },
        h("p", { class: "small muted" }, "A mesma planilha do pecúlio cadastra o efetivo e os acessos. Os campos são padronizados (posto, MF, CPF, telefone, e-mail, datas); o que estiver fora do padrão fica em branco para correção, com o valor da planilha ao lado. Importar de novo atualiza sem apagar o que já foi corrigido."),
        h("label", { class: "f" }, "Arquivo CSV (no Excel: Salvar como > CSV)", arq), ta,
        h("div", {}, h("button", { onclick: conferir }, "Conferir")), prev,
        P.isB1() ? h("div", { class: "gf" }, h("label", { class: "ck" }, acesso, "Criar login para quem tem e-mail válido"), h("label", { class: "f" }, "Senha provisória comum", senha)) : null,
        P.isB1() ? h("p", { class: "small muted" }, "Cada login recebe a mesma senha provisória, trocada no primeiro acesso. Quem já tem login fica ligado ao pecúlio.") : null,
        h("div", {}, bt), log));
  };
})();
