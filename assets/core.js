/* Núcleo do Portal 3º GBM: banco (Firebase ou modo demonstração), login, cabeçalho e utilitários.
   Cada módulo (livro-de-partes, escalas…) é uma página que carrega este arquivo e chama P.boot(). */
(function () {
  const P = (window.P = {});
  const ROOT = document.currentScript.src.replace(/assets\/core\.js.*$/, "");
  P.ROOT = ROOT;
  P.DEMO = typeof FIREBASE_CONFIG === "undefined" || !FIREBASE_CONFIG.apiKey;
  const FBV = "10.12.2";

  /* ---------- utilitários ---------- */
  P.h = function (tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "html") el.innerHTML = v;
      else if (k === "value") el.value = v;
      else if (k === "checked") el.checked = !!v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of kids.flat(9)) if (c != null && c !== false) el.append(c.nodeType ? c : String(c));
    return el;
  };
  P.$ = (s, r) => (r || document).querySelector(s);
  let tt;
  P.toast = function (msg, err) {
    document.querySelectorAll(".toast").forEach((t) => t.remove());
    const t = P.h("div", { class: "toast" + (err ? " err" : ""), role: "status" }, msg);
    document.body.append(t);
    clearTimeout(tt);
    tt = setTimeout(() => t.remove(), err ? 6000 : 3000);
  };
  P.load = (src) =>
    new Promise((res, rej) => {
      if (document.querySelector(`script[data-src="${src}"]`)) return res();
      const s = document.createElement("script");
      s.src = src; s.dataset.src = src;
      s.onload = res; s.onerror = () => rej(new Error("Falha ao carregar " + src));
      document.head.append(s);
    });
  const pad = (n) => String(n).padStart(2, "0");
  P.pad = pad;
  P.hoje = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  P.isoAdd = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  P.MESES = ["janeiro","fevereiro","março","abril","maio","junho","julho","agosto","setembro","outubro","novembro","dezembro"];
  P.SEMANA = ["domingo","segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado"];
  P.dataBR = (iso) => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";
  P.dataExt = (iso) => { const d = new Date(iso + "T12:00:00"); return `${d.getDate()} de ${P.MESES[d.getMonth()]} de ${d.getFullYear()}`; };
  P.diaSemana = (iso) => P.SEMANA[new Date(iso + "T12:00:00").getDay()];
  P.agora = () => new Date().toISOString();
  P.horaBR = (ts) => { if (!ts) return ""; const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const UN = ["zero","um","dois","três","quatro","cinco","seis","sete","oito","nove","dez","onze","doze","treze","quatorze","quinze","dezesseis","dezessete","dezoito","dezenove"];
  const DZ = ["","","vinte","trinta","quarenta","cinquenta","sessenta","setenta","oitenta","noventa"];
  const CT = ["","cento","duzentos","trezentos","quatrocentos","quinhentos","seiscentos","setecentos","oitocentos","novecentos"];
  /* número por extenso (0–999), feminino opcional: 2 → "duas" */
  P.extenso = function (n, fem) {
    n = Math.round(+n || 0);
    let s;
    if (n < 20) s = UN[n];
    else if (n < 100) s = DZ[Math.floor(n / 10)] + (n % 10 ? " e " + UN[n % 10] : "");
    else if (n === 100) s = "cem";
    else if (n < 1000) s = CT[Math.floor(n / 100)] + (n % 100 ? " e " + P.extenso(n % 100) : "");
    else s = String(n);
    if (fem) s = s.replace(/\bum\b/g, "uma").replace(/\bdois\b/g, "duas").replace(/entos\b/g, "entas");
    return s;
  };
  /* "02 (duas)" */
  P.qtdExt = (n, fem) => `${pad(n)} (${P.extenso(n, fem)})`;

  P.POSTOS = ["CEL","TEN CEL","MAJ","CAP","1º TEN","2º TEN","ASP OF","SUB TEN","1º SGT","2º SGT","3º SGT","CB","SD","VOL CIVIL"];
  P.nomeMil = (u) => (u ? [u.posto, u.quadro, u.guerra].filter(Boolean).join(" ") : "");
  P.ordemMil = (a, b) => {
    const ia = P.POSTOS.indexOf(a.posto), ib = P.POSTOS.indexOf(b.posto);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || String(a.guerra).localeCompare(String(b.guerra), "pt");
  };
  P.ehOficial = (u) => u && P.POSTOS.indexOf(u.posto) >= 0 && P.POSTOS.indexOf(u.posto) <= P.POSTOS.indexOf("ASP OF");
  P.uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  P.sha256 = async (bytes) => {
    const b = await crypto.subtle.digest("SHA-256", bytes);
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  };
  P.baixar = (bytes, nome, tipo) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: tipo || "application/pdf" }));
    const a = P.h("a", { href: url, download: nome });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  P.lerArquivo = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(new Uint8Array(fr.result)); fr.onerror = rej; fr.readAsArrayBuffer(file); });
  /* foto → JPEG reduzido (documentos continuam legíveis, ocupa pouco espaço) */
  P.comprimirImagem = (file, max = 1600, q = 0.72) =>
    new Promise((res, rej) => {
      const url = URL.createObjectURL(file), im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement("canvas");
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob((b) => b.arrayBuffer().then((ab) => res({ bytes: new Uint8Array(ab), w: c.width, h: c.height })), "image/jpeg", q);
      };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Imagem inválida")); };
      im.src = url;
    });
  const b64enc = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const b64dec = (s) => { const bin = atob(s), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };

  /* ---------- banco: interface comum ---------- */
  // get(col,id) · set(col,id,data,merge) · update(col,id,patch) · add(col,data) · del(col,id) · list(col,[[campo,op,valor]],ordem,limite)
  // putBlob(bytes,meta) · getBlob(id) · delBlob(id) · proximoNumero(ano)
  // login · logout · trocarSenha · criarConta · resetSenha
  const CHUNK = 700000; // caracteres base64 por pedaço (documento do Firestore tem limite de 1 MiB)

  function setPath(obj, path, val) {
    const ks = path.split("."); let o = obj;
    for (let i = 0; i < ks.length - 1; i++) { if (typeof o[ks[i]] !== "object" || o[ks[i]] === null) o[ks[i]] = {}; o = o[ks[i]]; }
    if (val === P.DEL) delete o[ks.at(-1)]; else o[ks.at(-1)] = val;
  }
  const getPath = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  P.DEL = { __del: 1 };

  /* --- Firebase --- */
  async function fbInit() {
    for (const m of ["app", "auth", "firestore"]) await P.load(`https://www.gstatic.com/firebasejs/${FBV}/firebase-${m}-compat.js`);
    firebase.initializeApp(FIREBASE_CONFIG);
    const fdb = firebase.firestore(), fa = firebase.auth();
    const conv = (v) => (v === P.DEL ? firebase.firestore.FieldValue.delete() : v);
    const S = {
      async get(c, id) { const s = await fdb.collection(c).doc(id).get(); return s.exists ? { id: s.id, ...s.data() } : null; },
      set: (c, id, d, merge) => fdb.collection(c).doc(id).set(d, { merge: !!merge }),
      update(c, id, patch) { const o = {}; for (const k in patch) o[k] = conv(patch[k]); return fdb.collection(c).doc(id).update(o); },
      async add(c, d) { const r = await fdb.collection(c).add(d); return r.id; },
      del: (c, id) => fdb.collection(c).doc(id).delete(),
      async list(c, where = [], ordem, limite) {
        let q = fdb.collection(c);
        for (const [f, op, v] of where) q = q.where(f, op, v);
        if (ordem) q = q.orderBy(ordem[0], ordem[1] || "asc");
        if (limite) q = q.limit(limite);
        const s = await q.get(); return s.docs.map((d) => ({ id: d.id, ...d.data() }));
      },
      async putBlob(bytes, meta) {
        const s = b64enc(bytes), n = Math.ceil(s.length / CHUNK) || 1;
        const ref = fdb.collection("arquivos").doc();
        await ref.set({ ...meta, n, tam: bytes.length, uid: fa.currentUser.uid, criadoEm: P.agora() });
        for (let i = 0; i < n; i++) await ref.collection("c").doc(String(i)).set({ d: s.slice(i * CHUNK, (i + 1) * CHUNK) });
        return ref.id;
      },
      async getBlob(id) {
        const ref = fdb.collection("arquivos").doc(id), m = await ref.get();
        if (!m.exists) throw new Error("Arquivo não encontrado (pode ter sido apagado para liberar espaço).");
        const parts = await Promise.all([...Array(m.data().n).keys()].map((i) => ref.collection("c").doc(String(i)).get()));
        return b64dec(parts.map((p) => p.data().d).join(""));
      },
      async delBlob(id) {
        const ref = fdb.collection("arquivos").doc(id), m = await ref.get();
        if (!m.exists) return;
        for (let i = 0; i < m.data().n; i++) await ref.collection("c").doc(String(i)).delete();
        await ref.delete();
      },
      async proximoNumero(ano, doc) {
        const ref = fdb.collection("config").doc(doc || "numeracao");
        return fdb.runTransaction(async (t) => {
          const s = await t.get(ref), d = s.exists ? s.data() : {};
          const n = d.ano === ano ? d.proximo || 1 : 1;
          t.set(ref, { ano, proximo: n + 1 }, { merge: true });
          return n;
        });
      },
      login: (e, s) => fa.signInWithEmailAndPassword(e, s),
      logout: () => fa.signOut(),
      onAuth: (cb) => fa.onAuthStateChanged((u) => cb(u ? { uid: u.uid, email: u.email } : null)),
      trocarSenha: (nova) => fa.currentUser.updatePassword(nova),
      resetSenha: (e) => fa.sendPasswordResetEmail(e),
      async criarConta(email, senha) {
        const sec = firebase.apps.find((a) => a.name === "sec") || firebase.initializeApp(FIREBASE_CONFIG, "sec");
        const cr = await sec.auth().createUserWithEmailAndPassword(email, senha);
        const uid = cr.user.uid; await sec.auth().signOut(); return uid;
      },
    };
    return S;
  }

  /* --- Demonstração: tudo fica neste navegador (IndexedDB), nada vai para a internet --- */
  async function demoInit() {
    const idb = await new Promise((res, rej) => {
      const r = indexedDB.open("portal3gbm-demo", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("docs"); r.result.createObjectStore("blobs"); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    const op = (store, mode, fn) => new Promise((res, rej) => {
      const tx = idb.transaction(store, mode), st = tx.objectStore(store); let out;
      const r = fn(st); if (r) r.onsuccess = () => (out = r.result);
      tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error);
    });
    const all = (store) => new Promise((res, rej) => {
      const out = []; const tx = idb.transaction(store), c = tx.objectStore(store).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } };
      tx.oncomplete = () => res(out); tx.onerror = () => rej(tx.error);
    });
    const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
    const cmp = { "==": (a, b) => a === b, "!=": (a, b) => a !== b, ">=": (a, b) => a >= b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, "<": (a, b) => a < b,
      "array-contains": (a, b) => Array.isArray(a) && a.includes(b), in: (a, b) => b.includes(a) };
    const listeners = []; let cur = JSON.parse(localStorage.getItem("demoAuth") || "null");
    const S = {
      async get(c, id) { const d = await op("docs", "readonly", (s) => s.get(c + "/" + id)); return d ? { id, ...clone(d) } : null; },
      async set(c, id, d, merge) {
        const old = merge ? (await op("docs", "readonly", (s) => s.get(c + "/" + id))) || {} : {};
        const nd = merge ? deepMerge(old, clone(d)) : clone(d);
        await op("docs", "readwrite", (s) => s.put(nd, c + "/" + id));
      },
      async update(c, id, patch) {
        const old = await op("docs", "readonly", (s) => s.get(c + "/" + id));
        if (!old) throw new Error("Documento não existe");
        for (const k in patch) setPath(old, k, patch[k] === P.DEL ? P.DEL : clone(patch[k]));
        await op("docs", "readwrite", (s) => s.put(old, c + "/" + id));
      },
      async add(c, d) { const id = P.uid(); await S.set(c, id, d); return id; },
      del: (c, id) => op("docs", "readwrite", (s) => s.delete(c + "/" + id)),
      async list(c, where = [], ordem, limite) {
        let out = (await all("docs")).filter(([k]) => k.startsWith(c + "/") && k.indexOf("/", c.length + 1) < 0)
          .map(([k, v]) => ({ id: k.slice(c.length + 1), ...v }));
        for (const [f, o, v] of where) out = out.filter((d) => cmp[o](getPath(d, f), v));
        if (ordem) out.sort((a, b) => (getPath(a, ordem[0]) > getPath(b, ordem[0]) ? 1 : -1) * (ordem[1] === "desc" ? -1 : 1));
        return limite ? out.slice(0, limite) : out;
      },
      async putBlob(bytes, meta) { const id = P.uid(); await op("blobs", "readwrite", (s) => s.put(bytes, id)); await S.set("arquivos", id, { ...meta, tam: bytes.length, uid: cur?.uid, criadoEm: P.agora() }); return id; },
      async getBlob(id) { const b = await op("blobs", "readonly", (s) => s.get(id)); if (!b) throw new Error("Arquivo não encontrado (pode ter sido apagado para liberar espaço)."); return b; },
      async delBlob(id) { await op("blobs", "readwrite", (s) => s.delete(id)); await S.del("arquivos", id); },
      async proximoNumero(ano, doc) { doc = doc || "numeracao"; const d = (await S.get("config", doc)) || {}; const n = d.ano === ano ? d.proximo || 1 : 1; await S.set("config", doc, { ano, proximo: n + 1 }, true); return n; },
      async login(email) {
        const us = await S.list("usuarios", [["email", "==", String(email).trim().toLowerCase()]]);
        if (!us.length) throw { code: "auth/invalid-credential" };
        cur = { uid: us[0].id, email: us[0].email }; localStorage.setItem("demoAuth", JSON.stringify(cur)); listeners.forEach((f) => f(cur));
      },
      async logout() { cur = null; localStorage.removeItem("demoAuth"); listeners.forEach((f) => f(null)); },
      onAuth(cb) { listeners.push(cb); setTimeout(() => cb(cur), 0); },
      async trocarSenha() {},
      async resetSenha() {},
      async criarConta() { return P.uid(); },
    };
    function deepMerge(a, b) { for (const k in b) { if (b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) && a[k] && typeof a[k] === "object") deepMerge(a[k], b[k]); else a[k] = b[k]; } return a; }
    if (!(await S.get("usuarios", "demo-vol"))) await demoSeed(S); // o último da lista: refaz se a criação foi interrompida
    S.resetDemo = async () => { await op("docs", "readwrite", (s) => s.clear()); await op("blobs", "readwrite", (s) => s.clear()); localStorage.removeItem("demoAuth"); location.reload(); };
    return S;
  }
  async function demoSeed(S) {
    const us = [
      ["demo-adm", "adm@demo", "1º TEN", "QOBM", "Administração", { admin: true }],
      ["demo-cmd", "comando@demo", "TEN CEL", "QOBM", "Comandante", { perfil: "comando" }],
      ["demo-b1", "b1@demo", "2º SGT", "BM", "Seção B1", { perfil: "b1" }],
      ["demo-of1", "oficial1@demo", "1º TEN", "QOBM", "Oficial Um", {}],
      ["demo-of2", "oficial2@demo", "2º TEN", "QOBM", "Oficial Dois", {}],
      ["demo-adj", "adjunto@demo", "1º SGT", "BM", "Adjunto", {}],
      ["demo-aux", "auxiliar@demo", "SD", "BM", "Auxiliar", {}],
      ["demo-sd1", "soldado1@demo", "SD", "BM", "Soldado Um", {}],
      ["demo-sd2", "soldado2@demo", "SD", "BM", "Soldado Dois", {}],
      ["demo-cb1", "cabo@demo", "CB", "BM", "Cabo Um", {}],
      ["demo-vol", "voluntario@demo", "VOL CIVIL", "", "Voluntário", { perfil: "voluntario" }],
    ];
    for (const [id, email, posto, quadro, guerra, papel] of us)
      await S.set("usuarios", id, { email, posto, quadro, guerra, nome: guerra + " (demonstração)", ativo: true, admin: !!papel.admin, perfil: papel.perfil || (papel.admin ? "comando" : "militar"), trocarSenha: false });
  }

  /* ---------- sessão e cabeçalho ---------- */
  P.db = null; P.me = null;
  /* Perfis (usuarios.perfil; cadastros antigos sem perfil são deduzidos dos campos admin/b1/auxAdm/posto):
     militar: vê o que é dele (partes em que está designado, alterações em que é citado)
     b1 (B1 e auxiliares): vê tudo, cadastra (escalas, extras, pecúlio, alterações) e dá acessos; não exclui
     voluntario: cadastra escalas, extras, pecúlio e alterações; não exclui, não vê o livro
     comando (Comando e Subcomando): todas as funções. admin = administração do sistema (único que concede "admin"). */
  P.PERFIS = [["militar", "Militar"], ["b1", "B1 e auxiliares"], ["voluntario", "Voluntário civil"], ["comando", "Comando e Subcomando"]];
  P.perfilDe = (u) => !u ? "militar" : u.perfil || (u.admin ? "comando" : u.posto === "VOL CIVIL" ? "voluntario" : u.b1 || u.auxAdm ? "b1" : "militar");
  P.nomePerfil = (u) => (P.PERFIS.find((p) => p[0] === P.perfilDe(u)) || [0, "Militar"])[1];
  // permissões do login (sem olhar o ambiente)
  const R = P.perm = {
    sys: () => !!P.me?.admin,
    admin: () => R.sys() || P.perfilDe(P.me) === "comando",
    b1: () => R.admin() || P.perfilDe(P.me) === "b1",
    vol: () => !R.admin() && P.perfilDe(P.me) === "voluntario",
    cad: () => R.b1() || R.vol(),
  };
  /* Ambientes (seletor no cabeçalho): militar (o que é dele), gestão (quem cadastra) e administração
     (Comando e sistema; a B1 entra só em Usuários e acessos). No ambiente do militar as telas se comportam
     como para um militar (as funções de gestão somem), mesmo para quem tem mais permissões. */
  P.AMBIENTES = [["militar", "Militar"], ["gestao", "Gestão"], ["admin", "Administração"]];
  P.ambientes = () => P.AMBIENTES.map((a) => a[0]).filter((a) => a === "militar" ? !R.vol() : a === "gestao" ? R.cad() : R.b1());
  P.amb = "militar";
  const mil = () => P.amb === "militar";
  P.isSys = () => !mil() && R.sys();                                       // administração do sistema
  P.isAdmin = () => !mil() && R.admin();                                   // funções totais (comando)
  P.isB1 = () => !mil() && R.b1();                                         // vê tudo, cadastra, dá acessos
  P.isVol = () => !mil() && R.vol();
  P.podeCadastrar = () => P.isB1() || P.isVol();                           // escalas, extras, pecúlio, alterações
  P.isAuxAdm = P.podeCadastrar;
  // tipos de afastamento/dispensa das Solicitações (config/solicitacoes.tiposAfastamento substitui)
  P.TIPOS_AFAST = ["Férias", "Dispensa médica (atestado)", "Dispensa do serviço", "Luto", "Núpcias", "Licença paternidade/maternidade", "Outro"];
  P.ehVoluntario = (u) => u?.posto === "VOL CIVIL";                        // não tira serviço

  // abas de cada ambiente (id = módulo da página)
  const MODULOS = {
    militar: [
      { id: "inicio", nome: "Início", href: "" },
      { id: "escalas", nome: "Escala", href: "escalas/" },
      { id: "livro", nome: "Minhas partes", href: "livro-de-partes/" },
      { id: "notificacoes", nome: "Notificações", href: "notificacoes/" },
      { id: "solicitacoes", nome: "Solicitações", href: "solicitacoes/" },
      { id: "meusdados", nome: "Meus dados", href: "meus-dados/" },
    ],
    gestao: [
      { id: "inicio", nome: "Início", href: "" },
      { id: "escalas", nome: "Escala", href: "escalas/" },
      { id: "livro", nome: "Livro de Partes", href: "livro-de-partes/", pode: () => !R.vol() },
      { id: "livro", nome: "Designar serviço", href: "livro-de-partes/#/designar", pode: () => R.vol() },
      { id: "alteracoes", nome: "Alterações", href: "alteracoes/" },
      { id: "peculio", nome: "Pecúlio", href: "peculio/" },
      { id: "notificacoes", nome: "Notificações", href: "notificacoes/", pode: () => !R.vol() },
      { id: "solicitacoes", nome: "Solicitações", href: "solicitacoes/", pode: () => R.b1() },
    ],
    admin: [
      { id: "admin", nome: "Painel", href: "admin/", pode: () => R.admin() },
      { id: "usuarios", nome: "Usuários e acessos", href: "admin/#/usuarios" },
      { id: "permissoes", nome: "Permissões", href: "admin/#/permissoes", pode: () => R.admin() },
      { id: "parametros", nome: "Parâmetros", href: "admin/#/parametros", pode: () => R.admin() },
      { id: "auditoria", nome: "Auditoria", href: "admin/#/auditoria", pode: () => R.admin() },
      { id: "backup", nome: "Backup", href: "admin/#/backup", pode: () => R.admin() },
      { id: "relatorios", nome: "Relatórios", href: "admin/#/relatorios", pode: () => R.admin() },
    ],
  };
  const ambDoModulo = (m) => Object.keys(MODULOS).filter((a) => MODULOS[a].some((x) => x.id === m));
  // escolhe o ambiente da página: ?amb=, o último usado, ou o que contém o módulo (gestão antes de militar)
  function escolherAmb(modulo) {
    const ok = P.ambientes(), q = new URLSearchParams(location.search).get("amb");
    let a = ok.includes(q) ? q : localStorage.getItem("amb");
    if (!ok.includes(a)) a = ok.includes("gestao") ? "gestao" : ok[0];
    const doMod = ambDoModulo(modulo).filter((x) => ok.includes(x));
    if (modulo && doMod.length && !doMod.includes(a)) a = doMod.includes("gestao") ? "gestao" : doMod[0];
    P.amb = a; localStorage.setItem("amb", a);
  }
  P.trocarAmb = (a) => { localStorage.setItem("amb", a); location.href = ROOT + (a === "admin" ? (R.admin() ? "admin/" : "admin/#/usuarios") : ""); };

  function shell(modulo, titulo, sub) {
    document.body.innerHTML = "";
    if (P.DEMO) document.body.append(P.h("div", { class: "demo" }, "Modo demonstração: os dados ficam só neste navegador. ",
      P.h("button", { class: "ghost", onclick: () => confirm("Apagar todos os dados de demonstração?") && P.db.resetDemo() }, "Zerar demonstração")));
    const who = P.h("div", { class: "who" });
    document.body.append(
      P.h("header", { class: "band" }, P.h("div", { class: "in" },
        P.h("a", { class: "mark", href: ROOT }, P.h("img", { src: ROOT + "img/3gbm.png?v=2", alt: "" }),
          P.h("div", { class: "mark-t" }, P.h("b", {}, titulo), P.h("span", {}, sub || "3º Grupamento Bombeiro Militar · CBMPA"))),
        who)),
      P.me && !P.me.trocarSenha ? P.h("nav", { class: "navbar" }, P.h("div", { class: "in tabs", id: "nav" },
        (MODULOS[P.amb] || []).filter((m) => !m.pode || m.pode()).map((m) => P.h("a", { class: "tab", href: ROOT + m.href,
          "aria-current": m.id === modulo || (P.amb === "admin" && m.href.endsWith("#/" + modulo)) ? "page" : null }, m.nome)))) : null,
      P.h("main", { class: "in", id: "main" }));
    return who;
  }

  function telaLogin(titulo) {
    const main = shell("", titulo);
    const e = P.h("input", { type: "email", autocomplete: "username", required: true });
    const s = P.h("input", { type: "password", autocomplete: "current-password", required: !P.DEMO });
    const msg = P.h("div", { class: "small", style: "color:var(--red)", role: "alert" });
    const f = P.h("form", { class: "panel login", onsubmit: async (ev) => {
      ev.preventDefault(); msg.textContent = "";
      try { await P.db.login(e.value.trim(), s.value); }
      catch (er) { msg.textContent = /invalid|wrong|not-found|user/.test(er.code || "") ? "E-mail ou senha incorretos." : "Não foi possível entrar: " + (er.message || er.code); }
    } },
      P.h("h2", {}, "Entrar"),
      P.h("label", { class: "f" }, "E-mail", e),
      P.h("label", { class: "f" }, "Senha", s),
      msg,
      P.h("button", { class: "primary", type: "submit" }, "Entrar"),
      P.DEMO ? null : P.h("button", { type: "button", class: "ghost", onclick: async () => {
        if (!e.value) return (msg.textContent = "Digite seu e-mail acima.");
        try { await P.db.resetSenha(e.value.trim()); P.toast("Enviamos um e-mail para redefinir a senha."); } catch (er) { msg.textContent = "Não foi possível enviar: " + er.message; }
      } }, "Esqueci a senha"));
    const main2 = P.$("#main"); main2.append(P.h("div", { class: "center" }, f));
    P.$("#nav").innerHTML = "";
    if (P.DEMO) {
      const demo = P.h("div", { class: "panel login" }, P.h("h3", {}, "Entrar como (demonstração)"));
      P.db.list("usuarios").then((us) => us.sort(P.ordemMil).forEach((u) =>
        demo.append(P.h("button", { onclick: () => P.db.login(u.email) }, P.nomeMil(u) + " · " + (u.admin ? "administração do sistema" : P.nomePerfil(u))))));
      main2.firstChild.append(demo);
      main2.firstChild.style.gap = "16px";
      main2.firstChild.style.display = "grid";
    }
  }

  function telaPrimeiroAcesso(titulo) {
    shell("", titulo);
    const a = P.h("input", { type: "password", autocomplete: "new-password", minlength: 6 });
    const b = P.h("input", { type: "password", autocomplete: "new-password", minlength: 6 });
    const msg = P.h("div", { class: "small", style: "color:var(--red)" });
    P.$("#main").append(P.h("div", { class: "center" }, P.h("form", { class: "panel login", onsubmit: async (ev) => {
      ev.preventDefault();
      if (a.value.length < 6) return (msg.textContent = "A senha precisa de pelo menos 6 caracteres.");
      if (a.value !== b.value) return (msg.textContent = "As senhas não conferem.");
      try {
        await P.db.trocarSenha(a.value);
        await P.db.update("usuarios", P.me.id, { trocarSenha: false, confirmadoEm: P.agora() });
        location.reload();
      } catch (er) { msg.textContent = er.code === "auth/requires-recent-login" ? "Saia e entre de novo com a senha provisória, depois troque." : "Erro: " + er.message; }
    } },
      P.h("h2", {}, "Primeiro acesso"),
      P.h("p", { class: "muted" }, "Confira seus dados e crie uma senha pessoal."),
      P.h("div", { class: "note" }, P.h("b", {}, P.nomeMil(P.me)), P.h("br"), P.me.nome || "", P.h("br"), P.me.email),
      P.h("p", { class: "small muted" }, "Se algum dado estiver errado, avise a B1."),
      P.h("label", { class: "f" }, "Nova senha", a), P.h("label", { class: "f" }, "Repita a nova senha", b), msg,
      P.h("button", { class: "primary" }, "Salvar senha"),
      P.h("button", { type: "button", class: "ghost", onclick: () => P.db.logout() }, "Sair"))));
  }

  /* P.boot({modulo, titulo, sub, inicio(main)}) */
  /* se a folha de estilo não carregou (cópia antiga ou falha durante uma publicação), carrega de novo */
  function garantirEstilo(tent = 0) {
    const ok = () => getComputedStyle(document.documentElement).getPropertyValue("--brand").trim();
    setTimeout(() => {
      if (ok() || tent > 2) return;
      document.head.append(P.h("link", { rel: "stylesheet", href: ROOT + "assets/portal.css?r=" + Date.now() }));
      garantirEstilo(tent + 1);
    }, tent ? 3000 : 1500);
  }
  P.boot = async function (opt) {
    garantirEstilo();
    try { P.db = P.DEMO ? await demoInit() : await fbInit(); }
    catch (er) { document.body.textContent = "Não foi possível conectar. Verifique a internet e recarregue a página. (" + er.message + ")"; return; }
    auditarBanco();
    let iniciou = false;
    P.db.onAuth(async (u) => {
      if (!u) { iniciou = false; P.me = null; return telaLogin(opt.titulo); }
      if (iniciou) return;
      let me = await P.db.get("usuarios", u.uid).catch(() => null);
      if (!me && !P.DEMO) {
        // primeiro login do administrador definido nas regras do Firestore
        try {
          await P.db.set("usuarios", u.uid, { email: u.email, admin: true, b1: true, ativo: true, trocarSenha: false, posto: "", quadro: "", guerra: u.email.split("@")[0], nome: "" });
          me = await P.db.get("usuarios", u.uid);
        } catch (_) {}
      }
      if (!me || me.ativo === false) {
        shell("", opt.titulo);
        P.$("#main").append(P.h("div", { class: "panel" }, P.h("h2", {}, "Acesso não liberado"),
          P.h("p", {}, "Seu login existe, mas não está ativo no portal. Procure a B1."), P.h("button", { onclick: () => P.db.logout() }, "Sair")));
        return;
      }
      P.me = me; iniciou = true;
      if (me.trocarSenha) return telaPrimeiroAcesso(opt.titulo);
      escolherAmb(opt.modulo);
      if (!sessionStorage.getItem("entrou")) { sessionStorage.setItem("entrou", "1"); P.audit("Entrada no portal", "", (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "celular" : "computador") + (P.DEMO ? " · demonstração" : "")); }
      const who = shell(opt.modulo, opt.titulo, opt.sub);
      const ambs = P.ambientes();
      if (ambs.length > 1) who.append(P.h("div", { class: "amb", role: "group", "aria-label": "Ambiente" },
        ambs.map((a) => P.h("button", { class: a === P.amb ? "on" : "", "aria-pressed": a === P.amb ? "true" : "false", onclick: () => a !== P.amb && P.trocarAmb(a) },
          P.AMBIENTES.find((x) => x[0] === a)[1]))));
      who.append(P.h("span", { class: "who-n" }, P.nomeMil(me) || me.email), P.h("button", { onclick: () => P.db.logout() }, "Sair"));
      try { await opt.inicio(P.$("#main")); }
      catch (er) { console.error(er); P.$("#main").append(P.h("div", { class: "note warn" }, "Erro ao carregar: " + (er.message || er))); }
    });
  };

  /* ---------- auditoria: auditoria/{id} {em, uid, nome, acao, alvo, detalhe}; só se acrescenta, o Comando lê ---------- */
  P.audit = (acao, alvo, detalhe) => !P.me || !P.db ? Promise.resolve() :
    P.db.add("auditoria", { em: P.agora(), uid: P.me.id, nome: P.nomeMil(P.me) || P.me.email || "", acao, alvo: String(alvo || ""), detalhe: String(detalhe || "").slice(0, 500) }).catch(() => {});
  // registra sozinho: exclusões, mudanças de acesso (usuarios) e de parâmetros (config, menos as numerações)
  function auditarBanco() {
    const d = P.db, del0 = d.del.bind(d), set0 = d.set.bind(d), up0 = d.update.bind(d), add0 = d.add.bind(d);
    const NUM = ["numeracao", "numMemorando", "numCopia"];
    const chaves = (o) => Object.keys(o || {}).filter((k) => !/^atualizado|^criado/.test(k)).join(", ");
    const nota = (c, id, o, novo) => {
      if (c === "usuarios" && P.me && id !== P.me.id) P.audit(novo ? "Acesso criado" : "Acesso alterado", "usuarios/" + id, [o?.posto, o?.guerra].filter(Boolean).join(" ") + " · " + chaves(o));
      if (c === "config" && !NUM.includes(id)) P.audit("Parâmetro alterado", "config/" + id, chaves(o));
    };
    d.del = async (c, id) => { const r = await del0(c, id); if (c !== "auditoria") P.audit("Exclusão", c + "/" + id); return r; };
    d.set = async (c, id, o, m) => { const r = await set0(c, id, o, m); nota(c, id, o, !!o?.criadoEm && !m); return r; };
    d.update = async (c, id, o) => { const r = await up0(c, id, o); nota(c, id, o, false); return r; };
    d.add = add0;
  }

  /* lista de usuários ativos (cache por página) */
  let usersP = null;
  P.usuarios = (forcar) => {
    if (!usersP || forcar) usersP = P.db.list("usuarios").then((l) => l.filter((u) => u.ativo !== false).sort(P.ordemMil));
    return usersP;
  };
  /* ---------- busca nas listas de nomes ----------
     P.pesquisavel(select): troca a lista suspensa por um campo onde se digita parte do nome (ex.: BEGOT)
     e aparecem todos que contêm o texto; o select continua guardando o valor (value/onchange iguais).
     Campos com datalist (input list="...") ganham a mesma busca por qualquer parte do texto. */
  const semAc = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const casa = (txt, q) => { const T = semAc(txt); return semAc(q).split(/\s+/).filter(Boolean).every((w) => T.includes(w)); };
  const DD = { el: null, inp: null, itens: [], i: -1, pick: null };
  function ddFechar() { DD.el?.remove(); DD.el = null; DD.inp = null; }
  function ddAbrir(inp, opcoes, q, pick) {
    const itens = opcoes.filter((o) => !q || casa(o.t, q)).slice(0, 200);
    ddFechar();
    if (!itens.length) return;
    const r = inp.getBoundingClientRect(), embaixo = window.innerHeight - r.bottom;
    const el = P.h("div", { class: "dd-lista", style: `left:${r.left}px;width:${Math.max(r.width, 220)}px;` +
      (embaixo < 200 && r.top > embaixo ? `bottom:${window.innerHeight - r.top + 2}px` : `top:${r.bottom + 2}px`) + `;max-height:${Math.max(160, Math.min(300, Math.max(embaixo, r.top) - 16))}px` });
    itens.forEach((o, k) => el.append(P.h("div", { class: "dd-item" + (o.vazio ? " muted" : ""), onmousedown: (e) => { e.preventDefault(); pick(o); ddFechar(); },
      onmousemove: () => ddMarcar(k) }, o.t)));
    (inp.closest("dialog") || document.body).append(el);
    Object.assign(DD, { el, inp, itens, i: -1, pick });
  }
  function ddMarcar(k) { if (!DD.el) return; DD.i = k; [...DD.el.children].forEach((c, j) => c.classList.toggle("on", j === k)); DD.el.children[k]?.scrollIntoView({ block: "nearest" }); }
  function ddTeclas(e) {
    if (!DD.el || DD.inp !== e.target) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); ddMarcar(Math.max(0, Math.min(DD.itens.length - 1, DD.i + (e.key === "ArrowDown" ? 1 : -1)))); return true; }
    if (e.key === "Enter" && DD.i >= 0) { e.preventDefault(); DD.pick(DD.itens[DD.i]); ddFechar(); return true; }
    if (e.key === "Escape") { ddFechar(); return true; }
    return false;
  }
  window.addEventListener("scroll", (e) => { if (DD.el && !DD.el.contains(e.target)) ddFechar(); }, true);
  window.addEventListener("resize", ddFechar);

  P.pesquisavel = function (sel, ph) {
    const inp = P.h("input", { type: "search", autocomplete: "off", placeholder: ph || "Digite parte do nome…", class: "dd-campo" });
    const box = P.h("span", { class: "dd-box" }, inp, sel);
    sel.style.display = "none";
    const opcoes = () => [...sel.options].map((o) => ({ v: o.value, t: o.textContent, vazio: !o.value }));
    const texto = () => { const o = sel.options[sel.selectedIndex]; return o && o.value ? o.textContent : ""; };
    const sync = () => { inp.value = texto(); inp.disabled = sel.disabled; };
    const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
    Object.defineProperty(sel, "value", { configurable: true, get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); } });
    const escolher = (o) => { if (d.get.call(sel) !== o.v) { d.set.call(sel, o.v); sel.dispatchEvent(new Event("change", { bubbles: true })); } sync(); };
    inp.addEventListener("focus", () => { inp.select(); ddAbrir(inp, opcoes(), "", escolher); });
    inp.addEventListener("input", () => ddAbrir(inp, opcoes(), inp.value, escolher));
    inp.addEventListener("keydown", (e) => { if (ddTeclas(e)) return; if (e.key === "Enter") e.preventDefault(); });
    inp.addEventListener("blur", () => setTimeout(() => {
      if (DD.inp === inp) ddFechar();
      if (!inp.value.trim() && d.get.call(sel) && [...sel.options].some((o) => !o.value)) escolher({ v: "" });
      else { const m = opcoes().filter((o) => o.v && casa(o.t, inp.value)); if (inp.value !== texto() && m.length === 1) escolher(m[0]); else sync(); }
    }, 120));
    sel.addEventListener("change", sync);
    new MutationObserver(sync).observe(sel, { childList: true, attributes: true, attributeFilter: ["disabled"] });
    sync();
    return box;
  };
  // campos com datalist: busca por qualquer parte do texto (a lista nativa só procura pelo começo em alguns celulares)
  document.addEventListener("focusin", (e) => {
    const inp = e.target;
    if (!(inp instanceof HTMLInputElement)) return;
    if (inp.hasAttribute("list")) { inp.dataset.lista = inp.getAttribute("list"); inp.removeAttribute("list"); inp.autocomplete = "off"; }
    if (!inp.dataset.lista || inp.dataset.ddOk) return;
    inp.dataset.ddOk = "1";
    const opcoes = () => [...(document.getElementById(inp.dataset.lista)?.options || [])].map((o) => ({ v: o.value, t: o.value }));
    const escolher = (o) => { inp.value = o.v; inp.dispatchEvent(new Event("input", { bubbles: true })); inp.dispatchEvent(new Event("change", { bubbles: true })); };
    const abrir = () => ddAbrir(inp, opcoes(), inp.value, escolher);
    inp.addEventListener("focus", abrir);
    inp.addEventListener("input", (ev) => { if (ev.isTrusted) abrir(); });
    inp.addEventListener("keydown", ddTeclas);
    inp.addEventListener("blur", () => setTimeout(() => { if (DD.inp === inp) ddFechar(); }, 120));
    abrir();
  });

  P.dialogo = function (titulo, corpo, botoes) {
    return new Promise((res) => {
      const d = P.h("dialog", {}, P.h("form", { method: "dialog", class: "dlg" }, P.h("h2", {}, titulo), corpo,
        P.h("div", { class: "row", style: "justify-content:flex-end" },
          (botoes || [["Cancelar", null], ["OK", "ok", "primary"]]).map(([t, v, c]) => P.h("button", { value: v || "", class: c || "" }, t)))));
      d.addEventListener("close", () => { res(d.returnValue || null); d.remove(); });
      document.body.append(d); d.showModal();
    });
  };
})();
