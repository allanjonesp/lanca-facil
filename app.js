const APP_VER = "19";
/* Lança Fácil: código do app. Fica em arquivo separado para a política de segurança (CSP) bloquear script injetado. */
/* contra clickjacking: o app não deve rodar dentro de outra página */
if (window.top !== window.self) { try { window.top.location = window.self.location.href; } catch (_) {} document.documentElement.innerHTML = ""; throw new Error("app bloqueado dentro de moldura"); }
const CATS0 = ["Moradia","Alimentação","Transporte","Saúde","Educação","Lazer","Assinaturas","Dívidas e parcelas","Compras","Outros"];
const INCOME_CATS0 = ["Salário","Renda extra","Vendas","Outros"];
const ESSENTIAL = ["Moradia","Alimentação","Transporte","Saúde","Educação","Dívidas e parcelas"];
const KEY1 = "lancafacil.v1", KEY2 = "lancafacil.v2", FAILK = "lancafacil.fail";
const ITER = 310000, MIN_PW = 6;
const $ = id => document.getElementById(id);
let HIDE = false; try { HIDE = localStorage.getItem("lf.hide") === "1"; } catch (_) {}
const brl = c => HIDE ? "R$ ••••" : (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const pct = x => (x * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => { const d = window.__now ? new Date(window.__now) : new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const fmtDate = iso => iso.split("-").reverse().join("/");
const uid = () => Math.random().toString(36).slice(2, 10);
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);

const CAN_CRYPTO = !!(window.crypto && crypto.subtle);
let mode = "boot";            // setup | lock | app
let store = null, key = null, salt = null;
let tab = "resumo", ym = today().slice(0, 7), armed = null, hiddenAt = 0, idleT = 0;
let pendingShare = (() => { try { const q = new URLSearchParams(location.search); if (!q.has("text") && !q.has("title")) return ""; const v = [q.get("title"), q.get("text"), q.get("url")].filter(Boolean).join("\n"); history.replaceState(null, "", location.pathname); return v; } catch (_) { return ""; } })();
let flash = "";               // mensagem curta em Ajustes

/* ---------- criptografia ---------- */
const enc = new TextEncoder(), dec = new TextDecoder();
function b64(buf) { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function deriveKey(pw, saltBytes) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt: saltBytes, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function seal() {
  if (CLOUD) return;
  try {
    if (!key) { localStorage.setItem(KEY1, JSON.stringify(store)); return; }
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(store)));
    localStorage.setItem(KEY2, JSON.stringify({ v: 2, salt: b64(salt), iv: b64(iv), ct: b64(ct) }));
  } catch (e) {}
}
const save = () => { if (CLOUD) cloudSave(); else seal(); };

const MAP = [[/alug|condom|luz|energia|água|agua|internet|iptu/, "Moradia"], [/mercado|super|padaria|ifood|restaur|lanche|açougue|acougue|feira|pizza|hamb[uú]rg|sorvete|a[cç]a[ií]|churrasc|sushi|marmit|almo[cç]o|jantar|caf[eé]|lanchonete|pastel|salgad|bolo|doce|bebida|cerveja|bar\b|delivery/, "Alimentação"], [/uber|99|combust|gasolina|posto|ônibus|onibus|estacion|pedágio|pedagio/, "Transporte"], [/farm|médic|medic|plano de saúde|consulta|dentista|hospital/, "Saúde"], [/escola|curso|faculdade|livro|mensalidade/, "Educação"], [/cinema|bar |viagem|show|teatro|ingresso/, "Lazer"], [/netflix|spotify|stream|assinatura|prime|disney|youtube|hbo/, "Assinaturas"], [/parcela|cartão|cartao|empréstimo|emprestimo|financ|juros/, "Dívidas e parcelas"], [/roupa|loja|shopping|amazon|magazine/, "Compras"]];
const classify = s => { s = (s || "").toLowerCase(); const h = MAP.find(m => m[0].test(s)); return h ? h[1] : null; };
const incomeCat = s => /sal[aá]rio/i.test(s) ? "Salário" : /venda|vendi/i.test(s) ? "Vendas" : "Outros";
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let imp = null, pendingBk = null, aiChat = [], aiBusy = false, aiErr = "", aiConfirm = false;

/* limpa dados vindos de backup, importação ou nuvem antes de usar (ids viram texto seguro, datas e valores são conferidos) */
const sid = v => typeof v === "string" ? v.replace(/[^\w.-]/g, "_").slice(0, 64) : v;
const okDate = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v), okMonth = v => typeof v === "string" && /^\d{4}-\d{2}$/.test(v);
function sanitizeStore(st) {
  const arr = k => { st[k] = (Array.isArray(st[k]) ? st[k] : []).filter(x => x && typeof x === "object" && !Array.isArray(x)); return st[k]; };
  for (const k of ["accounts", "cards", "bills", "recurring", "caixinhas", "cxmov", "reflex"]) arr(k).forEach(x => { if ("id" in x) x.id = sid(x.id); });
  arr("accounts").forEach(a => { a.opening = Number.isFinite(a.opening) ? Math.round(a.opening) : 0; });
  arr("cards").forEach(c => { c.acc = sid(c.acc); c.close = Math.min(31, Math.max(1, Math.round(Number(c.close)) || 1)); c.due = Math.min(31, Math.max(1, Math.round(Number(c.due)) || 1)); });
  arr("bills").forEach(b => { b.card = sid(b.card); if (!okMonth(b.inv)) b.inv = ""; if (b.pays !== undefined) b.pays = (Array.isArray(b.pays) ? b.pays : []).filter(q => q && typeof q === "object" && okDate(q.date)).map(q => ({ ...q, id: sid(q.id), cents: Number.isFinite(q.cents) ? Math.round(q.cents) : 0, acc: sid(q.acc) })); });
  arr("recurring").forEach(r => { r.acc = sid(r.acc); if (r.card) r.card = sid(r.card); r.cents = Number.isFinite(r.cents) ? Math.round(r.cents) : 0; r.day = Math.min(31, Math.max(1, Math.round(Number(r.day)) || 1)); if (!okMonth(r.start)) r.start = today().slice(0, 7); r.type = r.type === "in" ? "in" : "out"; if (r.pay !== undefined && !payOf(r.pay)) delete r.pay; });
  arr("caixinhas").forEach(c => { if (c.aporte && typeof c.aporte !== "object") delete c.aporte; });
  arr("cxmov").forEach(m => { m.cx = sid(m.cx); m.acc = sid(m.acc); m.cents = Number.isFinite(m.cents) ? Math.round(m.cents) : 0; });
  st.tx = (Array.isArray(st.tx) ? st.tx : []).filter(t => t && typeof t === "object" && okDate(t.date));
  st.tx.forEach(t => {
    t.id = sid(t.id); t.type = t.type === "in" ? "in" : "out"; t.cents = Number.isFinite(t.cents) ? Math.round(t.cents) : 0;
    if (t.acc) t.acc = sid(t.acc); if (t.recId) t.recId = sid(t.recId); if (t.grp) t.grp = sid(t.grp); if (t.pg) t.pg = sid(t.pg);
    if (t.card) { t.card = sid(t.card); if (!okMonth(t.inv)) { delete t.card; delete t.inv; } }
    if (t.parc && typeof t.parc === "object") t.parc.grp = sid(t.parc.grp); else delete t.parc;
    if (t.pay !== undefined && !payOf(t.pay)) delete t.pay;
  });
}
function norm() { sanitizeStore(store); store.prefs = store.prefs || { goals: [], onboarded: false }; store.budgets = store.budgets || {}; store.recurring = store.recurring || []; store.lastBackup = store.lastBackup || 0; store.reserve = store.reserve || 0; store.ai = store.ai || { url: "", code: "" };
  store.cards = store.cards || []; store.bills = store.bills || []; store.cats = store.cats || {}; store.cats.out = store.cats.out || []; store.cats.in = store.cats.in || [];
  store.caixinhas = store.caixinhas || []; store.cxmov = store.cxmov || []; store.reflex = store.reflex || []; store.roundup = store.roundup || { on: false, step: 100, cx: "" };
  if (!Array.isArray(store.accounts) || !store.accounts.length) store.accounts = [{ id: "main", name: "Conta principal", type: ACC_TYPES[0], opening: 0 }]; }
/* forma de pagamento das despesas fora do cartão de crédito (o cartão já é identificado por t.card) */
const PAY_WAYS = ["Pix", "Débito", "Dinheiro", "Boleto", "Transferência"];
const payOf = v => PAY_WAYS.includes(v) ? v : "";
const payFromText = s => /\bpix\b/i.test(s) ? "Pix" : /boleto/i.test(s) ? "Boleto" : /d[eé]bito/i.test(s) ? "Débito" : "";
const payOptions = sel => `<option value="">Não informar</option>` + PAY_WAYS.map(k => `<option${k === sel ? " selected" : ""}>${k}</option>`).join("");
const daysIn = (y, m) => new Date(y, m, 0).getDate();
const monthDiff = (a, b) => { const [ya, ma] = a.split("-").map(Number), [yb, mb] = b.split("-").map(Number); return (yb - ya) * 12 + (mb - ma); };
function applyRecurring() {
  let changed = false; const now = today(), cur = now.slice(0, 7);
  for (const r of store.recurring) {
    let m = r.start, guard = 0; const last = r.plan ? shift(cur, 3) : cur;
    while (m <= last && guard++ < 120) {
      const [y, mm] = m.split("-").map(Number), d = Math.min(r.day, daysIn(y, mm));
      const date = `${m}-${String(d).padStart(2, "0")}`;
      if ((r.plan || date <= now) && !(r.skip || []).includes(m) && !store.tx.some(t => t.recId === r.id && t.date.startsWith(m))) {
        const nt = { id: uid(), date, type: r.type, cat: r.cat, desc: r.desc, cents: r.cents, fixed: r.fixed, recId: r.id, acc: r.acc, planned: !!r.plan }; if (r.pay && !r.card) nt.pay = r.pay; const rc = r.card && cardById(r.card); if (rc) { nt.card = rc.id; nt.inv = invOf(rc, date); nt.planned = false; } store.tx.push(nt); changed = true;
      }
      m = shift(m, 1);
    }
  }
  return changed;
}
function clearExample() { store.tx = store.tx.filter(t => !t.ex); store.accounts = store.accounts.filter(a => !a.ex); store.example = false; norm(); }
function afterOpen() { norm(); const a = applyRecurring(), b = applyAportes(); if (a || b) save(); }

/* voz: "gastei 45 reais no mercado" */
function parseVoice(txt) {
  const s = txt.toLowerCase();
  const type = /\b(recebi|ganhei|entrou|vendi|sal[aá]rio|receita|depositaram)\b/.test(s) ? "in" : "out";
  const m = s.match(/(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  const val = m ? m[1] : "";
  let desc = s.replace(m ? m[1] : "", " ").replace(/r\$/g, " ").replace(/(?<![\p{L}])(gastei|paguei|comprei|recebi|ganhei|reais|real|conto|contos|de|do|da|no|na|em|com|um|uma|o|a|por|foi|foram|pix|d[eé]bito|cr[eé]dito|cart[aã]o|dinheiro|hoje|ontem|anteontem|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado|domingo|feira|passado|esp[eé]cie)(?![\p{L}])/gu, " ").replace(/\s+/g, " ").trim();
  const cat = type === "out" ? (classify(desc) || "Outros") : incomeCat(desc);
  return { type, val, desc: desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : "", cat };
}

/* CSV de extrato */
function parseCSV(t) {
  t = t.replace(/^\uFEFF/, ""); const first = t.split(/\r?\n/)[0] || "";
  const d = [";", ",", "\t"].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === d) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && t[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some(x => x.trim() !== "")) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some(x => x.trim() !== "")) rows.push(row);
  return rows;
}
function parseDate(s) {
  s = String(s || "").trim(); let m = s.match(/^(\d{2})[\/.-](\d{2})[\/.-](\d{4})/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}
function parseSigned(s) { s = String(s || "").trim(); const neg = s.includes("-") || /^\(.*\)$/.test(s); const c = parseMoney(s); return neg ? -c : c; }
function guessMap(rows) {
  const h = rows[0].map(x => x.toLowerCase());
  const hasHeader = !parseDate(rows[0].find(x => parseDate(x)) || "");
  const find = re => h.findIndex(x => re.test(x));
  let date = find(/data|date/), desc = find(/descri|hist[oó]rico|lan[cç]amento|estabelec|memo|detalhe/), val = find(/valor|amount|value|quantia/);
  const sample = rows[hasHeader ? 1 : 0] || rows[0];
  if (date < 0) date = sample.findIndex(x => parseDate(x));
  if (val < 0) { for (let i = sample.length - 1; i >= 0; i--) if (i !== date && /\d/.test(sample[i]) && !parseDate(sample[i])) { val = i; break; } }
  if (desc < 0) { let best = -1, len = -1; sample.forEach((x, i) => { if (i !== date && i !== val && x.length > len) { best = i; len = x.length; } }); desc = best; }
  return { hasHeader, map: { date, desc, val } };
}
function impRows() {
  if (!imp) return [];
  const data = imp.rows.slice(imp.hasHeader ? 1 : 0), out = [];
  for (const r of data) {
    const date = parseDate(r[imp.map.date]); let v = parseSigned(r[imp.map.val]); if (imp.invert) v = -v;
    if (!date || !v) continue;
    const type = v < 0 ? "out" : "in", desc = String(r[imp.map.desc] || "").trim();
    out.push({ date, type, desc, cents: Math.abs(v), cat: type === "out" ? (classify(desc) || "Outros") : incomeCat(desc) });
  }
  return out;
}

/* ---------- assistente Claude (via servidor intermediário) ---------- */
const aiReady = () => !!(store && store.ai && store.ai.url && store.ai.code);
function aiUrl() { let u = (store.ai.url || "").trim().replace(/\/+$/, ""); if (!/^https:\/\//i.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(u)) throw new Error("O endereço do servidor precisa começar com https://"); if (!/\/api\/claude$/.test(u)) u += "/api/claude"; return u; }
async function callAI(payload) {
  let r; try { r = await fetch(aiUrl(), { method: "POST", headers: { "content-type": "application/json", "x-access-code": store.ai.code }, body: JSON.stringify(payload) }); }
  catch (_) { throw new Error("Sem conexão com o servidor. Confira a internet e o endereço em Ajustes."); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.erro || "Falha na conexão com o servidor."); return j;
}
function buildSummary(c, prev) {
  const L = [], rate = c.inc > 0 ? c.bal / c.inc : null;
  L.push(`Resumo de ${monthLabel(ym)}`);
  L.push(`Receitas: ${brl(c.inc)}`, `Despesas: ${brl(c.out)} (fixas: ${brl(c.fixed)}${c.inc > 0 ? ", " + pct(c.fixed / c.inc) + " da renda" : ""})`, `Saldo: ${c.bal < 0 ? "-" : ""}${brl(Math.abs(c.bal))}${rate !== null ? " | taxa de poupança: " + pct(rate) : ""}`);
  const cats = Object.entries(c.byCat).sort((a, b) => b[1] - a[1]);
  L.push("Despesas por categoria:" + (cats.length ? "" : " nenhuma"));
  cats.forEach(([k, v]) => L.push(`- ${k}: ${brl(v)}${c.inc > 0 ? " (" + pct(v / c.inc) + " da renda)" : ""}`));
  if (prev.tx.length) {
    L.push(`Mês anterior: receitas ${brl(prev.inc)}, despesas ${brl(prev.out)}`);
    const ks = new Set([...Object.keys(c.byCat), ...Object.keys(prev.byCat)]);
    [...ks].forEach(k => { const d = (c.byCat[k] || 0) - (prev.byCat[k] || 0); if (d) L.push(`- variação em ${k}: ${d > 0 ? "+" : "-"}${brl(Math.abs(d))}`); });
  }
  const bs = Object.entries(store.budgets).filter(([k, v]) => v > 0);
  if (bs.length) { L.push("Orçamentos (gasto/limite):"); bs.forEach(([k, l]) => L.push(`- ${k}: ${brl(c.byCat[k] || 0)} / ${brl(l)}`)); }
  if (c.pOut || c.pIn) L.push(`Previsto no mês: a pagar ${brl(c.pOut)}, a receber ${brl(c.pIn)}`);
  L.push(`Reserva de emergência informada: ${store.reserve > 0 ? brl(store.reserve) : "não informada"}`);
  const srcs = new Set(c.tx.filter(t => t.type === "in").map(t => (t.desc || t.cat).toLowerCase()));
  L.push(`Fontes de renda no mês: ${srcs.size}`);
  return L.join("\n");
}
const mdLite = t => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/^#{1,4}\s*(.+)$/gm, "<b>$1</b>").replace(/\n/g, "<br>");
function aiCard(c, prev) {
  const sum = buildSummary(c, prev);
  const lastA = [...aiChat].reverse().find(m => m.role === "assistant"), answer = lastA ? lastA.content : "";
  let body = "";
  if (!aiReady()) body = `<div class="muted">Para ter o Claude analisando o seu mês dentro do app, configure o servidor em Ajustes. Enquanto isso, você pode copiar o resumo e colar no assistente do projeto.</div>`;
  else if (aiBusy) body = `<div class="muted">Analisando…</div>`;
  else body = `${aiErr ? `<div class="err">${esc(aiErr)}</div>` : ""}${answer ? `<div class="aitxt">${mdLite(answer)}</div>
      <form id="aiFollow" class="inline" novalidate><label style="margin:0">Pergunte mais<input id="ai-q" maxlength="300" placeholder="Ex.: o que cortar primeiro?" autocomplete="off"></label><button class="ghost" type="submit" style="align-self:end;height:46px">Enviar</button></form>
      <div class="muted">A pergunta vai junto com o resumo já mostrado. Evite escrever dados pessoais.</div>` : ""}
      <button class="save" id="aiStart" style="height:46px">${answer ? "Analisar de novo" : "Analisar meu mês com o Claude"}</button>`;
  return `<section class="card"><h2>Assistente Claude</h2>${body}<button class="ghost" id="copySum">Copiar resumo do mês</button><div id="summsg" class="muted"></div>
    <div class="muted">Só os totais abaixo são enviados, sem a descrição dos lançamentos. Orientação geral, não é recomendação individual.</div></section>`;
}
function aiConfirmModal(c, prev) {
  $("modal").innerHTML = `<div class="scrim" id="scrim"><div class="sheet"><h2>O que será enviado</h2>
    <div class="muted">O texto abaixo sai do seu aparelho, vai ao seu servidor e de lá ao Claude para a análise. Não há descrição de lançamentos.</div>
    <pre style="white-space:pre-wrap;font-family:var(--font-mono);font-size:12px;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:10px;margin:0">${esc(buildSummary(c, prev))}</pre>
    <button class="save" id="aiSend">Enviar para análise</button><button class="ghost" id="aiCancel">Cancelar</button></div></div>`;
}
function resizeImage(file) {
  return new Promise((res, rej) => { const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1400 / Math.max(img.width, img.height)), cv = document.createElement("canvas"); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); res(cv.toDataURL("image/jpeg", .82).split(",")[1]); };
    img.onerror = rej; img.src = u; });
}

/* ---------- conta na nuvem (Supabase) ---------- */
const CFG = window.LF_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseKey);
const PINK = "lancafacil.pin", PINFAIL = "lancafacil.pinfail", LASTUID = "lancafacil.lastuid";
let sb = null, user = null, remoteVer = null, pushT = 0, pushing = false, dirty = false, syncState = "", authView = "login", authMsg = "", recovery = false, offlineMode = false;
const CK = id => "lancafacil.cloud." + id;
const hasPin = () => { try { return !!localStorage.getItem(PINK); } catch (_) { return false; } };
const canLock = () => CLOUD ? hasPin() : !!key;
function setSync(t) { syncState = t; const el = $("sync"); if (el) el.textContent = t; }
function loadScript(src) { return new Promise((res, rej) => { const el = document.createElement("script"); el.src = src; el.onload = res; el.onerror = rej; document.head.appendChild(el); }); }
function emptyStore() { return { example: false, reserve: 0, budgets: {}, recurring: [], lastBackup: 0, tx: [], accounts: [] }; }
function readCache(id) { try { return JSON.parse(localStorage.getItem(CK(id))); } catch (_) { return null; } }
function writeCache(pending) { try { if (user) { localStorage.setItem(CK(user.id), JSON.stringify({ store, pending: !!pending, email: user.email })); localStorage.setItem(LASTUID, user.id); } } catch (_) {} }
function authErr(e) {
  const m = String((e && e.message) || e || "");
  if (/invalid login/i.test(m)) return "E-mail ou senha incorretos. Se você ainda não criou a conta neste app, toque em Criar conta.";
  if (/not confirmed/i.test(m)) return "Confirme o seu e-mail primeiro. Procure a mensagem na caixa de entrada ou no spam.";
  if (/already registered|already been registered/i.test(m)) return "Este e-mail já tem conta. Use Entrar ou Esqueci a senha.";
  if (/rate limit|too many|security purposes/i.test(m)) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  if (/password.*(short|least|weak)/i.test(m)) return "A senha é curta ou fraca demais. Use 8 ou mais caracteres.";
  if (/same.*password|different from the old/i.test(m)) return "A nova senha precisa ser diferente da anterior.";
  if (/fetch|network|failed/i.test(m)) return "Sem conexão com o servidor. Confira a internet.";
  if (/invalid api key|apikey|jwt|unauthorized|401/i.test(m)) return "A chave do Supabase no app não foi aceita. Avise o suporte. (detalhe: " + m + ")";
  if (/error sending|sending.*email|smtp/i.test(m)) return "O Supabase não conseguiu enviar o e-mail agora (limite do envio gratuito). Aguarde uma hora e tente de novo. (detalhe: " + m + ")";
  if (/signups? (not allowed|are disabled)|disabled/i.test(m)) return "Criar conta está desligado no Supabase. (detalhe: " + m + ")";
  if (/invalid.*email|email.*invalid/i.test(m)) return "Esse e-mail não foi aceito. Confira se está escrito certo. (detalhe: " + m + ")";
  return "Não foi possível concluir. Tente de novo. (detalhe: " + (m || "sem mensagem") + ")";
}
function mergeStores(r, l) {
  const del = new Set([...(r.del || []), ...(l.del || [])]);
  const newer = (a, b) => ((b.upd || 0) >= (a.upd || 0) ? b : a);
  const uniU = (x, y, drop) => { const m = new Map(); [...(x || []), ...(y || [])].forEach(i => { if (drop && del.has(i.id)) return; const o = m.get(i.id); m.set(i.id, o ? newer(o, i) : i); }); return [...m.values()]; };
  const uni2 = (a, b) => { const m = new Map(); [...(a || []), ...(b || [])].forEach(x => { if (!del.has(x.id)) m.set(x.id, x); }); return [...m.values()]; };
  const un = (a, b) => [...new Set([...(a || []), ...(b || [])])];
  const rc = r.cats || {}, lc = l.cats || {};
  return { ...r, tx: uniU(r.tx, l.tx, true), accounts: uniU(r.accounts, l.accounts), recurring: uniU(r.recurring, l.recurring), cards: uniU(r.cards, l.cards, true), bills: uniU(r.bills, l.bills, true), cats: { out: un(rc.out, lc.out), in: un(rc.in, lc.in) }, lastCard: l.lastCard || r.lastCard, caixinhas: uni2(r.caixinhas, l.caixinhas), cxmov: uni2(r.cxmov, l.cxmov), reflex: uni2(r.reflex, l.reflex), roundup: l.roundup || r.roundup, budgets: { ...(r.budgets || {}), ...(l.budgets || {}) }, reserve: l.reserve || r.reserve || 0, lastBackup: Math.max(r.lastBackup || 0, l.lastBackup || 0), ai: (l.ai && l.ai.url) ? l.ai : r.ai, del: [...del].slice(-500), example: false, prefs: { ...(r.prefs || {}), ...(l.prefs || {}), goals: (l.prefs && l.prefs.goals) || (r.prefs && r.prefs.goals) || [], onboarded: !!((r.prefs || {}).onboarded || (l.prefs || {}).onboarded), cancelar: [...new Map([...((r.prefs || {}).cancelar || []), ...((l.prefs || {}).cancelar || [])].map(c => [c.id, c])).values()] } };
}
function cloudSave() { writeCache(true); setSync("Salvando…"); clearTimeout(pushT); pushT = setTimeout(cloudPush, 1200); }
let pushOk = false, retryT = 0;
function cloudOk() { return pushOk; }
async function cloudPush() {
  if (!sb || !user || !store) { setSync("Sem conexão: salvo neste aparelho"); return; }
  if (pushing) { dirty = true; return; }
  pushing = true;
  try {
    do {
      dirty = false; let ok = false;
      if (remoteVer == null) {
        const { error } = await sb.from("dados").insert({ user_id: user.id, conteudo: store, versao: 1 });
        if (!error) { remoteVer = 1; ok = true; } else if (error.code !== "23505") throw error;
      } else {
        const { data, error } = await sb.from("dados").update({ conteudo: store, versao: remoteVer + 1, atualizado_em: new Date().toISOString() }).eq("user_id", user.id).eq("versao", remoteVer).select("versao");
        if (error) throw error;
        if (data && data.length) { remoteVer += 1; ok = true; }
      }
      if (!ok) {
        const { data, error } = await sb.from("dados").select("conteudo,versao").eq("user_id", user.id).maybeSingle();
        if (error) throw error;
        if (data) { store = mergeStores(data.conteudo, store); norm(); remoteVer = data.versao; dirty = true; if (mode === "app") render(); }
      }
    } while (dirty);
    writeCache(false); setSync("Sincronizado"); pushOk = true;
  } catch (e) { pushOk = false; writeCache(true); setSync("Aguardando conexão: salvo neste aparelho, envio automático"); clearTimeout(retryT); retryT = setTimeout(() => { if (CLOUD && store && user) cloudPush(); }, 20000); }
  pushing = false;
}
async function cloudPull() {
  if (!sb || !user || pushing || dirty || !store) return;
  try {
    const { data } = await sb.from("dados").select("conteudo,versao").eq("user_id", user.id).maybeSingle();
    if (data && data.versao > (remoteVer || 0)) { store = data.conteudo; norm(); remoteVer = data.versao; writeCache(false); setSync("Sincronizado"); if (mode === "app") render(); }
  } catch (_) {}
}
addEventListener("online", () => { if (CLOUD && store) { setSync("Reconectado, enviando…"); cloudPush(); } });
addEventListener("offline", () => { if (CLOUD && store) setSync("Sem conexão: tudo fica salvo neste aparelho"); });
function findLegacy() { let k1 = null, k2 = false; try { const o = JSON.parse(localStorage.getItem(KEY1)); if (o && Array.isArray(o.tx) && o.tx.length) k1 = o; } catch (_) {} try { k2 = !!localStorage.getItem(KEY2); } catch (_) {} return { k1, k2, found: !!k1 || k2 }; }
function openApp() { ym = today().slice(0, 7); tab = "resumo"; afterOpen(); mode = hasPin() ? "pin" : assinBlocked() ? "paywall" : "app"; startIdle(); render(); }
async function enterApp() {
  mode = "boot"; render();
  const cache = readCache(user.id);
  let remote = null;
  try { const { data, error } = await sb.from("dados").select("conteudo,versao").eq("user_id", user.id).maybeSingle(); if (error) throw error; remote = data; }
  catch (_) {
    if (cache) { store = cache.store; norm(); remoteVer = null; offlineMode = true; setSync("Sem conexão: salvo neste aparelho"); assinFromCache(user.id); return openApp(); }
    authView = "login"; authMsg = "Não consegui carregar seus dados. Confira a internet e tente de novo."; mode = "auth"; return render();
  }
  if (remote) {
    store = remote.conteudo; remoteVer = remote.versao; norm();
    if (cache && cache.pending) { store = mergeStores(store, cache.store); norm(); cloudSave(); } else setSync("Sincronizado");
    await assinLoad(); return openApp();
  }
  if (findLegacy().found) { mode = "migrate"; return render(); }
  store = emptyStore(); norm(); remoteVer = null; await cloudPush(); await assinLoad(); openApp();
}
async function cloudBoot() {
  mode = "boot"; render();
  recovery = /type=recovery/.test(location.hash);
  try { await loadScript("vendor/supabase.js"); sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }); }
  catch (_) {
    let id = null; try { id = localStorage.getItem(LASTUID); } catch (__) {}
    const c = id && readCache(id);
    if (c) { user = { id, email: c.email }; store = c.store; norm(); offlineMode = true; setSync("Sem conexão: salvo neste aparelho"); assinFromCache(id); return openApp(); }
    authMsg = "Sem conexão. Entre pela primeira vez com a internet ligada."; mode = "auth"; return render();
  }
  sb.auth.onAuthStateChange((ev) => { if (ev === "PASSWORD_RECOVERY") { recovery = true; mode = "auth"; authView = "newpw"; render(); } });
  condLoad();
  const { data } = await sb.auth.getSession();
  if (recovery && data.session) { user = data.session.user; mode = "auth"; authView = "newpw"; return render(); }
  if (data.session) { user = data.session.user; try { history.replaceState(null, "", location.pathname); } catch (_) {} return enterApp(); }
  mode = "auth"; authView = "login"; render();
}
async function pinHash(pin, saltB64) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: unb64(saltB64), iterations: 100000, hash: "SHA-256" }, base, 256));
}
function pinFail() { try { return JSON.parse(localStorage.getItem(PINFAIL)) || { n: 0, until: 0 }; } catch (_) { return { n: 0, until: 0 }; } }

function authView_() {
  const logo = `<div class="logo">${LOGO}</div>`, msg = `<div class="err" id="gerr">${esc(authMsg)}</div>`;
  const em = `<label>E-mail<input id="a-email" type="email" autocomplete="email" autocapitalize="off" spellcheck="false" inputmode="email"></label>`;
  if (authView === "signup") return `<div class="gate">${logo}<div><h1>Criar conta</h1><p>Seus dados ficam guardados na nuvem, ligados ao seu e-mail, e você acessa de qualquer aparelho.</p>${condLine()}</div>
    <form id="authSignup" class="more" novalidate>${em}${pwField("a-pw", "Senha (mínimo 8 caracteres)", "new-password")}${pwField("a-pw2", "Repita a senha", "new-password")}${msg}<button class="save" type="submit" id="gbtn">Criar conta</button></form>
    <div><button class="link" data-auth="login">Já tenho conta</button></div></div>`;
  if (authView === "forgot") return `<div class="gate">${logo}<div><h1>Recuperar senha</h1><p>Digite o e-mail da sua conta. Enviaremos um link para criar uma senha nova.</p></div>
    <form id="authForgot" class="more" novalidate>${em}${msg}<button class="save" type="submit" id="gbtn">Enviar link</button></form>
    <div><button class="link" data-auth="login">Voltar para entrar</button></div></div>`;
  if (authView === "newpw") return `<div class="gate">${logo}<div><h1>Nova senha</h1><p>Crie a nova senha da sua conta.</p></div>
    <form id="authNewPw" class="more" novalidate>${pwField("a-pw", "Nova senha (mínimo 8 caracteres)", "new-password")}${pwField("a-pw2", "Repita a senha", "new-password")}${msg}<button class="save" type="submit" id="gbtn">Salvar senha e entrar</button></form></div>`;
  return `<div class="gate">${logo}<div><h1>Lança Fácil</h1><p>Entre com o seu e-mail e senha.</p></div>
    <form id="authLogin" class="more" novalidate>${em}${pwField("a-pw", "Senha", "current-password")}${msg}<button class="save" type="submit" id="gbtn">Entrar</button></form>
    <div><button class="link" data-auth="forgot">Esqueci a senha</button> <button class="link" data-auth="signup">Criar conta</button></div></div>`;
}
function migrateView() {
  const lg = findLegacy();
  return `<div class="gate"><div class="logo">${LOGO}</div><div><h1>Dados deste aparelho</h1><p>Encontrei lançamentos guardados neste aparelho. Quer enviar para a sua conta?</p></div>
    <form id="migrate" class="more" novalidate>${lg.k2 ? pwField("m-pw", "Senha que você usava antes neste aparelho", "current-password") : ""}<div class="err" id="gerr"></div><button class="save" type="submit" id="gbtn">Enviar para a minha conta</button></form>
    <button class="ghost" id="migSkip">Começar do zero</button>
    <div class="disc">Os dados antigos continuam neste aparelho até você enviar. Depois do envio, eles são apagados daqui, e ficam só na conta.</div></div>`;
}
function pinView() {
  return `<div class="gate"><div class="logo">${LOGO}</div><div><h1>Lança Fácil</h1><p>Digite o seu PIN para abrir.</p></div>
    <form id="pinForm" class="more" novalidate><label>PIN<input id="p-pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8"></label><div class="err" id="gerr"></div><button class="save" type="submit" id="gbtn">Abrir</button></form>
    ${hasBio() ? `<button class="ghost" data-x="bioin">Entrar com a digital</button>` : ""}<div><button class="link" data-act="signout">Esqueci o PIN (sair da conta)</button></div></div>`;
}
function cloudSecurity() {
  return `<section class="card more"><h2>Conta e segurança</h2>
    <div class="muted">Conectado como <b>${esc(user ? user.email || "" : "")}</b>. <span id="sync2">${esc(syncState)}</span></div>
    <form id="chgpwCloud" class="more" novalidate>${pwField("c-pw", "Nova senha da conta", "new-password")}${pwField("c-pw2", "Repita a nova senha", "new-password")}<button class="ghost" type="submit">Trocar senha da conta</button></form>
    <div class="muted"><b>Bloqueio de tela (PIN).</b> ${hasPin() ? "Ativo. O app pede o PIN ao abrir, depois de 5 minutos sem uso e 1 minuto depois de você sair." : "Opcional. Um PIN de 4 a 8 números impede que alguém abra o app no seu celular desbloqueado."}</div>
    <form id="pinSet" class="two" novalidate><label>${hasPin() ? "Novo PIN" : "PIN"}<input id="n-pin" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label><label>Repita<input id="n-pin2" type="password" inputmode="numeric" maxlength="8" autocomplete="off"></label><button class="ghost" type="submit" style="grid-column:1/-1">${hasPin() ? "Trocar PIN" : "Ativar PIN"}</button></form>
    ${hasPin() ? `<button class="ghost" data-act="pinoff">Desativar PIN</button><button class="ghost" data-act="lock">Bloquear agora</button>` : ""}
    <button class="ghost" data-act="signout">Sair da conta</button>
    <div class="err" id="gerr">${esc(flash)}</div>
    <div class="disc"><b>Onde ficam os dados:</b> na nuvem, ligados à sua conta. As regras do banco só deixam você ler e alterar os seus. O app também guarda uma cópia neste aparelho para abrir rápido.<br><b>O que o PIN faz:</b> só esconde a tela neste aparelho. Ele não criptografa os dados.<br><b>Atenção:</b> quem administra o servidor tecnicamente tem acesso aos dados armazenados.</div>
    <button class="ghost" data-act="wipecloud" style="color:var(--out);border-color:var(--out)">${armed === "wipecloud" ? "Toque para confirmar: apagar tudo da nuvem" : "Apagar meus dados da nuvem"}</button></section>`;
}

