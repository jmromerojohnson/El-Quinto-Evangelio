/* El Quinto Evangelio — guía de los lugares santos */
(() => {
"use strict";

const HERO = "fotos/dominus-flevit/05.jpg";  // Jerusalén desde la ventana de Dominus Flevit
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const view = $("#view");

/* ---------- Guardado local ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("qe." + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("qe." + k, JSON.stringify(v)); } catch {} }
};
let visited = store.get("visited", {});   // {id: "2027-03-10"}
let notes = store.get("notes", {});       // {id: {t: "...", u: "2027-03-10T.."}}

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtDate = s => { if (!s) return ""; const [y, m, d] = s.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("es-CL", { day: "numeric", month: "long", year: "numeric" }); };

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("on"), 2200);
}

/* ---------- Sincronización con Google Drive ---------- */
// ID de cliente OAuth del proyecto de Google Cloud (es público: no es una clave secreta).
const GOOGLE_CLIENT_ID = "61352018665-0gqivq8mvag7f67j8tk8dper0brdnjlr.apps.googleusercontent.com";
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const FILE_NAME = "El Quinto Evangelio - notas.json";
const API = "https://www.googleapis.com";
let visitedU = store.get("visitedU", {});   // {id: fecha ISO del último cambio de "visitado"}
const sync = { busy: false, err: false, client: null, cb: null, ecb: null };
const syncOn = () => !!GOOGLE_CLIENT_ID && store.get("gconn", false);
const syncTok = () => { const t = store.get("gtok", null); return t && t.exp > Date.now() + 60000 ? t.v : null; };

function loadGIS() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (loadGIS.p) return loadGIS.p;
  return loadGIS.p = new Promise((ok, ko) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client"; sc.async = true;
    sc.onload = ok; sc.onerror = () => { loadGIS.p = null; ko(new Error("gis")); };
    document.head.appendChild(sc);
  });
}
// Pide permiso a Google. Tiene que llamarse directamente desde un toque del usuario.
function getToken(first) {
  return new Promise((ok, ko) => {
    if (!window.google?.accounts?.oauth2) { loadGIS().catch(() => {}); return ko(new Error("gis")); }
    if (!sync.client) sync.client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE,
      callback: r => sync.cb && sync.cb(r), error_callback: e => sync.ecb && sync.ecb(e)
    });
    sync.cb = r => {
      if (r.error || !r.access_token) return ko(new Error(r.error || "token"));
      store.set("gtok", { v: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 }); ok(r.access_token);
    };
    sync.ecb = e => ko(new Error(e?.type || "popup"));
    sync.client.requestAccessToken({ prompt: first ? "consent" : "" });
  });
}
async function gfetch(url, opt = {}) {
  const t = syncTok(); if (!t) throw Object.assign(new Error("auth"), { auth: true });
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: "Bearer " + t } });
  if (r.status === 401) { store.set("gtok", null); throw Object.assign(new Error("auth"), { auth: true }); }
  if (!r.ok) throw Object.assign(new Error("drive " + r.status), { status: r.status });
  return r;
}
async function findFile() {
  const cached = store.get("gfile", null); if (cached) return cached;
  const q = encodeURIComponent(`name='${FILE_NAME}' and trashed=false`);
  const r = await (await gfetch(`${API}/drive/v3/files?q=${q}&spaces=drive&orderBy=modifiedTime%20desc&fields=files(id)`)).json();
  const id = r.files?.[0]?.id || null; if (id) store.set("gfile", id); return id;
}
async function readFile(id) {
  try { return await (await gfetch(`${API}/drive/v3/files/${id}?alt=media`)).json(); }
  catch (e) { if (e.status === 404) { store.set("gfile", null); return undefined; } throw e; }
}
async function writeFile(id, doc) {
  const body = JSON.stringify(doc);
  if (id) { await gfetch(`${API}/upload/drive/v3/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body }); return id; }
  const b = "qe" + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name: FILE_NAME, mimeType: "application/json", description: "Notas y lugares visitados de la app El Quinto Evangelio." });
  const r = await (await gfetch(`${API}/upload/drive/v3/files?uploadType=multipart&fields=id`, { method: "POST",
    headers: { "Content-Type": "multipart/related; boundary=" + b },
    body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` })).json();
  store.set("gfile", r.id); return r.id;
}
const canon = o => JSON.stringify(o, (k, v) => v && typeof v === "object" && !Array.isArray(v) ? Object.keys(v).sort().reduce((a, x) => (a[x] = v[x], a), {}) : v);
function localDoc() {
  const vis = {};
  new Set([...Object.keys(visited), ...Object.keys(visitedU)]).forEach(id => { vis[id] = { d: visited[id] || null, u: visitedU[id] || "" }; });
  return { app: "el-quinto-evangelio", v: 1, notes: { ...notes }, visited: vis };
}
function mergeDocs(a, b) {
  const pick = (x = {}, y = {}) => { const o = {}; new Set([...Object.keys(x), ...Object.keys(y)]).forEach(k => { o[k] = !y[k] ? x[k] : !x[k] ? y[k] : ((y[k].u || "") > (x[k].u || "") ? y[k] : x[k]); }); return o; };
  return { app: "el-quinto-evangelio", v: 1, notes: pick(a.notes, b.notes), visited: pick(a.visited, b.visited) };
}
function applyDoc(doc) {
  notes = { ...doc.notes }; visited = {}; visitedU = {};
  Object.entries(doc.visited || {}).forEach(([id, x]) => { if (x.d) visited[id] = x.d; if (x.u) visitedU[id] = x.u; });
  store.set("notes", notes); store.set("visited", visited); store.set("visitedU", visitedU);
}
function refreshView() {
  if (document.activeElement?.id === "note" || !lb.hidden) return;
  const y = window.scrollY, h = current;
  if (!h) renderHome(); else if (h === "lugares") renderList(); else if (h === "notas") renderNotes(); else if (BY[h]) renderPlace(h);
  requestAnimationFrame(() => window.scrollTo(0, y));
}
function markDirty() {
  if (!syncOn()) return;
  store.set("gdirty", true); syncUI();
  clearTimeout(markDirty.h); markDirty.h = setTimeout(() => runSync(), 2500);
}
async function runSync(fromTap) {
  if (!syncOn() || sync.busy) return;
  if (!navigator.onLine) return syncUI();
  if (!syncTok()) {
    if (!fromTap) return syncUI();
    try { await getToken(false); } catch { sync.err = true; return syncUI(); }
  }
  sync.busy = true; sync.err = false; syncUI();
  try {
    let id = await findFile(), remote = id ? await readFile(id) : null;
    if (remote === undefined) { id = await findFile(); remote = id ? await readFile(id) : null; }
    const local = localDoc();
    const merged = remote && remote.notes ? mergeDocs(local, remote) : local;
    if (canon(merged) !== canon(local)) { applyDoc(mergeDocs(localDoc(), merged)); refreshView(); }
    if (!remote || canon(merged) !== canon(remote)) await writeFile(id, merged);
    store.set("glast", new Date().toISOString());
    store.set("gdirty", canon(localDoc()) !== canon(merged));
  } catch (e) { sync.err = !e.auth; }
  sync.busy = false; syncUI();
  if (store.get("gdirty", false) && syncTok()) { clearTimeout(markDirty.h); markDirty.h = setTimeout(() => runSync(), 2500); }
}
async function connectDrive() {
  try { await getToken(true); }
  catch (e) { toast(e.message === "gis" ? "Cargando Google… probá de nuevo en un segundo" : "No se pudo conectar con Google"); return; }
  store.set("gconn", true); store.set("gdirty", true);
  await runSync(true);
  if (!sync.err) toast("Conectado: tus notas se guardan en tu Drive");
  refreshView();
}
function disconnectDrive() {
  const t = syncTok(); if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
  ["gconn", "gtok", "gfile", "gdirty", "glast"].forEach(k => { try { localStorage.removeItem("qe." + k); } catch {} });
  toast("Desconectado. Las notas siguen en este teléfono."); refreshView();
}
function syncStatus() {
  if (sync.busy) return "Sincronizando…";
  if (!navigator.onLine) return "Sin conexión: se sincroniza cuando vuelva la señal.";
  if (sync.err) return "No se pudo sincronizar. Probá de nuevo.";
  const last = store.get("glast", null);
  if (!syncTok()) return (store.get("gdirty", false) ? "Hay cambios sin sincronizar. " : "") + "Tocá «Sincronizar ahora» para traer y guardar tus cambios.";
  if (store.get("gdirty", false)) return "Cambios pendientes…";
  if (!last) return "Conectado a Google Drive.";
  const d = new Date(last), hoy = d.toDateString() === new Date().toDateString();
  return "Sincronizado " + (hoy ? "hoy a las " : "el " + fmtDate(last) + " a las ") + d.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }) + ".";
}
function syncUI() {
  const st = $("#syncSt"); if (st) st.textContent = syncStatus();
  const nb = $("#syncNow"); if (nb) nb.disabled = sync.busy;
  const pill = $("#syncPill"); if (!pill) return;
  const last = store.get("glast", null);
  const stale = !last || Date.now() - new Date(last).getTime() > 6 * 3600e3;
  pill.hidden = !(syncOn() && !syncTok() && !sync.busy && navigator.onLine && current !== "notas" && (store.get("gdirty", false) || stale));
}
function syncBox() {
  if (!GOOGLE_CLIENT_ID) return "";
  if (!syncOn()) return `<section class="syncbox">
      <h2>Tus notas en todos tus dispositivos</h2>
      <p>Conectá tu cuenta de Google y las notas y los lugares visitados se guardan en tu Google Drive. Así los ves igual en el celular, el tablet y el computador. Nadie más tiene acceso.</p>
      <button class="btn pri" id="syncConn">${I.cloud}<span>Conectar con Google Drive</span></button></section>`;
  return `<section class="syncbox on">
      <div class="row">${I.cloud}<div><b>Google Drive</b><div class="st" id="syncSt">${esc(syncStatus())}</div></div></div>
      <div class="actions"><button class="btn" id="syncNow"><span>Sincronizar ahora</span></button>
      <button class="lnk" id="syncOff">Desconectar</button></div></section>`;
}
function bindSyncBox() {
  if ($("#syncConn")) $("#syncConn").onclick = connectDrive;
  if ($("#syncNow")) $("#syncNow").onclick = () => runSync(true);
  if ($("#syncOff")) $("#syncOff").onclick = disconnectDrive;
  if (GOOGLE_CLIENT_ID) loadGIS().catch(() => {});
}

