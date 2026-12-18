'use strict';
/* =========================================================
   Mis Gastos — control de gastos personales (100 % local)
   Los datos se guardan en localStorage de este dispositivo.
   ========================================================= */

const KEY = 'misgastos.v1';
const MAX_CATS = 8;               // la paleta de colores tiene 8 tonos distinguibles
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const MESES_C = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const DEFAULT_CATS = [
  ['personal', 'Personal', '🧍'],
  ['comida', 'Comida', '🍔'],
  ['diversion', 'Diversión', '🎉'],
  ['pareja', 'Pareja', '❤️'],
];

/* ---------- utilidades ---------- */
const fmtMoney = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const money = n => fmtMoney.format(Math.round((n || 0) * 100) / 100);
const pct = x => Math.round(x * 100) + '%';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const monthKey = s => s.slice(0, 7);
const daysInMonth = (y, m0) => new Date(y, m0 + 1, 0).getDate();
const sum = arr => arr.reduce((a, e) => a + e.amount, 0);
const byNewest = (a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0);

/* Quincenas: 1–15 y 16–fin de mes. Clave: "YYYY-MM-1" o "YYYY-MM-2" */
const qKey = s => s.slice(0, 7) + (+s.slice(8, 10) <= 15 ? '-1' : '-2');
function qRange(key) {
  const [y, m, q] = key.split('-').map(Number);
  const start = q === 1 ? 1 : 16;
  const end = q === 1 ? 15 : daysInMonth(y, m - 1);
  return { y, m, q, start, end };
}
const qLabel = key => { const r = qRange(key); return `${r.start}–${r.end} ${MESES_C[r.m - 1]} ${r.y}`; };
function prevQ(key) {
  const r = qRange(key);
  if (r.q === 2) return `${r.y}-${pad(r.m)}-1`;
  const d = new Date(r.y, r.m - 2, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-2`;
}
const monthLabel = mk => { const [y, m] = mk.split('-').map(Number); return `${MESES[m - 1]} ${y}`; };
function prevMonth(mk) { const [y, m] = mk.split('-').map(Number); const d = new Date(y, m - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }

function shortDate(s) {
  const t = today();
  if (s === t) return 'Hoy';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (s === ymd(y)) return 'Ayer';
  const d = parseYmd(s);
  return `${d.getDate()} ${MESES_C[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
function longDate(s) {
  const sd = shortDate(s);
  if (sd === 'Hoy' || sd === 'Ayer') return sd;
  const d = parseYmd(s);
  return `${DIAS[d.getDay()]} ${sd}`;
}

/* Acepta "150", "150.50", "150,50", "1,500", "1,500.25" */
function parseAmount(raw) {
  let s = String(raw).replace(/[^\d.,]/g, '');
  if (s.includes('.') && s.includes(',')) s = s.replace(/,/g, '');
  else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

/* ---------- estado ---------- */
function fresh() {
  return {
    v: 1,
    expenses: [],
    categories: DEFAULT_CATS.map(([id, name, emoji], i) => ({ id, name, emoji, slot: i + 1 })),
    settings: { monthlyBudget: 0, catBudgets: {}, notify: false },
    alertLog: {},
    lastSummarySeen: null,
  };
}
function normalize(s) {
  const f = fresh();
  return {
    ...f, ...s,
    settings: { ...f.settings, ...(s.settings || {}), catBudgets: { ...((s.settings || {}).catBudgets || {}) } },
    alertLog: s.alertLog || {},
    categories: Array.isArray(s.categories) && s.categories.length ? s.categories : f.categories,
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.expenses)) return normalize(s);
  } catch (e) { /* datos dañados: empezamos de cero */ }
  return fresh();
}
let state = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { showToast('No se pudo guardar en el dispositivo'); }
}

const ui = { tab: 'home', sumMode: 'q', histFilter: null };

/* ---------- consultas ---------- */
const inMonth = mk => state.expenses.filter(e => e.date.startsWith(mk));
const inQ = k => state.expenses.filter(e => qKey(e.date) === k);
function byCat(arr) { const m = {}; arr.forEach(e => { m[e.cat] = (m[e.cat] || 0) + e.amount; }); return m; }
function catOf(id) { return state.categories.find(c => c.id === id) || { id, name: 'Sin categoría', emoji: '❔', slot: 0 }; }
const color = slot => (slot ? `var(--s${slot})` : 'var(--ink2)');
function topCat(arr) {
  const t = byCat(arr); let best = null;
  for (const id in t) if (!best || t[id] > t[best]) best = id;
  return best ? catOf(best) : null;
}
function earliest() { return state.expenses.reduce((m, e) => (e.date < m ? e.date : m), today()); }
function status(p) {
  if (p >= 1) return { cls: 'crit', icon: '⛔', label: 'Excedido' };
  if (p >= 0.8) return { cls: 'warn', icon: '⚠️', label: 'Cerca del límite' };
  return { cls: 'good', icon: '✓', label: 'En rango' };
}
function monthCtx(dateStr = today()) {
  const d = parseYmd(dateStr);
  const dim = daysInMonth(d.getFullYear(), d.getMonth());
  const day = d.getDate();
  return { d, dim, day, daysLeft: dim - day + 1, mk: monthKey(dateStr) };
}

/* ---------- render ---------- */
function render() {
  renderHeader();
  renderHome();
  renderSummary();
  renderHistory();
  if (ui.tab !== 'settings' || !document.activeElement || !document.activeElement.closest('#tab-settings')) renderSettings();
}

function renderHeader() {
  const t = today(), { mk, d } = monthCtx(t);
  const spent = sum(inMonth(mk));
  const qk = qKey(t), qs = sum(inQ(qk));
  const ds = sum(state.expenses.filter(e => e.date === t));
  const B = state.settings.monthlyBudget;
  let meter;
  if (B > 0) {
    const p = spent / B, st = status(p);
    meter = `<div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${B}" aria-valuenow="${spent}" aria-label="Presupuesto usado">
        <div class="meter-fill ${st.cls}" style="width:${Math.min(p, 1) * 100}%"></div></div>
      <div class="hdr-sub"><span class="st ${st.cls}">${st.icon} ${st.label}</span> · ${pct(p)} de ${money(B)}</div>`;
  } else {
    meter = `<div class="hdr-sub"><button class="link" data-action="goto-settings">Define tu presupuesto mensual →</button></div>`;
  }
  $('#topbar').innerHTML = `
    <div class="hdr-label">Gastado en ${MESES[d.getMonth()]}</div>
    <div class="hdr-amount">${money(spent)}</div>
    ${meter}
    <div class="hdr-chips">
      <span>Quincena (${qLabel(qk).replace(/ \d{4}$/, '')}) <b>${money(qs)}</b></span>
      <span>Hoy <b>${money(ds)}</b></span>
    </div>`;
}

const emptyMsg = msg => `<p class="empty">${msg}</p>`;

function catBars(items, withBudget) {
  const totals = byCat(items), total = sum(items);
  const ids = new Set(Object.keys(totals));
  if (withBudget) state.categories.forEach(c => ids.add(c.id));
  const rows = [...ids].map(id => ({ c: catOf(id), v: totals[id] || 0 })).sort((a, b) => b.v - a.v);
  if (!rows.length || (!total && !withBudget)) return emptyMsg('Sin gastos en este periodo');
  const max = Math.max(...rows.map(r => r.v), 1);
  return `<ul class="bars">${rows.map(({ c, v }) => {
    const b = withBudget ? (state.settings.catBudgets[c.id] || 0) : 0;
    const st = b ? status(v / b) : null;
    const right = b ? `${money(v)} <small>de ${money(b)}</small>` : `${money(v)}${total ? ` <small>· ${pct(v / total)}</small>` : ''}`;
    return `<li>
      <div class="bar-top"><span>${esc(c.emoji)} ${esc(c.name)}</span><span class="num">${right}</span></div>
      <div class="bar-track"><div class="bar" style="width:${(v / max) * 100}%;background:${color(c.slot)}"></div></div>
      ${st && st.cls !== 'good' ? `<div class="st ${st.cls} tiny">${st.icon} ${st.label} (${pct(v / b)})</div>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

function expRow(e, showDate = true) {
  const c = catOf(e.cat);
  return `<li class="row" data-action="edit" data-id="${e.id}">
    <span class="dot" style="--c:${color(c.slot)}">${esc(c.emoji)}</span>
    <span class="row-main">
      <span class="row-title">${esc(e.note || c.name)}</span>
      <span class="row-sub">${esc(c.name)}${showDate ? ' · ' + shortDate(e.date) : ''}</span>
    </span>
    <span class="row-amt">${money(e.amount)}</span>
  </li>`;
}

function isStandalone() {
  return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
}

function renderHome() {
  const { mk, d, dim, day, daysLeft } = monthCtx();
  const items = inMonth(mk), spent = sum(items), B = state.settings.monthlyBudget;
  const projection = day ? (spent / day) * dim : 0;
  let html = '';

  if (!isStandalone() && /iPhone|iPad|iPod/.test(navigator.userAgent) && !localStorage.getItem('misgastos.tipClosed')) {
    html += `<section class="card install-tip"><span style="font-size:26px">📲</span>
      <p><b>Instálala en tu iPhone:</b> toca <b>Compartir</b> <span aria-hidden="true">⬆️</span> y luego <b>“Agregar a inicio”</b>. Así funciona sin internet y puede mandarte notificaciones.</p>
      <button class="x" data-action="close-tip" aria-label="Cerrar">×</button></section>`;
  }

  if (B > 0) {
    const left = B - spent, expected = (B * day) / dim;
    const perDay = left > 0 ? left / daysLeft : 0;
    const ahead = spent - expected;
    html += `<section class="card"><h3>Tu ritmo este mes</h3>
      <div class="kpis">
        <div><small>Te queda</small><b class="${left < 0 ? 'neg' : ''}">${money(left)}</b></div>
        <div><small>Por día</small><b>${money(perDay)}</b></div>
        <div><small>Días restantes</small><b>${daysLeft}</b></div>
      </div>
      <p class="small muted">${ahead > 0
        ? `<span class="st warn">⚠️</span> Vas <b>${money(ahead)}</b> arriba del ritmo ideal para el día ${day}. A este paso cerrarías el mes en <b>${money(projection)}</b>.`
        : `<span class="st good">✓</span> Vas <b>${money(-ahead)}</b> abajo del ritmo ideal. Proyección del mes: <b>${money(projection)}</b>.`}</p>
    </section>`;
  } else {
    html += `<section class="card"><h3>Tu ritmo este mes</h3>
      <div class="kpis two">
        <div><small>Promedio diario</small><b>${money(spent / day)}</b></div>
        <div><small>Proyección del mes</small><b>${money(projection)}</b></div>
      </div>
      <p class="small muted">Define un presupuesto en <button class="link small" data-action="goto-settings">Ajustes</button> para ver cuánto puedes gastar por día y recibir alertas.</p>
    </section>`;
  }

  html += `<section class="card"><h3>Por categoría · ${MESES[d.getMonth()]}</h3>${catBars(items, true)}</section>`;

  const recent = [...state.expenses].sort(byNewest).slice(0, 6);
  html += `<section class="card">
    <div class="card-head"><h3>Recientes</h3>${recent.length ? '<button class="link small" data-action="goto-history">Ver todo</button>' : ''}</div>
    ${recent.length ? `<ul class="list">${recent.map(e => expRow(e)).join('')}</ul>` : emptyMsg('Aún no registras gastos.<br>Toca <b>+</b> para agregar el primero.')}
  </section>`;

  $('#tab-home').innerHTML = html;
}

function quincenaCard(k, isCur) {
  const items = inQ(k), total = sum(items), prev = sum(inQ(prevQ(k)));
  const r = qRange(k);
  const days = isCur ? Math.max(1, +today().slice(8, 10) - r.start + 1) : r.end - r.start + 1;
  const delta = prev > 0 ? (total - prev) / prev : null;
  const top = topCat(items);
  return `<details class="card" ${isCur ? 'open' : ''}>
    <summary>
      <div>
        <div class="q-title">${qLabel(k)} ${isCur ? '<span class="pill">En curso</span>' : ''}</div>
        <div class="muted small">${items.length} gasto${items.length === 1 ? '' : 's'} · ${money(total / days)}/día</div>
      </div>
      <div class="q-total">${money(total)}${delta !== null ? `<div class="delta">${delta >= 0 ? '▲' : '▼'} ${pct(Math.abs(delta))} vs anterior</div>` : ''}</div>
    </summary>
    ${top ? `<p class="small muted" style="margin:0 0 12px">Donde más gastaste: ${esc(top.emoji)} <b>${esc(top.name)}</b></p>` : ''}
    ${catBars(items, false)}
  </details>`;
}

function monthCard(k, max, isCur) {
  const items = inMonth(k), v = sum(items), B = state.settings.monthlyBudget;
  const st = B ? status(v / B) : null;
  return `<details class="card">
    <summary style="display:block">
      <div class="bar-top"><span class="q-title cap">${monthLabel(k)} ${isCur ? '<span class="pill">En curso</span>' : ''}</span><span class="q-total">${money(v)}</span></div>
      <div class="bar-track"><div class="bar" style="width:${(v / max) * 100}%;background:var(--s1)"></div></div>
      ${st ? `<div class="tiny" style="margin-top:5px"><span class="st ${st.cls}">${st.icon} ${pct(v / B)} del presupuesto</span></div>` : ''}
    </summary>
    <div class="split"><span>1ª quincena <b>${money(sum(inQ(k + '-1')))}</b></span><span>2ª quincena <b>${money(sum(inQ(k + '-2')))}</b></span></div>
    ${catBars(items, false)}
  </details>`;
}

function renderSummary() {
  const mode = ui.sumMode;
  let html = `<div class="seg" role="tablist">
    <button class="${mode === 'q' ? 'on' : ''}" data-action="sum-mode" data-mode="q">Quincenas</button>
    <button class="${mode === 'm' ? 'on' : ''}" data-action="sum-mode" data-mode="m">Meses</button>
  </div>`;
  if (mode === 'q') {
    const cur = qKey(today()), first = qKey(earliest());
    const keys = []; let k = cur;
    while (keys.length < 24) { keys.push(k); if (k <= first) break; k = prevQ(k); }
    html += keys.map((key, i) => quincenaCard(key, i === 0)).join('');
  } else {
    const cur = monthKey(today()), first = monthKey(earliest());
    const keys = []; let k = cur;
    while (keys.length < 12) { keys.push(k); if (k <= first) break; k = prevMonth(k); }
    const max = Math.max(...keys.map(x => sum(inMonth(x))), 1);
    const closed = keys.slice(1).map(x => sum(inMonth(x))).filter(v => v > 0);
    if (closed.length) {
      const avg = closed.reduce((a, b) => a + b, 0) / closed.length;
      html += `<section class="card"><div class="kpis two">
        <div><small>Promedio mensual</small><b>${money(avg)}</b></div>
        <div><small>Total registrado</small><b>${money(sum(state.expenses))}</b></div></div></section>`;
    }
    html += keys.map((key, i) => monthCard(key, max, i === 0)).join('');
  }
  $('#tab-summary').innerHTML = html;
}

function renderHistory() {
  const f = ui.histFilter;
  const list = state.expenses.filter(e => !f || e.cat === f).sort(byNewest);
  let html = `<div class="chips">
    <button class="chip ${!f ? 'on' : ''}" data-action="hist-filter" data-id="">Todas</button>
    ${state.categories.map(c => `<button class="chip ${f === c.id ? 'on' : ''}" data-action="hist-filter" data-id="${c.id}">${esc(c.emoji)} ${esc(c.name)}</button>`).join('')}
  </div>`;
  if (!list.length) {
    html += `<section class="card">${emptyMsg('No hay gastos para mostrar.')}</section>`;
  } else {
    const groups = [];
    list.forEach(e => {
      const g = groups[groups.length - 1];
      if (g && g.date === e.date) g.items.push(e); else groups.push({ date: e.date, items: [e] });
    });
    html += groups.map(g => `
      <div class="day-head"><span>${longDate(g.date)}</span><span class="num">${money(sum(g.items))}</span></div>
      <ul class="list card">${g.items.map(e => expRow(e, false)).join('')}</ul>`).join('');
  }
  $('#tab-history').innerHTML = html;
}

function notifSupported() { return 'Notification' in window && 'serviceWorker' in navigator; }

function renderSettings() {
  const s = state.settings;
  const notifOn = s.notify && notifSupported() && Notification.permission === 'granted';
  const notifHelp = !notifSupported()
    ? 'Para activarlas, instala la app en tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí. Requiere iOS 16.4 o más reciente.'
    : 'Además del aviso dentro de la app, recibirás una notificación del sistema cuando gastes de más.';
  $('#tab-settings').innerHTML = `
    <section class="card">
      <h3>Presupuesto mensual</h3>
      <label class="money-input"><span>$</span>
        <input type="text" inputmode="decimal" data-setting="monthlyBudget" value="${s.monthlyBudget || ''}" placeholder="Ej. 6000"></label>
      <p class="small muted">Se usa para calcular cuánto puedes gastar por día y para las alertas al 50 %, 80 % y 100 %.</p>
    </section>

    <section class="card">
      <h3>Límite por categoría <small class="muted">(opcional)</small></h3>
      ${state.categories.map(c => `<div class="set-row">
        <span>${esc(c.emoji)} ${esc(c.name)}</span>
        <label class="money-input sm"><span>$</span><input type="text" inputmode="decimal" data-catbudget="${c.id}" value="${s.catBudgets[c.id] || ''}" placeholder="—"></label>
      </div>`).join('')}
      <p class="small muted">Te aviso cuando una categoría llegue al 80 % y al 100 % de su límite.</p>
    </section>

    <section class="card">
      <h3>Categorías</h3>
      ${state.categories.map(c => `<div class="set-row cat-edit">
        <span class="dot sm" style="--c:${color(c.slot)}"></span>
        <input class="emoji-in" data-catemoji="${c.id}" value="${esc(c.emoji)}" aria-label="Emoji de ${esc(c.name)}">
        <input data-catname="${c.id}" value="${esc(c.name)}" maxlength="20" aria-label="Nombre de la categoría">
        <button class="icon-btn" data-action="del-cat" data-id="${c.id}" aria-label="Eliminar ${esc(c.name)}">✕</button>
      </div>`).join('')}
      ${state.categories.length < MAX_CATS
        ? '<button class="btn" style="margin-top:10px" data-action="add-cat">+ Agregar categoría</button>'
        : '<p class="small muted">Máximo 8 categorías para que los colores se distingan bien.</p>'}
    </section>

    <section class="card">
      <h3>Alertas</h3>
      <div class="set-row"><span>Notificaciones del sistema</span>
        <label class="switch"><input type="checkbox" data-action="toggle-notify" ${notifOn ? 'checked' : ''} aria-label="Notificaciones del sistema"><span></span></label></div>
      <p class="small muted">${notifHelp}</p>
      <button class="btn" data-action="show-last-summary">Ver resumen de la quincena pasada</button>
    </section>

    <section class="card">
      <h3>Respaldo</h3>
      <p class="small muted" style="margin:0 0 4px">Tus datos viven solo en este iPhone. Haz un respaldo cada cierto tiempo (por ejemplo, guárdalo en Archivos o iCloud Drive).</p>
      <div class="btn-col">
        <button class="btn" data-action="export-json">Exportar respaldo</button>
        <button class="btn" data-action="import-json">Importar respaldo</button>
        <button class="btn" data-action="export-csv">Exportar a CSV (Excel)</button>
      </div>
    </section>

    <section class="card"><button class="btn danger" data-action="wipe">Borrar todos los datos</button></section>
    <p class="small muted center">Mis Gastos 1.0 · ${state.expenses.length} gasto${state.expenses.length === 1 ? '' : 's'} guardado${state.expenses.length === 1 ? '' : 's'}</p>`;
}

/* ---------- navegación ---------- */
function setTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  document.querySelectorAll('.tab').forEach(s => { s.hidden = s.id !== 'tab-' + tab; });
  if (tab === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

/* ---------- hoja de registro ---------- */
let editing = null, selCat = null;

function renderCatPicker() {
  $('#f-cats').innerHTML = state.categories.map(c => `
    <button type="button" class="cat-btn" role="radio" aria-checked="${selCat === c.id}" data-action="pick-cat" data-id="${c.id}" style="--c:${color(c.slot)}">
      <span class="e">${esc(c.emoji)}</span><span>${esc(c.name)}</span>
    </button>`).join('');
}

function openSheet(exp) {
  editing = exp || null;
  selCat = exp ? exp.cat : null;
  $('#sheet-title').textContent = exp ? 'Editar gasto' : 'Nuevo gasto';
  $('#f-amount').value = exp ? String(exp.amount) : '';
  $('#f-note').value = exp ? exp.note || '' : '';
  $('#f-date').value = exp ? exp.date : today();
  $('#f-date').max = today();
  $('#f-delete').hidden = !exp;
  $('#f-error').textContent = '';
  renderCatPicker();
  const sh = $('#sheet');
  sh.classList.add('open'); sh.setAttribute('aria-hidden', 'false');
  document.body.classList.add('noscroll');
  $('.sheet-panel').scrollTop = 0;
  if (!exp) $('#f-amount').focus();      // abre el teclado numérico de inmediato
}
function closeSheet() {
  const sh = $('#sheet');
  sh.classList.remove('open'); sh.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('noscroll');
  document.activeElement && document.activeElement.blur();
  editing = null;
}
function shake(sel) { const el = $(sel); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

function submitSheet(ev) {
  ev.preventDefault();
  const amount = parseAmount($('#f-amount').value);
  if (!(amount > 0)) { $('#f-error').textContent = 'Escribe el monto que gastaste.'; shake('.amount-field'); $('#f-amount').focus(); return; }
  if (!selCat) { $('#f-error').textContent = 'Elige una categoría antes de guardar.'; shake('#f-cats'); return; }
  const note = $('#f-note').value.trim();
  const date = $('#f-date').value || today();
  if (editing) {
    Object.assign(editing, { amount, cat: selCat, note, date });
    const e = editing;
    save(); closeSheet(); render();
    showToast('Gasto actualizado');
    checkAlerts(e);
  } else {
    const e = { id: uid(), amount, cat: selCat, note, date, ts: Date.now() };
    state.expenses.push(e);
    save(); closeSheet(); render();
    showToast(`${money(amount)} en ${catOf(selCat).name}`, 'Deshacer', () => {
      state.expenses = state.expenses.filter(x => x.id !== e.id); save(); render();
    });
    checkAlerts(e);
  }
}

/* ---------- alertas ---------- */
function checkAlerts(exp) {
  const t = today();
  const { mk, day, dim, daysLeft } = monthCtx(t);
  if (monthKey(exp.date) !== mk) return;   // solo el mes en curso
  const out = [];
  const once = key => { if (state.alertLog[key]) return false; state.alertLog[key] = Date.now(); return true; };
  const monthItems = inMonth(mk), spent = sum(monthItems);
  const B = state.settings.monthlyBudget;
  let monthlyFired = false;

  if (B > 0) {
    for (const th of [1, 0.8, 0.5]) {
      if (spent >= B * th) {
        if (once(`m-${mk}-${th}`)) {
          monthlyFired = true;
          out.push(th === 1
            ? { lvl: 'crit', title: 'Te pasaste del presupuesto', msg: `Llevas ${money(spent)} este mes: ${money(spent - B)} más que tu presupuesto de ${money(B)}.` }
            : { lvl: th === 0.8 ? 'warn' : 'info', title: `Ya usaste el ${pct(th)} de tu presupuesto`, msg: `Llevas ${money(spent)} de ${money(B)}. Te quedan ${money(B - spent)} para ${daysLeft} día${daysLeft === 1 ? '' : 's'} (${money((B - spent) / daysLeft)} por día).` });
        }
        break;
      }
    }
    const expected = (B * day) / dim;
    if (!monthlyFired && day >= 4 && spent < B && spent > expected * 1.15 && once(`p-${t}`)) {
      out.push({ lvl: 'warn', title: 'Vas gastando muy rápido', msg: `Al día ${day} lo ideal sería llevar ${money(expected)} y llevas ${money(spent)}. A este ritmo cerrarías el mes en ${money((spent / day) * dim)}.` });
    }
    if (exp.amount >= B * 0.15) {
      out.push({ lvl: 'warn', title: 'Gasto grande', msg: `Este gasto de ${money(exp.amount)} equivale al ${pct(exp.amount / B)} de tu presupuesto del mes.` });
    }
  }

  const cb = state.settings.catBudgets[exp.cat];
  if (cb > 0) {
    const c = catOf(exp.cat);
    const cs = sum(monthItems.filter(e => e.cat === exp.cat));
    for (const th of [1, 0.8]) {
      if (cs >= cb * th) {
        if (once(`c-${mk}-${exp.cat}-${th}`)) {
          out.push(th === 1
            ? { lvl: 'crit', title: `${c.emoji} ${c.name}: límite superado`, msg: `Llevas ${money(cs)} en ${c.name} este mes (límite ${money(cb)}).` }
            : { lvl: 'warn', title: `${c.emoji} ${c.name}: 80 % del límite`, msg: `Llevas ${money(cs)} de ${money(cb)}. Te quedan ${money(cb - cs)}.` });
        }
        break;
      }
    }
  }

  // Funciona aunque no tengas presupuesto: hoy vs tu promedio diario
  const prevDays = monthItems.filter(e => e.date < t);
  if (day >= 6 && prevDays.length >= 5) {
    const avg = sum(prevDays) / (day - 1);
    const todaySpent = sum(monthItems.filter(e => e.date === t));
    if (avg > 0 && todaySpent > avg * 2 && once(`d-${t}`)) {
      out.push({ lvl: 'info', title: 'Día de mucho gasto', msg: `Hoy llevas ${money(todaySpent)}, más del doble de tu promedio diario (${money(avg)}).` });
    }
  }

  if (out.length) {
    save();
    showAlerts(out);
    sysNotify(out[0].title, out[0].msg);
  }
}

const ICON = { crit: '⛔', warn: '⚠️', info: 'ℹ️' };
function showAlerts(list) {
  openModal(`<h2>${list.some(a => a.lvl === 'crit') ? '¡Cuidado con tus gastos!' : 'Aviso de gastos'}</h2>
    <p class="small muted" style="margin:0 0 14px">Revisa cómo vas este mes.</p>
    ${list.map(a => `<div class="alert-item ${a.lvl}"><span class="ico">${ICON[a.lvl]}</span><div><b>${esc(a.title)}</b><p>${esc(a.msg)}</p></div></div>`).join('')}`);
}

async function sysNotify(title, body) {
  if (!state.settings.notify || !notifSupported() || Notification.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'misgastos-alerta' });
  } catch (e) { /* el aviso dentro de la app ya se mostró */ }
}

async function toggleNotify(el) {
  if (!el.checked) { state.settings.notify = false; save(); return; }
  if (!notifSupported()) {
    el.checked = false;
    openModal(`<h2>Primero instala la app</h2><p class="muted">En iPhone, las notificaciones solo funcionan cuando la app está agregada a la pantalla de inicio:</p>
      <ol class="muted"><li>Abre esta página en Safari.</li><li>Toca <b>Compartir</b> ⬆️.</li><li>Elige <b>Agregar a inicio</b>.</li><li>Abre “Mis Gastos” desde el ícono y activa esta opción.</li></ol>`);
    return;
  }
  const p = await Notification.requestPermission();
  state.settings.notify = p === 'granted';
  el.checked = state.settings.notify;
  save();
  if (p === 'granted') sysNotify('Notificaciones activadas', 'Te avisaré cuando estés gastando de más.');
  else showToast('Permiso denegado. Puedes activarlo en Ajustes de iOS → Notificaciones.');
}

/* ---------- resumen quincenal automático ---------- */
function summaryHtml(qk) {
  const items = inQ(qk), total = sum(items), r = qRange(qk);
  const prev = sum(inQ(prevQ(qk)));
  const delta = prev > 0 ? (total - prev) / prev : null;
  const top = topCat(items);
  let html = `<h2>Resumen de tu quincena</h2>
    <div class="muted small">${qLabel(qk)}</div>
    <div class="big-total">${money(total)}</div>
    <div class="muted small" style="margin-bottom:14px">${items.length} gastos · ${money(total / (r.end - r.start + 1))} por día${delta !== null ? ` · ${delta >= 0 ? '▲' : '▼'} ${pct(Math.abs(delta))} vs la quincena anterior` : ''}</div>`;
  if (top) html += `<p class="small" style="margin:0 0 12px">Donde más gastaste: ${esc(top.emoji)} <b>${esc(top.name)}</b></p>`;
  html += catBars(items, false);
  if (r.q === 2) {
    const mk = qk.slice(0, 7), mt = sum(inMonth(mk)), B = state.settings.monthlyBudget;
    html += `<div class="alert-item info" style="margin-top:16px"><span class="ico">📅</span><div><b>Cierre de ${MESES[r.m - 1]}</b>
      <p>Gastaste ${money(mt)} en el mes${B ? ` (${pct(mt / B)} de tu presupuesto de ${money(B)})` : ''}.</p></div></div>`;
  }
  return html;
}
function checkPeriodSummary() {
  const prev = prevQ(qKey(today()));
  if (state.lastSummarySeen === null) { state.lastSummarySeen = prev; save(); return; }
  if (state.lastSummarySeen >= prev) return;
  state.lastSummarySeen = prev; save();
  if (inQ(prev).length) openModal(summaryHtml(prev));
}

/* ---------- ventana, aviso breve ---------- */
function openModal(html) {
  $('#modal-body').innerHTML = html;
  const m = $('#modal'); m.classList.add('open'); m.setAttribute('aria-hidden', 'false');
}
function closeModal() { const m = $('#modal'); m.classList.remove('open'); m.setAttribute('aria-hidden', 'true'); }

let toastTimer;
function showToast(msg, actionLabel, fn) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
  if (actionLabel) t.querySelector('button').onclick = () => { fn(); t.classList.remove('show'); };
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), actionLabel ? 5000 : 2500);
}

/* ---------- respaldo ---------- */
async function shareOrDownload(text, filename, type) {
  const blob = new Blob([text], { type });
  const file = new File([blob], filename, { type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: filename }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportJson() {
  shareOrDownload(JSON.stringify(state, null, 2), `mis-gastos-respaldo-${today()}.json`, 'application/json');
}
function exportCsv() {
  const q = v => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [['fecha', 'categoria', 'monto', 'nota', 'quincena']].concat(
    [...state.expenses].sort((a, b) => a.date.localeCompare(b.date)).map(e => [e.date, catOf(e.cat).name, e.amount.toFixed(2), e.note || '', qLabel(qKey(e.date))]));
  shareOrDownload('﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), `mis-gastos-${today()}.csv`, 'text/csv');
}
function importJson(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.expenses)) throw new Error('formato');
      const ok = data.expenses.every(e => e && typeof e.amount === 'number' && typeof e.date === 'string' && e.cat);
      if (!ok) throw new Error('formato');
      if (!confirm(`¿Reemplazar tus datos actuales con este respaldo (${data.expenses.length} gastos)?`)) return;
      state = normalize(data); save(); render(); showToast('Respaldo importado');
    } catch (e) { alert('Ese archivo no parece un respaldo válido de Mis Gastos.'); }
  };
  reader.readAsText(file);
}

/* ---------- eventos ---------- */
document.addEventListener('click', ev => {
  const tabBtn = ev.target.closest('#tabbar button');
  if (tabBtn) { setTab(tabBtn.dataset.tab); return; }
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  switch (a) {
    case 'add': openSheet(); break;
    case 'close-sheet': closeSheet(); break;
    case 'close-modal': closeModal(); break;
    case 'pick-cat':
      selCat = el.dataset.id; $('#f-error').textContent = '';
      document.querySelectorAll('.cat-btn').forEach(b => b.setAttribute('aria-checked', String(b.dataset.id === selCat)));
      break;
    case 'edit': { const e = state.expenses.find(x => x.id === el.dataset.id); if (e) openSheet(e); break; }
    case 'delete-exp':
      if (editing && confirm('¿Eliminar este gasto?')) {
        const id = editing.id;
        state.expenses = state.expenses.filter(x => x.id !== id);
        save(); closeSheet(); render(); showToast('Gasto eliminado');
      }
      break;
    case 'goto-settings': setTab('settings'); break;
    case 'goto-history': setTab('history'); break;
    case 'sum-mode': ui.sumMode = el.dataset.mode; renderSummary(); break;
    case 'hist-filter': ui.histFilter = el.dataset.id || null; renderHistory(); break;
    case 'close-tip': localStorage.setItem('misgastos.tipClosed', '1'); renderHome(); break;
    case 'add-cat': {
      const used = new Set(state.categories.map(c => c.slot));
      let slot = 1; while (used.has(slot)) slot++;
      const c = { id: uid(), name: 'Nueva', emoji: '🏷️', slot };
      state.categories.push(c); save(); render();
      const inp = document.querySelector(`[data-catname="${c.id}"]`); if (inp) { inp.focus(); inp.select(); }
      break;
    }
    case 'del-cat': {
      const c = catOf(el.dataset.id);
      if (state.categories.length <= 1) { alert('Necesitas al menos una categoría.'); break; }
      const n = state.expenses.filter(e => e.cat === c.id).length;
      const msg = n ? `“${c.name}” tiene ${n} gasto(s). Si la eliminas quedarán como “Sin categoría”. ¿Continuar?` : `¿Eliminar la categoría “${c.name}”?`;
      if (confirm(msg)) {
        state.categories = state.categories.filter(x => x.id !== c.id);
        delete state.settings.catBudgets[c.id];
        if (ui.histFilter === c.id) ui.histFilter = null;
        save(); render(); renderSettings();
      }
      break;
    }
    case 'show-last-summary': openModal(summaryHtml(prevQ(qKey(today())))); break;
    case 'export-json': exportJson(); break;
    case 'export-csv': exportCsv(); break;
    case 'import-json': $('#import-file').click(); break;
    case 'wipe':
      if (confirm('¿Borrar TODOS tus gastos y ajustes? Esto no se puede deshacer.') && confirm('¿Seguro? Te recomiendo exportar un respaldo primero.')) {
        state = fresh(); state.lastSummarySeen = prevQ(qKey(today())); save(); render(); renderSettings(); showToast('Datos borrados');
      }
      break;
  }
});

document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.dataset.action === 'toggle-notify') { toggleNotify(el); return; }
  if (el.id === 'import-file') { if (el.files[0]) importJson(el.files[0]); el.value = ''; return; }
  if (el.dataset.setting === 'monthlyBudget') {
    const v = parseAmount(el.value); state.settings.monthlyBudget = v > 0 ? v : 0;
  } else if (el.dataset.catbudget) {
    const v = parseAmount(el.value);
    if (v > 0) state.settings.catBudgets[el.dataset.catbudget] = v; else delete state.settings.catBudgets[el.dataset.catbudget];
  } else if (el.dataset.catname) {
    const c = state.categories.find(x => x.id === el.dataset.catname);
    if (c) c.name = el.value.trim() || c.name;
  } else if (el.dataset.catemoji) {
    const c = state.categories.find(x => x.id === el.dataset.catemoji);
    if (c) c.emoji = el.value.trim() || c.emoji;
  } else return;
  save();
  renderHeader(); renderHome(); renderSummary(); renderHistory();
  showToast('Guardado');
});

$('#exp-form').addEventListener('submit', submitSheet);
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { closeSheet(); closeModal(); }
});
// Al volver a la app (p. ej. al día siguiente) se actualizan fechas y resúmenes
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { render(); checkPeriodSummary(); }
});

/* ---------- arranque ---------- */
render();
setTab('home');
checkPeriodSummary();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