async function cloudSubmit(id) {
  const val = x => ($(x) ? $(x).value : ""), setE = t => setErr(t);
  if (id === "authLogin") {
    const email = val("a-email").trim(), pw = val("a-pw"); if (!email || !pw) return setE("Informe e-mail e senha."), true;
    busy(true); setE("Entrando…");
    const { data, error } = await sb.auth.signInWithPassword({ email, password: pw });
    if (error) { busy(false); authMsg = ""; setE(authErr(error)); return true; }
    user = data.user; authMsg = ""; enterApp(); return true;
  }
  if (id === "authSignup") {
    const email = val("a-email").trim(), pw = val("a-pw"), pw2 = val("a-pw2");
    if (!/^\S+@\S+\.\S+$/.test(email)) return setE("Digite um e-mail válido."), true;
    if (pw.length < 8) return setE("A senha precisa ter pelo menos 8 caracteres."), true;
    if (pw !== pw2) return setE("As duas senhas não são iguais."), true;
    busy(true); setE("Criando a conta…");
    const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: location.origin + location.pathname } });
    if (error) { busy(false); setE(authErr(error)); return true; }
    if (data.session) { user = data.session.user; enterApp(); } else { authView = "login"; authMsg = "Conta criada. Enviamos um e-mail para confirmar o seu cadastro. Depois de confirmar, volte aqui e entre."; render(); }
    return true;
  }
  if (id === "authForgot") {
    const email = val("a-email").trim(); if (!/^\S+@\S+\.\S+$/.test(email)) return setE("Digite um e-mail válido."), true;
    busy(true); setE("Enviando…");
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
    if (error && !/not found|no user/i.test(error.message || "")) { busy(false); setE(authErr(error)); return true; }
    authView = "login"; authMsg = "Se este e-mail tiver conta, enviamos um link para criar uma senha nova. Confira também o spam."; render(); return true;
  }
  if (id === "authNewPw") {
    const pw = val("a-pw"), pw2 = val("a-pw2");
    if (pw.length < 8) return setE("A senha precisa ter pelo menos 8 caracteres."), true;
    if (pw !== pw2) return setE("As duas senhas não são iguais."), true;
    busy(true); setE("Salvando…");
    const { data, error } = await sb.auth.updateUser({ password: pw });
    if (error) { busy(false); setE(authErr(error)); return true; }
    recovery = false; user = data.user; try { history.replaceState(null, "", location.pathname); } catch (_) {} enterApp(); return true;
  }
  if (id === "migrate") {
    const lg = findLegacy(); let old = null;
    try {
      if (lg.k2) { const raw = JSON.parse(localStorage.getItem(KEY2)); const k = await deriveKey(val("m-pw"), unb64(raw.salt)); old = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(raw.iv) }, k, unb64(raw.ct)))); }
      else old = lg.k1;
    } catch (_) { return setE("Senha incorreta. É a senha que você usava antes neste aparelho."), true; }
    busy(true); store = old; norm(); if (store.example) { /* mantém exemplos só se o usuário nunca lançou */ }
    remoteVer = null; await cloudPush();
    if (remoteVer != null) { try { localStorage.removeItem(KEY1); localStorage.removeItem(KEY2); localStorage.removeItem(FAILK); } catch (_) {} flash = ""; openApp(); }
    else { busy(false); setE("Não consegui enviar agora. Confira a internet e tente de novo."); }
    return true;
  }
  if (id === "legacyMerge") {
    const lg = findLegacy(); let old = null;
    try {
      if (lg.k2) { const raw = JSON.parse(localStorage.getItem(KEY2)); const k = await deriveKey(val("m-pw"), unb64(raw.salt)); old = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(raw.iv) }, k, unb64(raw.ct)))); }
      else old = lg.k1;
    } catch (_) { return setE("Senha incorreta. É a senha que você usava antes neste aparelho."), true; }
    if (old && old.example) old.tx = [], old.accounts = [];
    busy(true); pushOk = false; store = mergeStores(store, old); norm(); await cloudPush();
    if (cloudOk()) { try { localStorage.removeItem(KEY1); localStorage.removeItem(KEY2); localStorage.removeItem(FAILK); } catch (_) {} flash = "Dados antigos juntados à sua conta."; render(); }
    else { busy(false); setE("Não consegui enviar agora. Confira a internet e tente de novo."); }
    return true;
  }
  if (id === "pinForm") {
    const f = pinFail(), now = Date.now(); if (f.until > now) return setE("Aguarde " + Math.ceil((f.until - now) / 1000) + " segundos."), true;
    let rec = null; try { rec = JSON.parse(localStorage.getItem(PINK)); } catch (_) {}
    const ok = rec && (await pinHash(val("p-pin"), rec.salt)) === rec.hash;
    if (ok) { try { localStorage.setItem(PINFAIL, JSON.stringify({ n: 0, until: 0 })); } catch (_) {} mode = assinBlocked() ? "paywall" : "app"; startIdle(); render(); }
    else { const n = f.n + 1; try { localStorage.setItem(PINFAIL, JSON.stringify({ n, until: n >= 3 ? Date.now() + Math.min(60, (n - 2) * 5) * 1000 : 0 })); } catch (_) {} setE("PIN incorreto."); const i = $("p-pin"); if (i) { i.value = ""; i.focus(); } }
    return true;
  }
  if (id === "pinSet") {
    const a = val("n-pin"), b2 = val("n-pin2");
    if (!/^\d{4,8}$/.test(a)) { flash = "O PIN precisa ter de 4 a 8 números."; setE(flash); return true; }
    if (a !== b2) { flash = "Os dois PINs não são iguais."; setE(flash); return true; }
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    try { localStorage.setItem(PINK, JSON.stringify({ salt, hash: await pinHash(a, salt) })); } catch (_) {}
    flash = "PIN ativado."; startIdle(); render(); return true;
  }
  if (id === "chgpwCloud") {
    const pw = val("c-pw"), pw2 = val("c-pw2");
    if (pw.length < 8) { flash = "A senha precisa ter pelo menos 8 caracteres."; setE(flash); return true; }
    if (pw !== pw2) { flash = "As duas senhas não são iguais."; setE(flash); return true; }
    if (!sb) { flash = "Sem conexão com o servidor."; setE(flash); return true; }
    const { error } = await sb.auth.updateUser({ password: pw });
    flash = error ? authErr(error) : "Senha da conta trocada."; render(); return true;
  }
  return false;
}
async function signOutNow() {
  try { if (sb) await sb.auth.signOut(); } catch (_) {}
  try { if (user) localStorage.removeItem(CK(user.id)); localStorage.removeItem(LASTUID); localStorage.removeItem(PINK); localStorage.removeItem(PINFAIL); } catch (_) {}
  user = null; store = null; remoteVer = null; aiChat = []; flash = ""; armed = null; authView = "login"; authMsg = ""; $("modal").innerHTML = ""; mode = "auth"; render();
}
function cloudClick(t) {
  if (t.dataset.auth) { authView = t.dataset.auth; authMsg = ""; render(); return true; }
  if (t.id === "migSkip") { store = emptyStore(); norm(); remoteVer = null; cloudPush().then(() => openApp()); return true; }
  if (t.dataset.act === "signout") { signOutNow(); return true; }
  if (t.dataset.act === "pinoff") { try { localStorage.removeItem(PINK); } catch (_) {} flash = "PIN desativado."; render(); return true; }
  if (t.dataset.act === "wipecloud") {
    if (armed === "wipecloud") { armed = null; (async () => { try { await sb.from("dados").delete().eq("user_id", user.id); } catch (_) {} await signOutNow(); authMsg = "Os dados foram apagados da nuvem. O cadastro (e-mail) continua; para removê-lo, peça ao administrador do app."; render(); })(); }
    else { armed = "wipecloud"; render(); }
    return true;
  }
  return false;
}