/* ---------- Iconos ---------- */
const I = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
  map: '<svg viewBox="0 0 24 24"><path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4"/></svg>',
  tip: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
  down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>',
  cloud: '<svg viewBox="0 0 24 24"><path d="M7 18.5h10.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.4 9.6 4.5 4.5 0 0 0 7 18.5z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M10 6.5h10M10 12h10M10 17.5h10"/><circle cx="5" cy="6.5" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="5" cy="17.5" r="1.2"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>',
  cross: '<svg class="cross" viewBox="0 0 100 100" aria-hidden="true"><path d="M46 27h8v19h19v8H54v19h-8V54H27v-8h19z"/><path d="M38 23h24v8H38zM38 69h24v8H38zM23 38h8v24h-8zM69 38h8v24h-8z"/><path d="M22 17h4v14h-4zM17 22h14v4H17zM74 17h4v14h-4zM69 22h14v4H69zM22 69h4v14h-4zM17 74h14v4H17zM74 69h4v14h-4zM69 74h14v4H69z"/></svg>'
};

/* ---------- Datos ---------- */
let DATA, FOTOS, BY = {}, ORDER = [];
async function load() {
  const [l, f, own] = await Promise.all([fetch("data/lugares.json").then(r => r.json()), fetch("data/fotos_meta.json").then(r => r.json()), fetch("data/fotos_propias.json").then(r => r.ok ? r.json() : {}).catch(() => ({}))]);
  DATA = l; FOTOS = f;
  Object.entries(own).forEach(([id, list]) => { FOTOS[id] = list.concat(FOTOS[id] || []); });
  DATA.lugares.forEach(p => { BY[p.id] = p; ORDER.push(p.id); });
}
const region = id => DATA.regiones.find(r => r.id === id)?.nombre || "";
const fotos = id => FOTOS[id] || [];
const cover = id => fotos(id)[0];