/* ---------- simulador de compras e caixinhas ---------- */
let sim = { item: "", total: "", n: "1", rate: "", date: "", chat: "", res: null, msg: "", acc: "" };
let sub = "dicas", cxMsg = "";
const SEASONAL = /ipva|iptu|matr[ií]cula|material escolar|licenciamento|seguro/i;
const addMonths = (iso, k) => { const [y, m, d] = iso.split("-").map(Number), t = new Date(y, m - 1 + k, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(Math.min(d, daysIn(t.getFullYear(), t.getMonth() + 1))).padStart(2, "0")}`; };
const monthsApart = (a, b) => { const [y1, m1] = a.split("-").map(Number), [y2, m2] = b.split("-").map(Number); return (y2 - y1) * 12 + (m2 - m1); };
const cxSaved = id => sum(store.cxmov.filter(m => m.cx === id), m => m.cents);
const cxTotal = () => sum(store.cxmov, m => m.cents);

function applyAportes() {
  let ch = false; const now = today(), cur = now.slice(0, 7);
  for (const c of store.caixinhas) {
    const ap = c.aporte; if (!ap || !ap.on || !ap.cents) continue;
    let m = ap.start || cur, g = 0;
    while (m <= cur && g++ < 120) {
      const [y, mm] = m.split("-").map(Number), date = `${m}-${String(Math.min(ap.day || 5, daysIn(y, mm))).padStart(2, "0")}`, key = c.id + ":" + m;
      if (date <= now && !store.cxmov.some(x => x.auto === key)) { store.cxmov.push({ id: uid(), cx: c.id, date, cents: ap.cents, kind: "aporte", acc: ap.acc || store.accounts[0].id, auto: key }); ch = true; }
      m = shift(m, 1);
    }
  }
  return ch;
}
function roundupFor(t) {
  const ru = store.roundup; if (!ru || !ru.on || !ru.cx || !store.caixinhas.some(c => c.id === ru.cx)) return "";
  const troco = Math.ceil(t.cents / ru.step) * ru.step - t.cents; if (troco <= 0) return "";
  store.cxmov.push({ id: uid(), cx: ru.cx, date: t.date, cents: troco, kind: "troco", acc: t.acc, tx: t.id });
  return ` Troco de ${brl(troco)} guardado em ${store.caixinhas.find(c => c.id === ru.cx).name}.`;
}

/* ----- motor de simulação ----- */
function profile() {
  const cur = today().slice(0, 7);
  let ms = [1, 2, 3].map(i => shift(cur, -i)).map(m => calc(m)).filter(x => x.inc > 0 || x.out > 0);
  if (!ms.length) ms = [calc(cur)].filter(x => x.inc > 0 || x.out > 0);
  const withInc = ms.filter(x => x.inc > 0), nm = Math.max(1, ms.length);
  const byCat = {}; ms.forEach(x => Object.entries(x.byCat).forEach(([k, v]) => { byCat[k] = (byCat[k] || 0) + v / nm; }));
  return { months: ms.length, income: withInc.length ? Math.round(sum(withInc, x => x.inc) / withInc.length) : 0, fixed: Math.round(sum(ms, x => x.fixed) / nm), variable: Math.round(sum(ms, x => x.out - x.fixed) / nm), byCat };
}
const installment = (total, n, r) => { r = (r || 0) / 100; return Math.round(r > 0 ? total * r / (1 - Math.pow(1 + r, -n)) : total / n); };
const aporteMensal = () => sum(store.caixinhas.filter(c => c.aporte && c.aporte.on), c => c.aporte.cents || 0);
function projectBuy({ total, n, rate, date }) {
  const pr = profile(); if (pr.income <= 0) return { nodata: true };
  const p = installment(total, n, rate), A = aporteMensal(), start = date.slice(0, 7);
  const startBal = sum(accBalances(start).filter(r => r.a.type !== "Cartão de crédito"), r => r.bal);
  let bal = startBal, balNo = startBal, minBal = Infinity, minBalMonth = start, minSobra = Infinity; const rows = [], seasonal = [];
  for (let i = 0; i < 12; i++) {
    const m = shift(start, i), planned = sum(store.tx.filter(t => t.planned && !t.recId && t.type === "out" && txMonth(t) === m), t => t.cents);
    const old = store.tx.filter(t => !t.planned && t.type === "out" && t.date.startsWith(shift(m, -12)) && SEASONAL.test((t.desc || "") + " " + t.cat));
    const seas = sum(old, t => t.cents); old.forEach(t => seasonal.push({ m, desc: t.desc || t.cat, cents: t.cents }));
    const out = pr.fixed + pr.variable + planned + seas, margem = pr.income - out, parc = i < n ? p : 0;
    const apNo = A ? Math.min(A, Math.max(0, margem)) : 0, apReal = A ? Math.min(A, Math.max(0, margem - parc)) : 0;
    bal += margem - parc - apReal; balNo += margem - apNo;
    const sobraAfter = margem - parc - apReal;
    rows.push({ m, margem, parc, apReal, apNo, sobraAfter, bal, balNo, red: A ? 1 - apReal / A : 0 });
    if (i < 6) { if (bal < minBal) { minBal = bal; minBalMonth = m; } minSobra = Math.min(minSobra, sobraAfter); }
  }
  const margem0 = rows[0].margem, impact = margem0 > 0 ? p / margem0 : Infinity;
  const existingPar = (pr.byCat["Dívidas e parcelas"] || 0), commit = (existingPar + p) / pr.income;
  const worstRed = Math.max(...rows.slice(0, Math.min(n, 12)).map(r => r.red));
  const reasons = []; let level = "g";
  if (minBal < 0) { level = "r"; reasons.push(`O saldo projetado fica negativo em ${monthLabel(minBalMonth)} (${brl(minBal)}), o que pode levar a cheque especial ou rotativo do cartão.`); }
  else {
    if (A && worstRed > .5) { level = "y"; reasons.push(`Os aportes programados nas caixinhas cairiam ${pct(worstRed)} no pior mês.`); }
    else if (A && worstRed > 0) { level = "y"; reasons.push("Os aportes programados nas caixinhas seriam reduzidos."); }
    if (minSobra < 10000) { level = "y"; reasons.push(`A sobra mensal cairia para ${brl(Math.max(minSobra, 0))} no pior dos próximos 6 meses, abaixo do piso de segurança de R$ 100,00.`); }
    if (impact >= .15) { level = "y"; reasons.push(`A parcela consome ${impact === Infinity ? "toda" : pct(impact)} da margem livre mensal (limite de conforto: 15%).`); }
    if (commit > .30) { level = "y"; reasons.push(`Parcelas e dívidas somariam ${pct(commit)} da renda (referência de atenção: 30%).`); }
  }
  if (level === "g") reasons.push(`A parcela usa ${pct(impact)} da margem livre mensal, sem afetar as suas metas.`);
  return { p, n, rate, total, pr, A, rows, level, reasons, impact, commit, minBal, minBalMonth, minSobra, seasonal, startBal, margem0 };
}
const RANK = { g: 0, y: 1, r: 2 };
function alternatives(base, input) {
  const out = [];
  const opts = [3, 6, 10, 12, 18, 24].filter(k => k > input.n);
  for (const k of opts) { const r = projectBuy({ ...input, n: k }); if (!r.nodata && RANK[r.level] < RANK[base.level]) { out.push({ kind: "parcelas", text: `Alongar para ${k}x: parcela de ${brl(r.p)} (${pct(r.impact === Infinity ? 1 : r.impact)} da margem livre). Resultado: ${r.level === "g" ? "compra tranquila" : "atenção, mas viável"}.${input.rate > 0 ? " Com juros, o total pago aumenta." : ""}` }); break; } }
  const sob = base.rows.slice(0, 3).map(r => r.margem - r.apNo).filter(v => v > 0);
  if (sob.length) { const avg = Math.round(sum(sob, v => v) / sob.length), ent = Math.round(input.total * .3), meses = Math.max(1, Math.ceil(ent / avg)), rest = input.total - ent, k = Math.max(input.n, 3);
    out.push({ kind: "adiar", text: `Adiar a compra por cerca de ${meses} ${meses > 1 ? "meses" : "mês"} para juntar 30% de entrada (${brl(ent)}) com a sobra média de ${brl(avg)} (hipótese: a sobra se repete). Financiando o resto, ${brl(rest)} em ${k}x ficaria ${brl(installment(rest, k, input.rate))} por mês.` }); }
  const need = Math.max(base.p / .15 - base.margem0, 10000 - (base.margem0 - base.p - (base.rows[0].apReal)));
  if (need > 0 && base.level !== "g") {
    const cats = ["Lazer", "Compras", "Assinaturas", "Outros"].map(k => [k, base.pr.byCat[k] || 0]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    if (cats.length) { const [k, v] = cats[0], cut = Math.min(Math.round(need), Math.round(v * .5));
      out.push({ kind: "cortar", text: `Compensar cortando ${brl(cut)} por mês em ${k} (média atual ${brl(Math.round(v))}). ${cut < need ? `Mesmo assim, ainda faltariam ${brl(Math.round(need - cut))} por mês.` : "Isso deixa a compra mais confortável."} Estimativa.` }); }
  }
  return out;
}
function runSim() {
  const total = parseMoney(sim.total), n = Math.max(1, Math.min(48, Number(sim.n) || 1)), rate = Number(String(sim.rate).replace(",", ".")) || 0, date = /^\d{4}-\d{2}-\d{2}$/.test(sim.date) ? sim.date : today();
  if (!total) { sim.msg = "Informe o valor total. Ex.: 3000"; sim.res = null; return; }
  const input = { total, n, rate, date }, r = projectBuy(input);
  if (r.nodata) { sim.msg = "Preciso de pelo menos um mês com receitas lançadas para estimar a sua renda."; sim.res = null; return; }
  sim.msg = ""; sim.res = { ...r, input, alts: alternatives(r, input), item: sim.item.trim() || "Compra" };
}
function parseChat(t) {
  const out = { item: "", total: "", n: "1" };
  const mv = t.match(/R\$\s*([\d.,]+)/i) || t.match(/(\d[\d.,]*)\s*(?:reais|mil)?/i);
  if (mv) { let v = mv[1].replace(/[.,]$/, ""); v = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(v) ? v.replace(/\./g, "") : v; out.total = v; if (/\d\s*mil/i.test(t) && !/R\$/.test(t)) out.total = String(parseMoney(v) / 100 * 1000).replace(".", ","); }
  const mn = t.match(/(\d+)\s*x\b/i) || t.match(/em\s+(\d+)\s*(?:vezes|parcelas|x)/i); if (mn) out.n = mn[1]; if (/à vista|a vista/i.test(t)) out.n = "1";
  const mi = t.match(/(?:comprar|compro|comprando)\s+(?:um|uma|o|a)?\s*(.+?)\s+(?:de|por|a|no valor)\s*(?:R\$|\d)/i); if (mi) out.item = mi[1].trim().replace(/^./, c => c.toUpperCase());
  return out;
}

const VERD = { g: ["Compra tranquila", "var(--in)", "var(--in-soft)"], y: ["Atenção: requer ajuste", "var(--warn)", "var(--warn-soft)"], r: ["Risco financeiro", "var(--out)", "var(--out-soft)"] };
function viewSimular() {
  const r = sim.res, pend = store.reflex || [];
  const form = `<section class="card more"><h2>Posso comprar?</h2>
    <form id="simChat" class="inline" novalidate><label style="margin:0">Pergunte em uma frase<input id="s-chat" placeholder="Consigo comprar um celular de R$ 3.000 em 10x?" autocomplete="off" value="${esc(sim.chat)}"></label><button class="ghost" type="submit" style="align-self:end;height:46px">Perguntar</button></form>
    <div class="muted">Ou preencha abaixo:</div>
    <form id="simForm" class="more" novalidate>
      <label>O que você quer comprar<input id="s-item" placeholder="Ex.: Celular" autocomplete="off" value="${esc(sim.item)}"></label>
      <div class="two"><label>Valor total (R$)<input id="s-total" inputmode="decimal" placeholder="3000" autocomplete="off" value="${esc(sim.total)}"></label>
      <label>Parcelas<select id="s-n">${[1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 18, 24, 36].map(k => `<option value="${k}"${String(k) === String(sim.n) ? " selected" : ""}>${k === 1 ? "À vista" : k + "x"}</option>`).join("")}</select></label></div>
      <div class="two"><label>Juros ao mês (%) <span class="muted" style="text-transform:none;letter-spacing:0">opcional</span><input id="s-rate" inputmode="decimal" placeholder="0" autocomplete="off" value="${esc(sim.rate)}"></label>
      <label>Data prevista<input type="date" id="s-date" value="${esc(sim.date || today())}"></label></div>
      <div class="err">${esc(sim.msg)}</div><button class="save" type="submit">Simular</button></form>
    <div class="muted">A simulação usa a média dos seus últimos meses, as contas previstas, as parcelas e as caixinhas. A primeira parcela cai no mês da data prevista. É uma estimativa, não uma garantia.</div></section>`;
  let res = "";
  if (r) {
    const v = VERD[r.level];
    const bars = (() => { const mx = Math.max(1, ...r.rows.map(x => Math.abs(x.margem)), ...r.rows.map(x => Math.abs(x.margem - x.parc))); const base = 50, hh = 40;
      return `<svg viewBox="0 0 320 112" role="img" aria-label="Sobra mensal antes e depois da compra">${r.rows.map((x, i) => { const a = (x.margem - x.apNo) / mx * hh, b = x.sobraAfter / mx * hh, X = 8 + i * 26;
        return `<rect x="${X}" y="${a >= 0 ? base - a : base}" width="9" height="${Math.abs(a)}" rx="2" fill="var(--line)"/><rect x="${X + 10}" y="${b >= 0 ? base - b : base}" width="9" height="${Math.abs(b)}" rx="2" fill="${x.sobraAfter < 0 ? "var(--out)" : v[1]}"/><text x="${X + 9.5}" y="108" text-anchor="middle">${monthLabel(x.m).slice(0, 3).toLowerCase()}</text>`; }).join("")}<line x1="4" x2="316" y1="${base}" y2="${base}" stroke="var(--muted)" stroke-width=".6"/></svg>`; })();
    const apMin = r.A ? Math.min(...r.rows.slice(0, Math.min(r.n, 12)).map(x => x.apReal)) : 0;
    const seas = r.seasonal.length ? r.seasonal.map(s => `<li>${monthLabel(s.m)}: ${esc(s.desc)}, cerca de ${brl(s.cents)} (valor do ano passado)</li>`).join("") : "";
    res = `<section class="card verdict" style="border-color:${v[1]}"><div class="vtag" style="background:${v[2]};color:${v[1]}">${v[0]}</div>
        <h2 style="text-transform:none;letter-spacing:0;font-size:18px;color:var(--ink)">${esc(r.item)}: ${r.n === 1 ? "à vista" : r.n + "x de " + brl(r.p)}${r.rate > 0 ? ` (total ${brl(r.p * r.n)})` : ""}</h2>
        <ul class="why">${r.reasons.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>
      <section class="card"><h2>1. Comprometimento da renda</h2><div class="muted">Renda mensal estimada: ${brl(r.pr.income)}. Gastos médios: ${brl(r.pr.fixed + r.pr.variable)} (${brl(r.pr.fixed)} fixos e ${brl(r.pr.variable)} variáveis). Margem livre antes da compra: ${brl(r.margem0)}.</div>
        <div class="cat"><div class="row"><span>Parcela sobre a renda</span><b class="num">${pct(r.p / r.pr.income)}</b></div><div class="bar"><i style="width:${Math.min(100, r.p / r.pr.income * 100)}%;background:${v[1]}"></i></div></div>
        <div class="cat"><div class="row"><span>Parcela sobre a margem livre</span><b class="num">${r.impact === Infinity ? "sem margem" : pct(r.impact)}</b></div><div class="bar"><i style="width:${Math.min(100, (r.impact === Infinity ? 1 : r.impact) * 100)}%;background:${v[1]}"></i></div></div>
        <div class="muted">Com parcelas e dívidas já lançadas: ${pct(r.commit)} da renda. Atenção acima de 30%.</div></section>
      <section class="card chart"><h2>2. Projeção dos próximos 12 meses</h2>${bars}
        <div class="key"><span><i style="background:var(--line)"></i>Sobra sem a compra</span><span><i style="background:${v[1]}"></i>Sobra com a compra</span></div>
        <div class="muted">Menor saldo acumulado nos 6 primeiros meses: ${brl(r.minBal)}${r.startBal ? ` (saldo inicial nas contas: ${brl(r.startBal)})` : ""}. Menor sobra mensal: ${brl(r.minSobra)}. Estimativa a partir da média dos seus últimos meses.</div></section>
      <section class="card"><h2>3. Impacto nas metas</h2>${r.A ? `<div class="muted">Aporte programado nas caixinhas: ${brl(r.A)} por mês. Com a compra, no pior mês, o aporte seria de ${brl(apMin)}.</div>` : `<div class="muted">Você não tem aportes programados em caixinhas. Crie uma na aba Metas para o simulador proteger a sua meta.</div>`}</section>
      <section class="card"><h2>4. Sazonalidade</h2>${seas ? `<ul class="why">${seas}</ul><div class="muted">Despesas parecidas encontradas no ano passado, como IPVA, IPTU e matrícula. Já entram na conta.</div>` : `<div class="muted">Não achei no seu histórico despesas sazonais (IPVA, IPTU, matrícula) para os próximos 12 meses. Se existirem, lance como previsão na aba Lançar.</div>`}</section>
      ${r.alts.length ? `<section class="card"><h2>Alternativas</h2>${r.alts.map(a => `<div class="alert" style="background:var(--surface-solid);border:1px solid var(--line);color:var(--ink)">${esc(a.text)}</div>`).join("")}</section>` : ""}
      <section class="card more"><h2>E agora?</h2>
        <label>Conta<select id="s-acc">${accOptions(sim.acc || store.lastAcc || store.accounts[0].id)}</select></label>
        <button class="save" data-sim="buy" style="height:46px">Registrar compra</button>
        <button class="ghost" data-sim="goal">Criar meta de economia</button>
        <button class="ghost" data-sim="reflex">Lembrete de reflexão (30 dias)</button>
        <div class="muted">Registrar compra agenda as parcelas como previsão nas próximas datas. O lembrete guarda a ideia e o app avisa dentro dele, quando você abrir, que os 30 dias passaram.</div></section>`;
  }
  const refl = pend.length ? `<section class="card"><h2>Em reflexão</h2>${pend.map(x => { const d = Math.ceil((new Date(x.until) - new Date(today())) / 864e5); return `<div class="rec"><div><div class="d" style="font-weight:500">${esc(x.item)}</div><div class="m muted">${x.n === 1 ? "À vista" : x.n + "x"} · ${brl(x.cents)} · ${d > 0 ? "decidir em " + d + " dias (" + fmtDate(x.until) + ")" : "pronto para decidir"}</div></div><div class="acts"><button class="ghost" data-rf="sim:${x.id}" style="padding:4px 10px;font-size:13px">Simular</button><button class="del" data-rf="del:${x.id}" style="grid-column:auto">Descartar</button></div></div>`; }).join("")}</section>` : "";
  return form + res + refl;
}

function cxCard(c) {
  const saved = cxSaved(c.id), pctv = c.target ? saved / c.target : 0, done = c.target && saved >= c.target;
  const ap = c.aporte && c.aporte.cents ? `${c.aporte.on ? "Aporte automático" : "Aporte sugerido (desligado)"}: ${brl(c.aporte.cents)} todo dia ${c.aporte.day || 5}` : "Sem aporte automático";
  return `<div class="cx"><div class="row" style="display:flex;justify-content:space-between;gap:8px"><b style="font-family:var(--font-display)">${esc(c.name)}${done ? ` <span class="chip ok">Meta atingida</span>` : ""}</b><b class="num">${brl(saved)}</b></div>
    ${c.target ? `<div class="bar"><i style="width:${Math.min(100, Math.max(2, pctv * 100))}%"></i></div><div class="muted">${pct(Math.min(1, pctv))} de ${brl(c.target)}${done ? "" : ` · faltam ${brl(c.target - saved)}`}</div>` : `<div class="muted">Sem valor de meta definido.</div>`}
    <div class="muted">${ap}</div>
    <div class="acts" style="justify-content:flex-start;flex-wrap:wrap"><button class="ghost" data-cx="in:${c.id}" style="padding:6px 12px">Guardar</button><button class="ghost" data-cx="out:${c.id}" style="padding:6px 12px"${saved <= 0 ? " disabled" : ""}>Retirar</button>${c.aporte && c.aporte.cents ? `<button class="ghost" data-cx="auto:${c.id}" style="padding:6px 12px">${c.aporte.on ? "Desligar aporte" : "Ligar aporte"}</button>` : ""}<button class="del ${armed === "cx" + c.id ? "sure" : ""}" data-cx="del:${c.id}" style="grid-column:auto">${armed === "cx" + c.id ? "Toque para confirmar" : "Apagar"}</button></div></div>`;
}
function viewMetas() {
  const ru = store.roundup, total = cxTotal(), trocoTot = sum(store.cxmov.filter(m => m.kind === "troco"), m => m.cents);
  return `${flash ? `<div class="info">${esc(flash)}</div>` : ""}
    <section class="card"><h2>Guardado nas caixinhas</h2><div class="big num" style="font-size:28px;font-weight:700">${brl(total)}</div><div class="muted">Esse valor sai do saldo das contas e fica reservado. Você pode retirar quando quiser.</div></section>
    <section class="card"><h2>Minhas caixinhas</h2>
      ${store.caixinhas.map(cxCard).join("") || `<div class="empty">Nenhuma caixinha ainda. Crie uma para reserva de emergência, viagem ou uma compra planejada.</div>`}</section>
    <section class="card more"><h2>Nova caixinha</h2>
      <form id="cxForm" class="more" novalidate><label>Nome<input id="cx-name" maxlength="30" placeholder="Ex.: Reserva de emergência, Viagem" autocomplete="off"></label>
        <div class="two"><label>Meta (R$) <span class="muted" style="text-transform:none;letter-spacing:0">opcional</span><input id="cx-target" inputmode="decimal" placeholder="5000" autocomplete="off"></label><label>Aporte por mês (R$)<input id="cx-ap" inputmode="decimal" placeholder="200" autocomplete="off"></label></div>
        <label>Dia do aporte<select id="cx-day">${[1, 5, 10, 15, 20, 25, 28].map(d => `<option${d === 5 ? " selected" : ""}>${d}</option>`).join("")}</select></label>
        <div class="err" id="cxerr"></div><button class="save" type="submit">Criar caixinha</button></form>
      <button class="ghost" id="cxReserve">Criar Reserva de emergência com a meta de 6 meses</button><div class="muted">${esc(cxMsg)}</div></section>
    <section class="card more"><h2>Arredondar o troco</h2>
      <div class="muted">A cada despesa que você lança, o app arredonda para cima e guarda a diferença na caixinha escolhida. Ex.: compra de R$ 12,40 arredondada para R$ 13,00 guarda R$ 0,60.</div>
      <button class="toggle" data-ru="toggle" aria-pressed="${!!(ru && ru.on)}">${ru && ru.on ? "Arredondamento ligado" : "Arredondamento desligado"}</button>
      <div class="two"><label>Arredondar para<select data-ru="step">${[[100, "R$ 1"], [500, "R$ 5"], [1000, "R$ 10"]].map(([v, l]) => `<option value="${v}"${(ru && ru.step) === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      <label>Guardar em<select data-ru="cx"><option value="">Escolha</option>${store.caixinhas.map(c => `<option value="${c.id}"${(ru && ru.cx) === c.id ? " selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
      <div class="muted">Guardado até agora por arredondamento: ${brl(trocoTot)}. Vale para despesas lançadas à mão a partir de agora.</div></section>`;
}
function openCxModal(kind, id) {
  const c = store.caixinhas.find(x => x.id === id); if (!c) return; const saved = cxSaved(id);
  $("modal").innerHTML = `<div class="scrim" id="scrim"><form class="sheet" id="cxMov" novalidate><h2>${kind === "in" ? "Guardar em" : "Retirar de"} ${esc(c.name)}</h2>
    <div class="muted">Guardado agora: ${brl(saved)}</div>
    <label>Valor (R$)<input class="amount" id="mv-val" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
    <label>${kind === "in" ? "Sai da conta" : "Volta para a conta"}<select id="mv-acc">${accOptions(store.lastAcc || store.accounts[0].id)}</select></label>
    <div class="err" id="err"></div><button class="save" type="submit">Confirmar</button><button class="ghost" type="button" id="cancel">Cancelar</button></form></div>`;
  cxMovCtx = { kind, id };
  $("cancel").onclick = () => { $("modal").innerHTML = ""; };
  $("scrim").addEventListener("click", e => { if (e.target.id === "scrim") $("cancel").click(); });
  setTimeout(() => $("mv-val").focus(), 50);
}
let cxMovCtx = null;
function reflexAlerts() {
  const due = (store.reflex || []).filter(x => x.until <= today()); if (!due.length) return "";
  return `<section class="card"><h2>Fim do período de reflexão</h2>${due.map(x => `<div class="alert"><b>${esc(x.item)}</b> (${brl(x.cents)}): passaram 30 dias. Ainda quer?<div class="acts" style="justify-content:flex-start;margin-top:8px;flex-wrap:wrap"><button class="ghost" data-rf="sim:${x.id}" style="padding:5px 10px;font-size:13px">Simular de novo</button><button class="ghost" data-rf="goal:${x.id}" style="padding:5px 10px;font-size:13px">Virar meta</button><button class="ghost" data-rf="del:${x.id}" style="padding:5px 10px;font-size:13px">Descartar</button></div></div>`).join("")}</section>`;
}
function simClick(t) {
  if (t.dataset.sim) {
    const r = sim.res; if (!r) return true; const acc = $("s-acc") ? $("s-acc").value : store.accounts[0].id; sim.acc = acc;
    if (t.dataset.sim === "buy") {
      const grp = uid(), cat = classify(r.item) || "Compras"; if (store.example) clearExample();
      for (let i = 0; i < r.n; i++) store.tx.push({ id: uid(), date: addMonths(r.input.date, i), type: "out", cat, desc: r.n === 1 ? r.item : `${r.item} (${i + 1}/${r.n})`, cents: r.p, fixed: true, acc, planned: true, grp });
      store.lastAcc = acc; save(); flash = `Compra registrada: ${r.n === 1 ? "1 lançamento previsto" : r.n + " parcelas previstas"}. Dê baixa na aba Lançar quando pagar.`; sim.res = null; tab = "lanc"; ym = r.input.date.slice(0, 7); render();
    } else if (t.dataset.sim === "goal") {
      createGoalFrom(r.item, r.total, r); tab = "metas"; render();
    } else if (t.dataset.sim === "reflex") {
      (store.reflex = store.reflex || []).push({ id: uid(), item: r.item, cents: r.total, n: r.n, rate: r.rate, created: today(), until: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) });
      save(); sim.res = null; sim.msg = ""; flash = ""; render();
    }
    return true;
  }
  if (t.dataset.rf) {
    const [k, id] = t.dataset.rf.split(":"), x = (store.reflex || []).find(y => y.id === id); if (!x) return true;
    if (k === "del") { store.reflex = store.reflex.filter(y => y.id !== id); (store.del = store.del || []).push(id); save(); }
    else if (k === "sim") { sim = { ...sim, item: x.item, total: (x.cents / 100).toFixed(2).replace(".", ","), n: String(x.n), rate: x.rate ? String(x.rate) : "", date: today(), res: null, msg: "" }; tab = "simular"; runSim(); }
    else if (k === "goal") { createGoalFrom(x.item, x.cents, null); store.reflex = store.reflex.filter(y => y.id !== id); (store.del = store.del || []).push(id); tab = "metas"; save(); }
    render(); return true;
  }
  if (t.dataset.cx) {
    const [k, id] = t.dataset.cx.split(":");
    if (k === "in" || k === "out") openCxModal(k, id);
    else if (k === "auto") { const c = store.caixinhas.find(x => x.id === id); c.aporte.on = !c.aporte.on; if (c.aporte.on) c.aporte.start = today().slice(0, 7); applyAportes(); save(); render(); }
    else if (k === "del") {
      if (armed === "cx" + id) { const ids = store.cxmov.filter(m => m.cx === id).map(m => m.id); (store.del = store.del || []).push(id, ...ids); store.cxmov = store.cxmov.filter(m => m.cx !== id); store.caixinhas = store.caixinhas.filter(c => c.id !== id); if (store.roundup && store.roundup.cx === id) store.roundup.cx = ""; armed = null; save(); }
      else armed = "cx" + id; render();
    }
    return true;
  }
  if (t.dataset.ru === "toggle") { store.roundup = store.roundup || { on: false, step: 100, cx: "" }; if (!store.roundup.on && !store.roundup.cx) { cxMsg = ""; flash = "Escolha antes em qual caixinha guardar o troco."; } else flash = ""; store.roundup.on = !store.roundup.on && !!store.roundup.cx; save(); render(); return true; }
  if (t.id === "cxReserve") {
    const c = profile(); const ess = sum(ESSENTIAL, k => c.byCat[k] || 0);
    if (!ess) { cxMsg = "Lance as despesas essenciais de algum mês para calcular. Você também pode criar a caixinha com o valor que quiser."; render(); return true; }
    store.caixinhas.push({ id: uid(), name: "Reserva de emergência", target: Math.round(ess * 6), aporte: { cents: 0, day: 5, on: false }, created: today() }); save(); cxMsg = `Criada com meta de ${brl(Math.round(ess * 6))} (6 meses de gastos essenciais, uma referência, não uma regra).`; render(); return true;
  }
  return false;
}
function createGoalFrom(item, total, r) {
  const sob = r ? r.rows.slice(0, 3).map(x => x.margem - x.apNo).filter(v => v > 0) : [];
  const avg = sob.length ? sum(sob, v => v) / sob.length : 0, months = avg > 0 ? Math.max(3, Math.min(36, Math.ceil(total / (avg * .5)))) : 12;
  store.caixinhas.push({ id: uid(), name: item, target: total, aporte: { cents: Math.ceil(total / months / 100) * 100, day: 5, on: false }, created: today() });
  save(); flash = `Meta criada: ${item}, ${brl(total)}. Sugestão de aporte: ${brl(Math.ceil(total / months / 100) * 100)} por mês, em cerca de ${months} meses. Ligue o aporte automático se quiser.`;
}
async function simSubmit(id) {
  if (id === "simChat") { const t = $("s-chat").value; sim.chat = t; const p = parseChat(t); if (!p.total) { sim.msg = "Não achei o valor na frase. Escreva, por exemplo: celular de R$ 3.000 em 10x."; sim.res = null; render(); return true; } sim = { ...sim, item: p.item || sim.item, total: p.total, n: p.n, rate: "", date: today(), msg: "" }; runSim(); render(); return true; }
  if (id === "simForm") { sim.item = $("s-item").value; sim.total = $("s-total").value; sim.n = $("s-n").value; sim.rate = $("s-rate").value; sim.date = $("s-date").value; runSim(); render(); return true; }
  if (id === "cxForm") {
    const name = $("cx-name").value.trim(); if (!name) { $("cxerr").textContent = "Dê um nome para a caixinha."; return true; }
    const target = parseMoney($("cx-target").value), ap = parseMoney($("cx-ap").value);
    store.caixinhas.push({ id: uid(), name, target, aporte: { cents: ap, day: Number($("cx-day").value), on: ap > 0, start: today().slice(0, 7), acc: store.lastAcc }, created: today() });
    applyAportes(); save(); cxMsg = ""; render(); return true;
  }
  if (id === "cxMov") {
    const v = parseMoney($("mv-val").value); if (!v) { $("err").textContent = "Informe o valor."; return true; }
    const { kind, id: cid } = cxMovCtx; if (kind === "out" && v > cxSaved(cid)) { $("err").textContent = "Você não tem tudo isso guardado nessa caixinha."; return true; }
    store.cxmov.push({ id: uid(), cx: cid, date: today(), cents: kind === "in" ? v : -v, kind: kind === "in" ? "aporte" : "retirada", acc: $("mv-acc").value }); store.lastAcc = $("mv-acc").value; save(); $("modal").innerHTML = ""; render(); return true;
  }
  return false;
}
document.addEventListener("change", e => { const t = e.target; if (t.dataset && t.dataset.ru && t.dataset.ru !== "toggle") { store.roundup = store.roundup || { on: false, step: 100, cx: "" }; store.roundup[t.dataset.ru] = t.dataset.ru === "step" ? Number(t.value) : t.value; if (!store.roundup.cx) store.roundup.on = false; save(); render(); } });

/* ---------- dados de exemplo ---------- */


function shift(s, n) { const [y, m] = s.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }
function monthLabel(s) { const [y, m] = s.split("-").map(Number); const t = new Date(y, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t.charAt(0).toUpperCase() + t.slice(1); }
function seedStore() {
  const m = today().slice(0, 7), p = shift(m, -1);
  const t = (mm, d, type, cat, desc, v, fixed, acc) => ({ id: uid(), date: `${mm}-${d}`, type, cat, desc, cents: v, fixed, ex: true, acc: acc || "main" });
  return { example: true, reserve: 0, budgets: {}, recurring: [], lastBackup: 0, accounts: [{ id: "main", name: "Conta principal", type: ACC_TYPES[0], opening: 100000, ex: true }, { id: "wallet", name: "Carteira", type: ACC_TYPES[2], opening: 15000, ex: true }], tx: [
    { ...t(shift(m, 0), "28", "out", "Moradia", "Internet", 9990, true), planned: true },
    { ...t(shift(m, 1), "05", "in", "Salário", "Salário", 450000), planned: true },
    t(m, "05", "in", "Salário", "Salário", 450000),
    t(m, "10", "out", "Moradia", "Aluguel", 120000, true),
    t(m, "12", "out", "Alimentação", "Supermercado", 68000, false),
    t(m, "14", "out", "Transporte", "Combustível", 24000, false),
    t(m, "15", "out", "Assinaturas", "Streaming", 3990, true),
    t(m, "16", "out", "Assinaturas", "Música", 2190, true),
    t(m, "18", "out", "Lazer", "Restaurante", 9500, false, "wallet"),
    t(p, "05", "in", "Salário", "Salário", 450000),
    t(p, "10", "out", "Moradia", "Aluguel", 120000, true),
    t(p, "12", "out", "Alimentação", "Supermercado", 59000, false),
    t(p, "14", "out", "Transporte", "Combustível", 21000, false),
    t(p, "15", "out", "Assinaturas", "Streaming", 3990, true),
    t(p, "20", "out", "Lazer", "Cinema", 6000, false)
  ] };
}

/* ---------- cálculos ---------- */
/* compra no cartão conta no mês da fatura (inv); o resto conta no mês da data */
const txMonth = t => (t.card && t.inv) ? t.inv : t.date.slice(0, 7);
function calc(month) {
  const all = store.tx.filter(t => txMonth(t) === month);
  const tx = all.filter(t => !t.planned), planned = all.filter(t => t.planned);
  let inc = 0, out = 0, fixed = 0; const byCat = {};
  for (const t of tx) {
    if (t.type === "in") inc += t.cents;
    else { out += t.cents; if (t.fixed) fixed += t.cents; byCat[t.cat] = (byCat[t.cat] || 0) + t.cents; }
  }
  const adv = advPays(month);
  for (const a of adv) {
    if (a.kind === "pay") { out += a.cents; byCat["Fatura de cartão (pago antes)"] = (byCat["Fatura de cartão (pago antes)"] || 0) + a.cents; }
    else { out = Math.max(0, out - a.cents); for (const t of a.tx) if (byCat[t.cat]) byCat[t.cat] = Math.max(0, byCat[t.cat] - Math.round(t.cents * a.f)); }
  }
  const pOut = sum(planned.filter(t => t.type === "out"), t => t.cents), pIn = sum(planned.filter(t => t.type === "in"), t => t.cents);
  return { tx, planned, inc, out, fixed, bal: inc - out, byCat, pOut, pIn, adv };
}
/* pagamento de fatura feito ANTES do mês da fatura: o dinheiro sai no mês em que foi pago e a fatura do mês seguinte fica menor */
function advPays(month) {
  const res = [];
  for (const i of invoices()) {
    let left = i.total;
    for (const q of i.pays) {
      const pm = (q.date || "").slice(0, 7); if (!pm || pm >= i.inv || left <= 0) continue;
      const c = Math.min(q.cents || 0, left); left -= c; if (c <= 0) continue;
      if (pm === month) res.push({ kind: "pay", cents: c, card: i.card.name, inv: i.inv });
      if (i.inv === month) res.push({ kind: "red", cents: c, card: i.card.name, inv: i.inv, f: c / i.total, tx: i.tx.filter(t => t.type === "out" && !t.planned) });
    }
  }
  return res;
}
/* previsão de um mês: o que já foi lançado, o que está programado e o que ainda vai se repetir */
function monthFc(m) {
  const c = calc(m), td = today(), cur = td.slice(0, 7); let rIn = 0, rOut = 0;
  if (m >= cur) for (const r of store.recurring) {
    if (r.plan || r.start > m || (r.skip || []).includes(m)) continue;
    const [y, mm] = m.split("-").map(Number), date = `${m}-${pad2(Math.min(r.day, daysIn(y, mm)))}`;
    if (m === cur && date <= td) continue;
    if (store.tx.some(t => t.recId === r.id && t.date.startsWith(m))) continue;
    if (r.type === "in") rIn += r.cents; else rOut += r.cents;
  }
  const pIn = c.pIn + rIn, pOut = c.pOut + rOut, inc = c.inc + pIn, out = c.out + pOut;
  return { m, inc, out, bal: inc - out, doneIn: c.inc, doneOut: c.out, pIn, pOut, rep: rIn + rOut };
}
/* contas */
const ACC_TYPES = ["Conta corrente", "Poupança", "Carteira (dinheiro)", "Outra"];
const accOf = t => store.accounts.some(a => a.id === t.acc) ? t.acc : store.accounts[0].id;
const accName = id => (store.accounts.find(a => a.id === id) || store.accounts[0]).name;
function accBalances(month) {
  return store.accounts.map(a => {
    const mine = store.tx.filter(t => !t.planned && accOf(t) === a.id && !t.card);
    const ins = x => sum(x.filter(t => t.type === "in"), t => t.cents), outs = x => sum(x.filter(t => t.type === "out"), t => t.cents);
    const m = mine.filter(t => t.date.startsWith(month));
    const cxm = sum((store.cxmov || []).filter(x => x.acc === a.id), x => x.cents);
    const paid = store.bills.flatMap(b => billPays(b)).filter(q => q.acc === a.id);
    const cartao = sum(store.tx.filter(t => !t.planned && t.card && accOf(t) === a.id && txMonth(t) === month), t => t.cents);
    return { a, bal: a.opening + ins(mine) - outs(mine) - cxm - sum(paid, q => q.cents || 0), min: ins(m), mout: outs(m), cartao, fat: sum(paid.filter(q => q.date.startsWith(month)), q => q.cents || 0) };
  });
}

/* ----- categorias, cartões e faturas ----- */
const catsOut = () => [...CATS0, ...(((store || {}).cats || {}).out || [])];
const catsIn = () => [...INCOME_CATS0, ...(((store || {}).cats || {}).in || [])];
const catOpts = (list, sel) => (sel && !list.includes(sel) ? [...list, sel] : list).map(k => `<option${k === sel ? " selected" : ""}>${esc(k)}</option>`).join("");
const pad2 = n => String(n).padStart(2, "0");
const cardById = id => ((store || {}).cards || []).find(c => c.id === id);
const invOf = (card, date) => { const [y, m, d] = date.split("-").map(Number), k = y + "-" + pad2(m); return d > card.close ? shift(k, 1) : k; };
const invClose = (card, inv) => { const [y, m] = inv.split("-").map(Number); return inv + "-" + pad2(Math.min(card.close, daysIn(y, m))); };
const invDue = (card, inv) => { const base = card.due > card.close ? inv : shift(inv, 1), [y, m] = base.split("-").map(Number); return base + "-" + pad2(Math.min(card.due, daysIn(y, m))); };
const MES3 = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const invLabel = inv => { const [y, m] = inv.split("-"); return MES3[Number(m) - 1] + "/" + y; };
const billRec = (cid, inv) => store.bills.find(b => b.card === cid && b.inv === inv);
function ensureBill(cid, inv, patch) { let b = billRec(cid, inv); if (!b) { b = { id: uid(), card: cid, inv }; store.bills.push(b); } Object.assign(b, patch || {}, { upd: Date.now() }); return b; }
const accValid = id => store.accounts.some(a => a.id === id) ? id : store.accounts[0].id;
/* pagamentos da fatura: lista "pays" (vários pagamentos). Faturas antigas (campos paid/paidCents) são lidas como um pagamento só. */
const billPays = b => !b ? [] : Array.isArray(b.pays) ? b.pays : (b.paid ? [{ id: "leg", date: b.paid, cents: b.paidCents || 0, acc: b.acc }] : []);
const billClosed = b => !!b && (Array.isArray(b.pays) ? !!b.closed : !!b.paid);
function billPaysEdit(b) { if (!Array.isArray(b.pays)) { b.closed = !!b.paid; b.pays = billPays(b).map(q => ({ ...q })); delete b.paid; delete b.paidCents; } return b.pays; }
/* pagamento parcial de uma conta prevista: os pagamentos viram lançamentos reais (campo pg liga todos); o previsto guarda só o que falta */
function famOf(t) { if (!t.pg) return null; const m = store.tx.filter(x => x.pg === t.pg), paid = sum(m.filter(x => !x.planned), x => x.cents), op = m.find(x => x.planned); return { paid, rest: op ? op.cents : 0, total: Math.max(paid + (op ? op.cents : 0), ...m.map(x => x.total || 0)), n: m.filter(x => !x.planned).length }; }
function famAdjust(t, delta) {
  if (!t.pg || !delta) return;
  const op = store.tx.find(x => x.pg === t.pg && x.planned && x.id !== t.id);
  if (op) { op.cents += delta; op.upd = Date.now(); if (op.cents <= 0) { (store.del = store.del || []).push(op.id); store.tx = store.tx.filter(x => x.id !== op.id); } }
  else if (delta > 0) store.tx.push({ id: uid(), date: t.due || t.date, type: t.type, cat: t.cat, desc: t.desc, cents: delta, fixed: t.fixed, acc: t.acc, planned: true, pg: t.pg, total: t.total, upd: Date.now(), ...(t.pay ? { pay: t.pay } : {}) });
}
function invoices() {
  const g = new Map(), key = (c, i) => c + "|" + i;
  for (const t of store.tx) { if (!t.card || !t.inv) continue; const c = cardById(t.card); if (!c) continue; const k = key(t.card, t.inv); if (!g.has(k)) g.set(k, { card: c, inv: t.inv, tx: [], total: 0 }); const o = g.get(k); o.tx.push(t); o.total += t.cents; }
  for (const b of store.bills) { const c = cardById(b.card); if (!c) continue; const k = key(b.card, b.inv); if (!g.has(k)) g.set(k, { card: c, inv: b.inv, tx: [], total: 0 }); }
  return [...g.values()].map(o => { const b = billRec(o.card.id, o.inv) || {}, pl = billPays(b), ps = sum(pl, q => q.cents || 0), isPaid = billClosed(b) || (pl.length > 0 && ps >= o.total), last = pl.map(q => q.date).sort().pop() || "";
    return { ...o, rec: b, close: invClose(o.card, o.inv), due: b.due || invDue(o.card, o.inv), acc: accValid(b.acc || o.card.acc), sched: b.sched !== false, paid: isPaid ? (last || b.paid || "pago") : "", paidCents: ps, pays: pl, partial: !isPaid && pl.length > 0, rest: isPaid ? 0 : Math.max(0, o.total - ps) }; })
    .filter(i => i.total > 0 || i.paid || i.pays.length).sort((a, b) => a.due.localeCompare(b.due) || a.card.name.localeCompare(b.card.name));
}
const dueSoon = (days) => invoices().filter(i => !i.paid && i.sched && i.due <= addDaysIso(today(), days));
const accOptions = sel => store.accounts.map(a => `<option value="${a.id}"${a.id === sel ? " selected" : ""}>${esc(a.name)}</option>`).join("");

const CUTS = { "Alimentação": [.10, "Faça a lista da semana antes de ir ao mercado, compare preços e reduza pedidos por aplicativo."],
  "Transporte": [.10, "Compare o custo de aplicativo, transporte público e carona, e junte deslocamentos no mesmo dia."],
  "Lazer": [.20, "Defina um teto mensal para lazer e confira aqui no app uma vez por semana."],
  "Compras": [.20, "Espere 48 horas antes de comprar o que não é essencial. Muita compra some nesse intervalo."],
  "Outros": [.10, "Reveja o que está em Outros e reclassifique. Com categorias claras, os cortes ficam fáceis de ver."] };

function buildTips(c, prev) {
  const best = new Map();
  const add = (k, title, gain, calcTxt, step) => { if (gain > 0 && (!best.has(k) || best.get(k).gain < gain)) best.set(k, { title, gain, calcTxt, step }); };
  if (c.tx.length && c.bal < 0) add("saldo", "Fechar o mês no azul", -c.bal, `Despesas ${brl(c.out)} − receitas ${brl(c.inc)} = ${brl(-c.bal)} de falta`, "Escolha os cortes desta lista até cobrir a diferença e evite novas parcelas por enquanto.");
  const debt = c.byCat["Dívidas e parcelas"] || 0;
  if (debt) add("div", "Quitar ou renegociar dívidas", debt, `Parcelas do mês: ${brl(debt)}. Ao quitar, esse valor volta para você.`, "Liste cada dívida com saldo e juros. Comece pela de juros mais altos e negocie à vista pelo canal oficial do credor. Para renegociar valores grandes, converse com um profissional.");
  const subs = c.tx.filter(x => x.type === "out" && x.cat === "Assinaturas");
  if (subs.length >= 2) { const tot = sum(subs, x => x.cents), avg = Math.round(tot / subs.length); add("ass", "Cancelar uma assinatura pouco usada", avg, `Média por assinatura: ${brl(tot)} ÷ ${subs.length} = ${brl(avg)} (estimativa)`, "Abra a lista de cobranças recorrentes do cartão e cancele a que você menos usou nos últimos 30 dias."); }
  for (const [cat, [p, step]] of Object.entries(CUTS)) {
    const v = sum(c.tx.filter(x => x.type === "out" && !x.fixed && x.cat === cat), x => x.cents);
    const g = Math.round(v * p);
    add("cat:" + cat, `Reduzir ${pct(p)} em ${cat}`, g, `${pct(p)} de ${brl(v)} = ${brl(g)} (estimativa, é uma hipótese de corte)`, step);
  }
  if (prev.tx.length) for (const k of Object.keys(c.byCat)) {
    if (k === "Moradia" || k === "Dívidas e parcelas") continue;
    const before = prev.byCat[k] || 0, d = c.byCat[k] - before;
    if (before > 0 && d >= 10000 && d / before >= .15) add("cat:" + k, `Voltar ${k} ao nível do mês passado`, d, `${brl(c.byCat[k])} − ${brl(before)} = ${brl(d)} a mais`, CUTS[k] ? CUTS[k][1] : "Veja os lançamentos dessa categoria e identifique o que foi pontual e o que virou hábito.");
  }
  if (c.inc > 0 && c.fixed / c.inc > .5) add("fix", "Renegociar contratos fixos", Math.round(c.fixed * .05), `5% de ${brl(c.fixed)} = ${brl(Math.round(c.fixed * .05))} (estimativa)`, "Peça nova proposta em internet, celular, seguros e planos, e compare com ofertas de concorrentes antes de decidir.");
  return [...best.values()].sort((a, b) => b.gain - a.gain).slice(0, 5);
}

function buildAlerts(c) {
  const a = [];
  const fixedShare = c.inc > 0 ? c.fixed / c.inc : null;
  if (c.tx.length && c.bal < 0) a.push(["bad", `Saldo negativo: as despesas passaram das receitas em ${brl(-c.bal)}.`]);
  if (fixedShare !== null && fixedShare > .5) a.push(["", `Despesas fixas em ${pct(fixedShare)} da renda (atenção acima de 50%).`]);
  const debt = c.byCat["Dívidas e parcelas"];
  if (debt) a.push(["", `Dívidas e parcelas somam ${brl(debt)}. Se houver rotativo do cartão ou cheque especial, quitar vem antes de poupar.`]);
  const subs = c.tx.filter(t => t.type === "out" && t.cat === "Assinaturas");
  if (subs.length >= 3) a.push(["", `${subs.length} lançamentos em Assinaturas. Vale conferir se há serviços esquecidos ou repetidos.`]);
  const srcs = new Set(c.tx.filter(t => t.type === "in").map(t => (t.desc || t.cat).toLowerCase()));
  if (c.inc > 0 && srcs.size === 1) a.push(["", "Toda a renda vem de uma única fonte. Uma segunda fonte, ou uma reserva maior, reduz o risco."]);
  if (c.out > 0 && !(store.reserve > 0)) a.push(["", "Reserva de emergência não informada. Veja a aba Dicas."]);
  for (const [k, lim] of Object.entries(store.budgets || {})) {
    if (!lim) continue; const sp = c.byCat[k] || 0;
    if (sp >= lim) a.unshift(["bad", `Orçamento de ${k} estourado: ${brl(sp)} de ${brl(lim)}.`]);
    else if (sp >= lim * .8) a.unshift(["", `Orçamento de ${k} perto do limite: ${brl(sp)} de ${brl(lim)} (${pct(sp / lim)}).`]);
  }
  return a;
}

/* ---------- telas ---------- */
const LOGO = `<svg viewBox="0 0 100 100"><defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3da5ff"/><stop offset="1" stop-color="#9b72ff"/></linearGradient></defs><circle cx="50" cy="50" r="38" fill="none" stroke="url(#lg)" stroke-width="9" stroke-dasharray="190 50" stroke-linecap="round" transform="rotate(-60 50 50)"/><path d="M50 30v40M40 40h14a7 7 0 0 1 0 14H44a7 7 0 0 0 0 14h16" fill="none" stroke="#e6edff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" transform="scale(.9) translate(6 6)"/></svg>`;
const LOCK_ICON = `<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>`;

function pwField(id, label, auto) {
  return `<label>${label}<div class="pwrow"><input id="${id}" type="password" autocomplete="${auto}" autocapitalize="off" autocorrect="off" spellcheck="false"><button type="button" data-show="${id}">Mostrar</button></div></label>`;
}

function setupView() {
  return `<div class="gate"><div class="logo">${LOGO}</div>
    <div><h1>Crie sua senha de acesso</h1><p>Ela protege os seus lançamentos neste aparelho. Sem a senha, ninguém abre o app.</p></div>
    <form id="setup" class="more" novalidate>
      ${pwField("s-pw", "Senha (mínimo " + MIN_PW + " caracteres)", "new-password")}
      ${pwField("s-pw2", "Repita a senha", "new-password")}
      <div class="err" id="gerr"></div>
      <button class="save" type="submit" id="gbtn">Criar senha e entrar</button>
    </form>
    <div class="disc"><b>Anote a senha em um lugar seguro.</b> Ela não pode ser recuperada. Se você esquecer, será preciso apagar os dados deste aparelho e restaurar um backup.</div></div>`;
}
function lockView() {
  return `<div class="gate"><div class="logo">${LOGO}</div>
    <div><h1>Lança Fácil</h1><p>Digite sua senha para abrir.</p></div>
    <form id="unlock" class="more" novalidate>
      ${pwField("u-pw", "Senha", "current-password")}
      <div class="err" id="gerr"></div>
      <button class="save" type="submit" id="gbtn">Entrar</button>
    </form>
    <div><button class="link" id="forgot">Esqueci a senha</button></div>
    <div id="forgotbox"></div></div>`;
}

function topbar() {
  return `<div class="top2"><div><h1>Lança Fácil</h1>${CLOUD ? `<div class="sync" id="sync">${esc(syncState)}</div>` : ""}</div><div class="tbtns"><button class="iconbtn" data-x="vtype" aria-label="Digitar um lançamento ou uma pergunta">${ICON_KB}</button>${SR ? `<button class="iconbtn" data-x="vmic" aria-label="Lançar por voz">${ICON_MIC}</button>` : ""}<button class="iconbtn" data-x="hide" aria-label="${HIDE ? "Mostrar valores" : "Esconder valores"}">${HIDE ? ICON_EYE_OFF : ICON_EYE}</button>${(key || (CLOUD && hasPin())) ? `<button class="iconbtn" data-act="lock" aria-label="Bloquear o app">${LOCK_ICON}</button>` : ""}</div></div>
    <div class="monthrow"><button data-m="-1" aria-label="Mês anterior">‹</button><span>${monthLabel(ym)}</span><button data-m="1" aria-label="Próximo mês">›</button></div>`;
}

function ring(rate) {
  const r = 36, C = 2 * Math.PI * r, f = rate === null ? 0 : Math.max(0, Math.min(1, rate));
  const col = rate !== null && rate < 0 ? "var(--out)" : "url(#rg)";
  return `<div class="ring" role="img" aria-label="Taxa de poupança"><svg viewBox="0 0 84 84"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3da5ff"/><stop offset="1" stop-color="#9b72ff"/></linearGradient></defs><circle cx="42" cy="42" r="${r}" fill="none" stroke="var(--line)" stroke-width="7"/><circle class="v" cx="42" cy="42" r="${r}" fill="none" stroke="${col}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - f)}"/></svg><div class="t num">${rate === null ? "—" : Math.round(rate * 100) + "%"}</div></div>`;
}

const PAL = i => `hsl(${(210 + i * 36) % 360} 78% 62%)`;
const kfmt = v => v >= 100000 ? "R$ " + (v / 100000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : "R$ " + Math.round(v / 100).toLocaleString("pt-BR");
function budgetCard(c) {
  const es = Object.entries(store.budgets).filter(([k, v]) => v > 0);
  if (!es.length) return "";
  return `<section class="card"><h2>Orçamento do mês</h2>${es.map(([k, l]) => { const sp = c.byCat[k] || 0, p = sp / l, col = p >= 1 ? "var(--out)" : p >= .8 ? "var(--warn)" : "var(--in)";
    return `<div class="cat"><div class="row"><span>${esc(k)}</span><b class="num">${brl(sp)} / ${brl(l)}</b></div><div class="bar"><i style="width:${Math.min(100, Math.max(3, p * 100))}%;background:${col}"></i></div></div>`; }).join("")}</section>`;
}
function donut(c) {
  const es = Object.entries(c.byCat).sort((a, b) => b[1] - a[1]);
  if (!es.length || !c.out) return "";
  const r = 40, C = 2 * Math.PI * r; let off = 0;
  const segs = es.map(([k, v], i) => { const len = v / c.out * C; const el = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${PAL(i)}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"/>`; off += len; return el; }).join("");
  return `<section class="card"><h2>Gastos por categoria</h2><div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="Gráfico de gastos por categoria"><g transform="rotate(-90 60 60)">${segs}</g><text x="60" y="56" font-size="7" style="fill:var(--muted)">Despesas</text><text x="60" y="68" font-size="10" font-weight="600">${kfmt(c.out)}</text></svg>
    <ul class="legend">${es.map(([k, v], i) => `<li><i style="background:${PAL(i)}"></i><span>${esc(k)}</span><b class="num">${pct(v / c.out)}</b></li>`).join("")}</ul></div></section>`;
}
function evol() {
  const ms = [...Array(6)].map((_, i) => shift(ym, i - 5)), data = ms.map(m => { const x = calc(m); return { m, inc: x.inc, out: x.out }; });
  const mx = Math.max(1, ...data.flatMap(d => [d.inc, d.out])), base = 108, hh = 88;
  const grid = [0, .5, 1].map(f => `<line x1="40" x2="318" y1="${base - hh * f}" y2="${base - hh * f}" stroke="var(--line)" stroke-width="1"/><text x="36" y="${base - hh * f + 3}" text-anchor="end">${f === 0 ? "0" : kfmt(mx * f).replace("R$ ", "")}</text>`).join("");
  const bars = data.map((d, i) => { const x = 44 + i * 46, hi = d.inc / mx * hh, ho = d.out / mx * hh;
    const lab = new Date(...d.m.split("-").map((v, j) => j === 1 ? v - 1 : +v), 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return `<rect x="${x}" y="${base - hi}" width="16" height="${hi}" rx="3" fill="var(--in)"/><rect x="${x + 19}" y="${base - ho}" width="16" height="${ho}" rx="3" fill="var(--out)"/><text x="${x + 17.5}" y="122" text-anchor="middle">${lab}</text>`; }).join("");
  const withData = data.filter(d => d.out > 0), avg = withData.length ? Math.round(sum(withData, d => d.out) / withData.length) : 0;
  return `<section class="card"><h2>Evolução mês a mês</h2><div class="chart"><svg viewBox="-8 0 328 128" role="img" aria-label="Receitas e despesas dos últimos 6 meses">${grid}${bars}</svg></div>
    <div class="key"><span><i style="background:var(--in)"></i>Receitas</span><span><i style="background:var(--out)"></i>Despesas</span></div>
    ${avg ? `<div class="muted">Média de despesas nos meses com lançamentos: ${brl(avg)}.</div>` : ""}</section>`;
}
/* quanto da renda do mês já tem destino: despesas pagas, programadas e as que ainda vão se repetir */
function committedCard() {
  const f = monthFc(ym), c = calc(ym); if (!f.inc && !f.out) return "";
  const repFix = sum(store.recurring.filter(r => !r.plan && r.type === "out" && r.fixed && r.start <= ym && ym >= today().slice(0, 7) && !(r.skip || []).includes(ym)
    && !(ym === today().slice(0, 7) && ym + "-" + pad2(Math.min(r.day, daysIn(Number(ym.slice(0, 4)), Number(ym.slice(5))))) <= today())
    && !store.tx.some(t => t.recId === r.id && t.date.startsWith(ym))), r => r.cents);
  const fix = Math.min(f.out, c.fixed + sum(c.planned.filter(t => t.type === "out" && t.fixed), t => t.cents) + repFix), vari = f.out - fix, free = f.inc - f.out;
  const base = Math.max(f.inc, f.out, 1), seg = (v, col) => v > 0 ? `<i style="width:${v / base * 100}%;background:${col};border-radius:0;box-shadow:none"></i>` : "";
  const row = (col, name, v) => `<li><i style="background:${col}"></i><span>${name}</span><b class="num">${brl(v)}${f.inc > 0 ? " · " + pct(v / f.inc) : ""}</b></li>`;
  const head = f.inc > 0 ? `<div class="num ${f.out > f.inc ? "neg" : ""}" style="font-size:28px;font-weight:700">${pct(f.out / f.inc)}</div>` : `<div class="muted">Lance uma receita neste mês para ver o percentual.</div>`;
  return `<section class="card"><h2>Renda já comprometida</h2>${head}
    <div class="bar" style="height:10px;display:flex" role="img" aria-label="Divisão da renda entre despesas fixas, variáveis e o que sobra">${seg(fix, "var(--accent2)")}${seg(vari, "var(--accent)")}${f.inc > 0 ? seg(free, "var(--in)") : ""}</div>
    <ul class="legend">${row("var(--accent2)", "Contas fixas", fix)}${row("var(--accent)", "Gastos variáveis", vari)}${f.inc > 0 ? (free >= 0 ? row("var(--in)", "Livre", free) : row("var(--out)", "Passou da renda", -free)) : ""}</ul>
    ${f.pOut ? `<div class="muted">Inclui <b class="num">${brl(f.pOut)}</b> que ainda vai vencer ou está em aberto.</div>` : ""}</section>`;
}
/* despesas do mês por forma de pagamento; a soma é igual ao total de despesas do mês */
function payCard(c) {
  const tot = {}, add = (k, v) => { tot[k] = (tot[k] || 0) + v; }, cardName = id => "Cartão " + ((cardById(id) || {}).name || "de crédito");
  c.tx.filter(t => t.type === "out").forEach(t => add(t.card ? cardName(t.card) : payOf(t.pay) || "Não informada", t.cents));
  c.adv.forEach(a => a.kind === "pay" ? add("Fatura paga antes", a.cents) : add("Cartão " + a.card, -a.cents));
  const es = Object.entries(tot).filter(e => e[1] > 0).sort((a, b) => b[1] - a[1]); if (!es.length || !c.out) return "";
  return `<section class="card"><h2>Como você pagou</h2>${es.map(([k, v]) => `<div class="cat"><div class="row"><span>${esc(k)}</span><b class="num">${brl(v)} · ${pct(v / c.out)}</b></div><div class="bar"><i style="width:${Math.min(100, Math.max(3, v / c.out * 100))}%"></i></div></div>`).join("")}
    ${tot["Não informada"] ? `<div class="muted">Para informar a forma, toque no lançamento em Lançar e escolha Editar.</div>` : ""}</section>`;
}
function accountsCard() {
  const rows = accBalances(ym); if (!rows.length) return "";
  const total = sum(rows, r => r.bal);
  return `<section class="card"><h2>Minhas contas</h2>${rows.map(r => `<div class="acc"><div><div class="d" style="font-weight:600">${esc(r.a.name)}</div><div class="m muted">${esc(r.a.type)} · no mês: <span class="pos num">+${brl(r.min)}</span> <span class="neg num">−${brl(r.mout)}</span>${r.cartao ? ` · no cartão <span class="neg num">−${brl(r.cartao)}</span>` : ""}${r.fat ? ` · fatura paga <span class="neg num">−${brl(r.fat)}</span>` : ""}</div></div><div class="num ${r.bal < 0 ? "neg" : ""}" style="font-weight:600">${r.bal < 0 ? "−" : ""}${brl(Math.abs(r.bal))}</div></div>`).join("")}
    ${cxTotal() ? `<div class="acc total"><div class="muted">Guardado em caixinhas (já fora do saldo das contas)</div><div class="num" style="font-weight:600">${brl(cxTotal())}</div></div>` : ""}
    ${rows.length > 1 ? `<div class="acc total"><div class="muted">Total em todas as contas</div><div class="num" style="font-weight:600">${total < 0 ? "−" : ""}${brl(Math.abs(total))}</div></div>` : ""}</section>`;
}
/* ---------- assinatura (cobrança mensal) ---------- */
let assin = null, assinAt = 0, cond = null, admList = null, admMsg = "";
const money = c => (c / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ASSINK = id => "lf.assin." + id;
const assinBlocked = () => !!assin && assin.situacao === "bloqueado";
function assinFromCache(uid) {
  try { const c = JSON.parse(localStorage.getItem(ASSINK(uid))); if (c && c.assin) { assin = c.assin; if (assin.bloqueia_em && assin.situacao !== "isento" && today() > assin.bloqueia_em) assin = { ...assin, situacao: "bloqueado" }; } } catch (_) {}
}
async function assinLoad() {
  if (!CLOUD || !sb || !user) return;
  try {
    const r = await Promise.race([sb.rpc("minha_assinatura"), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 5000))]);
    if (r.error) throw r.error;
    assin = r.data; assinAt = Date.now(); try { localStorage.setItem(ASSINK(user.id), JSON.stringify({ assin, at: assinAt })); } catch (_) {}
  } catch (e) {
    if (/PGRST202|schema cache|could not find the function/i.test((e && (e.message || e.code)) || "")) { assin = null; return; }
    assinFromCache(user.id);
  }
}
async function assinRefresh() {
  if (!CLOUD || !user || Date.now() - assinAt < 10 * 60 * 1000) return;
  const was = assinBlocked(); await assinLoad();
  if (mode === "app" && assinBlocked()) { mode = "paywall"; render(); }
  else if (mode === "paywall" && !assinBlocked()) { mode = "app"; render(); }
  else if (was !== assinBlocked()) render();
}
function payBlock() {
  const a = assin; if (!a) return "";
  const zap = a.whatsapp ? `https://wa.me/${a.whatsapp}?text=${encodeURIComponent("Olá! Segue o comprovante da mensalidade do Lança Fácil. Conta: " + (user ? user.email || "" : ""))}` : "";
  return `<div class="muted">Mensalidade: <b>${money(a.valor_centavos)}</b> por mês.${a.mensagem ? " " + esc(a.mensagem) : ""}</div>
    ${a.pix_chave ? `<div class="muted">Pague por Pix para esta chave:</div><div class="pixbox num">${esc(a.pix_chave)}</div><button class="ghost" data-x="copypix">Copiar chave Pix</button>` : `<div class="muted">A chave Pix ainda não foi cadastrada. Fale com o administrador para pagar.</div>`}
    ${zap ? `<a class="linkbtn" href="${zap}" target="_blank" rel="noopener">Enviar comprovante pelo WhatsApp</a>` : ""}
    <div class="muted">Depois do pagamento, o administrador libera a conta. Toque em “Já paguei, verificar” para atualizar.</div>`;
}
function condLine() {
  if (!cond || !cond.valor_centavos) return "";
  return `<p class="muted">${cond.teste_dias > 0 ? `Teste grátis por ${cond.teste_dias} dias. Depois, ` : ""}${money(cond.valor_centavos)} por mês.</p>`;
}
async function condLoad() { try { const r = await sb.rpc("condicoes"); if (!r.error && r.data) { cond = r.data; if (mode === "auth") render(); } } catch (_) {} }
function assinBanner() {
  const a = assin; if (!a || a.situacao === "isento") return "";
  const n = a.dias, plural = d => `${d} dia${d === 1 ? "" : "s"}`, bad = a.situacao === "carencia";
  let txt = "";
  if (a.situacao === "teste" && n <= 7) txt = n <= 0 ? "Seu teste grátis termina hoje." : `Teste grátis: faltam ${plural(n)}. Depois, ${money(a.valor_centavos)} por mês.`;
  else if (a.situacao === "ativo" && n <= 5) txt = n <= 0 ? "Sua mensalidade vence hoje." : `Sua mensalidade vence em ${plural(n)} (${fmtDate(a.vence_em)}).`;
  else if (bad) txt = `Mensalidade vencida em ${fmtDate(a.vence_em)}. O app será bloqueado em ${fmtDate(a.bloqueia_em)}.`;
  return txt ? `<div class="banner" style="${bad ? "background:var(--out-soft);color:var(--out)" : ""}"><span>${esc(txt)}</span><button data-x="plan">Como pagar</button></div>` : "";
}
function paywallView() {
  const a = assin || {}, trial = a.status === "teste";
  return `<div class="gate"><div class="logo">${LOGO}</div><div><h1>${trial ? "Seu teste grátis terminou" : "Mensalidade em aberto"}</h1><p>O app está pausado para novos lançamentos até a mensalidade ser paga. Seus dados continuam guardados e você pode baixá-los quando quiser.</p></div>
    <section class="card more"><h2>Como pagar</h2>${payBlock()}<div class="err" id="gerr">${esc(authMsg)}</div><button class="save" data-x="chk">Já paguei, verificar</button></section>
    <section class="card more"><h2>Seus dados</h2><div class="muted">Você pode baixar tudo mesmo sem assinatura em dia.</div><button class="ghost" data-x="exp:json">Baixar tudo (JSON)</button><button class="ghost" data-x="exp:csv">Baixar lançamentos (CSV)</button></section>
    <button class="ghost" data-act="signout">Sair da conta</button></div>`;
}
function planOpen() {
  const a = assin; if (!a) return;
  $("modal").innerHTML = `<div class="scrim" id="scrim"><div class="sheet"><h2>Mensalidade</h2>${assinStatusLine()}${payBlock()}<button class="ghost" id="cancel">Fechar</button></div></div>`;
  $("cancel").onclick = () => { $("modal").innerHTML = ""; };
  $("scrim").addEventListener("click", e => { if (e.target.id === "scrim") $("cancel").click(); });
}
function assinStatusLine() {
  const a = assin; if (!a) return "";
  const t = { isento: "Sua conta é isenta de mensalidade.", teste: `Teste grátis até ${fmtDate(a.vence_em)} (${a.dias} dia${a.dias === 1 ? "" : "s"}).`, ativo: `Mensalidade paga até ${fmtDate(a.vence_em)}.`, carencia: `Mensalidade vencida em ${fmtDate(a.vence_em)}. Bloqueio em ${fmtDate(a.bloqueia_em)}.`, bloqueado: "Acesso pausado: mensalidade em aberto." }[a.situacao] || "";
  return `<div class="muted"><b>${esc(t)}</b></div>`;
}
function assinCard() {
  const a = assin; if (!a) return "";
  return `<section class="card more"><h2>Minha assinatura</h2>${assinStatusLine()}${a.situacao === "isento" ? "" : payBlock()}${a.admin ? `<div class="muted">Você é o administrador: veja os clientes em Mais, aba Clientes.</div>` : ""}</section>`;
}
async function admLoad() {
  if (!sb) return; admMsg = "";
  try { const r = await sb.rpc("admin_listar"); if (r.error) throw r.error; admList = r.data || []; } catch (e) { admMsg = "Não consegui carregar os clientes: " + ((e && e.message) || ""); }
  if (mode === "app") render();
}
async function admCall(fn, args, ok) {
  try { const r = await sb.rpc(fn, args); if (r.error) throw r.error; admMsg = ok; } catch (e) { admMsg = "Erro: " + ((e && e.message) || "tente de novo"); }
  armed = null; await admLoad();
}
function viewAdmin() {
  const a = assin || {}, L = admList;
  const sit = x => ({ teste: `teste até ${fmtDate(x.vence_em)}`, ativo: `pago até ${fmtDate(x.vence_em)}`, carencia: `vencido em ${fmtDate(x.vence_em)} (carência)`, bloqueado: x.status === "bloqueado" ? "bloqueado por você" : `bloqueado, venceu em ${fmtDate(x.vence_em)}`, isento: "isento" }[x.situacao] || x.situacao);
  const cnt = k => L ? L.filter(x => x.situacao === k).length : 0;
  const pagantes = L ? L.filter(x => x.status === "ativo" && !x.admin) : [];
  const row = x => {
    const id = x.user_id, me = x.admin, blk = x.situacao === "bloqueado" || x.status === "bloqueado";
    const b = (k, l, extra) => `<button class="ghost" data-x="${k}:${id}" style="padding:4px 10px;font-size:13px${extra || ""}">${l}</button>`;
    return `<div class="item"><div><div class="d">${esc(x.email || "(sem e-mail)")}${me ? ` <span class="tag">admin</span>` : ""}</div><div class="m">${esc(sit(x))}${x.ultimo_acesso ? " · último acesso " + fmtDate(String(x.ultimo_acesso).slice(0, 10)) : ""}${x.obs ? " · " + esc(x.obs) : ""}</div></div>
      <div class="a"></div>
      ${me ? "" : `<div class="acts" style="flex-wrap:wrap">${b("admpay", "Registrar pagamento (+1 mês)")}${b("admtest", "+7 dias de teste")}${blk ? b("admnorm", "Desbloquear") : (armed === "blk:" + id ? b("admblk", "Toque para confirmar", ";color:var(--out);border-color:var(--out)") : b("admblk", "Bloquear"))}${x.status === "isento" ? b("admnorm", "Voltar a cobrar") : b("admfree", "Isentar")}</div>`}</div>`;
  };
  return `<section class="card"><h2>Clientes</h2>
    ${L ? `<div class="muted">${L.length} conta${L.length === 1 ? "" : "s"}: ${pagantes.length} pagando · ${cnt("teste")} em teste · ${cnt("carencia")} em carência · ${cnt("bloqueado")} bloqueada${cnt("bloqueado") === 1 ? "" : "s"} · ${cnt("isento")} isenta${cnt("isento") === 1 ? "" : "s"}.<br>Receita mensal dos que estão pagando: <b class="num">${money(pagantes.length * (a.valor_centavos || 0))}</b></div>` : `<div class="muted">Carregando…</div>`}
    ${admMsg ? `<div class="info">${esc(admMsg)}</div>` : ""}
    ${L && L.length ? `<div class="list">${L.map(row).join("")}</div>` : L ? `<div class="empty">Nenhum cliente ainda.</div>` : ""}
    <button class="ghost" data-x="admreload">Atualizar lista</button>
    <div class="muted">Registrar pagamento soma um mês ao prazo. Quem paga dentro da carência mantém a data de vencimento original. Ao bloquear, o cliente continua podendo baixar os próprios dados.</div></section>
  <section class="card more"><h2>Valor e pagamento</h2>
    <form id="admCfg" class="more" novalidate>
      <label>Mensalidade (R$)<input id="ac-val" inputmode="decimal" value="${a.valor_centavos != null ? (a.valor_centavos / 100).toFixed(2).replace(".", ",") : ""}"></label>
      <div class="two"><label>Dias de teste (novos)<input id="ac-teste" inputmode="numeric" value="${a.teste_dias != null ? a.teste_dias : 14}"></label><label>Dias de carência<input id="ac-car" inputmode="numeric" value="${a.carencia_dias != null ? a.carencia_dias : 5}"></label></div>
      <label>Chave Pix para receber<input id="ac-pix" autocomplete="off" value="${esc(a.pix_chave || "")}"></label>
      <label>WhatsApp para comprovantes (com DDD)<input id="ac-zap" inputmode="tel" autocomplete="off" value="${esc(a.whatsapp || "")}"></label>
      <label>Recado na tela de pagamento (opcional)<input id="ac-msg" autocomplete="off" maxlength="300" value="${esc(a.mensagem || "")}"></label>
      <div class="err" id="ac-err"></div><button class="save" type="submit">Salvar</button></form></section>`;
}
/* ---------- contas em aberto e lançamentos na tela inicial ---------- */
let homeF = "all";
const dayDiff = (a, b) => { const p = x => x.split("-").map(Number); const A = p(a), B = p(b); return Math.round((Date.UTC(A[0], A[1] - 1, A[2]) - Date.UTC(B[0], B[1] - 1, B[2])) / 864e5); };
const monthTag = d => MES3[Number(d.slice(5, 7)) - 1] + "/" + d.slice(0, 4);
function openItems(days) {
  const td = today(), lim = addDaysIso(td, days == null ? 14 : days), out = [];
  for (const t of store.tx) { if (!t.planned || t.card || t.date > lim) continue; const f = famOf(t); out.push({ kind: "tx", id: t.id, type: t.type, date: t.date, cents: t.cents, title: t.desc || t.cat, sub: t.cat + (f && f.paid ? ` · parcial: ${brl(f.paid)} pagos de ${brl(f.total)}` : "") }); }
  for (const i of invoices()) { if (i.paid || i.due > lim) continue; out.push({ kind: "fat", id: i.card.id + "|" + i.inv, type: "out", date: i.due, cents: i.rest, title: "Fatura " + i.card.name + " · " + invLabel(i.inv), sub: (i.close > td ? "ainda aberta, fecha " + fmtDate(i.close) : "fechada") + (i.partial ? ` · parcial: ${brl(i.paidCents)} pagos de ${brl(i.total)}` : "") }); }
  return out.sort((a, b) => a.date.localeCompare(b.date) || b.cents - a.cents);
}
function openRow(x) {
  const td = today(), cur = td.slice(0, 7), d = dayDiff(td, x.date), isLate = x.open !== false && x.date < td, prevM = x.open !== false && x.date.slice(0, 7) < cur;
  const when = x.open === false ? "pago" : isLate ? `venceu ${fmtDate(x.date)}, há ${d} dia${d > 1 ? "s" : ""}` : x.date === td ? "vence hoje" : `vence ${fmtDate(x.date)}, em ${-d} dia${-d > 1 ? "s" : ""}`;
  const act = x.open === false ? "" : x.kind === "fat" ? `<button class="ghost" data-bpay="${esc(x.id)}" style="padding:4px 10px;font-size:13px">Pagar fatura</button>` : `<button class="ghost" data-baixa="${x.id}" style="padding:4px 10px;font-size:13px">${x.type === "in" ? "Dar baixa (recebi)" : "Dar baixa (paguei)"}</button>`;
  return `<div class="item"><div><div class="d">${esc(x.title)}</div><div class="m">${when}${x.sub ? " · " + esc(x.sub) : ""}${prevM ? `<span class="tag" style="color:var(--out);border-color:var(--out)">de ${monthTag(x.date)}</span>` : ""}</div></div>
    <div class="a num ${x.type === "in" ? "pos" : "neg"}">${x.type === "in" ? "+" : "−"}${brl(x.cents)}</div>${act ? `<div class="acts">${act}</div>` : ""}</div>`;
}
function openCard() {
  const items = openItems(14); if (!items.length) return "";
  const td = today(), cur = td.slice(0, 7), late = items.filter(x => x.date < td), now = items.filter(x => x.date === td), soon = items.filter(x => x.date > td);
  const tot = (a, ty) => sum(a.filter(x => x.type === ty), x => x.cents);
  const old = late.filter(x => x.date.slice(0, 7) < cur);
  const sec = (title, a, cls) => a.length ? `<div class="osec ${cls || ""}"><span>${title} (${a.length})</span><span class="num">${tot(a, "out") ? "a pagar " + brl(tot(a, "out")) : ""}${tot(a, "out") && tot(a, "in") ? " · " : ""}${tot(a, "in") ? "a receber " + brl(tot(a, "in")) : ""}</span></div><div class="list">${a.map(openRow).join("")}</div>` : "";
  const head = late.length ? `<div class="alert bad"><b>${late.length} em atraso${tot(late, "out") ? `, ${brl(tot(late, "out"))} a pagar` : ""}.</b>${old.length ? ` ${old.length} ${old.length > 1 ? "são" : "é"} de mês anterior: pague primeiro para não esquecer.` : ""}</div>` : "";
  return `<section class="card ${late.length ? "attn" : ""}" id="openC"><h2>Contas em aberto</h2>${head}${sec("Em atraso", late, "late")}${sec("Vencem hoje", now)}${sec("Próximos 14 dias", soon)}
    <div class="muted">Aparecem aqui as contas previstas e as faturas ainda não pagas, de qualquer mês. Ao dar baixa, saem da lista e entram no saldo.</div></section>`;
}
let calSel = "";
function calItems(month) {
  const res = [];
  for (const t of store.tx) { if (!t.planned || t.card || !t.date.startsWith(month)) continue; res.push({ kind: "tx", id: t.id, type: t.type, date: t.date, cents: t.cents, title: t.desc || t.cat, sub: t.cat, open: true }); }
  for (const i of invoices()) { if (!i.due.startsWith(month)) continue; res.push({ kind: "fat", id: i.card.id + "|" + i.inv, type: "out", date: i.due, cents: i.paid ? i.paidCents : i.rest, title: "Fatura " + i.card.name + " · " + invLabel(i.inv), sub: i.paid ? "paga em " + fmtDate(i.paid) : i.partial ? `parcial: ${brl(i.paidCents)} pagos de ${brl(i.total)}` : "", open: !i.paid }); }
  return res.sort((a, b) => a.date.localeCompare(b.date) || b.cents - a.cents);
}
function calCard() {
  const td = today(), items = calItems(ym), [y, m] = ym.split("-").map(Number), first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate();
  const byDay = {}; items.forEach(x => { (byDay[x.date] = byDay[x.date] || []).push(x); });
  const st = list => list.some(x => x.open && x.date < td) ? "late" : list.some(x => x.open) ? "" : "paid";
  let cells = ["D", "S", "T", "Q", "Q", "S", "S"].map(w => `<div class="wd">${w}</div>`).join("") + '<div></div>'.repeat(first);
  for (let d = 1; d <= days; d++) {
    const iso = `${ym}-${String(d).padStart(2, "0")}`, l = byDay[iso], cls = `cd${iso === td ? " today" : ""}${calSel === iso ? " sel" : ""}`;
    cells += l ? `<button class="${cls}" data-cd="${iso}" aria-label="Dia ${d}: ${l.length} vencimento${l.length > 1 ? "s" : ""}">${d}<i class="dot ${st(l)}"></i></button>` : `<div class="${cls}">${d}</div>`;
  }
  const open = items.filter(x => x.open), sel = byDay[calSel] || [];
  const tot = ty => sum(open.filter(x => x.type === ty), x => x.cents);
  return `<section class="card"><h2>Calendário de vencimentos</h2>
    <div class="cal">${cells}</div>
    <div class="muted"><span class="dot late" style="display:inline-block;margin:0 4px 0 0"></span>em atraso <span class="dot" style="display:inline-block;margin:0 4px 0 10px"></span>a vencer <span class="dot paid" style="display:inline-block;margin:0 4px 0 10px"></span>pago</div>
    ${items.length ? `<div class="muted">Em aberto neste mês: a pagar <b class="num neg">${brl(tot("out"))}</b> · a receber <b class="num pos">${brl(tot("in"))}</b></div>` : `<div class="empty">Nenhum vencimento neste mês.</div>`}
    ${sel.length ? `<div class="list">${sel.map(openRow).join("")}</div>` : items.length ? `<div class="muted">Toque em um dia com ponto para ver as contas.</div>` : ""}</section>`;
}
function forecastCard() {
  const td = today(), H = 30, ev = openItems(H);
  const start = sum(accBalances(td.slice(0, 7)).filter(r => !isCard(r.a)), r => r.bal);
  const by = new Array(H + 1).fill(0); let late = 0;
  for (const x of ev) { const d = Math.max(0, dayDiff(x.date, td)), v = x.type === "in" ? x.cents : -x.cents; by[d] += v; if (x.date < td) late++; }
  const ser = []; let bal = start; for (let d = 0; d <= H; d++) { bal += by[d]; ser.push(bal); }
  const lo = Math.min(...ser, start), hi = Math.max(...ser, start), min = Math.min(...ser), minD = ser.indexOf(min), neg = ser.findIndex(v => v < 0);
  const W = 300, Hh = 80, rng = Math.max(1, hi - lo), X = d => 6 + d * (W - 12) / H, Y = v => 6 + (hi - v) * (Hh - 12) / rng;
  const pts = ser.map((v, d) => `${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const zero = lo < 0 && hi > 0 ? `<line x1="0" x2="${W}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1"/>` : "";
  const msg = start < 0 ? `<div class="alert bad">Seu saldo já está negativo hoje (${brl(start)}).${neg >= 0 && min < start ? ` Pela previsão, chega a ${brl(min)} em ${fmtDate(addDaysIso(td, minD))}.` : ""}</div>`
    : neg >= 0 ? `<div class="alert bad">Pela previsão, o saldo fica negativo em <b>${fmtDate(addDaysIso(td, neg))}</b> (${brl(ser[neg])}). Menor ponto: ${brl(min)} em ${fmtDate(addDaysIso(td, minD))}.</div>`
    : `<div class="muted">O saldo previsto não fica negativo nos próximos 30 dias. Menor saldo: <b class="num">${brl(min)}</b> em ${fmtDate(addDaysIso(td, minD))}.</div>`;
  return `<section class="card"><h2>Previsão do saldo (30 dias)</h2>${msg}
    <svg class="fcsvg" viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Previsão do saldo nos próximos 30 dias">${zero}<polyline fill="none" stroke="${min < 0 ? "var(--out)" : "var(--accent)"}" stroke-width="2" points="${pts}"/>${neg >= 0 ? `<circle cx="${X(neg).toFixed(1)}" cy="${Y(ser[neg]).toFixed(1)}" r="4" fill="var(--out)"/>` : ""}</svg>
    <div class="muted">Hoje ${brl(start)} → em 30 dias ${brl(ser[H])}. Considera o saldo das contas (sem cartão), as contas previstas e as faturas abertas.${late ? " Contas em atraso entram no dia de hoje." : ""} Não inclui gastos que você ainda vai fazer.</div></section>`;
}
/* situação de um lançamento para mostrar nas listas */
function stOf(t, td) {
  const inn = t.type === "in";
  if (t.planned) return t.date < td ? { k: "late", txt: inn ? "a receber, atrasada" : "a pagar, vencida" } : { k: "open", txt: inn ? "a receber" : "a pagar" };
  if (!t.card && !t.ex && !t.recId && t.date > td) return { k: "fut", txt: `data futura, já conta como ${inn ? "recebido" : "pago"}` };
  if (t.due) return { k: "paid", txt: `✓ ${inn ? "baixada, recebida" : "baixada, paga"} em ${fmtDate(t.date).slice(0, 5)}${t.due !== t.date ? ` (venc. ${fmtDate(t.due).slice(0, 5)})` : ""}` };
  if (t.card || t.ex) return null;
  return { k: "done", txt: inn ? "✓ recebido" : "✓ pago" };
}
function miniList(c) {
  const all = [...c.tx].sort((a, b) => b.date.localeCompare(a.date)), rows = all.filter(t => homeF === "all" || t.type === homeF), show = rows.slice(0, 6);
  const chip = (k, l) => `<button class="fchip" data-hf="${k}" aria-pressed="${homeF === k}">${l}</button>`;
  return `<section class="card"><h2>Lançamentos do mês</h2>
    <div class="fchips">${chip("all", "Todos")}${chip("out", "Despesas")}${chip("in", "Receitas")}</div>
    ${show.length ? `<div class="list">${show.map(t => `<button class="mrow${(() => { const z = stOf(t, today()); return z ? " sb-" + z.k : ""; })()}" data-edit="${t.id}" aria-label="Editar lançamento"><div><div class="d">${esc(t.desc || t.cat)}</div><div class="m">${fmtDate(t.date).slice(0, 5)} · ${esc(t.cat)}${t.card && cardById(t.card) ? " · cartão" : ""}${(() => { const z = stOf(t, today()); return z ? ` · <b class="st-${z.k}">${z.txt}</b>` : ""; })()}</div></div><div class="a num ${t.type === "in" ? "pos" : "neg"}">${t.type === "in" ? "+" : "−"}${brl(t.cents)}</div></button>`).join("")}</div>` : `<div class="empty">${all.length ? "Nada nesta seleção." : "Nada lançado neste mês."}</div>`}
    ${rows.length > show.length ? `<button class="ghost" data-x="go:lanc">Ver todos (${rows.length})</button>` : ""}
    <div class="muted">Toque em um lançamento para editar.</div></section>`;
}
function updBadge() { try { const n = openItems(0).length; if (n && navigator.setAppBadge) navigator.setAppBadge(n); else if (navigator.clearAppBadge) navigator.clearAppBadge(); } catch (_) {} }

function viewResumo(c, prev, rate) {
  const alerts = buildAlerts(c);
  const top = Object.entries(c.byCat).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const maxTop = top.length ? top[0][1] : 1;
  let cmp = "";
  if (prev.tx.length && c.tx.length) {
    const cats = new Set([...Object.keys(c.byCat), ...Object.keys(prev.byCat)]);
    const diffs = [...cats].map(k => [k, (c.byCat[k] || 0) - (prev.byCat[k] || 0)]).filter(d => d[1] !== 0).sort((a, b) => b[1] - a[1]);
    const up = diffs[0], down = diffs[diffs.length - 1];
    const line = (d, w) => `<div>${w} <b>${esc(d[0])}</b>: <span class="num ${d[1] > 0 ? "neg" : "pos"}">${d[1] > 0 ? "+" : "−"}${brl(Math.abs(d[1]))}</span></div>`;
    const dOut = c.out - prev.out;
    cmp = `<div>Despesas vs. mês anterior: <b class="num ${dOut > 0 ? "neg" : "pos"}">${dOut > 0 ? "+" : "−"}${brl(Math.abs(dOut))}</b>${prev.out ? ` (${dOut >= 0 ? "+" : "−"}${pct(Math.abs(dOut) / prev.out)})` : ""}</div>`;
    if (up && up[1] > 0) cmp += line(up, "Mais subiu:");
    if (down && down[1] < 0) cmp += line(down, "Mais caiu:");
  }
  return `${openCard()}${alertCenter()}${alerts.length ? `<section class="card"><h2>Pontos de atenção</h2>${alerts.map(a => `<div class="alert ${a[0]}">${esc(a[1])}</div>`).join("")}</section>` : ""}
    ${committedCard()}
    ${accountsCard()}
    ${forecastCard()}
    ${cardsCard()}
    ${miniList(c)}
    ${calCard()}
    ${budgetCard(c)}
    <section class="card"><h2>Maiores gastos</h2>
      ${top.length ? top.map(([k, v]) => `<div class="cat"><div class="row"><span>${esc(k)}</span><b class="num">${brl(v)}${c.inc > 0 ? ` · ${pct(v / c.inc)}` : ""}</b></div><div class="bar"><i style="width:${Math.max(4, v / maxTop * 100)}%"></i></div></div>`).join("") : `<div class="empty">Sem despesas neste mês.</div>`}
      ${c.inc > 0 && top.length ? `<div class="muted">Percentual sobre a renda do mês.</div>` : ""}
      ${cmp ? `<div class="cmp">${cmp}</div>` : ""}
    </section>
    ${donut(c)}${payCard(c)}${evol()}`;
}

function viewDicas(c, prev) {
  const tips = buildTips(c, prev);
  const ess = sum(ESSENTIAL, k => c.byCat[k] || 0);
  const reserve = store.reserve || 0;
  const sobra = c.bal > 0 ? c.bal : 0;
  const hasDebt = (c.byCat["Dívidas e parcelas"] || 0) > 0;
  let reserveTxt = "";
  if (ess > 0) {
    const t3 = ess * 3, t6 = ess * 6, falta = Math.max(0, t6 - reserve);
    reserveTxt = `Gastos essenciais do mês: ${brl(ess)} (moradia, alimentação, transporte, saúde, educação e dívidas). Referência de reserva: de 3 a 6 meses, ou seja, ${brl(t3)} a ${brl(t6)}. É uma referência, não uma regra.`;
    reserveTxt += reserve > 0 ? ` Você informou ${brl(reserve)} (cobre ${(reserve / ess).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} meses).` : " Você ainda não informou quanto já tem guardado.";
    if (falta > 0 && sobra > 0) reserveTxt += ` Com a sobra deste mês de ${brl(sobra)}, faltando ${brl(falta)} para os 6 meses, levaria cerca de ${Math.ceil(falta / sobra)} meses (hipótese: a sobra se repete).`;
    else if (falta > 0) reserveTxt += ` Faltam ${brl(falta)} para os 6 meses.`;
    else reserveTxt += " Você já chegou perto da referência de 6 meses.";
  } else reserveTxt = "Lance as despesas do mês para calcular a sua reserva de referência (3 a 6 meses de gastos essenciais).";
  const st1 = hasDebt ? `<span class="chip att">Há parcelas lançadas</span>` : `<span class="chip ok">Sem dívidas lançadas</span>`;
  const st2 = ess > 0 && reserve < ess * 6 ? `<span class="chip att">Em construção</span>` : `<span class="chip ok">${ess > 0 ? "Referência atingida" : "Sem dados"}</span>`;
  return `${aiCard(c, prev)}<section class="card"><h2>Onde melhorar</h2>
      ${tips.length ? tips.map(t => `<div class="tip"><div class="row"><h3>${esc(t.title)}</h3><span class="gain num">~${brl(t.gain)}/mês</span></div><div class="calc">${esc(t.calcTxt)}</div><div class="step"><b>Primeiro passo:</b> ${esc(t.step)}</div></div>`).join("") : `<div class="empty">Lance receitas e despesas deste mês para ver sugestões.</div>`}
      <div class="muted">Ordenadas pelo efeito em reais por mês. Os valores marcados como estimativa dependem de você conseguir o corte indicado.</div></section>
    <section class="card"><h2>Para onde vai a sobra</h2>
      <div class="steps">
        <div class="stp"><div class="n">1</div><div><h3>Dívida cara primeiro</h3><p>Rotativo do cartão, cheque especial e empréstimo pessoal costumam ter juros bem acima de qualquer rendimento. Quitar ou renegociar vem antes de investir.</p>${st1}</div></div>
        <div class="stp"><div class="n">2</div><div><h3>Reserva de emergência</h3><p>${esc(reserveTxt)}</p><p>Onde guardar: Tesouro Selic, CDB com liquidez diária ou conta remunerada de baixo risco. Aqui importa mais a segurança e poder resgatar rápido do que o rendimento.</p>${st2}</div></div>
        <div class="stp"><div class="n">3</div><div><h3>Metas de 1 a 5 anos</h3><p>Renda fixa, como Tesouro prefixado ou IPCA+, CDB, LCI e LCA. Compare prazo, liquidez, imposto de renda e a cobertura do FGC, que tem limite.</p></div></div>
        <div class="stp"><div class="n">4</div><div><h3>Longo prazo (mais de 5 anos)</h3><p>Diversifique. Renda variável, como ações e fundos, só depois da reserva pronta e aceitando que o valor oscila.</p></div></div>
      </div>
      <form id="reserveForm" class="inline" novalidate><label style="margin:0">Quanto você já tem de reserva (R$)<input id="r-val" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${reserve ? (reserve / 100).toFixed(2).replace(".", ",") : ""}"></label><button class="ghost" type="submit" style="align-self:end;height:46px">Salvar</button></form>
      <div class="disc">Orientação geral e educativa, não é recomendação individual. Cada pessoa tem objetivos e riscos diferentes. Para decisões grandes, como financiamentos, investimentos ou renegociações, procure um profissional.</div>
    </section>`;
}

let rowX = "";
function itemRow(t) {
  const late = t.planned && t.date < today();
  const multi = store.accounts.length > 1, open = rowX === t.id;
  const tags = `${t.card && cardById(t.card) ? `<span class="tag cc">cartão ${esc(cardById(t.card).name)} · fatura ${invLabel(t.inv)}</span>` : ""}${t.recId ? `<span class="tag">recorrente</span>` : ""}${t.pay && !t.card ? `<span class="tag">${esc(t.pay)}</span>` : ""}${t.pg ? (() => { const f = famOf(t); return `<span class="tag">${t.planned ? `parcial: ${brl(f.paid)} pagos de ${brl(f.total)}` : f.rest ? `parte de ${brl(f.total)} · falta ${brl(f.rest)}` : `parte de ${brl(f.total)}, quitado`}</span>`; })() : ""}${late ? `<span class="tag" style="color:var(--out);border-color:var(--out)">vencida</span>` : ""}${(() => { const z = stOf(t, today()); return z && z.k !== "late" ? `<span class="tag st-${z.k}">${z.txt}</span>` : ""; })()}${t.ex ? `<span class="tag">exemplo</span>` : ""}`;
  const sk = (stOf(t, today()) || {}).k;
  return `<div class="item${sk ? " sb-" + (sk === "late" ? "late" : sk) : ""}">
      <button class="rowbtn" data-rx="${t.id}" aria-expanded="${open}" aria-label="Opções do lançamento"><div class="d">${esc(t.desc || t.cat)}</div>
        <div class="m">${fmtDate(t.date)} · ${esc(t.cat)}${multi ? " · " + esc(accName(accOf(t))) : ""}${tags}</div></button>
      <div class="a num ${t.type === "in" ? "pos" : "neg"}">${t.type === "in" ? "+" : "−"}${brl(t.cents)}</div>
      ${!t.planned && !open && stOf(t, today()) && stOf(t, today()).k === "fut" ? `<div class="acts"><button class="ghost" data-x="futprog:${t.id}" style="padding:4px 10px;font-size:13px">${t.type === "in" ? "Ainda não recebi: programar" : "Ainda não paguei: programar"}</button></div>` : ""}
      ${t.planned && !open ? `<div class="acts"><button class="ghost" data-baixa="${t.id}" style="padding:4px 10px;font-size:13px">${t.type === "in" ? "Dar baixa (recebi)" : "Dar baixa (paguei)"}</button></div>` : ""}
      ${open ? `<div class="acts" style="flex-wrap:wrap"><select class="catsel" data-cat="${t.id}" aria-label="Categoria">${catOpts(t.type === "in" ? catsIn() : catsOut(), t.cat)}</select>
      ${multi ? `<select class="catsel" data-acc="${t.id}" aria-label="Conta">${accOptions(accOf(t))}</select>` : ""}
      ${t.type === "out" ? `<button class="tag" data-fix="${t.id}" aria-label="Alternar entre fixa e variável">${t.fixed ? "fixa" : "variável"}</button>` : ""}
      ${t.planned ? `<button class="ghost" data-baixa="${t.id}" style="padding:4px 10px;font-size:13px">${t.type === "in" ? "Dar baixa (recebi)" : "Dar baixa (paguei)"}</button>` : ""}
      <button class="ghost" data-edit="${t.id}" style="padding:4px 10px;font-size:13px">Editar</button>
      <button class="del ${armed === t.id ? "sure" : ""}" data-del="${t.id}" style="grid-column:auto">${armed === t.id ? "Toque para confirmar" : "Apagar"}</button></div>` : ""}
    </div>`;
}
function viewLanc(c) {
  const cur = today().slice(0, 7), now = today();
  const planned = store.tx.filter(t => t.planned && (txMonth(t) === ym || (ym === cur && t.date < now))).sort((a, b) => a.date.localeCompare(b.date));
  const later = store.tx.filter(t => !t.planned && t.card && t.inv && t.inv > ym && t.date.startsWith(ym));
  const laterNote = later.length ? `<div class="info">${later.length === 1 ? "1 compra no cartão feita neste mês ficou" : later.length + " compras no cartão feitas neste mês ficaram"} para a fatura de ${invLabel(later.map(t => t.inv).sort()[0])} (${brl(sum(later, t => t.cents))}). Elas contam como despesa do mês da fatura. <button class="link" data-m="${monthDiff(ym, later.map(t => t.inv).sort()[0])}">Ver esse mês</button></div>` : "";
  const list = [...c.tx].sort((a, b) => b.date.localeCompare(a.date)).map(itemRow).join("");
  return `${flash ? `<div class="info">${esc(flash)}</div>` : ""}${laterNote}
    <section class="card"><h2>Lançar por documento</h2><div class="muted">Escolha um comprovante, boleto, nota ou fatura (PDF ou foto). O app lê valor, data, favorecido e forma de pagamento e abre o lançamento já preenchido para você conferir.</div><button class="save" data-x="doc">Escolher documento</button><button class="ghost" data-x="msg">Colar mensagem do banco</button><div class="muted">Dica: no celular, compartilhe a notificação ou o SMS do banco direto para o Lança Fácil (aparece no menu Compartilhar, depois de instalar o app).</div></section>
    ${invCard()}
    ${planned.length ? `<section class="card"><h2>Previstos (ainda não pagos)</h2><div class="list">${planned.map(itemRow).join("")}</div><div class="muted">Ao dar baixa, o lançamento passa a contar no saldo e na conta escolhida.</div></section>` : ""}
    <section class="card"><h2>Lançamentos</h2><div class="list">${list || `<div class="empty">Nada lançado neste mês. Use os botões abaixo.</div>`}</div>${list ? `<div class="muted">Toque em um lançamento para ver as opções: categoria, conta, editar e apagar.</div>` : ""}</section>`;
}

function viewPlano(c) {
  const rows = catsOut().map((k, i) => { const lim = store.budgets[k] || 0, sp = c.byCat[k] || 0;
    return `<label>${esc(k)} <span class="muted" style="text-transform:none;letter-spacing:0">· gasto no mês: ${brl(sp)}</span><input id="b-${i}" inputmode="decimal" placeholder="Sem limite" autocomplete="off" value="${lim ? (lim / 100).toFixed(2).replace(".", ",") : ""}"></label>`; }).join("");
  const recs = store.recurring.map(r => `<div class="rec"><div><div class="d" style="font-weight:500">${esc(r.desc || r.cat)}</div><div class="m muted">${r.type === "in" ? "Receita" : "Despesa"} · ${esc(r.cat)} · todo dia ${r.day}${r.plan ? " · previsão" : ""} · desde ${fmtDate(r.start + "-01").slice(3)}</div></div><div class="a num ${r.type === "in" ? "pos" : "neg"}" style="text-align:right;font-weight:600;font-size:14px">${brl(r.cents)}</div><div class="acts"><button class="del ${armed === r.id ? "sure" : ""}" data-delrec="${r.id}" style="grid-column:auto">${armed === r.id ? "Toque para confirmar" : "Parar de repetir"}</button></div></div>`).join("");
  const usage = id => store.tx.some(t => accOf(t) === id) || store.recurring.some(r => r.acc === id) || store.cards.some(c => c.acc === id) || store.bills.some(b => billPays(b).some(q => q.acc === id));
  const accs = store.accounts.map(a => `<div class="rec"><div><div class="d" style="font-weight:500">${esc(a.name)}</div><div class="m muted">${esc(a.type)} · saldo inicial ${brl(a.opening)}</div></div><div class="acts"><button class="del ${armed === a.id ? "sure" : ""}" data-delacc="${a.id}" style="grid-column:auto"${store.accounts.length < 2 || usage(a.id) ? " disabled" : ""}>${armed === a.id ? "Toque para confirmar" : usage(a.id) ? "Tem lançamentos" : "Remover"}</button></div></div>`).join("");
  return `<section class="card more"><h2>Contas</h2>
      <div class="muted">Cadastre de onde o dinheiro sai e onde ele entra: conta corrente, carteira, cartão. Ao lançar, você escolhe a conta, e o Resumo mostra o saldo de cada uma.</div>
      ${accs}
      <form id="accForm" class="more" novalidate><label>Nome da conta<input id="a-name" maxlength="30" placeholder="Ex.: Banco, Carteira, Cartão" autocomplete="off"></label>
        <div class="two"><label>Tipo<select id="a-type">${ACC_TYPES.map(x => `<option>${x}</option>`).join("")}</select></label><label>Saldo inicial (R$)<input id="a-open" inputmode="decimal" placeholder="0,00" autocomplete="off"></label></div>
        <div class="err" id="accerr"></div><button class="ghost" type="submit">Adicionar conta</button></form></section>
    ${cardsPlano()}
    <section class="card more"><h2>Orçamento por categoria</h2>
      <div class="muted">Defina um limite mensal. O app avisa quando você chegar a 80% e quando passar do limite. Comece pelas categorias que mais pesam.</div>
      <form id="budgetForm" class="more" novalidate>${rows}<button class="save" type="submit">Salvar orçamento</button></form>
      ${flash ? `<div class="info">${esc(flash)}</div>` : ""}</section>
    <section class="card"><h2>Lançamentos recorrentes</h2>
      ${recs || `<div class="empty">Nenhum ainda. Aluguel, escola e assinaturas entram sozinhos todo mês quando você cadastra aqui.</div>`}
      <div class="two"><button class="ghost" data-newrec="out">+ Despesa que repete</button><button class="ghost" data-newrec="in">+ Receita que repete</button></div>
      <div class="muted">O lançamento aparece no dia escolhido de cada mês. Se for um mês antigo, o app preenche os meses desde então.</div></section>`;
}

function impView() {
  if (!imp) return "";
  const hdr = imp.rows[0], opts = (sel) => hdr.map((h, i) => `<option value="${i}"${i === sel ? " selected" : ""}>${esc(imp.hasHeader ? h || "Coluna " + (i + 1) : "Coluna " + (i + 1))}</option>`).join("");
  const rows = impRows(), exist = new Set(store.tx.map(t => [t.date, t.cents, t.type, (t.desc || "").toLowerCase()].join("|")));
  const fresh = rows.filter(r => !exist.has([r.date, r.cents, r.type, r.desc.toLowerCase()].join("|")));
  const tin = sum(fresh.filter(r => r.type === "in"), r => r.cents), tout = sum(fresh.filter(r => r.type === "out"), r => r.cents);
  return `<div class="two"><label>Data<select data-imp="date">${opts(imp.map.date)}</select></label><label>Valor<select data-imp="val">${opts(imp.map.val)}</select></label></div>
    <label>Descrição<select data-imp="desc">${opts(imp.map.desc)}</select></label>
    <label>Conta do extrato<select data-imp="acc">${accOptions(imp.acc || store.lastAcc || store.accounts[0].id)}</select></label>
    <label style="grid-template-columns:auto 1fr;align-items:center;text-transform:none;letter-spacing:0"><input type="checkbox" data-imp="invert" style="width:auto"${imp.invert ? " checked" : ""}> Inverter sinal (se as compras aparecem como positivas)</label>
    <div class="tbl"><table><tr><th>Data</th><th>Descrição</th><th>Valor</th><th>Categoria</th></tr>${fresh.slice(0, 5).map(r => `<tr><td>${fmtDate(r.date)}</td><td>${esc(r.desc.slice(0, 22))}</td><td>${r.type === "in" ? "+" : "−"}${brl(r.cents)}</td><td>${esc(r.cat)}</td></tr>`).join("")}</table></div>
    <div class="muted">${fresh.length} lançamentos novos (${rows.length - fresh.length} já existiam). Receitas ${brl(tin)}, despesas ${brl(tout)}. Mostrando os 5 primeiros.</div>
    <button class="save" id="doImp" style="height:46px"${fresh.length ? "" : " disabled"}>Importar ${fresh.length} lançamentos</button>`;
}

function legacyCard() {
  if (!CLOUD) return ""; const lg = findLegacy(); if (!lg.found) return "";
  return `<section class="card more"><h2>Dados antigos deste aparelho</h2><div class="muted">Encontrei lançamentos do app anterior neste aparelho. Dá para juntar com os da sua conta, sem apagar nada que já está nela.</div>
    <form id="legacyMerge" class="more" novalidate>${lg.k2 ? pwField("m-pw", "Senha que você usava antes neste aparelho", "current-password") : ""}<div class="err" id="gerr">${esc(flash)}</div><button class="save" type="submit" id="gbtn">Trazer para a minha conta</button></form></section>`;
}
function viewAjustes() {
  return `${assinCard()}${installCard()}${legacyCard()}${lgpdCard()}${CLOUD ? cloudSecurity() : `<section class="card more"><h2>Segurança</h2>
      ${key ? `<div class="muted">O app bloqueia sozinho depois de 5 minutos sem uso, ou 1 minuto depois de você sair dele.</div>
      <button class="ghost" data-act="lock">Bloquear agora</button>
      <form id="chgpw" class="more" novalidate>
        ${pwField("c-pw", "Nova senha", "new-password")}
        ${pwField("c-pw2", "Repita a nova senha", "new-password")}
        <button class="ghost" type="submit">Trocar senha</button>
      </form>` : `<div class="alert">Este navegador não permite proteger com senha. Seus dados não estão criptografados.</div>`}
      <div class="err" id="gerr">${esc(flash)}</div>
      <div class="disc"><b>O que a senha protege:</b> os seus lançamentos ficam criptografados neste aparelho. Quem pegar o seu celular não consegue ler sem a senha.<br><b>O que ela não faz:</b> o endereço do app é aberto, então qualquer pessoa pode abrir a tela de senha, mas sem ver seus dados, que não saem do seu aparelho. Para controlar quem pode usar o app, como em um produto com assinantes, será preciso login em servidor.</div>
    </section>`}
    <section class="card more"><h2>Assistente Claude</h2>
      <div class="muted">Conecte o seu servidor para ter análises do Claude e leitura de foto de nota. Veja o passo a passo no arquivo SERVIDOR.md do repositório. O código fica guardado criptografado neste aparelho.</div>
      <form id="aiCfg" class="more" novalidate>
        <label>Endereço do servidor<input id="ai-url" inputmode="url" autocapitalize="off" placeholder="https://seu-site.netlify.app" value="${esc(store.ai.url)}"></label>
        <label>Código de acesso<input id="ai-code" type="password" autocomplete="off" value="${esc(store.ai.code)}"></label>
        <button class="ghost" type="submit">Salvar conexão</button>
      </form></section>
    <section class="card more"><h2>Importar extrato (CSV)</h2>
      <div class="muted">Baixe o extrato do banco em CSV e escolha o arquivo aqui. A leitura acontece no seu aparelho, nada é enviado.</div>
      <input type="file" id="csvfile" accept=".csv,.txt,text/csv,text/plain">
      <div id="imp">${impView()}</div></section>
    <section class="card more"><h2>Backup</h2>
      <div class="muted">${store.lastBackup ? "Último backup em " + new Date(store.lastBackup).toLocaleDateString("pt-BR") + "." : "Você ainda não fez backup."} ${CLOUD ? "Seus dados já ficam na nuvem. O arquivo é uma cópia extra para a pasta de downloads e não tem senha, guarde com cuidado." : "O arquivo vai para a pasta de downloads do aparelho e é protegido pela sua senha atual. O app não consegue gravar sozinho em segundo plano, então ele lembra você a cada 7 dias."}</div>
      <button class="save" id="bkNow" style="height:46px">Baixar backup (arquivo)</button>
      <label>Restaurar de um arquivo<input type="file" id="bkfile" accept=".json,application/json,text/plain"></label>
      <div id="bkmsg" class="muted"></div>
      <div class="two"><button class="ghost" id="copyBk">Copiar como texto</button><button class="ghost" id="showRs">Colar texto</button></div>
    </section>`;
}

/* quadro de 3 meses na tela inicial: mês anterior, mês em exibição e próximo */
function fc3() {
  const td = today(), cur = td.slice(0, 7), brlR = v => "R$ " + Math.round(v / 100).toLocaleString("pt-BR"), sg = v => (v < 0 ? "−" : "") + brlR(Math.abs(v));
  const cols = [-1, 0, 1].map(k => { const m = shift(ym, k), f = monthFc(m), past = m < cur, here = m === cur;
    const tag = k === 0 ? (here ? "este mês" : "em exibição") : here ? "" : "";
    const note = past ? (f.pOut || f.pIn ? `${f.pOut ? `<b class="neg">${brlR(f.pOut)}</b> a pagar em aberto` : ""}${f.pOut && f.pIn ? " · " : ""}${f.pIn ? `<b class="pos">${brlR(f.pIn)}</b> a receber em aberto` : ""}` : "tudo baixado")
      : (f.pOut || f.pIn ? `previsto: ${f.pOut ? `<b class="neg">${brlR(f.pOut)}</b> a pagar` : ""}${f.pOut && f.pIn ? " · " : ""}${f.pIn ? `<b class="pos">${brlR(f.pIn)}</b> a receber` : ""}` : "nada programado");
    const lab = `<span class="label">${MES3[Number(m.slice(5)) - 1]}/${m.slice(2, 4)}${tag ? " · " + tag : ""}</span>`;
    const body = `${lab}<div class="r"><span>Receitas</span><b class="num pos">${brlR(f.inc)}</b></div><div class="r"><span>Despesas</span><b class="num neg">${brlR(f.out)}</b></div><div class="r s"><span>Saldo${past ? "" : " previsto"}</span><b class="num ${f.bal < 0 ? "neg" : ""}">${sg(f.bal)}</b></div><div class="sub">${note}</div>`;
    return k === 0 ? `<div class="m on">${body}</div>` : `<button type="button" class="m" data-m="${k}" aria-label="Ir para ${monthLabel(m)}">${body}</button>`; });
  const any = [-1, 0, 1].some(k => { const f = monthFc(shift(ym, k)); return f.pOut || f.pIn; });
  return `<div class="fc"><div class="label">Mês passado, este mês e próximo</div><div class="fc3">${cols.join("")}</div>
    <div class="muted">Receitas e despesas somam o que já foi lançado mais o que está programado (inclui contas que se repetem todo mês e faturas de cartão). Valores em reais inteiros. Toque no mês vizinho para abrir.${any ? "" : " Para programar uma conta futura, escolha “Vou pagar” ou “Vou receber” ao lançar: ela aparece em Contas em aberto e você dá baixa quando acontecer."}</div></div>`;
}
function render() {
  $("bottom").hidden = mode !== "app";
  const app = $("app");
  if (mode === "setup") { app.innerHTML = setupView(); setTimeout(() => $("s-pw") && $("s-pw").focus(), 50); return; }
  if (mode === "boot") { app.innerHTML = `<div class="gate"><div class="logo">${LOGO}</div><p>Carregando…</p></div>`; return; }
  if (mode === "auth") { app.innerHTML = authView_(); setTimeout(() => $("a-email") ? $("a-email").focus() : $("a-pw") && $("a-pw").focus(), 50); return; }
  if (mode === "migrate") { app.innerHTML = migrateView(); return; }
  if (mode === "paywall") { app.innerHTML = paywallView(); return; }
  if (mode === "pin") { app.innerHTML = pinView(); setTimeout(() => $("p-pin") && $("p-pin").focus(), 50); return; }
  if (mode === "lock") { app.innerHTML = lockView(); setTimeout(() => $("u-pw") && $("u-pw").focus(), 50); return; }
  if (mode !== "app") { app.innerHTML = ""; return; }
  const c = calc(ym), prev = calc(shift(ym, -1));
  const rate = c.inc > 0 ? c.bal / c.inc : null;
  const cardTx = c.tx.filter(t => t.card && t.type === "out"), cardOutM = sum(cardTx, t => t.cents), cardInvs = [...new Set(cardTx.map(t => t.inv))].sort();
  const fixedShare = c.inc > 0 ? c.fixed / c.inc : null;
  const tabs = [["resumo", "Resumo"], ["simular", "Simular"], ["metas", "Metas"], ["lanc", "Lançar"], ["mais", "Mais"]];
  const subs = [["dicas", "Dicas"], ["plano", "Plano"], ["ajustes", "Ajustes"]]; if (assin && assin.admin) subs.push(["admin", "Clientes"]);
  const moreBody = sub === "dicas" ? viewDicas(c, prev) : sub === "plano" ? viewPlano(c) : sub === "admin" && assin && assin.admin ? viewAdmin() : viewAjustes();
  const body = tab === "resumo" ? viewResumo(c, prev, rate) : tab === "simular" ? viewSimular() : tab === "metas" ? viewMetas() : tab === "lanc" ? viewLanc(c) : `<div class="tabs sub" style="grid-template-columns:repeat(${subs.length},1fr)">${subs.map(t => `<button data-sub="${t[0]}" aria-selected="${sub === t[0]}">${t[1]}</button>`).join("")}</div>${moreBody}`;
  app.innerHTML = `${topbar()}
    ${assinBanner()}
    ${!store.example && store.tx.length && Date.now() - store.lastBackup > 7 * 864e5 ? `<div class="banner"><span>${store.lastBackup ? "Faz mais de 7 dias do último backup." : "Você ainda não fez backup dos seus dados."}</span><button id="bkNow">Baixar agora</button></div>` : ""}
    ${store.example ? `<div class="banner"><span>Estes são dados de exemplo. Apague para começar com os seus.</span><button id="clearEx">Apagar exemplos</button></div>` : ""}
    <div class="balance"><div class="in">
      <div class="head"><div style="min-width:0"><div class="label">Saldo do mês</div><div class="big num ${c.bal < 0 ? "neg" : ""}">${c.bal < 0 ? "−" : ""}${brl(Math.abs(c.bal))}</div></div>${ring(rate)}</div>
      <div class="split"><div><div class="label">Receitas</div><div class="v num pos">${brl(c.inc)}</div></div><div><div class="label">Despesas</div><div class="v num neg">${brl(c.out)}</div></div></div>
      ${c.adv.filter(a => a.kind === "pay").length ? `<div class="muted" style="margin-top:8px">Inclui <b class="num">${brl(sum(c.adv.filter(a => a.kind === "pay"), a => a.cents))}</b> pagos antes do vencimento de fatura(s) de ${[...new Set(c.adv.filter(a => a.kind === "pay").map(a => a.card + " " + invLabel(a.inv)))].join(", ")}. Esse valor já foi descontado da fatura.</div>` : ""}
      ${c.adv.filter(a => a.kind === "red").length ? `<div class="muted" style="margin-top:8px">A fatura de ${[...new Set(c.adv.filter(a => a.kind === "red").map(a => a.card + " " + invLabel(a.inv)))].join(", ")} já foi reduzida em <b class="num">${brl(sum(c.adv.filter(a => a.kind === "red"), a => a.cents))}</b> por pagamento antecipado.</div>` : ""}
      ${cardOutM ? `<div class="muted" style="margin-top:8px">Inclui <b class="num">${brl(cardOutM)}</b> de compras no cartão (fatura${cardInvs.length > 1 ? "s" : ""} de ${cardInvs.map(invLabel).join(", ")}).</div>` : ""}
      ${fc3()}
    </div></div>
    <div class="tabs" role="tablist">${tabs.map(t => `<button role="tab" data-tab="${t[0]}" aria-selected="${tab === t[0]}">${t[1]}</button>`).join("")}</div>
    ${body}
    <div class="muted verfoot">Lança Fácil · versão ${APP_VER}</div>`;
  updBadge();
  if (pendingShare && !$("modal").innerHTML) { const sh = pendingShare; pendingShare = ""; setTimeout(() => { if (mode === "app") msgFinish(sh); }, 0); }
  if (!store.prefs.onboarded && !onbShown && !$("modal").innerHTML) { onbShown = true; setTimeout(() => { if (mode === "app") onbOpen(1); }, 0); }
}

/* ---------- lançamento ---------- */
function openSheet(type, pre = {}, editId = null) {
  const isOut = type === "out", ed = editId ? store.tx.find(x => x.id === editId) : null;
  if (editId && !ed) return;
  let fixed = !!pre.fixed || (!!pre.repeat && isOut), repeat = !!pre.repeat && !ed, planned = !!pre.planned && !pre.card && !pre.credit, useCard = isOut && ((!!pre.card && !!cardById(pre.card)) || !!pre.credit);
  let recAll = false, sibAll = false, sched = true, dueTouched = false, schedTouched = false, accTouched = !!pre.acc, planTouched = !!ed || pre.planned !== undefined;
  const recT = ed && ed.recId ? store.recurring.find(r => r.id === ed.recId) : null;
  const sibs = ed && ed.parc ? store.tx.filter(x => x.id !== ed.id && x.parc && x.parc.grp === ed.parc.grp) : [];
  const cardSel = useCard && cardById(pre.card) ? pre.card : (cardById(store.lastCard) ? store.lastCard : (store.cards[0] || {}).id || "__new");
  const cardOpts = sel => store.cards.map(c => `<option value="${c.id}"${c.id === sel ? " selected" : ""}>${esc(c.name)}</option>`).join("") + `<option value="__new"${sel === "__new" ? " selected" : ""}>＋ Cadastrar novo cartão…</option>`;
  const accSel = accValid(pre.acc || store.lastAcc || store.accounts[0].id);
  const parOpts = Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}">${i === 0 ? "À vista (1x)" : (i + 1) + "x"}</option>`).join("");
  const sh = (id, on, disp = "") => { const el = $(id); if (el) el.style.display = on ? disp : "none"; };
  const cl = x => x.trim().replace(/\s+/g, " ");
  $("modal").innerHTML = `
  <div class="scrim" id="scrim"><form class="sheet" id="form" novalidate>
    <h2>${ed ? (isOut ? "Editar despesa" : "Editar receita") : (isOut ? "Nova despesa" : "Nova receita")}</h2>
    ${!ed && SR ? `<div class="mic"><button type="button" class="ghost" id="mic">Falar o lançamento</button></div><div class="muted" id="micmsg">Ex.: "gastei 45 reais no mercado". O reconhecimento de voz do navegador pode enviar o áudio ao serviço do fabricante.</div>` : ""}
    ${!ed ? `<div class="mic"><button type="button" class="ghost" id="docBtn">Ler documento (PDF ou foto)</button><button type="button" class="ghost" id="msgBtn">Colar mensagem do banco</button></div>` : ""}
    ${pre.note ? `<div class="info">${esc(pre.note)}</div>` : ""}
    <label>Valor (R$)<input class="amount" id="f-val" inputmode="decimal" placeholder="0,00" autocomplete="off" value="${esc(pre.val || "")}"></label>
    <div class="muted" id="parinfo" style="display:none"></div>
    <label>Descrição<input id="f-desc" placeholder="${isOut ? "Ex.: Mercado, Aluguel" : "Ex.: Salário, Venda"}" autocomplete="off" value="${esc(pre.desc || "")}"></label>
    ${isOut ? `<div><div class="muted" style="margin-bottom:4px">Como foi pago</div><div class="seg"><button type="button" id="b-cash" aria-pressed="${!useCard}">À vista (Pix, débito, dinheiro)</button><button type="button" id="b-cred" aria-pressed="${useCard}">Cartão de crédito</button></div></div>
    <label id="paybox">Forma de pagamento<select id="f-pay">${payOptions(payOf(pre.pay))}</select></label>
    <div id="cardbox" style="display:none;flex-direction:column;gap:12px">
      <label>Cartão<select id="f-card">${cardOpts(cardSel)}</select></label>
      <div id="newcard" style="display:none;flex-direction:column;gap:10px"><label>Nome do cartão<input id="nc-name" maxlength="24" placeholder="Ex.: Nubank, Itaú Visa" autocomplete="off"></label>
        <div class="two"><label>Dia do fechamento<input id="nc-close" inputmode="numeric" maxlength="2" placeholder="Ex.: 25" autocomplete="off"></label><label>Dia do vencimento<input id="nc-due" inputmode="numeric" maxlength="2" placeholder="Ex.: 5" autocomplete="off"></label></div></div>
      <div class="two"><label id="parlbl">Parcelas<select id="f-par">${parOpts}</select></label><label>Vencimento da fatura<input type="date" id="f-due"></label></div>
      <div class="info" id="invinfo"></div>
      <button type="button" class="toggle" id="b-sched" aria-pressed="true">Agendar o pagamento da fatura</button>
    </div>` : ""}
    <div class="two">
      <label>Categoria<select id="f-cat">${catOpts(isOut ? catsOut() : catsIn(), pre.cat)}<option value="__new">＋ Nova categoria…</option></select></label>
      <label>Data<input type="date" id="f-date" value="${/^\d{4}-\d{2}-\d{2}$/.test(pre.date || "") ? pre.date : today()}"></label>
    </div>
    <div id="plannedbox"><div class="muted" style="margin-bottom:4px">Situação</div><div class="seg"><button type="button" id="b-done" aria-pressed="${!planned}">${isOut ? "Já paguei" : "Já recebi"}</button><button type="button" id="b-plan" aria-pressed="${planned}">${isOut ? "Vou pagar (programar)" : "Vou receber (programar)"}</button></div><div class="info" id="planinfo" style="display:none"></div></div>
    <input id="newcat" maxlength="24" placeholder="Nome da nova categoria" autocomplete="off" style="display:none">
    <label><span id="acclabt">${isOut ? "Sai da conta" : "Entra na conta"}</span><select id="f-acc">${accOptions(accSel)}<option value="__new">＋ Nova conta…</option></select></label>
    <input id="newacc" maxlength="30" placeholder="Nome da nova conta" autocomplete="off" style="display:none">
    ${isOut ? `<div><div class="muted" style="margin-bottom:4px">Esta despesa é</div><div class="seg"><button type="button" id="b-var" aria-pressed="${!fixed}">Variável</button><button type="button" id="b-fix" aria-pressed="${fixed}">Fixa</button></div></div>` : ""}
    ${ed ? "" : `<button type="button" class="toggle" id="b-rep" aria-pressed="${repeat}">Repetir todo mês neste dia</button>`}
    ${ed ? "" : `<div class="info" id="repinfo" style="display:none">Conta que muda de valor todo mês, como luz, água ou internet? Informe o valor médio e deixe como previsão. Quando a fatura chegar, toque em Dar baixa e informe o valor real: só aquele mês muda, o valor médio continua para os próximos.<button type="button" class="ghost" id="b-avg" style="margin-top:8px">Usar como previsão (valor médio)</button></div>`}
    ${recT ? `<button type="button" class="toggle" id="b-recall" aria-pressed="false">Aplicar também aos próximos meses deste lançamento que se repete</button>` : ""}
    ${sibs.length ? `<button type="button" class="toggle" id="b-sibs" aria-pressed="false">Aplicar às outras ${sibs.length} parcelas (mesmo valor, categoria, conta e cartão)</button>` : ""}
    <div class="err" id="err"></div>
    <button class="save" type="submit">${ed ? "Salvar alterações" : "Salvar"}</button>
    <button class="ghost" type="button" id="cancel">Cancelar</button>
  </form></div>`;
  const pr = (id, v) => { const el = $(id); if (el) el.setAttribute("aria-pressed", v); };
  const setPlan = (v, touch) => {
    planned = v; if (touch) planTouched = true; pr("b-plan", v); pr("b-done", !v);
    const dt = $("f-date") ? $("f-date").value : "", late = !v && !!ed && !useCard && dt > today();
    const pi = $("planinfo"); if (pi && late) { pi.style.display = ""; pi.textContent = isOut ? "Esta data é futura e a despesa está contando como já paga. Se ainda não pagou, toque em “Vou pagar (programar)” e salve: ela fica pendente e você dá baixa no dia." : "Esta data é futura e a receita está contando como já recebida. Se ainda não recebeu, toque em “Vou receber (programar)” e salve: ela fica pendente e você dá baixa quando cair."; return; }
    if (pi && v && ed && ed.planned) { pi.style.display = ""; pi.textContent = isOut ? "Conta programada, ainda não paga. Para registrar o pagamento, toque em “Já paguei”: peço o valor e a data reais e ela sai da lista de contas em aberto." : "Receita programada, ainda não recebida. Para registrar, toque em “Já recebi”: peço o valor e a data reais e ela sai da lista de contas em aberto."; return; }
    if (pi) { pi.style.display = v ? "" : "none"; pi.textContent = isOut ? "Conta programada: não mexe no saldo até você dar baixa. No dia do vencimento ela aparece em Contas em aberto; toque em Dar baixa (paguei) e confirme o valor e a data." : "Receita programada: não entra no saldo até você dar baixa. No dia esperado ela aparece em Contas em aberto; toque em Dar baixa (recebi) quando o dinheiro cair."; }
  };
  const curCard = () => { const v = $("f-card").value; if (v === "__new") { const c = Number($("nc-close").value), d = Number($("nc-due").value); return (c >= 1 && c <= 31 && d >= 1 && d <= 31) ? { id: "__new", close: Math.floor(c), due: Math.floor(d) } : null; } return cardById(v) || null; };
  const refresh = () => {
    sh("cardbox", isOut && useCard, "flex"); sh("paybox", !useCard); sh("plannedbox", !useCard); sh("parlbl", !ed);
    pr("b-cash", !useCard); pr("b-cred", useCard);
    const lab = $("acclabt"); if (lab) lab.textContent = isOut ? (useCard ? "Conta (onde a despesa é classificada e de onde a fatura é paga)" : "Sai da conta") : "Entra na conta";
    const pi = $("parinfo"); if (pi) pi.style.display = "none";
    if (!isOut || !useCard) return;
    sh("newcard", $("f-card").value === "__new", "flex");
    const c = curCard(), date = $("f-date").value, info = $("invinfo");
    if (!c || !date) { info.textContent = c ? "Escolha a data da compra." : "Informe os dias de fechamento e de vencimento do novo cartão."; return; }
    const inv = invOf(c, date), rec = c.id !== "__new" ? billRec(c.id, inv) : null, due0 = rec && rec.due ? rec.due : invDue(c, inv);
    if (!dueTouched) $("f-due").value = due0;
    if (!schedTouched) { sched = rec ? rec.sched !== false : true; pr("b-sched", sched); }
    if (!accTouched && c.id !== "__new") $("f-acc").value = accValid(cardById(c.id).acc);
    info.textContent = `Entra na fatura de ${invLabel(inv)}: fecha em ${fmtDate(invClose(c, inv))} e vence em ${fmtDate(due0)}.` + (rec && billClosed(rec) ? " Atenção: essa fatura já está marcada como paga." : "") + (rec && rec.acc ? ` Ela é paga pela conta ${accName(accValid(rec.acc))}.` : "");
    const n = Number($("f-par").value || 1), cents = parseMoney($("f-val").value);
    if (!ed && n > 1 && cents > 0 && pi) { pi.style.display = ""; pi.textContent = `${n} parcelas de ${brl(Math.floor(cents / n))}${cents % n ? " (a primeira leva os centavos que sobram)" : ""}, cada uma na fatura do mês seguinte.`; }
  };
  if (isOut) {
    $("b-var").onclick = () => { fixed = false; pr("b-var", true); pr("b-fix", false); };
    $("b-fix").onclick = () => { fixed = true; pr("b-fix", true); pr("b-var", false); };
    $("f-desc").addEventListener("input", e => { const h = classify(e.target.value); if (h && catsOut().includes(h) && $("f-cat").value !== "__new") $("f-cat").value = h; });
    $("b-cash").onclick = () => { useCard = false; refresh(); };
    $("b-cred").onclick = () => { useCard = true; setPlan(false, false); refresh(); };
    $("f-card").onchange = refresh;
    ["nc-close", "nc-due", "f-date", "f-par", "f-val"].forEach(id => { $(id).addEventListener("input", refresh); $(id).addEventListener("change", refresh); });
    $("f-due").addEventListener("input", () => { dueTouched = true; });
    $("b-sched").onclick = () => { schedTouched = true; sched = !sched; pr("b-sched", sched); };
  }
  $("f-cat").onchange = () => { sh("newcat", $("f-cat").value === "__new"); if ($("f-cat").value === "__new") $("newcat").focus(); };
  $("f-acc").onchange = () => { accTouched = true; sh("newacc", $("f-acc").value === "__new"); if ($("f-acc").value === "__new") $("newacc").focus(); };
  $("b-plan").onclick = () => setPlan(true, true);
  $("b-done").onclick = () => {
    if (ed && ed.planned) { const v = parseMoney($("f-val").value); $("modal").innerHTML = ""; openBaixa(ed.id, v > 0 ? v : 0); return; }
    setPlan(false, true);
  };
  const autoPlan = () => { if (!planTouched && !useCard && /^\d{4}-\d{2}-\d{2}$/.test($("f-date").value)) setPlan($("f-date").value > today(), false); else setPlan(planned, false); };
  $("f-date").addEventListener("input", autoPlan); $("f-date").addEventListener("change", autoPlan);
  if ($("b-rep")) $("b-rep").onclick = () => { repeat = !repeat; pr("b-rep", repeat); if (isOut && repeat) $("b-fix").click(); sh("repinfo", repeat && !useCard); };
  if ($("b-avg")) $("b-avg").onclick = () => { setPlan(true, true); sh("repinfo", false); };
  if ($("b-recall")) $("b-recall").onclick = () => { recAll = !recAll; pr("b-recall", recAll); };
  if ($("b-sibs")) $("b-sibs").onclick = () => { sibAll = !sibAll; pr("b-sibs", sibAll); };
  if (isOut && pre.par > 1 && !ed) $("f-par").value = String(pre.par);
  refresh(); sh("repinfo", repeat && !useCard); setPlan(planned, false); autoPlan();
  if (SR && $("mic")) $("mic").onclick = () => {
    try {
      const rec = new SR(); rec.lang = "pt-BR"; rec.interimResults = false; rec.maxAlternatives = 1;
      $("micmsg").textContent = "Ouvindo… fale agora."; 
      rec.onresult = ev => { const tr = ev.results[0][0].transcript, p = voiceAll(tr); openSheet(p.type, { ...p, credit: p.pay === "Crédito", repeat }); };
      rec.onerror = () => { $("micmsg").textContent = "Não consegui ouvir. Confira a permissão do microfone e tente de novo."; };
      rec.start();
    } catch (_) { $("micmsg").textContent = "Este navegador não conseguiu iniciar o microfone."; }
  };
  if ($("docBtn")) $("docBtn").onclick = () => docPick();
  if ($("msgBtn")) $("msgBtn").onclick = () => msgOpen();
  $("cancel").onclick = () => { $("modal").innerHTML = ""; };
  $("scrim").addEventListener("click", e => { if (e.target.id === "scrim") $("cancel").click(); });
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const err = m => { $("err").textContent = m; };
    const cents = parseMoney($("f-val").value), date = $("f-date").value;
    if (!cents || cents <= 0) return err("Informe um valor maior que zero. Ex.: 45,90");
    if (!date) return err("Escolha a data.");
    let cat = $("f-cat").value, newCat = "";
    if (cat === "__new") { newCat = cl($("newcat").value); if (!newCat) return err("Digite o nome da nova categoria."); const ex = (isOut ? catsOut() : catsIn()).find(k => k.toLowerCase() === newCat.toLowerCase()); if (ex) { cat = ex; newCat = ""; } else cat = newCat; }
    let accId = $("f-acc").value, newAcc = "";
    if (accId === "__new") { newAcc = cl($("newacc").value); if (!newAcc) return err("Digite o nome da nova conta."); const ex = store.accounts.find(a => a.name.toLowerCase() === newAcc.toLowerCase()); if (ex) { accId = ex.id; newAcc = ""; } }
    let cardId = useCard ? $("f-card").value : "", newCard = null;
    if (useCard) {
      if (cardId === "__new") {
        const nm = cl($("nc-name").value), c = Number($("nc-close").value), d = Number($("nc-due").value);
        if (!nm) return err("Dê um nome ao cartão.");
        if (!(c >= 1 && c <= 31 && d >= 1 && d <= 31)) return err("Informe os dias de fechamento e de vencimento do cartão, de 1 a 31.");
        if (store.cards.some(k => k.name.toLowerCase() === nm.toLowerCase())) return err("Já existe um cartão com esse nome. Escolha-o na lista.");
        newCard = { id: uid(), name: nm, close: Math.floor(c), due: Math.floor(d), acc: "", limit: 0 }; cardId = newCard.id;
      } else if (!cardById(cardId)) return err("Escolha o cartão.");
    }
    const par = useCard && !ed ? Number($("f-par").value || 1) : 1, dueVal = useCard ? $("f-due").value : "";
    if (par > 1 && repeat) return err("Escolha parcelar ou repetir todo mês. Os dois juntos não funcionam.");
    if (useCard && !dueVal) return err("Informe o vencimento da fatura.");
    if (store.example) clearExample();
    const ts = Date.now();
    if (newCat) store.cats[isOut ? "out" : "in"].push(newCat);
    if (newAcc) { accId = uid(); store.accounts.push({ id: accId, name: newAcc, type: ACC_TYPES[0], opening: 0, upd: ts }); }
    if (newCard) { newCard.acc = accId; newCard.upd = ts; store.cards.push(newCard); }
    const card = useCard ? cardById(cardId) : null;
    const touchBill = (inv, first) => {
      const b = billRec(card.id, inv);
      if (!b) ensureBill(card.id, inv, first ? { acc: accId, sched, ...(dueTouched ? { due: dueVal } : {}) } : { acc: accId, sched: true });
      else if (first) { const q = {}; if (dueTouched) q.due = dueVal; if (schedTouched) q.sched = sched; if (Object.keys(q).length) ensureBill(card.id, inv, q); }
    };
    const base = { type, cat, desc: $("f-desc").value.trim(), cents, fixed: isOut ? fixed : false, acc: accId, planned: useCard ? false : planned };
    if (useCard) base.card = cardId;
    const pay = isOut && !useCard ? payOf($("f-pay").value) : "";
    if (pay) base.pay = pay;
    store.lastAcc = accId; if (useCard) store.lastCard = cardId;
    if (ed) {
      const oldMonth = ed.date.slice(0, 7), oldCents = ed.cents, inFam = !!ed.pg && !ed.planned;
      Object.assign(ed, { cents, desc: base.desc, cat, date, acc: accId, fixed: base.fixed, planned: inFam ? false : base.planned, upd: ts });
      if (pay) ed.pay = pay; else delete ed.pay;
      if (inFam) famAdjust(ed, oldCents - cents);
      if (useCard) { ed.card = cardId; ed.inv = invOf(card, date); touchBill(ed.inv, true); } else { delete ed.card; delete ed.inv; }
      if (recT && date.slice(0, 7) !== oldMonth) (recT.skip = recT.skip || []).push(oldMonth);
      if (recT && recAll) {
        Object.assign(recT, { cents, desc: base.desc, cat, acc: accId, fixed: base.fixed, day: Number(date.slice(8)), upd: ts });
        if (useCard) recT.card = cardId; else delete recT.card;
        if (pay) recT.pay = pay; else delete recT.pay;
        store.tx.filter(x => x.recId === recT.id && x.id !== ed.id && x.date > date).forEach(x => {
          const [yy, mm] = x.date.split("-").map(Number); Object.assign(x, { cents, desc: base.desc, cat, acc: accId, fixed: base.fixed, date: x.date.slice(0, 8) + pad2(Math.min(recT.day, daysIn(yy, mm))), upd: ts });
          if (useCard) { x.card = cardId; x.inv = invOf(card, x.date); } else { delete x.card; delete x.inv; }
          if (pay) x.pay = pay; else delete x.pay;
        });
      }
      if (sibAll) sibs.forEach(x => {
        Object.assign(x, { cents, cat, acc: accId, fixed: base.fixed, desc: (descBase(base.desc) || cat) + ` (${x.parc.k}/${x.parc.n})`, upd: ts });
        if (useCard) { x.card = cardId; x.inv = invOf(card, x.date); touchBill(x.inv, false); } else { delete x.card; delete x.inv; }
        if (pay) x.pay = pay; else delete x.pay;
      });
      flash = "Lançamento atualizado.";
    } else if (repeat) {
      const { planned: pl, ...b2 } = base; store.recurring.push({ id: uid(), ...b2, plan: pl, day: Number(date.slice(8)), start: date.slice(0, 7), upd: ts }); applyRecurring(); flash = "Lançamento recorrente criado.";
    } else {
      const grp = par > 1 ? uid() : "", each = Math.floor(cents / par), extra = cents - each * par, d0 = base.desc || cat; let last = null;
      for (let k = 0; k < par; k++) {
        const dt = addMonths(date, k), nt = { id: uid(), date: dt, ...base, cents: each + (k === 0 ? extra : 0), upd: ts };
        if (par > 1) { nt.desc = `${d0} (${k + 1}/${par})`; nt.parc = { n: par, k: k + 1, grp }; }
        if (useCard) { nt.card = cardId; nt.inv = invOf(card, dt); touchBill(nt.inv, k === 0); }
        store.tx.push(nt); last = nt;
      }
      flash = par > 1 ? `Compra parcelada em ${par}x lançada: uma parcela em cada fatura.` : (isOut && !planned && !useCard) ? roundupFor(last).trim() : "";
    }
    save(); ym = date.slice(0, 7);
    $("modal").innerHTML = ""; render();
  });
  if (!pre.val) setTimeout(() => $("f-val").focus(), 50);
}
function parseMoney(s) {
  s = String(s).replace(/[^\d.,]/g, "");
  if (!s) return 0;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, "");
  const n = Number(s);
  return isFinite(n) ? Math.round(n * 100) : 0;
}

let baixaId = null, baixaMode = "full";
function openBaixa(id, cents) {
  const t = store.tx.find(x => x.id === id); if (!t) return; baixaId = id; baixaMode = "full"; const v0 = cents > 0 ? cents : t.cents, fm = famOf(t), inn = t.type === "in";
  $("modal").innerHTML = `<div class="scrim" id="scrim"><form class="sheet" id="baixa" novalidate>
    <h2>${t.type === "in" ? "Dar baixa: recebi" : "Dar baixa: paguei"}</h2><div class="muted">${esc(t.desc || t.cat)} · previsto para ${fmtDate(t.date)}${fm && fm.paid ? ` · já ${inn ? "recebido" : "pago"} ${brl(fm.paid)} de ${brl(fm.total)}, falta ${brl(t.cents)}` : ` · valor ${brl(t.cents)}`}</div>
    <div class="seg"><button type="button" id="x-full" aria-pressed="true">${inn ? "Recebi tudo" : "Paguei tudo"}</button><button type="button" id="x-part" aria-pressed="false">${inn ? "Recebimento parcial" : "Pagamento parcial"}</button></div>
    <label>Valor ${inn ? "recebido" : "pago"} (R$)<input class="amount" id="x-val" inputmode="decimal" value="${(v0 / 100).toFixed(2).replace(".", ",")}"></label><div class="info" id="x-hint" style="display:none"></div>
    <div class="two"><label>Data<input type="date" id="x-date" value="${today()}"></label><label>${t.type === "in" ? "Entrou na conta" : "Saiu da conta"}<select id="x-acc">${accOptions(accOf(t))}</select></label></div>
    ${inn || t.card ? "" : `<label>Forma de pagamento<select id="x-pay">${payOptions(payOf(t.pay))}</select></label>`}
    <div class="err" id="err"></div><button class="save" type="submit">Confirmar baixa</button><button class="ghost" type="button" id="cancel">Cancelar</button></form></div>`;
  $("cancel").onclick = () => { $("modal").innerHTML = ""; };
  $("scrim").addEventListener("click", e => { if (e.target.id === "scrim") $("cancel").click(); });
  const hint = $("x-hint"), upd = () => { const v = parseMoney($("x-val").value); $("x-full").setAttribute("aria-pressed", baixaMode === "full"); $("x-part").setAttribute("aria-pressed", baixaMode === "part");
    let tx = ""; if (v > 0) tx = baixaMode === "part" ? (v < t.cents ? `Depois deste ${inn ? "recebimento" : "pagamento"} ainda falta ${brl(t.cents - v)}, que continua em Contas em aberto.` : `Esse valor ${inn ? "completa o recebimento" : "quita a conta"}.`) : (v < t.cents ? `A conta fica quitada com o valor real de ${brl(v)}. Se foi só uma parte, toque em “${inn ? "Recebimento parcial" : "Pagamento parcial"}”.` : ""); hint.textContent = tx; hint.style.display = tx ? "" : "none"; };
  $("x-full").onclick = () => { baixaMode = "full"; upd(); }; $("x-part").onclick = () => { baixaMode = "part"; upd(); }; $("x-val").addEventListener("input", upd); upd();
}

/* ---------- lançar por documento ---------- */
const DOC_B64_MAX = 3300000;
const readB64 = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => no(new Error("leitura")); r.readAsDataURL(f); });
function docPick() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "application/pdf,image/*,text/plain,.pdf,.txt"; inp.style.display = "none";
  inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) docStart(f); };
  document.body.appendChild(inp); inp.click();
}
const docKind = f => (/pdf/i.test(f.type) || /\.pdf$/i.test(f.name)) ? "pdf" : /^image\//.test(f.type) ? "image" : (/text\/plain/.test(f.type) || /\.txt$/i.test(f.name)) ? "text" : "";
function docModal(html, title) { $("modal").innerHTML = `<div class="scrim" id="scrim"><div class="sheet"><h2>${esc(title || "Ler documento")}</h2>${html}</div></div>`; }
/* ---------- mensagem do banco (colar ou compartilhar) ---------- */
function parseBankMsg(raw) {
  const text = raw.replace(/ /g, " ").replace(/[ \t]+/g, " ").trim(), low = normTxt(text), NUM = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+,\\d{2})";
  let cents = 0;
  for (const m of low.matchAll(new RegExp("r\\$\\s*" + NUM, "g"))) { const before = low.slice(Math.max(0, m.index - 28), m.index); if (/(saldo|limite|disponivel|tarifa)[^.]{0,22}$/.test(before)) continue; cents = parseMoney(m[1]); break; }
  if (!cents) return parseDocText(text);
  const type = /recebeu|recebido|recebida|te enviou|te transferiu|credito em conta|deposito|transferencia recebida|pix recebido/.test(low) ? "in" : "out";
  const STOP = "(?=\\s*(?:[.,;\\n]|$|r\\$|\\bvalor\\b|\\bdia\\b|\\bas\\b|\\bàs\\b|\\d{2}\\/\\d{2}|\\s+(?:no|na|com|usando|via|em|de|valor|ontem|hoje)\\b))";
  let who = "";
  const tryRe = res => { for (const re of res) { const m = text.match(new RegExp(re + STOP, "i")); if (m && m[1].trim().length >= 2) return m[1].trim(); } return ""; };
  if (type === "in") who = tryRe(["(?:recebeu|recebido|recebida)[^.\\n]*?\\bde\\s+([^.\\n,]+?)", "([A-ZÀ-Ú][A-ZÀ-Ú .'-]{2,40}?)\\s+te\\s+(?:enviou|transferiu)"]);
  else who = tryRe(["(?:pix|transfer[eê]ncia|transferiu|pagamento|pagou|enviou)[^.\\n]*?\\bpara\\s+([^.\\n,]+?)", "(?:compra|d[eé]bito|cr[eé]dito|pagamento)[^.\\n]*?\\bem\\s+([^.\\n,]+?)", "\\bem\\s+([A-Z0-9][A-Z0-9 .*&'-]{2,40}?)"]);
  who = who.replace(/\b\d{2}\/\d{2}(\/\d{2,4})?\b/g, "").replace(/\s+/g, " ").trim();
  const desc = who.split(" ").map(w => w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()).join(" ").slice(0, 50);
  let date = today();
  const dm = low.match(/(\d{2})\/(\d{2})(?:\/(\d{2,4}))?/);
  if (/\bontem\b/.test(low)) date = addDaysIso(today(), -1);
  else if (dm) { let y = dm[3] ? Number(dm[3].length === 2 ? "20" + dm[3] : dm[3]) : Number(today().slice(0, 4)); let iso = `${y}-${dm[2]}-${dm[1]}`; if (!dm[3] && iso > addDaysIso(today(), 2)) iso = `${y - 1}-${dm[2]}-${dm[1]}`; if (DATE_OK(iso)) date = iso; }
  const credit = type === "out" && (/credito/.test(low) && !/debito/.test(low));
  const pay = /\bpix\b/.test(low) ? "Pix" : /debito/.test(low) ? "Débito" : credit ? "Crédito" : /boleto/.test(low) ? "Boleto" : "";
  const pm = low.match(/(?:parcelad[oa] em|em)\s*(\d{1,2})\s*(?:x|parcelas)\b|(\d{1,2})\s*x\b/); const par = pay === "Crédito" && pm ? Math.min(24, Number(pm[1] || pm[2]) || 1) : 1;
  const cat = type === "out" ? (classify(desc + " " + low.slice(0, 200)) || "Outros") : incomeCat(desc);
  return { type, cents, date, desc, cat, pay, par, planned: false, conf: "media", how: "" };
}
function msgFinish(t) {
  if (!t || t.replace(/\s/g, "").length < 8) return;
  const d = parseBankMsg(t);
  docFinish(d, "Lido da mensagem do banco. Confira valor, favorecido e data antes de salvar.");
}
function msgOpen(prefill) {
  docModal(`<div class="muted">Cole a notificação ou o SMS do banco (compra, Pix, débito). O app lê o valor, o favorecido e a data. Nada sai do aparelho.</div>
    <label>Mensagem<textarea id="m-txt" rows="5" placeholder="Ex.: Compra aprovada R$ 45,90 em PADARIA PAO QUENTE, 05/12" style="width:100%;font:inherit">${esc(prefill || "")}</textarea></label>
    <div class="err" id="docErr"></div><button class="save" id="m-go">Ler mensagem</button><button class="ghost" id="docCancel">Cancelar</button>`, "Mensagem do banco");
  $("docCancel").onclick = () => { $("modal").innerHTML = ""; };
  $("m-go").onclick = () => { const v = $("m-txt").value; if (v.replace(/\s/g, "").length < 8) { $("docErr").className = "err"; $("docErr").textContent = "Cole o texto da mensagem."; return; } msgFinish(v); };
  setTimeout(() => $("m-txt") && $("m-txt").focus(), 50);
}