/* ---------- Router ---------- */
const scrollMemo = {};
let current = "";
function route() {
  scrollMemo[current] = window.scrollY;
  const h = decodeURIComponent(location.hash.slice(1));
  current = h;
  let tab = "inicio";
  if (!h) renderHome();
  else if (h === "lugares") { renderList(); tab = "lugares"; }
  else if (h === "notas") { renderNotes(); tab = "notas"; }
  else if (BY[h]) { renderPlace(h); tab = "lugares"; }
  else { location.replace("#"); return; }
  document.querySelectorAll(".tabs a").forEach(a => a.classList.toggle("on", a.dataset.tab === tab));
  syncUI();
  const y = BY[h] ? 0 : (scrollMemo[h] || 0);
  requestAnimationFrame(() => window.scrollTo(0, y));
}

/* ---------- Inicio ---------- */
function card(id) {
  const p = BY[id], c = cover(id);
  return `<a class="card" href="#${id}">
    ${c ? `<img src="${esc(c.m)}" alt="" loading="lazy" decoding="async">` : ""}
    ${visited[id] ? `<span class="badge">${I.check}Visitado</span>` : ""}
    <div class="t"><h3>${esc(p.nombre)}</h3><small>${esc(p.ubicacion)}</small></div></a>`;
}

function renderHome() {
  const n = Object.keys(visited).filter(k => BY[k]).length, total = ORDER.length;
  const last = store.get("last", null);
  view.innerHTML = `
  <section class="hero">
    <img src="${HERO}" alt="Jerusalén vista desde la ventana de Dominus Flevit" fetchpriority="high">
    <div class="in">
      <h1>El Quinto Evangelio</h1>
      <p>Treinta y un lugares donde el Evangelio se puede tocar: su historia, su Palabra y una oración para cada uno.</p>
      <div class="ded">Para Joaquín, peregrino en Tierra Santa</div>
    </div>
  </section>
  <div class="wrap">
    <div class="progress"><div class="pcard">
      <div><b>${n}</b> <span class="mute">de ${total} lugares visitados</span></div>
      ${last && BY[last] ? `<a href="#${last}">Seguir en ${esc(BY[last].nombre.split(":")[0])} ›</a>` : `<a href="#lugares">Ver todos ›</a>`}
      <div class="bar"><i style="width:${(n / total * 100).toFixed(1)}%"></i></div>
    </div></div>
    ${DATA.regiones.map(r => {
      const ids = ORDER.filter(id => BY[id].region === r.id);
      return `<section class="sec"><div class="sec-h"><h2>${esc(r.nombre)}</h2><span>${ids.length} lugares</span></div>
        <div class="rail">${ids.map(card).join("")}</div></section>`;
    }).join("")}
    <section class="travel">
      <h2>Para el viaje</h2>
      <p>En los santuarios la señal suele fallar. Descargá todas las fotos en alta calidad para tener la guía completa sin internet.</p>
      <button class="btn pri" id="dl">${I.down}<span>Descargar fotos (≈70 MB)</span></button>
      <div class="dl-bar" id="dlBar" hidden><i></i></div>
      <p class="mute" id="dlMsg" style="margin:10px 0 0;font-size:14px"></p>
    </section>
    <p class="foot">Fotos de Wikimedia Commons, con sus autores y licencias en cada lugar.</p>
  </div>`;
  $("#dl").onclick = downloadAll;
  checkOffline();
}

/* ---------- Lista ---------- */
function rowHTML(id) {
  const p = BY[id], c = cover(id);
  return `<a class="row" href="#${id}" data-q="${esc((p.nombre + " " + p.ubicacion + " " + region(p.region)).toLowerCase())}">
    ${c ? `<img src="${esc(c.m)}" alt="" loading="lazy" decoding="async">` : "<span></span>"}
    <div><h3>${esc(p.nombre)}</h3><small>${esc(p.ubicacion)}</small></div>
    <span class="ok ${visited[id] ? "on" : ""}" aria-label="${visited[id] ? "Visitado" : "No visitado"}">${visited[id] ? I.check : ""}</span></a>`;
}
function renderList() {
  view.innerHTML = `<div class="wrap">
    <header class="top"><p class="eyebrow">${ORDER.length} lugares santos</p><h1>Lugares</h1></header>
    <div class="search"><input id="q" type="search" placeholder="Buscar un lugar…" aria-label="Buscar un lugar" autocomplete="off"></div>
    <div id="groups">${DATA.regiones.map(r => `<section class="group" data-r="${r.id}"><h2>${esc(r.nombre)}</h2>
      ${ORDER.filter(id => BY[id].region === r.id).map(rowHTML).join("")}</section>`).join("")}</div>
    <p class="empty" id="none" hidden>No hay lugares con ese nombre.</p></div>`;
  const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  $("#q").oninput = e => {
    const q = norm(e.target.value.trim().toLowerCase());
    let any = false;
    document.querySelectorAll(".group").forEach(g => {
      let vis = 0;
      g.querySelectorAll(".row").forEach(r => { const ok = !q || norm(r.dataset.q).includes(q); r.hidden = !ok; vis += ok; });
      g.hidden = !vis; any ||= vis > 0;
    });
    $("#none").hidden = any;
  };
}