function docStart(f) {
  const kind = docKind(f), kb = Math.max(1, Math.round(f.size / 1024));
  if (!kind) { docModal(`<div class="err">Esse tipo de arquivo não é aceito. Use PDF, foto (JPG, PNG) ou texto.</div><button class="ghost" id="docCancel">Fechar</button>`); $("docCancel").onclick = () => { $("modal").innerHTML = ""; }; return; }
  docModal(`<div class="muted">${esc(f.name)} · ${kb} KB</div>
    ${aiReady() ? `<div class="muted">Para ler com o Claude, o documento é enviado ao seu servidor e ao Claude. Ele pode ter CPF, endereço e outros dados pessoais. Não fica guardado no app.</div><button class="save" id="docAI">Ler com o Claude</button>` : ""}
    <button class="${aiReady() ? "ghost" : "save"}" id="docLocal">${kind === "image" ? "Ler a foto neste aparelho" : "Ler neste aparelho"}</button>
    <div class="muted">Nada sai do aparelho. ${kind === "image" ? "Funciona melhor com foto reta, nítida e bem iluminada. Na primeira vez baixa cerca de 5 MB." : "Se o PDF for imagem escaneada, usa reconhecimento de texto (na primeira vez baixa cerca de 5 MB)."} Confira sempre os dados antes de salvar.${aiReady() ? "" : " Leitura melhor: conecte o assistente Claude em Ajustes."}</div>
    <div class="err" id="docErr"></div><button class="ghost" id="docCancel">Cancelar</button>`);
  $("docCancel").onclick = () => { $("modal").innerHTML = ""; };
  const busy = t => { $("docErr").className = "muted"; $("docErr").textContent = t; ["docAI", "docLocal"].forEach(id => { const b = $(id); if (b) b.disabled = true; }); };
  const fail = m => { const e = $("docErr"); if (!e) return; e.className = "err"; e.textContent = m; ["docAI", "docLocal"].forEach(id => { const b = $(id); if (b) b.disabled = false; }); };
  if ($("docAI")) $("docAI").onclick = async () => { busy("Lendo o documento com o Claude…"); try { docFinish(await docViaAI(f, kind), "Lido com o Claude. Confira os dados antes de salvar."); } catch (e) { fail(e.message || "Não consegui ler o documento."); } };
  if ($("docLocal")) $("docLocal").onclick = async () => {
    busy("Lendo o documento neste aparelho…");
    try {
      let t = "", ocr = false;
      if (kind === "image") { t = await ocrFile(f, kind, busy); ocr = true; }
      else if (kind === "pdf") { t = await pdfText(f); if (t.replace(/\s/g, "").length < 20) { t = await ocrFile(f, kind, busy); ocr = true; } }
      else t = await f.text();
      if (t.replace(/\s/g, "").length < 15) throw new Error("Não consegui ler texto nesse arquivo. Tente uma foto mais nítida e reta, ou lance à mão.");
      docFinish(parseDocText(ocr ? ocrFix(t) : t), (ocr ? "Lido por reconhecimento de texto neste aparelho. Pode haver erros: " : "Lido neste aparelho. A leitura é simples: ") + "confira valor, data e favorecido antes de salvar.");
    } catch (e) { fail(e.message || "Não consegui ler o documento."); }
  };
}
/* OCR local (tesseract.js, em vendor/ocr): lê fotos e PDFs escaneados sem enviar nada para fora */
let ocrLib = null;
function loadOCR() {
  if (window.Tesseract) return Promise.resolve();
  return ocrLib || (ocrLib = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = "vendor/ocr/tesseract.min.js"; sc.onload = ok; sc.onerror = () => { ocrLib = null; no(new Error("Não consegui carregar o leitor de texto. Confira a internet e tente de novo.")); }; document.head.appendChild(sc); }));
}
function prepCanvas(src, w, h) {
  const k = Math.min(2.5, 4000 / Math.max(w, h), Math.max(0.5, 1400 / Math.min(w, h))), cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
  const g = cv.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height); g.filter = "grayscale(1) contrast(1.35)"; g.drawImage(src, 0, 0, cv.width, cv.height); return cv;
}
async function ocrFile(f, kind, busy) {
  await loadOCR(); let cv;
  if (kind === "image") {
    cv = await new Promise((ok, no) => { const img = new Image(), u = URL.createObjectURL(f); img.onload = () => { ok(prepCanvas(img, img.naturalWidth, img.naturalHeight)); URL.revokeObjectURL(u); }; img.onerror = () => no(new Error("Não consegui abrir essa imagem.")); img.src = u; });
  } else {
    const pdfjs = await import("./vendor/pdfjs/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", location.href).href;
    let doc; try { doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, enableXfa: false }).promise; } catch (_) { throw new Error("Não consegui abrir esse PDF. Ele pode estar protegido por senha."); }
    try { const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 2 }), raw = document.createElement("canvas"); raw.width = Math.round(vp.width); raw.height = Math.round(vp.height);
      await pg.render({ canvasContext: raw.getContext("2d"), viewport: vp }).promise; cv = prepCanvas(raw, raw.width, raw.height); } catch (_) { throw new Error("Não consegui ler texto nesse PDF. Ele parece vazio ou protegido."); }
  }
  const abs = x => new URL(x, location.href).href; let wk;
  try {
    wk = await window.Tesseract.createWorker("por", 1, { workerPath: abs("vendor/ocr/worker.min.js"), corePath: abs("vendor/ocr/tesseract-core-simd-lstm.wasm.js"), langPath: abs("vendor/ocr"), gzip: true, cacheMethod: "none", logger: m => { if (m.status === "recognizing text") busy("Lendo o texto… " + Math.round(m.progress * 100) + "%"); } });
    try { await wk.setParameters({ tessedit_pageseg_mode: "4", preserve_interword_spaces: "1" }); } catch (_) {}
    return (await wk.recognize(cv)).data.text || "";
  } catch (e) { throw new Error(/Não consegui/.test(e.message) ? e.message : "Não consegui ler o texto desse arquivo neste aparelho. Tente outra foto, ou use “Ler com o Claude”."); }
  finally { if (wk) { try { await wk.terminate(); } catch (_) {} } }
}
const ocrFix = t => t.replace(/\bR[S5§]\s?(?=\d)/g, "R$ ").replace(/[|¦]/g, "I").replace(/(?<![\d.])(\d{1,6})\.(\d{2})(?![\d.\/-])/g, "$1,$2");
async function docViaAI(f, kind) {
  let doc;
  if (kind === "image") doc = { media_type: "image/jpeg", data: await resizeImage(f) };
  else if (kind === "pdf") { const d = await readB64(f); if (d.length > DOC_B64_MAX) throw new Error("O PDF é grande demais para enviar (máximo de cerca de 2,4 MB). Use “Ler só neste aparelho” ou envie uma foto."); doc = { media_type: "application/pdf", data: d }; }
  else { const t = (await f.text()).slice(0, 6000); doc = { media_type: "text/plain", text: t }; }
  try { const j = await callAI({ mode: "documento", doc }); return fromAI(j.documento || {}); }
  catch (e) {
    if (kind === "image" && /inv[aá]lid/i.test(e.message)) { const j = await callAI({ mode: "nota", image: doc }); const n = j.nota || {}; return fromAI({ tipo: "despesa", total_centavos: n.total_centavos, data: n.data, estabelecimento: n.estabelecimento, categoria: n.categoria, confianca: n.confianca }); }
    throw e;
  }
}
const DATE_OK = d => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && Number(d.slice(0, 4)) >= 2000 && Number(d.slice(0, 4)) <= 2100;
function fromAI(j) {
  const type = j.tipo === "receita" ? "in" : "out", desc = String(j.descricao || j.estabelecimento || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const cents = Number.isInteger(j.total_centavos) && j.total_centavos > 0 && j.total_centavos < 1e10 ? j.total_centavos : 0;
  const cats = type === "in" ? catsIn() : catsOut(), cat = cats.includes(j.categoria) ? j.categoria : (type === "out" ? (classify(desc) || "Outros") : incomeCat(desc));
  const pay = { pix: "Pix", debito: "Débito", credito: "Crédito", boleto: "Boleto", dinheiro: "Dinheiro", transferencia: "Transferência" }[j.forma] || "";
  const planned = type === "out" && j.situacao === "a_pagar" && DATE_OK(j.vencimento);
  const date = planned ? j.vencimento : (DATE_OK(j.data) ? j.data : today());
  const par = Number.isInteger(j.parcelas) && j.parcelas > 1 ? Math.min(24, j.parcelas) : 1;
  return { type, cents, date, desc, cat, pay, par, planned, conf: j.confianca || "" };
}
async function pdfText(f) {
  const pdfjs = await import("./vendor/pdfjs/pdf.min.mjs"); pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdfjs/pdf.worker.min.mjs", location.href).href;
  let doc; try { doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, enableXfa: false }).promise; } catch (_) { throw new Error("Não consegui abrir esse PDF. Ele pode estar protegido por senha."); }
  let out = "";
  for (let i = 1; i <= Math.min(doc.numPages, 4); i++) {
    const tc = await (await doc.getPage(i)).getTextContent(); let y = null;
    for (const it of tc.items) { if (typeof it.str !== "string") continue; const yy = Math.round(it.transform[5]); if (y !== null) out += Math.abs(yy - y) > 2 ? "\n" : " "; out += it.str; y = yy; if (it.hasEOL) { out += "\n"; y = null; } }
    out += "\n";
  }
  return out;
}
function parseDocText(raw) {
  const text = raw.replace(/ /g, " ").replace(/[ \t]+/g, " "), lines = text.split(/\n+/).map(x => x.trim()).filter(Boolean), low = normTxt(text), NUM = "(\\d{1,3}(?:\\.\\d{3})*,\\d{2})";
  // valor
  let cents = 0, conf = "baixa", sub = 0, disc = 0, how = "";
  const amt = labs => { const m = low.match(new RegExp("(?:" + labs + ")\\s*[:\\-]?\\s*(?:r\\$\\s*)?" + NUM)); return m ? parseMoney(m[1]) : 0; };
  const pagar = amt("valor a pagar|total a pagar|valor liquido|total liquido|valor final|total final|total a cobrar|a pagar");
  const lab = low.match(new RegExp("(?:valor(?: total| pago| do pagamento| da transacao| da transferencia| cobrado| do documento| da fatura| da compra)?|sub ?total|total(?: a pagar| pago| da fatura| da compra| dos itens| bruto| geral)?)\\s*[:\\-]?\\s*(?:r\\$\\s*)?" + NUM));
  for (const m of low.matchAll(new RegExp("desc(?:onto)?s?(?: total| geral| concedido| cupom| no total| de item)?\\s*[:\\-]?\\s*(?:r\\$\\s*)?-?" + NUM, "g"))) disc = Math.max(disc, parseMoney(m[1]));
  if (lab) sub = parseMoney(lab[1]);
  if (pagar) { cents = pagar; conf = "alta"; how = "pagar"; }
  else if (sub && disc && disc < sub) { cents = sub - disc; conf = "media"; how = "desc"; }
  else if (sub) { cents = sub; conf = "media"; }
  else { const any = low.match(new RegExp("r\\$\\s*" + NUM)); if (any) cents = parseMoney(any[1]); }
  // data
  let date = "";
  const d1 = low.match(/data(?: do pagamento| da transacao| da transferencia| de pagamento| da compra| da operacao| e hora| de emissao)?\s*[:\-]?\s*(\d{2})[\/.-](\d{2})[\/.-](\d{4})/);
  if (d1) date = `${d1[3]}-${d1[2]}-${d1[1]}`;
  if (!DATE_OK(date)) { const d2 = low.match(/(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?\s*(?:de\s+)?(\d{4})/); if (d2) date = `${d2[3]}-${pad2(MES3.indexOf(d2[2]) + 1)}-${pad2(Number(d2[1]))}`; }
  if (!DATE_OK(date)) { const d3 = [...low.matchAll(/(\d{2})[\/.-](\d{2})[\/.-](\d{4})/g)].find(m => !/venc/.test(low.slice(Math.max(0, m.index - 20), m.index))); if (d3) date = `${d3[3]}-${d3[2]}-${d3[1]}`; }
  if (!DATE_OK(date)) date = today();
  // tipo e favorecido
  const type = /voce recebeu|pix recebido|comprovante de recebimento|transferencia recebida|deposito recebido|credito recebido/.test(low) ? "in" : "out";
  const labels = type === "in" ? /^(origem|remetente|pagador|quem pagou|de)\b/i : /^(destino|favorecido|benefici[aá]rio|recebedor|destinat[aá]rio|estabelecimento|para|loja|cedente)\b/i;
  let who = "";
  const isLab = l => /^(nome|raz[aã]o social|nome fantasia|cpf|cnpj|cpf\/cnpj|cnpj\/cpf|institui[cç][aã]o|banco|ag[eê]ncia|conta|tipo de conta|chave|chave pix|tipo|dados de quem [a-z ]+|dados do [a-z ]+)\s*:?\s*$/i.test(l.trim());
  const junk = l => /^[\d.\-\/*\s]+$/.test(l) || /^(cpf|cnpj)\b/i.test(l) || l.length > 60;
  for (let i = 0; i < lines.length && !who; i++) {
    const m = lines[i].match(labels); if (!m) continue;
    const same = lines[i].replace(labels, "").replace(/^\s*[:\-]\s*/, "").trim();
    if (same && !isLab(same) && !junk(same) && !/^(nome|cpf|cnpj|institui)/i.test(same)) { who = same; break; }
    for (let k = i + 1; k <= i + 6 && k < lines.length; k++) {
      const L = lines[k], n = L.match(/^(?:nome|raz[aã]o social|nome fantasia)\s*:\s*(.+)$/i);
      if (n) { who = n[1]; break; }
      if (isLab(L) || junk(L) || /:\s*$/.test(L)) continue;
      if (/^(origem|destino|data|valor|situa|id |c[oó]digo|autentica)/i.test(L)) break;
      who = L; break;
    }
  }
  if (!who && /cupom fiscal|nfc-?e|danfe|documento auxiliar|consumidor/.test(low)) {
    const hit = lines.slice(0, 8).find(l => /[a-zA-ZÀ-ú]{4,}/.test(l) && !/cnpj|cpf|ie:|im:|cupom|nfc|danfe|documento|rua |av\.? |avenida|^\d/i.test(l) && l.length <= 50);
    if (hit) who = hit;
  }
  who = who.replace(/\d{2,3}\.?\d{3}\.?\d{3}[\/-]?\d{0,4}-?\d{0,2}/g, "").replace(/[*•]+/g, "").replace(/\s+/g, " ").trim().slice(0, 50);
  const venc = low.match(/vencimento\s*[:\-]?\s*(\d{2})[\/.-](\d{2})[\/.-](\d{4})/), pago = /pago|pagamento realizado|pagamento efetuado|transferencia realizada|comprovante de/.test(low);
  const planned = type === "out" && !pago && !!venc && DATE_OK(`${venc[3]}-${venc[2]}-${venc[1]}`);
  if (planned) date = `${venc[3]}-${venc[2]}-${venc[1]}`;
  const pay = /\bpix\b/.test(low) ? "Pix" : /boleto|codigo de barras|linha digitavel/.test(low) ? "Boleto" : /cartao de credito|credito/.test(low) ? "Crédito" : /debito/.test(low) ? "Débito" : "";
  const pm = low.match(/(\d{1,2})\s*x\b|parcelad[oa] em (\d{1,2})/); const par = pay === "Crédito" && pm ? Math.min(24, Number(pm[1] || pm[2]) || 1) : 1;
  const desc = who ? who.split(" ").map(w => w.length > 2 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()).join(" ") : "";
  const cat = type === "out" ? (classify(desc + " " + low.slice(0, 400)) || "Outros") : incomeCat(desc);
  return { type, cents, date, desc, cat, pay, par, planned, conf, sub, disc, how };
}
function docFinish(d, msg) {
  const miss = []; if (!d.cents) miss.push("o valor"); if (!d.desc) miss.push("o favorecido");
  const calc = d.how === "pagar" ? ` Usei o “valor a pagar” do documento${d.disc ? ` (já com desconto de ${brl(d.disc)})` : ""}.` : d.how === "desc" ? ` Subtotal ${brl(d.sub)} menos desconto de ${brl(d.disc)}: ${brl(d.cents)}. Confira.` : "";
  const note = msg + calc + (miss.length ? ` Não achei ${miss.join(" e ")}: preencha à mão.` : "") + (d.planned ? " O documento parece ainda não pago, então ficou como previsão na data de vencimento." : "") + (d.pay ? ` Forma de pagamento: ${d.pay}.` : "");
  openSheet(d.type, { val: d.cents ? (d.cents / 100).toFixed(2).replace(".", ",") : "", desc: d.desc, cat: d.cat, date: d.date, credit: d.type === "out" && d.pay === "Crédito", par: d.par, planned: d.planned, pay: d.pay, note });
}