/* ---------- Ficha ---------- */
function renderPlace(id) {
  const p = BY[id], fs = fotos(id), i = ORDER.indexOf(id);
  const prev = BY[ORDER[(i - 1 + ORDER.length) % ORDER.length]], next = BY[ORDER[(i + 1) % ORDER.length]];
  store.set("last", id);
  const full = !!p.que_paso;
  const note = notes[id]?.t || "";
  view.innerHTML = `
  <button class="back" id="back" aria-label="Volver">${I.back}</button>
  ${fs.length ? `<section class="gal" aria-label="Fotos">
    <div class="gal-track" id="gt">${fs.map((f, k) => `<button data-k="${k}" aria-label="Ver foto ${k + 1} en grande"><img src="${esc(f.f)}" alt="${esc(p.nombre)}, foto ${k + 1}" ${k ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async"></button>`).join("")}</div>
    ${fs.length > 1 ? `<button class="arrow prev" id="gp" aria-label="Foto anterior">${I.back}</button><button class="arrow next" id="gn" aria-label="Foto siguiente">${I.next}</button>` : ""}
    <span class="cnt" id="gc">1 / ${fs.length}</span>
  </section>` : `<div style="height:calc(72px + var(--safe-t))"></div>`}
  ${fs.length > 1 ? `<div class="thumbs" id="th">${fs.map((f, k) => `<button data-k="${k}" class="${k ? "" : "on"}" aria-label="Foto ${k + 1}"><img src="${esc(f.m)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}
  <div class="wrap">
    <header class="head">
      <p class="eyebrow">${esc(region(p.region))}</p>
      <h1>${esc(p.nombre)}</h1>
      <p class="loc">${esc(p.ubicacion)}</p>
      <div class="actions">
        <button class="btn visit ${visited[id] ? "on" : ""}" id="visit">${I.check}<span>${visited[id] ? "Visitado" : "Marcar como visitado"}</span></button>
        <label class="btn vdate" id="vdl" ${visited[id] ? "" : "hidden"}>${I.cal}<input type="date" id="vdate" value="${esc(visited[id] || "")}" aria-label="Fecha de la visita"></label>
        <a class="btn" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.nombre + ", " + p.ubicacion)}" target="_blank" rel="noopener">${I.map}<span>Cómo llegar</span></a>
      </div>
    </header>
    <div class="layout"><div>
    ${full ? `
      <section class="block"><h2>Qué pasó acá</h2>
        <p>${esc(p.que_paso)}</p>
        <p class="refs">${esc(p.referencias)}</p>
        ${[].concat(p.versiculo || []).map(v => `<div class="verse"><q>${esc(v.texto)}</q><cite>${esc(v.ref)}</cite>${v.nota ? `<small>${esc(v.nota)}</small>` : ""}</div>`).join("")}
      </section>
      ${p.historia ? `<section class="block"><h2>Historia</h2><ol class="tl">${p.historia.map(h => `<li><b>${esc(h.a)}</b><span>${esc(h.t)}</span></li>`).join("")}</ol></section>` : ""}
      ${p.ver ? `<section class="block"><h2>Qué no perderse</h2><div class="see">${p.ver.map(v => `<div><h3>${esc(v.t)}</h3><p>${esc(v.d)}</p></div>`).join("")}</div></section>` : ""}
      ${p.rezar ? `<section class="block"><h2>Para rezar acá</h2><div class="pray">${p.rezar.map(r => `<figure><blockquote>${esc(r.texto)}</blockquote><figcaption>${r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.fuente)}</a>` : esc(r.fuente)}</figcaption></figure>`).join("")}</div></section>` : ""}
      ${p.huella ? `<section class="block"><h2>Tras los pasos del beato Álvaro</h2><div class="trace"><p>${esc(p.huella.texto)}</p>${p.huella.url ? `<a href="${esc(p.huella.url)}" target="_blank" rel="noopener">Fuente: opusdei.org</a>` : ""}</div></section>` : ""}
      ${p.practico ? `<section class="block"><h2>Consejo práctico</h2><div class="tip">${I.tip}<p>${esc(p.practico)}</p></div></section>` : ""}
    ` : `<div class="soon"><h2>Texto en preparación</h2><p style="margin:0">Pronto: qué pasó acá, historia, qué no perderse y una oración para este lugar.</p></div>`}
    </div><aside class="aside">
      <section class="block notes"><h2>Mis notas</h2>
        <div class="rte">
          <div class="tb" role="toolbar" aria-label="Formato del texto">
            <button type="button" data-c="bold" aria-label="Negrita" aria-pressed="false"><b>N</b></button>
            <button type="button" data-c="underline" aria-label="Subrayado" aria-pressed="false"><u>S</u></button>
            <button type="button" data-c="insertUnorderedList" aria-label="Viñetas" aria-pressed="false">${I.list}</button>
          </div>
          <div id="note" class="ed" contenteditable="true" role="textbox" aria-multiline="true" data-ph="Lo que viste, lo que rezaste, una idea para la columna…" aria-label="Mis notas sobre ${esc(p.nombre)}">${noteHTML(notes[id])}</div>
        </div>
        <div class="st" id="nst">${notes[id]?.t?.trim() && notes[id].u ? "Guardado el " + esc(fmtDate(notes[id].u)) : noteHint()}</div>
      </section>
      <section class="block">
        ${p.fuentes ? `<details><summary>Fuentes</summary><ul class="srcs">${p.fuentes.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join("")}</ul></details>` : ""}
        <details><summary>Créditos de las fotos</summary><ul class="credits">${fs.map((f, k) => f.propia ? `<li>${k + 1}. ${esc(f.autor)}</li>` : `<li>${k + 1}. <a href="${esc(f.fuente)}" target="_blank" rel="noopener">${esc(f.autor)}</a>${f.licencia ? " · " + (f.licencia_url ? `<a href="${esc(f.licencia_url)}" target="_blank" rel="noopener">${esc(f.licencia)}</a>` : esc(f.licencia)) : ""} · Wikimedia Commons</li>`).join("")}</ul></details>
      </section>
    </aside></div>
    <nav class="pn" aria-label="Otros lugares">
      <a href="#${prev.id}"><small>‹ Anterior</small><b>${esc(prev.nombre)}</b></a>
      <a href="#${next.id}"><small>Siguiente ›</small><b>${esc(next.nombre)}</b></a>
    </nav>
  </div>`;

  $("#back").onclick = () => { if (sessionStorage.getItem("qe.nav")) history.back(); else location.hash = "lugares"; };

  // Galería
  const gt = $("#gt"), th = $("#th");
  if (gt) {
  const goTo = k => { k = (k + fs.length) % fs.length; gt.scrollTo({ left: k * gt.clientWidth, behavior: "smooth" }); };
  const cur = () => Math.round(gt.scrollLeft / gt.clientWidth);
  gt.addEventListener("scroll", () => {
    const k = cur(); $("#gc").textContent = `${k + 1} / ${fs.length}`;
    if (th) th.querySelectorAll("button").forEach((b, j) => { b.classList.toggle("on", j === k); if (j === k) b.scrollIntoView({ block: "nearest", inline: "nearest" }); });
  }, { passive: true });
  gt.onclick = e => { const b = e.target.closest("button"); if (b) openLB(fs, +b.dataset.k, p.nombre); };
  if (th) th.onclick = e => { const b = e.target.closest("button"); if (b) goTo(+b.dataset.k); };
  if ($("#gp")) { $("#gp").onclick = () => goTo(cur() - 1); $("#gn").onclick = () => goTo(cur() + 1); }
  }

  // Visitado
  $("#visit").onclick = e => {
    if (visited[id]) delete visited[id]; else visited[id] = today();
    visitedU[id] = new Date().toISOString();
    store.set("visited", visited); store.set("visitedU", visitedU); markDirty();
    const b = e.currentTarget; b.classList.toggle("on", !!visited[id]);
    b.querySelector("span").textContent = visited[id] ? "Visitado" : "Marcar como visitado";
    $("#vdl").hidden = !visited[id]; $("#vdate").value = visited[id] || "";
    if (visited[id]) toast("¡Un lugar más en el camino! Podés cambiar la fecha.");
  };
  $("#vdate").onclick = e => { try { e.target.showPicker(); } catch {} };
  $("#vdate").onchange = e => {
    const v = e.target.value; if (!v) { e.target.value = visited[id] || ""; return; }
    visited[id] = v; visitedU[id] = new Date().toISOString();
    store.set("visited", visited); store.set("visitedU", visitedU); markDirty();
    toast("Fecha de la visita: " + fmtDate(v));
  };

  // Notas
  const ta = $("#note");
  try { document.execCommand("styleWithCSS", false, false); } catch {}
  const tbState = () => document.querySelectorAll(".tb button").forEach(b => { let on = false; try { on = document.queryCommandState(b.dataset.c); } catch {} b.setAttribute("aria-pressed", on); });
  document.querySelectorAll(".tb button").forEach(b => {
    b.onmousedown = e => e.preventDefault();
    b.onclick = () => { ta.focus(); document.execCommand(b.dataset.c, false, null); tbState(); ta.oninput(); };
  });
  ta.onkeyup = ta.onmouseup = ta.onfocus = tbState;
  ta.onpaste = e => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain")); };
  ta.oninput = () => {
    clearTimeout(ta.h);
    $("#nst").textContent = "Escribiendo…";
    ta.h = setTimeout(() => {
      const h = cleanHTML(ta.innerHTML), t = htmlToText(h);
      if (!t.trim() && ta.innerHTML) ta.innerHTML = "";
      notes[id] = t.trim() ? { t, h, u: new Date().toISOString() } : { t: "", u: new Date().toISOString() };
      store.set("notes", notes); markDirty();
      $("#nst").textContent = t.trim() ? (syncOn() ? "Guardado · se sincroniza con tu Drive" : "Guardado") : noteHint();
    }, 500);
  };
}

/* ---------- Notas ---------- */
const ALLOW = new Set(["B", "STRONG", "U", "I", "EM", "UL", "OL", "LI", "BR", "DIV", "P"]);
function cleanHTML(html) {
  const t = document.createElement("template"); t.innerHTML = html || "";
  const walk = n => [...n.childNodes].forEach(c => {
    if (c.nodeType === 1) { walk(c); if (ALLOW.has(c.tagName)) [...c.attributes].forEach(a => c.removeAttribute(a.name)); else c.replaceWith(...c.childNodes); }
    else if (c.nodeType !== 3) c.remove();
  });
  walk(t.content); return t.innerHTML;
}
function htmlToText(h) {
  const t = document.createElement("template"); t.innerHTML = h || ""; let out = "";
  const walk = n => { for (const c of n.childNodes) {
    if (c.nodeType === 3) { out += c.nodeValue; continue; }
    if (c.nodeType !== 1) continue;
    if (c.tagName === "BR") { out += "\n"; continue; }
    const block = /^(DIV|P|LI|UL|OL)$/.test(c.tagName);
    if (block && out && !out.endsWith("\n")) out += "\n";
    if (c.tagName === "LI") out += "• ";
    walk(c);
    if (block && !out.endsWith("\n")) out += "\n";
  } };
  walk(t.content); return out.replace(/\n{3,}/g, "\n\n").trim();
}
const noteHTML = n => n?.h ? cleanHTML(n.h) : esc(n?.t || "").replace(/\n/g, "<br>");
const noteHint = () => syncOn() ? "Se guarda solo y se sincroniza con tu Drive." : "Se guarda solo, en este teléfono.";
function allNotesText() {
  return ORDER.filter(id => notes[id]?.t?.trim()).map(id => `${BY[id].nombre.toUpperCase()}\n${visited[id] ? "Visitado el " + fmtDate(visited[id]) + "\n" : ""}\n${notes[id].t.trim()}\n`).join("\n———\n\n");
}
function renderNotes() {
  const ids = ORDER.filter(id => notes[id]?.t?.trim());
  view.innerHTML = `<div class="wrap">
    <header class="top"><p class="eyebrow">Cuaderno del peregrino</p><h1>Mis notas</h1></header>
    ${syncBox()}
    ${ids.length ? `<div class="actions" style="margin:6px 0 16px">
        <button class="btn" id="cp">${I.copy}<span>Copiar todas</span></button>
        <button class="btn" id="tx">${I.down}<span>Descargar .txt</span></button></div>
      <div class="nlist">${ids.map(id => `<article class="note"><a href="#${id}"><h3>${esc(BY[id].nombre)} ›</h3></a>
        <div class="d">${notes[id].u ? "Última edición: " + esc(fmtDate(notes[id].u)) : ""}${visited[id] ? " · Visitado el " + esc(fmtDate(visited[id])) : ""}</div>
        <div class="rt">${noteHTML(notes[id])}</div></article>`).join("")}</div>`
    : `<p class="empty">Todavía no hay notas.<br>Entrá a cualquier lugar y escribí en "Mis notas": queda guardado acá.</p>`}
  </div>`;
  bindSyncBox();
  if (!ids.length) return;
  $("#cp").onclick = async () => { try { await navigator.clipboard.writeText(allNotesText()); toast("Notas copiadas"); } catch { toast("No se pudo copiar"); } };
  $("#tx").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([allNotesText()], { type: "text/plain;charset=utf-8" }));
    a.download = `Notas Tierra Santa ${today()}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

/* ---------- Visor a pantalla completa ---------- */
const lb = $("#lb"), lbT = $("#lbTrack");
let lbFs = [], lbName = "", lastFocus;
function openLB(fs, k, name) {
  lbFs = fs; lbName = name; lastFocus = document.activeElement;
  lbT.innerHTML = fs.map((f, j) => `<figure><img src="${esc(f.f)}" alt="${esc(name)}, foto ${j + 1}" loading="${Math.abs(j - k) < 2 ? "eager" : "lazy"}"></figure>`).join("");
  lb.hidden = false; document.body.style.overflow = "hidden";
  requestAnimationFrame(() => { lbT.scrollLeft = k * lbT.clientWidth; capLB(); });
  $("#lbClose").focus();
}
function capLB() {
  const k = Math.round(lbT.scrollLeft / lbT.clientWidth), f = lbFs[k]; if (!f) return;
  $("#lbCap").innerHTML = `<b>${k + 1} / ${lbFs.length}</b> · ${esc(lbName)}<br>${f.propia ? esc(f.autor) : `Foto: <a href="${esc(f.fuente)}" target="_blank" rel="noopener">${esc(f.autor)}</a>${f.licencia ? " · " + esc(f.licencia) : ""}`}`;
}
function closeLB() { lb.hidden = true; document.body.style.overflow = ""; lastFocus?.focus?.(); }
lbT.addEventListener("scroll", () => { clearTimeout(lbT.h); lbT.h = setTimeout(capLB, 60); }, { passive: true });
$("#lbClose").onclick = closeLB;
const lbGo = d => { const k = Math.round(lbT.scrollLeft / lbT.clientWidth) + d; if (k >= 0 && k < lbFs.length) lbT.scrollTo({ left: k * lbT.clientWidth, behavior: "smooth" }); };
$("#lbPrev").onclick = () => lbGo(-1); $("#lbNext").onclick = () => lbGo(1);
addEventListener("keydown", e => {
  if (lb.hidden) return;
  if (e.key === "Escape") closeLB();
  if (e.key === "ArrowLeft") lbGo(-1);
  if (e.key === "ArrowRight") lbGo(1);
});