/* ----- cartões: resumo, faturas, cadastros ----- */
let expInv = "", billCtx = null;
const editPre = t => ({ val: (t.cents / 100).toFixed(2).replace(".", ","), desc: t.desc || "", cat: t.cat, date: t.date, acc: accOf(t), fixed: !!t.fixed, planned: !!t.planned, card: t.card || "", pay: t.pay || "" });
const descBase = x => (x || "").replace(/\s*\(\d+\/\d+\)\s*$/, "");
function cardsCard() {
  if (!store.cards.length) return "";
  const inv = invoices(), td = today();
  return `<section class="card"><h2>Cartões de crédito</h2>${store.cards.map(c => {
    const open = inv.filter(i => i.card.id === c.id && !i.paid), first = open[0], tot = sum(open, i => i.rest);
    return `<div class="acc"><div><div class="d" style="font-weight:600">${esc(c.name)}</div><div class="m muted">${first ? `Próxima fatura: ${invLabel(first.inv)} · vence ${fmtDate(first.due)}${first.due < td ? " (vencida)" : ""}${first.rest !== tot ? ` · total em aberto com parcelas futuras ${brl(tot)}` : ""}` : "Sem fatura em aberto"}${c.limit ? ` · limite ${brl(c.limit)}, usado ${pct(Math.min(1, tot / c.limit))}` : ""}</div></div><div class="num neg" style="font-weight:600">${first ? "−" + brl(first.rest) : brl(0)}</div></div>`;
  }).join("")}<div class="muted">As compras no cartão contam como despesa no mês da fatura (a compra feita depois do fechamento vai para o mês seguinte), e o dinheiro só sai da conta quando você paga a fatura.</div></section>`;
}
function payRow(k, q) {
  const key = k + "|" + q.id, sure = armed === "bp:" + key;
  return `<div class="rec"><div><div class="d" style="font-weight:500">Pagamento de ${brl(q.cents)}</div><div class="m muted">${fmtDate(q.date)} · saiu da conta ${esc(accName(accValid(q.acc)))}</div></div><div class="acts"><button class="ghost" data-bpedit="${key}" style="padding:4px 10px;font-size:13px">Editar</button><button class="del ${sure ? "sure" : ""}" data-bpdel="${key}" style="grid-column:auto">${sure ? "Toque para confirmar" : "Apagar"}</button></div></div>`;
}
function invCard() {
  if (!store.cards.length) return "";
  const td = today(), cur = td.slice(0, 7);
  const list = invoices().filter(i => i.due.startsWith(ym) || i.inv === ym || (!i.paid && ym === cur && i.due < td));
  const row = i => {
    const k = i.card.id + "|" + i.inv, late = !i.paid && i.due < td;
    const st = i.paid ? `<span class="tag" style="color:var(--in);border-color:var(--in)">paga em ${fmtDate(i.paid)}</span>` : i.partial ? `<span class="tag" style="color:var(--out);border-color:var(--out)">${late ? "vencida, " : ""}pago ${brl(i.paidCents)} · falta ${brl(i.rest)}</span>` : late ? `<span class="tag" style="color:var(--out);border-color:var(--out)">vencida</span>` : i.sched ? `<span class="tag">agendada</span>` : `<span class="tag">sem agendamento</span>`;
    return `<div class="item"><div><div class="d">Fatura ${esc(i.card.name)} · ${invLabel(i.inv)}</div><div class="m">fecha ${fmtDate(i.close)} · vence ${fmtDate(i.due)} · paga pela conta ${esc(accName(i.acc))}${st}${i.paid && i.paidCents !== i.total ? ` · lançado ${brl(i.total)}` : ""}</div></div>
      <div class="a num neg">−${brl(i.paid ? i.paidCents : i.rest)}</div>
      <div class="acts">${i.paid ? `<button class="ghost" data-bundo="${k}" style="padding:4px 10px;font-size:13px">Desfazer pagamento</button>` : `<button class="ghost" data-bpay="${k}" style="padding:4px 10px;font-size:13px">${i.partial ? "Pagar mais" : "Pagar fatura"}</button>`}<button class="ghost" data-badj="${k}" style="padding:4px 10px;font-size:13px">Ajustar</button><button class="ghost" data-bexp="${k}" style="padding:4px 10px;font-size:13px">${expInv === k ? "Ocultar" : "Ver"} compras</button></div>
      ${i.pays.length && (i.partial || i.pays.length > 1) ? `<div style="grid-column:1/-1"><div class="muted" style="margin:4px 0">Pagamentos desta fatura (${i.pays.length}): pago ${brl(i.paidCents)} de ${brl(i.total)}</div>${i.pays.map(q => payRow(k, q)).join("")}</div>` : ""}
      ${expInv === k ? `<div style="grid-column:1/-1">${[...i.tx].sort((a, b) => a.date.localeCompare(b.date)).map(itemRow).join("") || `<div class="empty">Sem compras lançadas.</div>`}</div>` : ""}</div>`;
  };
  return `<section class="card"><h2>Faturas dos cartões</h2>${list.length ? `<div class="list">${list.map(row).join("")}</div>` : `<div class="empty">Nenhuma fatura vence neste mês.</div>`}<div class="muted">Ao pagar a fatura, o valor sai do saldo da conta escolhida. Em “Ajustar” você muda vencimento, conta e agendamento.</div></section>`;
}
let bpMode = "full";
function openBill(mode, k, payId) {
  const [cid, inv] = k.split("|"), i = invoices().find(x => x.card.id === cid && x.inv === inv); if (!i) return;
  billCtx = { cid, inv, payId: payId || "" }; const pay = mode === "pay";
  const ep = payId ? i.pays.find(q => q.id === payId) : null, rest0 = Math.max(0, i.total - i.paidCents + (ep ? ep.cents : 0)), v0 = ep ? ep.cents : (rest0 || i.total); bpMode = "full";
  $("modal").innerHTML = `<div class="scrim" id="scrim"><form class="sheet" id="${pay ? "billPay" : "billAdj"}" novalidate>
    <h2>${pay ? (ep ? "Editar pagamento" : "Pagar fatura") : "Ajustar fatura"}</h2><div class="muted">${esc(i.card.name)} · ${invLabel(inv)} · total lançado ${brl(i.total)}${i.paidCents && !ep ? ` · já pago ${brl(i.paidCents)} · falta ${brl(i.rest)}` : ""}</div>
    ${pay ? `${ep ? "" : `<div class="seg"><button type="button" id="bp-full" aria-pressed="true">Quitei a fatura</button><button type="button" id="bp-part" aria-pressed="false">Pagamento parcial</button></div>`}<label>Valor pago (R$)<input class="amount" id="bp-val" inputmode="decimal" value="${(v0 / 100).toFixed(2).replace(".", ",")}"></label><div class="info" id="bp-hint" style="display:none"></div>
      <div class="two"><label>Data do pagamento<input type="date" id="bp-date" value="${today()}"></label><label>Sai da conta<select id="bp-acc">${accOptions(ep ? accValid(ep.acc) : i.acc)}</select></label></div>
      <div class="muted">O valor sai do saldo da conta na data do pagamento. Dá para pagar a fatura em várias vezes: escolha “Pagamento parcial” e o que falta continua em aberto.</div>`
    : `<label>Vencimento<input type="date" id="bp-due" value="${i.due}"></label><label>Paga pela conta<select id="bp-acc">${accOptions(i.acc)}</select></label>
      <button type="button" class="toggle" id="bp-sched" aria-pressed="${i.sched}">Agendar o pagamento (entra nos avisos de vencimento)</button>`}
    <div class="err" id="err"></div><button class="save" type="submit">${pay ? "Confirmar pagamento" : "Salvar"}</button><button class="ghost" type="button" id="cancel">Cancelar</button></form></div>`;
  $("cancel").onclick = () => { $("modal").innerHTML = ""; };
  $("scrim").addEventListener("click", e => { if (e.target.id === "scrim") $("cancel").click(); });
  if (pay) {
    let touched = false; const hint = $("bp-hint"), setM = (m, t) => { bpMode = m; if (t) touched = true; if ($("bp-full")) { $("bp-full").setAttribute("aria-pressed", m === "full"); $("bp-part").setAttribute("aria-pressed", m === "part"); } };
    const upd = () => { const v = parseMoney($("bp-val").value); if (ep) { hint.style.display = "none"; return; } if (!touched && v > 0 && v < rest0) setM("part", false); else if (!touched && v >= rest0) setM("full", false);
      let tx = ""; if (v > 0) tx = bpMode === "part" ? (v < rest0 ? `Depois deste pagamento falta ${brl(rest0 - v)}. A fatura continua em aberto.` : "Esse valor quita a fatura.") : (v < rest0 ? `A fatura vai ficar como paga com ${brl(v)}, ${brl(rest0 - v)} a menos que o total. Se foi só uma parte, toque em “Pagamento parcial”.` : ""); hint.textContent = tx; hint.style.display = tx ? "" : "none"; };
    $("bp-val").addEventListener("input", upd); if ($("bp-full")) { $("bp-full").onclick = () => { setM("full", true); upd(); }; $("bp-part").onclick = () => { setM("part", true); upd(); }; } upd();
  }
  if (!pay) $("bp-sched").onclick = () => { $("bp-sched").setAttribute("aria-pressed", $("bp-sched").getAttribute("aria-pressed") !== "true"); };
}
const cardUsed = id => store.tx.some(t => t.card === id) || store.recurring.some(r => r.card === id) || store.bills.some(b => b.card === id && billPays(b).length > 0);
const catUsed = (ty, k) => store.tx.some(t => t.type === ty && t.cat === k) || store.recurring.some(r => r.type === ty && r.cat === k);
function cardsPlano() {
  const cl = store.cards.map(c => `<div class="rec"><div><div class="d" style="font-weight:500">${esc(c.name)}</div><div class="m muted">fecha dia ${c.close} · vence dia ${c.due} · paga pela conta ${esc(accName(accValid(c.acc)))}${c.limit ? " · limite " + brl(c.limit) : ""}</div></div><div class="acts"><button class="ghost" data-editcard="${c.id}" style="padding:4px 10px;font-size:13px">Editar</button><button class="del ${armed === c.id ? "sure" : ""}" data-delcard="${c.id}" style="grid-column:auto"${cardUsed(c.id) ? " disabled" : ""}>${armed === c.id ? "Toque para confirmar" : cardUsed(c.id) ? "Tem lançamentos" : "Remover"}</button></div></div>`).join("");
  const cu = (ty, lab) => store.cats[ty].map((k, i) => `<div class="rec"><div><div class="d" style="font-weight:500">${esc(k)}</div><div class="m muted">${lab}</div></div><div class="acts"><button class="del ${armed === "cat" + ty + ":" + i ? "sure" : ""}" data-delcat="${ty}:${i}" style="grid-column:auto"${catUsed(ty === "out" ? "out" : "in", k) ? " disabled" : ""}>${armed === "cat" + ty + ":" + i ? "Toque para confirmar" : catUsed(ty, k) ? "Tem lançamentos" : "Remover"}</button></div></div>`).join("");
  return `<section class="card more"><h2>Cartões de crédito</h2>
      <div class="muted">Cadastre cada cartão com o dia em que a fatura fecha e o dia em que vence. Ao lançar uma despesa no cartão, ela entra na fatura certa e você agenda o pagamento da fatura.</div>
      ${cl}
      <form id="cardForm" class="more" novalidate><input type="hidden" id="c-id"><label>Nome do cartão<input id="c-name" maxlength="24" placeholder="Ex.: Nubank, Itaú Visa" autocomplete="off"></label>
        <div class="two"><label>Dia do fechamento<input id="c-close" inputmode="numeric" maxlength="2" placeholder="Ex.: 25" autocomplete="off"></label><label>Dia do vencimento<input id="c-due" inputmode="numeric" maxlength="2" placeholder="Ex.: 5" autocomplete="off"></label></div>
        <div class="two"><label>Paga pela conta<select id="c-acc">${accOptions(store.lastAcc || store.accounts[0].id)}</select></label><label>Limite (opcional, R$)<input id="c-limit" inputmode="decimal" placeholder="0,00" autocomplete="off"></label></div>
        <div class="err" id="carderr"></div><button class="ghost" id="c-submit" type="submit">Adicionar cartão</button></form></section>
    <section class="card more"><h2>Categorias</h2>
      <div class="muted">As categorias padrão ficam sempre disponíveis. Crie as suas para despesas e receitas e use ao lançar. Dá para criar direto na tela de lançamento também.</div>
      ${cu("out", "Despesa") + cu("in", "Receita") || `<div class="empty">Você ainda não criou nenhuma.</div>`}
      <form id="catForm" class="more" novalidate><div class="two"><label>Nome<input id="k-name" maxlength="24" placeholder="Ex.: Pet, Presentes" autocomplete="off"></label><label>Tipo<select id="k-type"><option value="out">Despesa</option><option value="in">Receita</option></select></label></div>
        <div class="err" id="caterr"></div><button class="ghost" type="submit">Adicionar categoria</button></form></section>`;
}
function cardClick(t) {
  const d = t.dataset;
  if (d.cd) { calSel = calSel === d.cd ? "" : d.cd; render(); return true; }
  if (d.hf) { homeF = d.hf; render(); return true; }
  if (d.rx) { rowX = rowX === d.rx ? "" : d.rx; armed = null; render(); return true; }
  if (d.edit) { const x = store.tx.find(y => y.id === d.edit); if (x) openSheet(x.type, editPre(x), x.id); return true; }
  if (d.bexp) { expInv = expInv === d.bexp ? "" : d.bexp; render(); return true; }
  if (d.bpay) { openBill("pay", d.bpay); return true; }
  if (d.badj) { openBill("adj", d.badj); return true; }
  if (d.bundo) { const [c, i] = d.bundo.split("|"), b = billRec(c, i); if (b) { billPaysEdit(b); b.pays = []; b.closed = false; b.upd = Date.now(); } save(); flash = "Pagamento da fatura desfeito."; render(); return true; }
  if (d.bpedit) { const [c, i, q] = d.bpedit.split("|"); openBill("pay", c + "|" + i, q); return true; }
  if (d.bpdel) {
    if (armed === "bp:" + d.bpdel) { const [c, i, q] = d.bpdel.split("|"), b = billRec(c, i); if (b) { const pl = billPaysEdit(b); b.pays = pl.filter(x => x.id !== q); b.closed = false; b.upd = Date.now(); } armed = null; save(); flash = "Pagamento apagado. O valor voltou para o saldo e a fatura mostra o que falta."; }
    else armed = "bp:" + d.bpdel;
    render(); return true;
  }
  if (d.editcard) {
    const c = cardById(d.editcard); if (!c) return true;
    $("c-id").value = c.id; $("c-name").value = c.name; $("c-close").value = c.close; $("c-due").value = c.due; $("c-acc").value = accValid(c.acc); $("c-limit").value = c.limit ? (c.limit / 100).toFixed(2).replace(".", ",") : "";
    $("c-submit").textContent = "Salvar alterações"; $("c-name").focus(); return true;
  }
  if (d.delcard) {
    if (armed === d.delcard) { const id = armed; (store.del = store.del || []).push(id); store.bills.filter(b => b.card === id).forEach(b => store.del.push(b.id)); store.bills = store.bills.filter(b => b.card !== id); store.cards = store.cards.filter(c => c.id !== id); armed = null; save(); } else armed = d.delcard;
    render(); return true;
  }
  if (d.delcat) {
    const [ty, i] = d.delcat.split(":"), key = "cat" + d.delcat;
    if (armed === key) { const nm = store.cats[ty][Number(i)]; store.cats[ty].splice(Number(i), 1); if (ty === "out" && nm) delete store.budgets[nm]; armed = null; save(); } else armed = key;
    render(); return true;
  }
  return false;
}
async function cardSubmit(id) {
  if (id === "billPay") {
    const v = parseMoney($("bp-val").value), dt = $("bp-date").value; if (!v || !dt) { $("err").textContent = "Informe o valor e a data."; return true; }
    const acc = $("bp-acc").value, b = ensureBill(billCtx.cid, billCtx.inv, { acc }), pl = billPaysEdit(b);
    if (billCtx.payId) { const q = pl.find(x => x.id === billCtx.payId); if (q) Object.assign(q, { cents: v, date: dt, acc }); } else { pl.push({ id: uid(), date: dt, cents: v, acc }); b.closed = bpMode === "full"; }
    b.upd = Date.now(); store.lastAcc = acc; save(); $("modal").innerHTML = "";
    const i2 = invoices().find(x => x.card.id === billCtx.cid && x.inv === billCtx.inv);
    const early = dt.slice(0, 7) < billCtx.inv; flash = billCtx.payId ? "Pagamento atualizado." : early ? `Pagamento registrado: saiu do saldo da conta e do saldo de ${monthLabel(dt.slice(0, 7))}. A fatura de ${invLabel(billCtx.inv)} ${i2 && i2.paid ? "ficou quitada." : "agora tem " + brl(i2 ? i2.rest : 0) + " em aberto."}` : i2 && i2.paid ? "Fatura paga. O valor saiu do saldo da conta." : `Pagamento parcial registrado. O valor saiu do saldo da conta e a fatura ainda tem ${brl(i2 ? i2.rest : 0)} em aberto.`; render(); return true;
  }
  if (id === "billAdj") {
    const due = $("bp-due").value; if (!due) { $("err").textContent = "Informe o vencimento."; return true; }
    ensureBill(billCtx.cid, billCtx.inv, { due, acc: $("bp-acc").value, sched: $("bp-sched").getAttribute("aria-pressed") === "true" }); save(); $("modal").innerHTML = ""; flash = "Fatura ajustada."; render(); return true;
  }
  if (id === "cardForm") {
    const nm = $("c-name").value.trim().replace(/\s+/g, " "), c = Number($("c-close").value), d = Number($("c-due").value), cid = $("c-id").value, e = $("carderr");
    if (!nm) { e.textContent = "Dê um nome ao cartão."; return true; }
    if (!(c >= 1 && c <= 31 && d >= 1 && d <= 31)) { e.textContent = "Informe os dias de fechamento e vencimento, de 1 a 31."; return true; }
    if (store.cards.some(k => k.id !== cid && k.name.toLowerCase() === nm.toLowerCase())) { e.textContent = "Já existe um cartão com esse nome."; return true; }
    const o = { name: nm, close: Math.floor(c), due: Math.floor(d), acc: $("c-acc").value, limit: parseMoney($("c-limit").value) || 0, upd: Date.now() };
    if (cid) Object.assign(store.cards.find(k => k.id === cid), o); else store.cards.push({ id: uid(), ...o });
    save(); flash = cid ? "Cartão atualizado. Compras antigas continuam nas faturas em que já estavam." : "Cartão cadastrado."; render(); return true;
  }
  if (id === "catForm") {
    const nm = $("k-name").value.trim().replace(/\s+/g, " "), ty = $("k-type").value, e = $("caterr");
    if (!nm) { e.textContent = "Dê um nome para a categoria."; return true; }
    if ((ty === "out" ? catsOut() : catsIn()).some(k => k.toLowerCase() === nm.toLowerCase())) { e.textContent = "Já existe uma categoria com esse nome."; return true; }
    store.cats[ty].push(nm); save(); flash = "Categoria criada."; render(); return true;
  }
  return false;
}