/* ---------- Sin conexión ---------- */
const allFull = () => Object.values(FOTOS).flat().map(f => f.f);
const allMed = () => Object.values(FOTOS).flat().map(f => f.m);
async function checkOffline() {
  if (!("caches" in window)) return;
  try {
    const c = await caches.open("qe-fotos");
    const keys = new Set((await c.keys()).map(r => new URL(r.url).pathname.split("/").slice(-3).join("/")));
    const have = allFull().filter(u => keys.has(u)).length, tot = allFull().length;
    const msg = $("#dlMsg"); if (!msg) return;
    if (have === tot) { msg.textContent = "Listo: todas las fotos están guardadas en este teléfono."; $("#dl").disabled = true; $("#dl span").textContent = "Fotos descargadas"; }
    else if (have) msg.textContent = `${have} de ${tot} fotos ya guardadas.`;
  } catch {}
}
async function downloadAll() {
  if (!("caches" in window) || !navigator.serviceWorker?.controller) { toast("Abrí la app una vez más y volvé a intentar"); return; }
  const b = $("#dl"), bar = $("#dlBar"), msg = $("#dlMsg"), list = allFull();
  b.disabled = true; bar.hidden = false;
  let done = 0, fail = 0;
  const step = async u => { try { const r = await fetch(u); if (!r.ok) fail++; } catch { fail++; } done++; bar.firstElementChild.style.width = (done / list.length * 100) + "%"; msg.textContent = `Descargando… ${done} de ${list.length}`; };
  const queue = list.slice(); const workers = Array.from({ length: 4 }, async () => { while (queue.length) await step(queue.shift()); });
  await Promise.all(workers);
  msg.textContent = fail ? `Quedaron ${fail} fotos sin descargar. Probá de nuevo con mejor señal.` : "Listo: todas las fotos están guardadas en este teléfono.";
  b.querySelector("span").textContent = fail ? "Reintentar" : "Fotos descargadas"; b.disabled = !fail;
  if (navigator.storage?.persist) navigator.storage.persist();
}

/* ---------- Arranque ---------- */
addEventListener("hashchange", () => { sessionStorage.setItem("qe.nav", "1"); route(); });
load().then(() => {
  route();
  $("#syncPill").onclick = () => runSync(true);
  if (syncOn()) { loadGIS().catch(() => {}); runSync(); }
  addEventListener("online", () => runSync());
  addEventListener("offline", syncUI);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") runSync(); });
  if ("serviceWorker" in navigator) {
    // Cuando llega una versión nueva de la app, recarga una vez (salvo que esté escribiendo)
    const hadCtrl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadCtrl || sessionStorage.getItem("qe.upd")) return;
      if (document.activeElement?.id === "note") return;
      sessionStorage.setItem("qe.upd", "1"); location.reload();
    });
    navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(() => navigator.serviceWorker.ready).then(() => {
      // Guarda las miniaturas en segundo plano para que la portada y la lista funcionen sin internet
      const go = () => allMed().forEach((u, k) => setTimeout(() => fetch(u).catch(() => {}), k * 40));
      ("requestIdleCallback" in window) ? requestIdleCallback(go) : setTimeout(go, 3000);
    }).catch(() => {});
  }
}).catch(() => { view.innerHTML = `<div class="wrap"><p class="empty">No se pudo cargar la guía. Revisá la conexión y recargá.</p></div>`; });
})();