/* ---------- bloqueio ---------- */
function lock() {
  if (CLOUD) { if (mode !== "app" || !hasPin()) return; $("modal").innerHTML = ""; mode = "pin"; render(); return; }
  if (mode !== "app" || !key) return;
  key = null; store = null; salt = null; flash = ""; armed = null; tab = "resumo"; aiChat = []; aiErr = "";
  $("modal").innerHTML = ""; mode = "lock"; render();
}
function startIdle() { clearTimeout(idleT); if (mode === "app" && canLock()) idleT = setTimeout(lock, 5 * 60 * 1000); }
["pointerdown", "keydown", "scroll"].forEach(ev => addEventListener(ev, startIdle, { passive: true }));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (mode === "app" && canLock() && hiddenAt && Date.now() - hiddenAt > 60000) lock();
  else if (mode === "app" && applyRecurring()) { save(); render(); }
  if (!document.hidden && CLOUD && (mode === "app" || mode === "pin")) cloudPull();
  if (!document.hidden && CLOUD && (mode === "app" || mode === "paywall")) assinRefresh();
});
function failInfo() { try { return JSON.parse(localStorage.getItem(FAILK)) || { n: 0, until: 0 }; } catch (e) { return { n: 0, until: 0 }; } }
function setFail(o) { try { localStorage.setItem(FAILK, JSON.stringify(o)); } catch (e) {} }
function setErr(t) { const e = $("gerr"); if (e) e.textContent = t; }
function busy(on) { const b = $("gbtn"); if (b) b.disabled = on; }

document.addEventListener("submit", async e => {
  e.preventDefault();
  const id = e.target.id;
  if (CLOUD && await cloudSubmit(id)) return;
  if (await simSubmit(id)) return;
  if (await xSubmit(id)) return;
  if (await cardSubmit(id)) return;
  if (id === "setup") {
    const pw = $("s-pw").value, pw2 = $("s-pw2").value;
    if (pw.length < MIN_PW) return setErr("A senha precisa ter pelo menos " + MIN_PW + " caracteres.");
    if (pw !== pw2) return setErr("As duas senhas não são iguais.");
    busy(true); setErr("Criando a proteção…");
    salt = crypto.getRandomValues(new Uint8Array(16));
    key = await deriveKey(pw, salt);
    let legacy = null; try { legacy = JSON.parse(localStorage.getItem(KEY1)); } catch (_) {}
    store = legacy && Array.isArray(legacy.tx) ? legacy : seedStore();
    afterOpen();
    await seal(); try { localStorage.removeItem(KEY1); } catch (_) {}
    mode = "app"; startIdle(); render();
  } else if (id === "unlock") {
    const f = failInfo(), now = Date.now();
    if (f.until > now) return setErr("Muitas tentativas. Aguarde " + Math.ceil((f.until - now) / 1000) + " segundos.");
    const pw = $("u-pw").value; if (!pw) return setErr("Digite a senha.");
    busy(true); setErr("Conferindo…");
    try {
      const raw = JSON.parse(localStorage.getItem(KEY2));
      const s = unb64(raw.salt), k = await deriveKey(pw, s);
      const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(raw.iv) }, k, unb64(raw.ct));
      store = JSON.parse(dec.decode(pt)); key = k; salt = s; setFail({ n: 0, until: 0 }); afterOpen();
      mode = "app"; ym = today().slice(0, 7); startIdle(); render();
    } catch (err) {
      const n = f.n + 1; setFail({ n, until: n >= 3 ? Date.now() + Math.min(60, (n - 2) * 5) * 1000 : 0 });
      busy(false); setErr("Senha incorreta."); const i = $("u-pw"); if (i) { i.value = ""; i.focus(); }
    }
  } else if (id === "chgpw") {
    const pw = $("c-pw").value, pw2 = $("c-pw2").value;
    if (pw.length < MIN_PW) { flash = "A nova senha precisa ter pelo menos " + MIN_PW + " caracteres."; return setErr(flash); }
    if (pw !== pw2) { flash = "As duas senhas não são iguais."; return setErr(flash); }
    salt = crypto.getRandomValues(new Uint8Array(16)); key = await deriveKey(pw, salt); await seal();
    flash = "Senha trocada. Use a nova senha na próxima vez."; render();
  } else if (id === "reserveForm") {
    store.reserve = parseMoney($("r-val").value); save(); render();
  } else if (id === "baixa") {
    const t = store.tx.find(x => x.id === baixaId), v = parseMoney($("x-val").value), d = $("x-date").value;
    if (!t || !v || !d) { $("err").textContent = "Informe o valor e a data."; return; }
    const acc = $("x-acc").value, now = Date.now(), pay = $("x-pay") ? payOf($("x-pay").value) : payOf(t.pay);
    if (baixaMode === "part" && v < t.cents) {
      const pg = t.pg || (t.pg = t.id); t.total = t.total || t.cents;
      store.tx.push({ id: uid(), date: d, due: t.date, type: t.type, cat: t.cat, desc: t.desc, cents: v, fixed: t.fixed, acc, planned: false, pg, total: t.total, upd: now, ...(pay ? { pay } : {}) });
      t.cents -= v; t.upd = now; store.lastAcc = acc;
      save(); ym = d.slice(0, 7); $("modal").innerHTML = ""; flash = `${t.type === "in" ? "Recebimento" : "Pagamento"} parcial de ${brl(v)} registrado e já conta no saldo. Ainda falta ${brl(t.cents)}.`; render();
    } else {
      if (pay) t.pay = pay; else delete t.pay;
      t.due = t.date; t.upd = now; t.date = d; t.cents = v; t.acc = acc; t.planned = false; store.lastAcc = t.acc;
      save(); ym = d.slice(0, 7); $("modal").innerHTML = ""; flash = "Baixa registrada. O valor já conta no saldo."; render();
    }
  } else if (id === "accForm") {
    const name = $("a-name").value.trim(); if (!name) { $("accerr").textContent = "Dê um nome para a conta."; return; }
    if (store.accounts.some(a => a.name.toLowerCase() === name.toLowerCase())) { $("accerr").textContent = "Já existe uma conta com esse nome."; return; }
    store.accounts.push({ id: uid(), name, type: $("a-type").value, opening: parseMoney($("a-open").value) }); save(); render();
  } else if (id === "aiCfg") {
    store.ai = { url: $("ai-url").value.trim(), code: $("ai-code").value }; save(); flash = "Conexão salva."; render();
  } else if (id === "aiFollow") {
    const q = $("ai-q").value.trim(); if (!q) return;
    aiChat.push({ role: "user", content: q }); runAI();
  } else if (id === "budgetForm") {
    catsOut().forEach((k, i) => { const v = parseMoney($("b-" + i).value); if (v > 0) store.budgets[k] = v; else delete store.budgets[k]; });
    save(); flash = "Orçamento salvo. Veja o andamento na aba Resumo."; render();
  }
});

/* ---------- extras: privacidade, alertas, onboarding, voz com confirmação, digital ---------- */
const nowD = () => window.__now ? new Date(window.__now) : new Date();
const LSG = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
const LSS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} };
const ICON_EYE = `<svg viewBox="0 0 24 24"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_EYE_OFF = `<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.3 6.4C3.6 8.2 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>`;
const ICON_KB = `<svg viewBox="0 0 24 24"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>`;
const ICON_MIC = `<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>`;
const addDaysIso = (iso, k) => { const [y, m, d] = iso.split("-").map(Number), t = new Date(y, m - 1, d + k); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`; };
const normDesc = s => (s || "").toLowerCase().replace(/\(\d+\/\d+\)/g, "").replace(/\d+/g, "").replace(/\s+/g, " ").trim();
const isCard = a => a.type === "Cartão de crédito";

/* ----- diagnóstico inicial ----- */
function diag() {
  const td = today(), cm = td.slice(0, 7), dayN = Number(td.slice(8)), [y, m] = cm.split("-").map(Number), dim = daysIn(y, m);
  const real = store.tx.filter(t => !t.planned && !t.ex), outs = real.filter(t => t.type === "out");
  const out = { has: outs.length > 0, rec: [], top: null, proj: null, caps: [] };
  if (!out.has) return out;
  const g = {};
  outs.forEach(t => { const k = normDesc(t.desc) || t.cat; const o = g[k] = g[k] || { desc: t.desc || t.cat, cat: t.cat, ms: new Set(), tot: 0 }; o.ms.add(t.date.slice(0, 7)); o.tot += t.cents; });
  const known = new Set((store.recurring || []).map(r => normDesc(r.desc)));
  out.rec = Object.values(g).filter(x => x.ms.size >= 2 && !known.has(normDesc(x.desc))).map(x => ({ desc: x.desc, cat: x.cat, cents: Math.round(x.tot / x.ms.size), n: x.ms.size })).sort((a, b) => b.cents - a.cents).slice(0, 5);
  const months = [...new Set(outs.map(t => t.date.slice(0, 7)))].sort().slice(-3), nm = months.length;
  const byCat = {}; outs.filter(t => months.includes(t.date.slice(0, 7)) && !t.fixed).forEach(t => { byCat[t.cat] = (byCat[t.cat] || 0) + t.cents / nm; });
  const topc = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  if (topc) out.top = { cat: topc[0], cents: Math.round(topc[1]), months: nm };
  out.caps = ["Alimentação", "Transporte", "Lazer", "Compras", "Outros"].filter(k => byCat[k] > 0).map(k => ({ cat: k, avg: Math.round(byCat[k]), cap: Math.round(byCat[k] * .9 / 1000) * 1000 || 1000 }));
  const cur = real.filter(t => t.date.startsWith(cm)), pl = store.tx.filter(t => t.planned && t.date.startsWith(cm) && t.date >= td);
  const spent = sum(cur.filter(t => t.type === "out"), t => t.cents), varSpent = sum(cur.filter(t => t.type === "out" && !t.fixed), t => t.cents);
  const plOut = sum(pl.filter(t => t.type === "out"), t => t.cents), plIn = sum(pl.filter(t => t.type === "in"), t => t.cents), inc = sum(cur.filter(t => t.type === "in"), t => t.cents);
  const projOut = spent + plOut + Math.round(varSpent / Math.max(1, dayN) * (dim - dayN));
  out.proj = { out: projOut, inc: inc + plIn, bal: inc + plIn - projOut, spent, left: dim - dayN };
  return out;
}
let onb = { step: 1 }, onbShown = false;
const GOALS = [["vermelho", "Sair do vermelho"], ["metas", "Economizar para metas"], ["impulso", "Controlar compras por impulso"], ["entender", "Entender para onde vai o dinheiro"]];
function onbOpen(step) {
  if (step) onb.step = step; const gs = store.prefs.goals || [];
  let body = "";
  if (onb.step === 1) body = `<h2>Bem-vindo ao Lança Fácil</h2><div class="muted">O app mostra para onde vai o seu dinheiro e ajuda a decidir antes de gastar. O que você quer agora? Pode marcar mais de um.</div>
    ${GOALS.map(([k, l]) => `<button type="button" class="toggle" data-x="goal:${k}" aria-pressed="${gs.includes(k)}">${l}</button>`).join("")}
    <button class="save" type="button" data-x="onb:2">Continuar</button><button class="ghost" type="button" data-x="onb:skip">Pular por agora</button>`;
  else if (onb.step === 2) {
    const d = diag();
    if (!d.has) body = `<h2>Seu diagnóstico</h2><div class="muted">Ainda não há lançamentos reais para analisar. Lance suas despesas dos últimos meses ou importe o extrato do banco (CSV) e o app mostra recorrências, maior gasto, projeção do mês e tetos sugeridos.</div>
      <button class="save" type="button" data-x="onb:csv">Importar extrato (CSV)</button><button class="ghost" type="button" data-x="onb:3">Continuar sem diagnóstico</button>`;
    else {
      const p = d.proj;
      body = `<h2>Seu diagnóstico inicial</h2>
      ${d.top ? `<div class="alert" style="background:var(--surface-solid);border:1px solid var(--line);color:var(--ink)"><b>Maior gasto variável:</b> ${esc(d.top.cat)}, em média ${brl(d.top.cents)} por mês (base: ${d.top.months} ${d.top.months > 1 ? "meses" : "mês"} de lançamentos).</div>` : ""}
      <div class="alert" style="background:var(--surface-solid);border:1px solid var(--line);color:var(--ink)"><b>Projeção até o fim do mês (estimativa):</b> despesas de ${brl(p.out)}, receitas de ${brl(p.inc)}, saldo de ${p.bal < 0 ? "−" : ""}${brl(Math.abs(p.bal))}. Conta: o que já gastou + contas previstas + gasto variável médio por dia × ${p.left} dias que faltam.</div>
      ${d.rec.length ? `<div><div class="muted" style="margin-bottom:4px">Cobranças que se repetem (hipótese a partir dos nomes e meses)</div>${d.rec.map(r => `<div class="row" style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span>${esc(r.desc)} <span class="muted">· ${esc(r.cat)}, ${r.n} meses</span></span><b class="num">${brl(r.cents)}</b></div>`).join("")}</div>` : `<div class="muted">Não achei cobranças repetidas ainda.</div>`}
      ${d.caps.length ? `<div><div class="muted" style="margin-bottom:4px">Tetos sugeridos: 10% abaixo da sua média, arredondado</div>${d.caps.map(r => `<div class="row" style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span>${esc(r.cat)} <span class="muted">· média ${brl(r.avg)}</span></span><b class="num">${brl(r.cap)}</b></div>`).join("")}</div><button class="save" type="button" data-x="onb:apply">Aplicar esses tetos com um toque</button>` : ""}
      <button class="ghost" type="button" data-x="onb:3">Continuar</button>`;
    }
  } else {
    const tips = [gs.includes("vermelho") && "Para sair do vermelho: veja a aba Mais > Dicas e, se houver rotativo ou cheque especial, quite primeiro.", gs.includes("metas") && "Para suas metas: crie uma caixinha na aba Metas e ligue o aporte mensal.", gs.includes("impulso") && "Para controlar impulso: use a aba Simular antes de comprar e o lembrete de reflexão de 30 dias.", gs.includes("entender") && "Para entender seus gastos: lance tudo por uma semana, de preferência por voz, e veja o Resumo."].filter(Boolean);
    body = `<h2>Tudo pronto</h2>${tips.length ? tips.map(t => `<div class="alert" style="background:var(--surface-solid);border:1px solid var(--line);color:var(--ink)">${t}</div>`).join("") : `<div class="muted">Você pode refazer este diagnóstico quando quiser em Mais > Ajustes.</div>`}
      <button class="save" type="button" data-x="onb:done">Começar a usar</button>`;
  }
  $("modal").innerHTML = `<div class="scrim" id="onbScrim"><div class="sheet more" id="onbSheet" role="dialog" aria-label="Primeiros passos">${body}<div class="muted" style="text-align:center">Passo ${onb.step} de 3</div></div></div>`;
}
function onbFinish() { store.prefs.onboarded = true; save(); $("modal").innerHTML = ""; render(); }

/* ----- alertas dentro do app (teto de 2 informativos por dia) ----- */
const quiet = () => { const d = nowD(), h = d.getHours(), w = d.getDay(); return h >= 22 || h < 8 || w === 0 || w === 6; };
/* contas que costumam aparecer todo mês e ainda não foram lançadas neste mês */
function missingBills(td) {
  const cm = td.slice(0, 7), dayN = Number(td.slice(8)), prevMs = [1, 2, 3].map(i => shift(cm, -i)), known = new Set((store.recurring || []).map(r => normDesc(r.desc))), g = {};
  store.tx.filter(t => t.type === "out" && !t.ex && !t.card && !t.parc && !t.recId).forEach(t => {
    const k = normDesc(t.desc); if (!k || k.length < 3) return;
    const m = t.date.slice(0, 7), o = g[k] = g[k] || { k, desc: t.desc, cat: t.cat, acc: t.acc, ms: {}, cur: false };
    if (m === cm) o.cur = true;
    else if (prevMs.includes(m)) { const e = o.ms[m] = o.ms[m] || { cents: 0, day: 0 }; e.cents += t.cents; e.day = Math.max(e.day, Number(t.date.slice(8))); o.desc = t.desc; o.cat = t.cat; o.acc = t.acc; }
  });
  return Object.values(g).filter(o => !o.cur && !known.has(o.k) && Object.keys(o.ms).length >= 2).map(o => {
    const v = Object.values(o.ms), day = Math.round(sum(v, e => e.day) / v.length);
    return { k: o.k, id: normTxt(o.k).replace(/[^a-z]+/g, "-"), desc: o.desc, cat: o.cat, acc: o.acc, n: v.length, cents: Math.round(sum(v, e => e.cents) / v.length), day };
  }).filter(o => dayN >= Math.min(o.day + 2, 28)).sort((a, b) => b.cents - a.cents).slice(0, 3);
}
function alertList() {
  const td = today(), dis = LSG("lf.dis", {}), crit = [], info = [];
  const liquid = sum(accBalances(ym).filter(r => !isCard(r.a)), r => r.bal);
  const due3 = sum(store.tx.filter(t => t.planned && t.type === "out" && t.date <= addDaysIso(td, 3)), t => t.cents) + sum(dueSoon(3), i => i.rest);
  if (due3 > 0 && due3 > liquid) crit.push({ key: "neg3:" + td, cls: "bad", text: `Risco de saldo negativo: as contas previstas até ${fmtDate(addDaysIso(td, 3))} somam ${brl(due3)} e o saldo disponível é ${liquid < 0 ? "−" : ""}${brl(Math.abs(liquid))}.`, acts: [["Ver contas", "go:lanc"], ["Resgatar da caixinha", "go:metas"]] });
  const monthStart = td.slice(0, 7) + "-01", oldOpen = openItems(-1).filter(x => x.date < monthStart && x.type === "out");
  if (oldOpen.length) { const o = oldOpen[0]; crit.push({ key: "old:" + td, cls: "bad", text: `Atenção: ${oldOpen.length} conta${oldOpen.length > 1 ? "s" : ""} de mês anterior ainda em aberto, somando ${brl(sum(oldOpen, x => x.cents))}. A mais antiga: ${o.title}, venceu em ${fmtDate(o.date)} (${brl(o.cents)}).`, acts: [[o.kind === "fat" ? "Pagar fatura" : "Dar baixa", (o.kind === "fat" ? "bpay:" : "baixa:") + o.id]] }); }
  dueSoon(3).filter(i => i.due >= monthStart).forEach(i => crit.push({ key: "fat:" + i.card.id + ":" + i.inv + ":" + td, cls: i.due < td ? "bad" : "", text: i.due < td ? `A fatura do ${i.card.name} (${invLabel(i.inv)}) venceu em ${fmtDate(i.due)}: ${brl(i.rest)}${i.partial ? " (falta pagar)" : ""}.` : `A fatura do ${i.card.name} (${invLabel(i.inv)}) vence ${i.due === td ? "hoje" : "em " + fmtDate(i.due)}: ${brl(i.rest)}${i.partial ? " (falta pagar)" : ""}. Ela sai da conta ${accName(i.acc)}.`, acts: [["Ver faturas", "go:lanc"], ["Ok", "dis:fat:" + i.card.id + ":" + i.inv + ":" + td]] }));
  const fut = store.tx.filter(t => !t.planned && !t.card && !t.ex && !t.recId && t.date > td).sort((x, y) => x.date.localeCompare(y.date));
  if (fut.length) { const f = fut[0], n = fut.length; crit.push({ key: "futpaid:" + td.slice(0, 7) + ":" + n + ":" + sum(fut, t => t.cents), cls: "", text: `${n === 1 ? "1 lançamento tem" : n + " lançamentos têm"} data futura e já ${n === 1 ? "conta" : "contam"} como ${n === 1 ? "pago" : "pagos"} (${brl(sum(fut, t => t.cents))}), por exemplo ${f.desc || f.cat} em ${fmtDate(f.date)}. Se ainda não pagou, programe: fica pendente em Contas em aberto e você dá baixa no dia.`, acts: [[n === 1 ? "Programar" : "Programar todos", "futprog:all"], ["Já está pago", "dis:futpaid:" + td.slice(0, 7) + ":" + n + ":" + sum(fut, t => t.cents)]] }); }
  if (store.cards.length) {
    const cp = store.tx.filter(t => t.type === "out" && !t.card && !t.planned && !t.ex && txMonth(t).startsWith(ym) && /cart[aã]o|fatura/i.test(t.desc || ""));
    if (cp.length) info.push({ key: "cardpay:" + ym + ":" + cp.length + ":" + sum(cp, t => t.cents), cls: "", text: `${cp.length === 1 ? "1 lançamento parece" : cp.length + " lançamentos parecem"} pagamento de cartão lançado como despesa (${brl(sum(cp, t => t.cents))}), por exemplo ${cp[0].desc}. As compras do cartão já contam como despesa na fatura. Se o pagamento também está lançado aqui, o gasto fica contado duas vezes. Para pagar a fatura sem duplicar, use Pagar fatura em Lançar.`, acts: [["Ver faturas", "go:lanc"], ["Está certo", "dis:cardpay:" + ym + ":" + cp.length + ":" + sum(cp, t => t.cents)]] });
  }
  missingBills(td).forEach(m => info.push({ key: "miss:" + m.id + ":" + td.slice(0, 7), cls: "", text: `${m.desc} veio em ${m.n} dos últimos 3 meses (cerca de ${brl(m.cents)}, por volta do dia ${m.day}) e ainda não foi lançada neste mês. Será que esqueceu?`, acts: [["Lançar agora", "missadd:" + m.id], ["Repetir todo mês", "missrep:" + m.id], ["Não vem este mês", "dis:miss:" + m.id + ":" + td.slice(0, 7)]] }));
  const subs = {}; store.tx.filter(t => t.type === "out" && t.cat === "Assinaturas" && t.date.startsWith(td.slice(0, 7)) && !t.ex).forEach(t => { (subs[normDesc(t.desc)] = subs[normDesc(t.desc)] || []).push(t); });
  Object.entries(subs).filter(([k, v]) => k && v.length > 1).forEach(([k, v]) => crit.push({ key: "dup:" + k + ":" + td.slice(0, 7), cls: "bad", text: `Assinatura possivelmente duplicada: "${v[0].desc}" aparece ${v.length} vezes neste mês (${brl(sum(v, t => t.cents))}).`, acts: [["Marcar para cancelar", "canc:" + k + "|" + v[0].desc], ["Ignorar", "dis:dup:" + k + ":" + td.slice(0, 7)]] }));
  (store.prefs.cancelar || []).forEach(c => crit.push({ key: "canc:" + c.id, cls: "", text: `Lembrete: cancelar a assinatura "${c.desc}".`, acts: [["Já cancelei", "cancdone:" + c.id]], fixed: true }));
  const dt = nowD(), lazer = (store.budgets || {})["Lazer"];
  if (dt.getDay() === 5 && lazer) {
    const wk = lazer / 4.345, from = addDaysIso(td, -4), sp = sum(store.tx.filter(t => !t.planned && t.type === "out" && t.cat === "Lazer" && t.date >= from && t.date <= td), t => t.cents), sob = Math.round(wk - sp);
    const cx = store.caixinhas.find(c => c.id === (store.roundup || {}).cx) || store.caixinhas[0];
    if (sob >= wk * .3 && sob >= 100) info.push({ key: "sob:" + td, cls: "", text: `Sexta-feira: sobrou cerca de ${brl(sob)} do seu lazer desta semana (estimativa: teto do mês ÷ 4,345 semanas).`, acts: cx ? [["Guardar em " + cx.name, "sob:" + cx.id + ":" + sob], ["Ok", "dis:sob:" + td]] : [["Ok", "dis:sob:" + td]] });
  }
  (store.reflex || []).filter(x => x.until <= td).forEach(x => info.push({ key: "refl:" + x.id, cls: "", text: `${x.item} (${brl(x.cents)}): passaram 30 dias da simulação. Ainda quer?`, acts: [["Simular de novo", "rf:sim:" + x.id], ["Virar meta", "rf:goal:" + x.id], ["Descartar", "rf:del:" + x.id]] }));
  store.caixinhas.filter(c => c.target && cxSaved(c.id) >= c.target).forEach(c => info.push({ key: "meta:" + c.id, cls: "ok", text: `Meta atingida: ${c.name}, ${brl(c.target)}. Parabéns!`, acts: [["Definir nova meta", "go:metas"], ["Ok", "dis:meta:" + c.id]] }));
  return { crit: crit.filter(a => a.fixed || !dis[a.key]), info: info.filter(a => !dis[a.key]) };
}
function alertCenter() {
  const { crit, info } = alertList(), q = quiet();
  let ac = LSG("lf.acount", {}); if (ac.day !== today()) ac = { day: today(), ids: [] };
  const shown = [];
  if (!q) { for (const a of info) { if (ac.ids.includes(a.key)) shown.push(a); } for (const a of info) { if (!ac.ids.includes(a.key) && ac.ids.length < 2) { ac.ids.push(a.key); shown.push(a); } } LSS("lf.acount", ac); }
  const all = [...crit, ...shown]; if (!all.length) return "";
  const btn = (k, l) => `<button class="ghost" data-x="${esc(k)}" style="padding:5px 10px;font-size:13px">${esc(l)}</button>`;
  return `<section class="card" id="alertC"><h2>Avisos de hoje</h2>${all.map(a => `<div class="alert ${a.cls}">${esc(a.text)}<div class="acts" style="justify-content:flex-start;margin-top:8px;flex-wrap:wrap">${a.acts.map(([l, k]) => btn(k, l)).join("")}</div></div>`).join("")}
    <div class="muted">No máximo 2 avisos informativos por dia. Alertas de risco aparecem sempre. Os avisos aparecem aqui dentro do app quando você abre (avisos no celular fechado precisam de um servidor).</div></section>`;
}

/* ----- voz com cartão de confirmação ----- */
let vq = null, vqT = 0, vqUndo = null, vqUndoT = 0;
const WD = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const normTxt = x => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const wordsOf = x => normTxt(x).replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
function matchCard(txt) {
  const sp = " " + wordsOf(txt).join(" ") + " "; let best = null;
  for (const c of store.cards) {
    const toks = wordsOf(c.name).filter(w => w.length >= 2); if (!toks.length) continue;
    const hit = toks.filter(w => sp.includes(" " + w + " ")).length; if (!hit) continue;
    const score = hit / toks.length + (sp.includes(" " + toks.join(" ") + " ") ? 1 : 0) + hit / 100;
    if (!best || score > best.score) best = { c, toks, score, tie: false }; else if (score === best.score) best.tie = true;
  }
  return best;
}
function extractPar(txt) {
  const W = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12 };
  const re = /(?:parcelad[oa]\s+)?(?:em\s+)?\b(\d{1,2}|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)\s*(?:x\b|vezes|parcelas)|parcelad[oa]\s+em\s+(\d{1,2})\b/i;
  const m = txt.match(re); if (!m) return { n: 1, rest: txt };
  const raw = normTxt(m[1] || m[2] || ""), n = W[raw] || Number(raw) || 1;
  return { n: n >= 2 && n <= 24 ? n : 1, rest: txt.replace(m[0], " ") };
}
function voiceExtra(txt) {
  const s = txt.toLowerCase(), td = today(); let date = td;
  if (/anteontem/.test(s)) date = addDaysIso(td, -2); else if (/ontem/.test(s)) date = addDaysIso(td, -1);
  else { const i = WD.findIndex(w => new RegExp("\\b" + w + "(-feira)?\\b").test(s)); if (i >= 0) { const cur = nowD().getDay(); let back = (cur - i + 7) % 7; if (back === 0) back = 7; date = addDaysIso(td, -back); } }
  let pay = /\bpix\b/.test(s) ? "Pix" : /d[eé]bito/.test(s) ? "Débito" : /cr[eé]dito|cart[aã]o/.test(s) ? "Crédito" : /dinheiro|esp[eé]cie/.test(s) ? "Dinheiro" : "";
  const cm = store.cards.length ? matchCard(txt) : null, named = cm && !cm.tie ? cm : null;
  if (named && !pay) pay = "Crédito";
  if (pay === "Crédito" && store.cards.length) {
    const c = named ? named.c : (store.cards.length === 1 ? store.cards[0] : null);
    if (c) { const ac = store.accounts.find(a => a.id === accValid(c.acc)); return { date, pay, card: c.id, cardName: c.name, acc: ac.id, accName: ac.name, strip: named ? named.toks : [] }; }
    const ac = store.accounts.find(a => a.id === accValid(store.lastAcc)); return { date, pay, credit: true, needCard: true, acc: ac.id, accName: ac.name, strip: [] };
  }
  const want = pay === "Crédito" ? a => isCard(a) : pay === "Dinheiro" ? a => /Carteira/.test(a.type) : pay ? a => a.type === "Conta corrente" : null;
  const acc = (want && store.accounts.find(want)) || store.accounts.find(a => a.id === store.lastAcc) || store.accounts[0];
  return { date, pay, acc: acc.id, accName: acc.name, strip: [] };
}
function voiceAll(txt) {
  const pr = extractPar(txt), t2 = pr.rest, v = parseVoice(t2), x = voiceExtra(t2);
  let desc = v.desc;
  if (x.strip && x.strip.length) desc = desc.split(/\s+/).filter(w => !x.strip.includes(wordsOf(w).join(""))).join(" ");
  desc = desc ? desc.charAt(0).toUpperCase() + desc.slice(1) : "";
  const cat = v.type === "out" ? (classify(desc) || "Outros") : incomeCat(desc);
  const { strip, ...rest } = x;
  return { type: v.type, val: v.val, desc, cat, ...rest, par: x.pay === "Crédito" ? pr.n : 1 };
}
/* cria o lançamento (e as parcelas) de uma compra, igual à tela de lançamento */
function addPurchase(p) {
  const card = p.card ? cardById(p.card) : null, par = card ? Math.max(1, p.par || 1) : 1, ts = Date.now(), ids = [];
  const each = Math.floor(p.cents / par), extra = p.cents - each * par, grp = par > 1 ? uid() : "", d0 = p.desc || p.cat;
  for (let k = 0; k < par; k++) {
    const dt = addMonths(p.date, k), nt = { id: uid(), date: dt, type: p.type, cat: p.cat, desc: p.desc, cents: each + (k === 0 ? extra : 0), fixed: false, acc: p.acc, planned: false, upd: ts };
    if (par > 1) { nt.desc = `${d0} (${k + 1}/${par})`; nt.parc = { n: par, k: k + 1, grp }; }
    if (!card && p.type === "out" && payOf(p.pay)) nt.pay = p.pay;
    if (card) { nt.card = card.id; nt.inv = invOf(card, dt); if (!billRec(card.id, nt.inv)) ensureBill(card.id, nt.inv, { acc: p.acc, sched: true }); }
    store.tx.push(nt); ids.push(nt.id);
  }
  if (card) store.lastCard = card.id;
  store.lastAcc = p.acc;
  return ids;
}
/* ----- pergunta por voz: "quanto gastei de gasolina este mês?" ----- */
const SYN = [["gasolina", "combustivel", "etanol", "alcool", "diesel", "abastecimento", "abasteci", "posto", "gnv"], ["mercado", "supermercado", "feira", "padaria"], ["uber", "99", "corrida", "app"], ["farmacia", "remedio", "remedios", "drogaria"], ["restaurante", "lanche", "ifood", "comida", "pizza"]];
const MESES = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const Q_STOP = new Set("quanto quantos quanta eu foi foram gastei gasto gastos gastou paguei pago pagos recebi recebido ganhei de do da dos das no na nos nas em com para pra por com mes meses esse este essa esta neste nesta atual passado ultimo hoje ontem semana ano o a os as um uma que qual total valor reais real ja tudo ao aos me diz diga fala fale mostra mostre e foi deu custou ate agora so apenas nesse nessa nesses desse dessa deste desta num numa durante dentro".split(" "));
function isQuery(txt) {
  const s = normTxt(txt);
  return !/\d/.test(s) && (/\bquanto\b/.test(s) || /\bqual\b.*\b(gasto|total|valor)\b/.test(s) || /\b(total|soma|resumo) (de|do|da|com|dos|das)\b/.test(s));
}
function qPeriod(s) {
  const td = today(), cur = td.slice(0, 7), y = td.slice(0, 4);
  if (/\bhoje\b/.test(s)) return { from: td, to: td, label: "hoje" };
  if (/\bontem\b/.test(s)) { const d = addDaysIso(td, -1); return { from: d, to: d, label: "ontem" }; }
  if (/\bsemana\b/.test(s)) { const dow = (nowD().getDay() + 6) % 7, from = addDaysIso(td, -dow); return { from, to: td, label: "nesta semana" }; }
  if (/\b(este|esse|neste|nesse) ano\b|\bano todo\b/.test(s)) return { from: y + "-01-01", to: y + "-12-31", label: "em " + y };
  if (/\bmes passado\b|\bultimo mes\b/.test(s)) { const m = shift(cur, -1); return { from: m + "-01", to: m + "-31", label: "em " + monthLabel(m).toLowerCase() }; }
  const mi = MESES.findIndex(n => new RegExp("\\b" + n + "\\b").test(s));
  if (mi >= 0) { const yy = mi + 1 > Number(td.slice(5, 7)) ? String(Number(y) - 1) : y, m = yy + "-" + pad2(mi + 1); return { from: m + "-01", to: m + "-31", label: "em " + monthLabel(m).toLowerCase() }; }
  return { from: cur + "-01", to: cur + "-31", label: "em " + monthLabel(cur).toLowerCase() };
}
function voiceQuery(txt) {
  const s = normTxt(txt), per = qPeriod(s), inn = /\b(recebi|recebido|ganhei|receita|receitas|entrou)\b/.test(s), type = inn ? "in" : "out";
  const toks = wordsOf(txt).filter(w => w.length > 1 && !Q_STOP.has(w) && !MESES.includes(w));
  const groups = toks.map(w => { const g = SYN.find(l => l.includes(w)); return g || [w]; });
  const hay = t => normTxt((t.desc || "") + " " + (t.cat || ""));
  const hit = t => groups.every(g => g.some(w => hay(t).includes(w)));
  const all = store.tx.filter(t => !t.ex && t.type === type && t.date >= per.from && t.date <= per.to && hit(t));
  const real = all.filter(t => !t.planned), plan = all.filter(t => t.planned);
  const cash = real.filter(t => !t.card), card = real.filter(t => t.card);
  const invs = [...new Set(card.map(t => (cardById(t.card) ? cardById(t.card).name + " " + invLabel(t.inv) : "")).filter(Boolean))];
  return { type, per, subject: toks.join(" "), total: sum(real, t => t.cents), cash: sum(cash, t => t.cents), nCash: cash.length, card: sum(card, t => t.cents), nCard: card.length, invs, plan: sum(plan, t => t.cents), nPlan: plan.length, items: real.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6) };
}
function vqAnswerHtml(a) {
  const what = (a.type === "in" ? "Recebido" : "Gasto") + (a.subject ? " com " + esc(a.subject) : "") + " " + esc(a.per.label);
  if (!a.total && !a.nPlan) return `<div class="vcard"><div><b>${what}</b></div><div>Não achei nenhum lançamento${a.subject ? " com “" + esc(a.subject) + "”" : ""} nesse período. Confira se a descrição ou a categoria tem essa palavra.</div><div class="acts"><button class="ghost" data-x="vcancel">Fechar</button></div></div>`;
  const row = (k, v) => `<div class="vrow"><span>${k}</span><span>${v}</span></div>`;
  return `<div class="vcard" style="border-color:var(--${a.type === "in" ? "in" : "out"})"><div><b>${what}</b></div>
    ${row("Total", `<b class="num">${brl(a.total)}</b>`)}
    ${a.nCash ? row("À vista (Pix, débito, dinheiro)", `${brl(a.cash)} · ${a.nCash} lançamento${a.nCash > 1 ? "s" : ""}`) : ""}
    ${a.nCard ? row("No cartão", `${brl(a.card)} · ${a.nCard} lançamento${a.nCard > 1 ? "s" : ""}`) : ""}
    ${a.invs.length ? `<div class="muted">Compras no cartão entram na fatura de ${esc(a.invs.join(", "))}, mas o gasto é contado pela data da compra.</div>` : ""}
    ${a.nPlan ? `<div class="muted">Mais ${brl(a.plan)} ainda programado (a pagar), fora do total.</div>` : ""}
    ${a.items.length ? `<div class="muted" style="margin-top:6px">${a.items.map(t => esc(fmtDate(t.date).slice(0, 5) + " · " + (t.desc || t.cat) + " · " + brl(t.cents) + (t.card ? " (cartão)" : ""))).join("<br>")}</div>` : ""}
    <div class="acts"><button class="ghost" data-x="vcancel">Fechar</button></div></div>`;
}
function vqRender() {
  const el = $("vcard"); if (!el) return;
  if (vqUndo) { el.innerHTML = `<div class="vcard"><div>${esc(vqUndo.msg)}</div><div class="acts"><button class="ghost" data-x="vundo">Desfazer</button></div></div>`; return; }
  if (!vq) { el.innerHTML = ""; return; }
  if (vq.ans) { el.innerHTML = vqAnswerHtml(vq.ans); return; }
  if (vq.typing) { el.innerHTML = `<div class="vcard"><div><b>Digite o lançamento ou a pergunta</b></div><form id="vTxt" class="inline" novalidate><input id="v-txt" placeholder="gastei 45 no mercado no Pix" autocomplete="off" enterkeyhint="send" aria-label="Lançamento ou pergunta"><button class="save" type="submit">Enviar</button></form><div class="muted">Exemplos: “gastei 45 reais no mercado no Pix” ou “quanto gastei de gasolina este mês?”</div><div class="acts"><button class="ghost" data-x="vcancel">Cancelar</button></div></div>`; const i = $("v-txt"); if (i) setTimeout(() => i.focus(), 50); return; }
  if (vq.listening) { el.innerHTML = `<div class="vcard"><div>Ouvindo… fale agora. Ex.: "gastei 45 reais no mercado no Pix" ou "quanto gastei de gasolina este mês?".</div><div class="acts"><button class="ghost" data-x="vcancel">Cancelar</button></div></div>`; return; }
  const p = vq.p;
  if (!p.cents) { el.innerHTML = `<div class="vcard"><div>Não entendi o valor. <b>Qual foi o valor?</b></div><form id="vVal" class="inline" novalidate><input id="v-val" inputmode="decimal" placeholder="0,00" autocomplete="off"><button class="save" type="submit">OK</button></form><div class="acts"><button class="ghost" data-x="vcancel">Cancelar</button></div></div>`; setTimeout(() => $("v-val") && $("v-val").focus(), 50); return; }
  const c = p.card && cardById(p.card), row = (k, v) => `<div class="vrow"><span>${k}</span><span>${v}</span></div>`;
  const when = p.date === today() ? "hoje" : p.date === addDaysIso(today(), -1) ? "ontem" : "";
  let inv = "";
  if (c) {
    const iv = invOf(c, p.date), rec = billRec(c.id, iv), closed = Number(p.date.slice(8)) > c.close;
    inv = row("Fatura", `${invLabel(iv)} · fecha ${fmtDate(invClose(c, iv))} · vence ${fmtDate(rec && rec.due ? rec.due : invDue(c, iv))}`)
      + (closed ? `<div class="muted">A fatura de ${invLabel(shift(iv, -1))} já tinha fechado no dia ${c.close}, por isso a compra entra na de ${invLabel(iv)}.</div>` : "")
      + (p.par > 1 ? row("Parcelas", `${p.par}x de ${brl(Math.floor(p.cents / p.par))}, uma em cada fatura`) : "");
  }
  const cardRow = p.pay === "Crédito" && store.cards.length ? (store.cards.length > 1 || p.needCard
    ? `<div class="vrow"><span>Cartão</span><select id="v-card" aria-label="Cartão">${p.needCard ? `<option value="">Escolha o cartão</option>` : ""}${store.cards.map(k => `<option value="${k.id}"${k.id === p.card ? " selected" : ""}>${esc(k.name)}</option>`).join("")}</select></div>` : row("Cartão", esc(p.cardName))) : "";
  el.innerHTML = `<div class="vcard" style="border-color:${p.type === "in" ? "var(--in)" : "var(--out)"}"><div><b>Confira antes de lançar</b></div>
    ${row("Tipo", p.type === "in" ? "Receita" : "Despesa")}${row("Valor", `<b>${brl(p.cents)}</b>`)}${row("Descrição", esc(p.desc || "Sem descrição"))}${row("Categoria", esc(p.cat))}${row("Data", `${when ? when + ", " : ""}${fmtDate(p.date)}`)}${row("Forma", esc(p.pay || "Não informada"))}${cardRow}${inv}${row(c ? "Conta (classificação e pagamento da fatura)" : p.type === "in" ? "Entra na conta" : "Sai da conta", esc(p.accName))}
    <div class="acts"><button class="save" data-x="vok"${p.needCard ? " disabled" : ""} style="padding:10px 16px">${p.needCard ? "Escolha o cartão" : "Confirmar lançamento"}</button><button class="ghost" data-x="vedit">Editar</button><button class="ghost" data-x="vcancel">Cancelar</button></div></div>`;
}
function vqStart() {
  clearInterval(vqT); clearTimeout(vqUndoT); vqUndo = null; vq = { listening: true }; vqRender();
  try {
    const rec = new SR(); rec.lang = "pt-BR"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = ev => vqGot(ev.results[0][0].transcript);
    rec.onerror = () => { vq = null; vqRender(); flash = "Não consegui ouvir. Confira a permissão do microfone."; $("vcard").innerHTML = `<div class="vcard"><div>${flash}</div></div>`; setTimeout(() => { if (!vq) $("vcard").innerHTML = ""; }, 3500); };
    rec.onend = () => { if (vq && vq.listening) { vq = null; vqRender(); } };
    rec.start();
  } catch (_) { vq = null; vqRender(); }
}
function vqGot(txt) {
  if (isQuery(txt)) { vq = { ans: voiceQuery(txt) }; vqRender(); return; }
  const a = voiceAll(txt);
  vq = { p: { type: a.type, cents: parseMoney(a.val || ""), desc: a.desc, cat: a.cat, date: a.date, pay: a.pay, card: a.card, cardName: a.cardName, needCard: !!a.needCard, par: a.par, acc: a.acc, accName: a.accName } };
  vqRender();
}
function vqCommit() {
  const p = vq.p; if (!p || !p.cents || p.needCard) return; vq = null; if (store.example) clearExample();
  const ids = addPurchase(p), c = p.card && cardById(p.card), tr = p.type === "out" && !c ? roundupFor(store.tx.find(t => t.id === ids[0])) : ""; save();
  vqUndo = { ids, msg: `Lançado: ${p.type === "in" ? "receita" : "despesa"} de ${brl(p.cents)}${c ? ` no cartão ${c.name}, fatura de ${invLabel(store.tx.find(t => t.id === ids[0]).inv)}` : ""}.${tr}` }; clearTimeout(vqUndoT); vqUndoT = setTimeout(() => { vqUndo = null; vqRender(); }, 9000);
  render(); vqRender();
}
function vqUndoDo() {
  if (!vqUndo) return; const ids = vqUndo.ids || []; vqUndo = null; clearTimeout(vqUndoT);
  store.del = store.del || []; ids.forEach(id => { store.del.push(id); store.cxmov.filter(m => m.tx === id).forEach(m => store.del.push(m.id)); store.cxmov = store.cxmov.filter(m => m.tx !== id); }); store.tx = store.tx.filter(t => !ids.includes(t.id)); save(); render(); vqRender();
}
document.addEventListener("change", e => {
  const t = e.target; if (!t || t.id !== "v-card" || !vq || !vq.p) return;
  const c = cardById(t.value); if (!c) { vq.p.card = ""; vq.p.needCard = true; } else { const ac = store.accounts.find(a => a.id === accValid(c.acc)); Object.assign(vq.p, { card: c.id, cardName: c.name, needCard: false, acc: ac.id, accName: ac.name }); }
  vqRender();
});

/* ----- digital (WebAuthn), só como atalho do PIN neste aparelho ----- */
let bioAvail = false;
if (window.PublicKeyCredential && PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(v => { bioAvail = !!v; }).catch(() => {});
const hasBio = () => bioAvail && !!LSG("lf.bio", "");
const bytesToB64u = b => b64(b).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64uToBytes = s => unb64(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
async function bioRegister() {
  const cred = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: "Lança Fácil" }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "usuario", displayName: "Usuário" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" }, timeout: 60000 } });
  LSS("lf.bio", bytesToB64u(cred.rawId));
}
async function bioCheck() {
  await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: "public-key", id: b64uToBytes(LSG("lf.bio", "")) }], userVerification: "required", timeout: 60000 } });
}

/* ----- exportar e excluir (LGPD) ----- */
function downloadText(name, txt, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
function exportAllJson() { const txt = JSON.stringify({ exportadoEm: new Date().toISOString(), email: user ? user.email || "" : "", dados: store }, null, 2); downloadText(`lancafacil-meus-dados-${today()}.json`, txt, "application/json"); }
function exportCsv() {
  const q = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`, acc = id => (store.accounts.find(a => a.id === id) || {}).name || "";
  const rows = [["data", "tipo", "categoria", "descricao", "valor", "conta", "cartao", "fatura", "fixa", "prevista", "forma"].join(";")].concat([...store.tx].sort((a, b) => a.date.localeCompare(b.date)).map(t => [t.date, t.type === "in" ? "receita" : "despesa", t.cat, t.desc, (t.cents / 100).toFixed(2).replace(".", ","), acc(t.acc), (cardById(t.card) || {}).name || "", t.inv || "", t.fixed ? "sim" : "nao", t.planned ? "sim" : "nao", t.card ? "Cartão de crédito" : t.pay || ""].map(q).join(";")));
  downloadText(`lancafacil-lancamentos-${today()}.csv`, "﻿" + rows.join("\n"), "text/csv;charset=utf-8");
}
function lgpdCard() {
  const sure = armed === "delacct";
  return `<section class="card more"><h2>Privacidade e seus dados (LGPD)</h2>
    <button class="toggle" data-x="hide" aria-pressed="${HIDE}">${HIDE ? "Valores escondidos (R$ ••••)" : "Esconder valores na tela"}</button>
    ${CLOUD && hasPin() && bioAvail ? `<button class="ghost" data-x="${hasBio() ? "bio:off" : "bio:on"}">${hasBio() ? "Desativar entrada por digital" : "Ativar entrada por digital"}</button><div class="muted">A digital só substitui o PIN neste aparelho, usando o desbloqueio do próprio celular. Ela não criptografa os dados.</div>` : (CLOUD ? `<div class="muted">Entrada por digital: ative o PIN primeiro, em Conta e segurança. Só aparece em celulares com digital configurada.</div>` : "")}
    <div class="muted">Você pode levar uma cópia de tudo e pedir a exclusão a qualquer momento.</div>
    <div class="two"><button class="ghost" data-x="exp:json">Exportar tudo (JSON)</button><button class="ghost" data-x="exp:csv">Exportar lançamentos (CSV)</button></div>
    <button class="ghost" data-x="onb:redo">Refazer o diagnóstico inicial</button>
    <button class="ghost" data-x="delacct" style="color:var(--out);border-color:var(--out)">${sure ? "Toque de novo para apagar tudo para sempre" : (CLOUD ? "Excluir minha conta e todos os dados" : "Apagar todos os dados deste aparelho")}</button>
    <div class="err" id="xerr">${esc(flash)}</div>
    <div class="disc">${CLOUD ? "Excluir apaga os seus lançamentos na nuvem, a cópia deste aparelho e o seu cadastro de e-mail. Não dá para desfazer." : "Apagar remove tudo deste aparelho. Não dá para desfazer; baixe um backup antes se quiser guardar."}</div></section>`;
}
async function deleteEverything() {
  let msg = "";
  if (CLOUD) {
    let rpcOk = false; try { const r = await sb.rpc("excluir_minha_conta"); rpcOk = !r.error; } catch (_) {}
    if (!rpcOk) { try { await sb.from("dados").delete().eq("user_id", user.id); } catch (_) {} msg = "Seus lançamentos foram apagados da nuvem. O cadastro de e-mail ainda existe porque a exclusão de conta não está ativada no servidor."; }
    else msg = "Conta e dados excluídos.";
    try { Object.keys(localStorage).filter(k => /^lancafacil\.|^lf\./.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
    await signOutNow(); authMsg = msg; render();
  } else {
    try { Object.keys(localStorage).filter(k => /^lancafacil\.|^lf\./.test(k)).forEach(k => localStorage.removeItem(k)); } catch (_) {}
    key = null; store = null; $("modal").innerHTML = ""; mode = "setup"; render();
  }
}

/* ----- cliques e envios dos extras ----- */
function xClick(t) {
  const x = t.dataset.x; if (!x) return false;
  const [k, a, b] = x.split(":");
  if (k === "hide") { HIDE = !HIDE; try { localStorage.setItem("lf.hide", HIDE ? "1" : "0"); } catch (_) {} render(); return true; }
  if (k === "vmic") { vqStart(); return true; }
  if (k === "vtype") { clearInterval(vqT); clearTimeout(vqUndoT); vqUndo = null; vq = { typing: true }; vqRender(); return true; }
  if (k === "plan") { planOpen(); return true; }
  if (k === "copypix") { const c = assin && assin.pix_chave; if (c && navigator.clipboard) navigator.clipboard.writeText(c).then(() => { t.textContent = "Chave copiada"; }, () => {}); return true; }
  if (k === "chk") { t.disabled = true; t.textContent = "Verificando…"; assinAt = 0; assinLoad().then(() => { if (assinBlocked()) { authMsg = "Ainda não consta o pagamento. Se já pagou, envie o comprovante e aguarde a liberação."; mode = "paywall"; } else { authMsg = ""; mode = "app"; startIdle(); } render(); }); return true; }
  if (k === "admreload") { admLoad(); return true; }
  if (k === "admpay") { admCall("admin_registrar_pagamento", { p_user: a, p_meses: 1 }, "Pagamento registrado: +1 mês."); return true; }
  if (k === "admtest") { admCall("admin_estender_teste", { p_user: a, p_dias: 7 }, "Teste estendido em 7 dias."); return true; }
  if (k === "admfree") { admCall("admin_definir_status", { p_user: a, p_acao: "isento", p_obs: null }, "Conta isenta de mensalidade."); return true; }
  if (k === "admnorm") { admCall("admin_definir_status", { p_user: a, p_acao: "normal", p_obs: null }, "Conta voltou a ser cobrada normalmente."); return true; }
  if (k === "admblk") { if (armed === "blk:" + a) admCall("admin_definir_status", { p_user: a, p_acao: "bloqueado", p_obs: "bloqueado pelo administrador" }, "Conta bloqueada."); else { armed = "blk:" + a; render(); } return true; }
  if (k === "doc") { docPick(); return true; }
  if (k === "msg") { msgOpen(); return true; }
  if (k === "baixa") { openBaixa(a); return true; }
  if (k === "bpay") { openBill("pay", a); return true; }
  if (k === "vcancel") { clearInterval(vqT); vq = null; vqRender(); return true; }
  if (k === "vok") { vqCommit(); return true; }
  if (k === "vundo") { vqUndoDo(); return true; }
  if (k === "vedit") { clearInterval(vqT); const p = vq.p; vq = null; vqRender(); openSheet(p.type, { val: (p.cents / 100).toFixed(2).replace(".", ","), desc: p.desc, cat: p.cat, date: p.date, acc: p.acc, card: p.card, credit: p.pay === "Crédito", par: p.par }); return true; }
  if (k === "goal") { const g = store.prefs.goals = store.prefs.goals || []; const i = g.indexOf(a); if (i >= 0) g.splice(i, 1); else g.push(a); onbOpen(); return true; }
  if (k === "onb") {
    if (a === "2" || a === "3") onbOpen(Number(a));
    else if (a === "apply") { const d = diag(); d.caps.forEach(c => { if (!store.budgets[c.cat]) store.budgets[c.cat] = c.cap; }); save(); flash = ""; onbOpen(3); }
    else if (a === "csv") { store.prefs.onboarded = true; save(); $("modal").innerHTML = ""; tab = "mais"; sub = "ajustes"; render(); }
    else if (a === "redo") { onb = { step: 1 }; onbOpen(1); }
    else onbFinish();
    return true;
  }
  if (k === "go") { tab = a; flash = ""; render(); window.scrollTo(0, 0); return true; }
  if (k === "dis") { const d = LSG("lf.dis", {}); d[x.slice(4)] = 1; LSS("lf.dis", d); render(); return true; }
  if (k === "canc") { const [key, desc] = x.slice(5).split("|"); (store.prefs.cancelar = store.prefs.cancelar || []).push({ id: uid(), desc }); const d = LSG("lf.dis", {}); d["dup:" + key + ":" + today().slice(0, 7)] = 1; LSS("lf.dis", d); save(); render(); return true; }
  if (k === "missadd" || k === "missrep") {
    const m = missingBills(today()).find(z => z.id === a); if (!m) { render(); return true; }
    const d = today().slice(0, 7) + "-" + pad2(Math.min(Math.max(m.day, 1), daysIn(...today().slice(0, 7).split("-").map(Number))));
    openSheet("out", { val: (m.cents / 100).toFixed(2).replace(".", ","), desc: m.desc, cat: m.cat, acc: m.acc, date: k === "missrep" ? d : today(), repeat: k === "missrep", planned: k === "missrep", note: k === "missrep" ? "Confira o valor médio e o dia. A conta passa a ser prevista todo mês e você dá baixa com o valor real quando chegar." : "Valor e categoria copiados dos meses anteriores. Confira antes de salvar." });
    return true;
  }
  if (k === "futprog") {
    const td = today(), l = store.tx.filter(t => !t.planned && !t.card && !t.ex && !t.recId && t.date > td && (a === "all" || t.id === a));
    l.forEach(t => { t.planned = true; t.upd = Date.now(); }); save();
    flash = l.length ? `${l.length === 1 ? "1 lançamento ficou programado" : l.length + " lançamentos ficaram programados"}. Quando pagar, toque em Dar baixa em Contas em aberto.` : ""; render(); return true;
  }
  if (k === "cancdone") { store.prefs.cancelar = (store.prefs.cancelar || []).filter(c => c.id !== a); save(); render(); return true; }
  if (k === "sob") { const c = store.caixinhas.find(y => y.id === a), v = Number(b); if (c && v > 0) { store.cxmov.push({ id: uid(), cx: c.id, date: today(), cents: v, kind: "in", acc: store.lastAcc || store.accounts[0].id }); const d = LSG("lf.dis", {}); d["sob:" + today()] = 1; LSS("lf.dis", d); save(); flash = `Guardado ${brl(v)} em ${c.name}.`; render(); } return true; }
  if (k === "rf") { return simClick({ dataset: { rf: x.slice(3) } }) || true; }
  if (k === "exp") { if (a === "json") exportAllJson(); else exportCsv(); return true; }
  if (k === "delacct") { if (armed === "delacct") { armed = null; deleteEverything(); } else { armed = "delacct"; render(); } return true; }
  if (k === "bio") {
    (async () => { try { if (a === "on") { await bioRegister(); flash = "Entrada por digital ativada."; } else { try { localStorage.removeItem("lf.bio"); } catch (_) {} flash = "Entrada por digital desativada."; } } catch (_) { flash = "Não consegui ativar a digital. Confira se ela está configurada no celular."; } render(); })(); return true;
  }
  if (k === "bioin") { bioCheck().then(() => { mode = assinBlocked() ? "paywall" : "app"; startIdle(); render(); }).catch(() => { const e = $("gerr"); if (e) e.textContent = "Digital não reconhecida. Use o PIN."; }); return true; }
  return false;
}
async function xSubmit(id) {
  if (id === "admCfg") {
    const er = $("ac-err"), v = parseMoney($("ac-val").value), te = parseInt($("ac-teste").value, 10), ca = parseInt($("ac-car").value, 10);
    if (!(v >= 100)) { er.textContent = "Informe o valor da mensalidade (mínimo R$ 1,00)."; return true; }
    if (!(te >= 0 && te <= 365) || !(ca >= 0 && ca <= 60)) { er.textContent = "Dias de teste: 0 a 365. Carência: 0 a 60."; return true; }
    const zap = $("ac-zap").value.replace(/\D/g, "");
    if (zap && zap.length < 10) { er.textContent = "WhatsApp: informe com DDD."; return true; }
    er.textContent = "Salvando…";
    try { const r = await sb.rpc("admin_config", { p_valor_centavos: v, p_teste_dias: te, p_carencia_dias: ca, p_pix: $("ac-pix").value.trim(), p_whatsapp: zap, p_mensagem: $("ac-msg").value.trim() }); if (r.error) throw r.error; assinAt = 0; await assinLoad(); admMsg = "Valores salvos."; render(); }
    catch (x) { er.textContent = "Não salvou: " + ((x && x.message) || "tente de novo"); }
    return true;
  }
  if (id === "vTxt") { const t = $("v-txt").value.trim(); if (t) vqGot(t); return true; }
  if (id === "vVal") { const c = parseMoney($("v-val").value); if (c > 0) { vq.p.cents = c; vqRender(); } return true; }
  return false;
}

/* ---------- cliques ---------- */
document.addEventListener("click", e => {
  const t = e.target.closest("button"); if (!t) return;
  if (CLOUD && cloudClick(t)) return;
  if (simClick(t)) return;
  if (xClick(t)) return;
  if (cardClick(t)) return;
  if (t.dataset.show) { const i = $(t.dataset.show); const show = i.type === "password"; i.type = show ? "text" : "password"; t.textContent = show ? "Ocultar" : "Mostrar"; }
  else if (t.dataset.act === "lock") lock();
  else if (t.dataset.sub) { sub = t.dataset.sub; flash = ""; render(); if (sub === "admin") admLoad(); }
  else if (t.dataset.tab) { tab = t.dataset.tab; flash = ""; render(); }
  else if (t.dataset.m) { ym = shift(ym, Number(t.dataset.m)); armed = null; render(); }
  else if (t.dataset.del) {
    if (armed === t.dataset.del) { const gone = store.tx.find(x => x.id === armed); if (gone && gone.recId) { const r = store.recurring.find(z => z.id === gone.recId); if (r) (r.skip = r.skip || []).push(gone.date.slice(0, 7)); } (store.del = store.del || []).push(armed); { const tr = store.cxmov.filter(m => m.tx === armed); tr.forEach(m => store.del.push(m.id)); store.cxmov = store.cxmov.filter(m => m.tx !== armed); } if (gone && gone.pg && !gone.planned) famAdjust(gone, gone.cents); store.tx = store.tx.filter(x => x.id !== armed); armed = null; if (!store.tx.some(x => x.ex)) store.example = false; save(); }
    else armed = t.dataset.del;
    render();
  }
  else if (t.id === "clearEx") { clearExample(); save(); render(); }
  else if (t.id === "forgot") {
    $("forgotbox").innerHTML = `<div class="disc"><b>Não dá para recuperar a senha.</b> Os dados estão criptografados com ela. Você pode apagar tudo deste aparelho e criar uma senha nova, depois restaurar um backup, se tiver.<button class="ghost" id="wipe" style="width:100%;margin-top:8px">Apagar tudo e recomeçar</button></div>`;
  }
  else if (t.id === "wipe") {
    if (t.dataset.sure) { try { localStorage.removeItem(KEY1); localStorage.removeItem(KEY2); localStorage.removeItem(FAILK); } catch (_) {} mode = "setup"; render(); }
    else { t.dataset.sure = "1"; t.textContent = "Toque de novo para apagar tudo"; t.style.color = "var(--out)"; t.style.borderColor = "var(--out)"; }
  }
  else if (t.dataset.fix) { const x = store.tx.find(y => y.id === t.dataset.fix); if (x) { x.fixed = !x.fixed; x.upd = Date.now(); save(); render(); } }
  else if (t.dataset.baixa) openBaixa(t.dataset.baixa);
  else if (t.dataset.delacc) {
    if (armed === t.dataset.delacc) { store.accounts = store.accounts.filter(a => a.id !== armed); armed = null; save(); } else armed = t.dataset.delacc; render();
  }
  else if (t.dataset.newrec) openSheet(t.dataset.newrec, { repeat: true });
  else if (t.dataset.delrec) {
    if (armed === t.dataset.delrec) { store.recurring = store.recurring.filter(r => r.id !== armed); armed = null; save(); }
    else armed = t.dataset.delrec;
    render();
  }
  else if (t.id === "aiStart") { aiConfirm = true; aiConfirmModal(calc(ym), calc(shift(ym, -1))); }
  else if (t.id === "aiCancel") { $("modal").innerHTML = ""; }
  else if (t.id === "aiSend") { $("modal").innerHTML = ""; aiChat = [{ role: "user", content: buildSummary(calc(ym), calc(shift(ym, -1))) + "\n\nFaça a análise do mês e dê dicas." }]; runAI(); }
  else if (t.id === "copySum") {
    const txt = buildSummary(calc(ym), calc(shift(ym, -1))) + "\n\nAnalise o meu mês e dê dicas.", msg = $("summsg");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { msg.textContent = "Resumo copiado. Cole no assistente do projeto."; }).catch(() => { msg.innerHTML = `Não foi possível copiar sozinho. Selecione e copie:<textarea readonly>${esc(txt)}</textarea>`; msg.querySelector("textarea").select(); });
  }
  else if (t.id === "bkNow") { backupFile().then(() => render()); }
  else if (t.id === "doImp") {
    const rows = impRows(), exist = new Set(store.tx.map(x => [x.date, x.cents, x.type, (x.desc || "").toLowerCase()].join("|")));
    const fresh = rows.filter(r => !exist.has([r.date, r.cents, r.type, r.desc.toLowerCase()].join("|")));
    if (store.example) { clearExample(); }
    const accId = imp.acc || store.lastAcc || store.accounts[0].id;
    fresh.forEach(r => store.tx.push({ id: uid(), date: r.date, type: r.type, cat: r.cat, desc: r.desc, cents: r.cents, fixed: false, acc: accId, ...(r.type === "out" && payFromText(r.desc) ? { pay: payFromText(r.desc) } : {}) }));
    if (fresh.length) ym = fresh.map(r => r.date).sort().pop().slice(0, 7);
    flash = `${fresh.length} lançamentos importados (${rows.length - fresh.length} repetidos ignorados). Revise as categorias abaixo, é só tocar para trocar.`;
    imp = null; save(); tab = "lanc"; render();
  }
  else if (t.id === "doBk") {
    if (!t.dataset.sure) { t.dataset.sure = "1"; t.textContent = "Toque de novo para substituir os dados atuais"; return; }
    restoreFromPending();
  }
  else if (t.id === "copyBk") {
    const txt = JSON.stringify(store), msg = $("bkmsg");
    (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { msg.textContent = "Backup copiado. Cole em um lugar seguro, como suas notas."; })
      .catch(() => { msg.innerHTML = `Não foi possível copiar sozinho. Selecione e copie:<textarea readonly>${esc(txt)}</textarea>`; msg.querySelector("textarea").select(); });
  }
  else if (t.id === "showRs") { $("bkmsg").innerHTML = `<textarea id="rs" placeholder="Cole aqui o backup"></textarea><button class="ghost" id="doRs" style="width:100%;margin-top:6px">Restaurar este backup</button>`; }
  else if (t.id === "doRs") {
    try { const o = JSON.parse($("rs").value); if (!Array.isArray(o.tx)) throw 0; store = o; norm(); save(); render(); }
    catch (_) { $("bkmsg").insertAdjacentHTML("beforeend", `<div class="err">Backup inválido. Cole o texto completo.</div>`); }
  }
});
$("addOut").onclick = () => openSheet("out");
$("addIn").onclick = () => openSheet("in");

async function runAI() {
  aiBusy = true; aiErr = ""; render();
  try { const j = await callAI({ mode: "analise", messages: aiChat }); aiChat.push({ role: "assistant", content: j.texto || "" }); }
  catch (e) { aiErr = e.message; if (aiChat.length === 1) aiChat = []; else if (aiChat.length && aiChat[aiChat.length - 1].role === "user") aiChat.pop(); }
  aiBusy = false; render();
}
/* ---------- backup em arquivo e restauração ---------- */
async function backupFile() {
  store.lastBackup = Date.now(); await seal();
  let txt; try { txt = key ? localStorage.getItem(KEY2) : JSON.stringify(store); } catch (_) { txt = JSON.stringify(store); }
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([txt], { type: "application/json" }));
  a.download = `lancafacil-backup-${today()}.json`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function restoreFromPending() {
  try {
    let obj = pendingBk;
    if (obj.v === 2) { const pw = $("bk-pw").value; const k = await deriveKey(pw, unb64(obj.salt)); obj = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(obj.iv) }, k, unb64(obj.ct)))); }
    if (!Array.isArray(obj.tx)) throw 0;
    store = obj; norm(); applyRecurring(); pendingBk = null; save(); flash = ""; render();
  } catch (_) { $("bkmsg").innerHTML = `<div class="err">Não consegui abrir este backup. Confira a senha usada quando ele foi criado.</div>`; }
}
document.addEventListener("change", e => {
  const t = e.target;
  if (t.id === "csvfile" && t.files[0]) {
    t.files[0].text().then(txt => { const rows = parseCSV(txt); if (rows.length < 2) { imp = null; $("imp").innerHTML = `<div class="err">Não encontrei linhas neste arquivo.</div>`; return; } const g = guessMap(rows); imp = { rows, hasHeader: g.hasHeader, map: g.map, invert: false }; render(); });
  } else if (t.dataset.imp) {
    if (t.dataset.imp === "invert") imp.invert = t.checked; else if (t.dataset.imp === "acc") imp.acc = t.value; else imp.map[t.dataset.imp] = Number(t.value);
    $("imp").innerHTML = impView();
  } else if (t.dataset.acc) { const x = store.tx.find(y => y.id === t.dataset.acc); if (x) { x.acc = t.value; x.upd = Date.now(); save(); render(); } }
  else if (t.dataset.cat) { const x = store.tx.find(y => y.id === t.dataset.cat); if (x) { x.cat = t.value; x.upd = Date.now(); save(); render(); } }
  else if (t.id === "bkfile" && t.files[0]) {
    t.files[0].text().then(txt => {
      try { pendingBk = JSON.parse(txt); } catch (_) { pendingBk = null; }
      if (!pendingBk || !(pendingBk.v === 2 || Array.isArray(pendingBk.tx))) { pendingBk = null; $("bkmsg").innerHTML = `<div class="err">Arquivo de backup inválido.</div>`; return; }
      $("bkmsg").innerHTML = `${pendingBk.v === 2 ? pwField("bk-pw", "Senha usada neste backup", "current-password") : ""}<button class="ghost" id="doBk" style="width:100%;margin-top:6px">Restaurar este backup</button>`;
    });
  }
});

/* ---------- início ---------- */
(function boot() {
  if (CLOUD) { cloudBoot(); return; }
  let has2 = false; try { has2 = !!localStorage.getItem(KEY2); } catch (_) {}
  if (!CAN_CRYPTO) {
    try { store = JSON.parse(localStorage.getItem(KEY1)); } catch (_) {}
    if (!store || !Array.isArray(store.tx)) store = seedStore();
    mode = "app"; afterOpen();
  } else mode = has2 ? "lock" : "setup";
  render();
})();
/* ---------- instalar na tela inicial ---------- */
let deferredInstall = null;
const isStandalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
const UA = navigator.userAgent || "";
const isIOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
const isInApp = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Messenger|; wv\)|Telegram|MicroMessenger/i.test(UA);
const isSafariIOS = isIOS && /Safari/.test(UA) && !/CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram/.test(UA);
function installInfo() {
  if (isStandalone()) return null;
  if (isInApp) return { kind: "inapp", text: "Para instalar o Lança Fácil, abra este endereço direto no " + (isIOS ? "Safari" : "Chrome") + " do celular. Aqui dentro de outro app a opção não aparece." };
  if (deferredInstall) return { kind: "prompt", text: "Instale o Lança Fácil no celular: abre como app, em tela cheia, direto da tela inicial." };
  if (isIOS) return isSafariIOS ? { kind: "ios", text: "Para instalar no iPhone: toque em Compartilhar (o quadrado com a seta para cima) e depois em “Adicionar à Tela de Início”." } : { kind: "inapp", text: "No iPhone, a instalação só funciona pelo Safari. Abra este endereço no Safari e use Compartilhar > Adicionar à Tela de Início." };
  return null;
}
function installActs(kind, close) {
  return (kind === "prompt" ? `<button class="save" data-inst="go" style="padding:8px 14px">Instalar app</button>` : kind === "inapp" ? `<button class="ghost" data-inst="copy" style="padding:8px 14px">Copiar endereço</button>` : "") + (close ? `<button class="ghost" data-inst="no" style="padding:8px 14px">${kind === "ios" ? "Entendi" : "Agora não"}</button>` : "");
}
function installCard() {
  if (isStandalone()) return `<section class="card more"><h2>Ícone no celular</h2><div class="muted">✓ O Lança Fácil já está instalado e abre direto da tela inicial.</div></section>`;
  const i = installInfo() || { kind: "manual", text: isIOS ? "Para criar o ícone no iPhone, abra este endereço no Safari, toque em Compartilhar (o quadrado com a seta) e depois em “Adicionar à Tela de Início”." : "Para criar o ícone no Android: abra este endereço no Chrome, toque nos três pontinhos (⋮) no canto e escolha “Instalar app” ou “Adicionar à tela inicial”." };
  return `<section class="card more"><h2>Instalar no celular</h2><div class="muted">${esc(i.text)}</div><div class="acts" style="justify-content:flex-start">${installActs(i.kind, false)}</div><div class="muted" id="instmsg"></div></section>`;
}
function installBar() {
  let el = document.getElementById("inst"); const i = installInfo(), snooze = LSG("lf.inst", 0);
  if (!i || Date.now() < snooze) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "inst"; el.className = "inst"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "Instalar o app"); document.body.appendChild(el); }
  el.innerHTML = `<div><b>Instalar o Lança Fácil</b><br>${esc(i.text)}</div><div class="acts">${installActs(i.kind, true)}</div>`;
}
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); deferredInstall = e; installBar(); if (mode === "app" && tab === "mais" && sub === "ajustes") render(); });
window.addEventListener("appinstalled", () => { deferredInstall = null; LSS("lf.inst", Date.now() + 365 * 864e5); installBar(); });
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-inst]"); if (!b) return;
  const k = b.dataset.inst;
  if (k === "go" && deferredInstall) { const d = deferredInstall; deferredInstall = null; try { d.prompt(); const r = await d.userChoice; if (r && r.outcome === "dismissed") LSS("lf.inst", Date.now() + 3 * 864e5); } catch (_) {} installBar(); if (mode === "app") render(); }
  else if (k === "no") { LSS("lf.inst", Date.now() + 7 * 864e5); installBar(); }
  else if (k === "copy") { const url = location.href.split("#")[0], m = document.getElementById("instmsg"); (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => { if (m) m.textContent = "Endereço copiado. Cole no " + (isIOS ? "Safari." : "Chrome."); else b.textContent = "Copiado"; }).catch(() => { prompt("Copie este endereço e abra no navegador:", url); }); }
});
setTimeout(installBar, 1500);
if (window.matchMedia) { try { matchMedia("(display-mode: standalone)").addEventListener("change", installBar); } catch (_) {} }

if ("serviceWorker" in navigator) {
  const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadSW && !reloaded) { reloaded = true; location.reload(); } });
  navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => { r.update(); document.addEventListener("visibilitychange", () => { if (!document.hidden) r.update().catch(() => {}); }); }).catch(() => {});
}
