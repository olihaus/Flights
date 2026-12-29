'use strict';
const $ = s => document.querySelector(s), A = window.AIRPORTS, FLEET = window.FLEET, MIN = 6e4, H = 36e5;
Object.entries({ ZRH: 'Zürich', BSL: 'Basel', KGS: 'Kos', RHO: 'Rhodos', RAK: 'Marrakesch', XRY: 'Jerez', PMI: 'Palma', TFS: 'Teneriffa Süd', LPA: 'Gran Canaria', LCA: 'Larnaka', GPA: 'Patras', GVA: 'Genf' }).forEach(([k, v]) => { if (A[k]) A[k][2] = v; });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DEMO = new URLSearchParams(location.search).has('demo');
const mem = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
let utc = mem.get('utc') === '1', follow = true, live = null, plan = null, liveErr = false, planErr = false;
const trails = {}, marks = {};

// Dienstplan: Code und letzter Stand bleiben auf diesem Gerät
let rawPlan = null, dutyCode = mem.get('dutyCode'), roster = [], dutyErr = null, atDuty = 0;
try { roster = dutyCode ? JSON.parse(mem.get('duty') || '[]') : []; } catch {}
// Gäste sehen den Dienstplan unter dem Namen des Inhabers
let who = { guest: false, name: '' };
try { who = JSON.parse(mem.get('dutyWho')) || who; } catch {}
const gen = () => who.name + (/[sßxz]$/i.test(who.name) ? '’' : 's');
const words = () => !who.guest ? { flight: 'Dein Flug', next: 'Dein nächster Flug', duty: 'mein Dienst', none: 'Gerade ist keiner deiner Flüge in der Luft.', pause: 'deinem Flug' }
  : who.name ? { flight: gen() + ' Flug', next: gen() + ' nächster Flug', duty: gen() + ' Dienst', none: `Gerade ist keiner von ${gen()} Flügen in der Luft.`, pause: gen() + ' Flug' }
  : { flight: 'Geteilter Flug', next: 'Nächster geteilter Flug', duty: 'Geteilter Dienst', none: 'Gerade ist keiner der geteilten Flüge in der Luft.', pause: 'dem nächsten Flug' };
// Voreinstellung: nur eigene Flüge anzeigen und tracken
let only = DEMO ? new URLSearchParams(location.search).has('only') : mem.get('only') === '1';
const onlyOn = () => only && (DEMO || !!dutyCode);
const soon = (before, after) => roster.some(f => Date.now() > f.std - before && Date.now() < f.sta + after);
const applyDuty = () => {
  if (!rawPlan && onlyOn()) rawPlan = { configured: true, flights: [], updated: 0 };
  if (rawPlan) { const all = window.mergeRoster(rawPlan.flights || [], roster); plan = { ...rawPlan, flights: onlyOn() ? all.filter(f => f.mine) : all }; }
};

/* ---------- Geometrie ---------- */
const R = Math.PI / 180;
window.gcPoint = (a, b, f) => {
  const v = p => [Math.cos(p[0] * R) * Math.cos(p[1] * R), Math.cos(p[0] * R) * Math.sin(p[1] * R), Math.sin(p[0] * R)], p = v(a), q = v(b);
  const d = Math.acos(Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])); if (d < 1e-6) return [a[0], a[1]];
  const s = Math.sin((1 - f) * d) / Math.sin(d), t = Math.sin(f * d) / Math.sin(d), x = p.map((c, i) => s * c + t * q[i]);
  return [Math.atan2(x[2], Math.hypot(x[0], x[1])) / R, Math.atan2(x[1], x[0]) / R];
};
window.bearing = (a, b) => { const l = (b[1] - a[1]) * R, p = a[0] * R, q = b[0] * R; return (Math.atan2(Math.sin(l) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(l)) / R + 360) % 360; };
const nm = (a, b) => 3440.065 * 2 * Math.asin(Math.sqrt(Math.sin((b[0] - a[0]) * R / 2) ** 2 + Math.cos(a[0] * R) * Math.cos(b[0] * R) * Math.sin((b[1] - a[1]) * R / 2) ** 2));
const arc = (a, b) => Array.from({ length: 41 }, (_, i) => window.gcPoint(a, b, i / 40));
const nearest = p => { let k = null, m = 5; for (const c in A) { const d = nm(p, A[c]); if (d < m) { m = d; k = c; } } return k; };
// Zwischen zwei Meldungen mit Track und GS weiterrechnen, höchstens 3 min.
const deadReckon = (a, now) => {
  const s = Math.min(180, Math.max(0, (now - a.t) / 1000)); if (a.ground || a.gs == null || a.trk == null) return [a.lat, a.lon];
  const d = a.gs * s / 3600 / 60; return [a.lat + d * Math.cos(a.trk * R), a.lon + d * Math.sin(a.trk * R) / Math.cos(a.lat * R)];
};

/* ---------- Zeit ---------- */
const tzName = () => utc ? 'UTC' : 'Europe/Zurich';
const fmt = (t, sec) => t ? new Intl.DateTimeFormat('de-CH', { timeZone: tzName(), hour: '2-digit', minute: '2-digit', ...(sec && { second: '2-digit' }), hourCycle: 'h23' }).format(t) : '';
const day = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(t);
const dur = m => `${Math.floor(m / 60)}:${String(Math.round(m) % 60).padStart(2, '0')}`;

/* ---------- Flugzustand ---------- */
const city = p => p ? (A[p.code]?.[2] || p.city || p.code) : 'Unbekannt';
const inAir = r => { const a = live?.live?.[r]; return a && !a.ground ? a : null; };
const airborne = r => { const a = inAir(r); return a && (!onlyOn() || flightOf(r)?.mine) ? a : null; };
const csNum = s => /^CSW(\d+)$/.exec(s || '')?.[1];
const fleet = () => { if (!onlyOn()) return FLEET; const n = Date.now(), regs = new Set(FLEET.filter(f => airborne(f.reg)).map(f => f.reg)), f = (plan?.flights || []).filter(x => day(x.std) === day(n)); (f.length ? f : (plan?.flights || []).filter(x => x.std > n).slice(0, 1)).forEach(x => regs.add(x.reg)); return FLEET.filter(x => regs.has(x.reg)); };
function flightOf(reg) { // laufender Flug einer Maschine
  const a = inAir(reg), n = Date.now(), fl = plan?.flights || [];
  return (a?.cs && fl.find(f => (f.icao === a.cs || f.atc === a.cs) && Math.abs(n - f.std) < 9 * H && !f.on)) || fl.filter(f => f.reg === reg && !(csNum(a?.cs) && csNum(f.icao) && csNum(a.cs) !== csNum(f.icao)) && !f.cancelled && !f.on && !f.lost && (f.off || f.noplan || f.etd < n + 10 * MIN) && n - f.std < 9 * H).pop() || null;
}
function state(f) {
  // Verspätung immer Off-Block gegen STD und On-Block gegen STA
  const n = Date.now(), dep = f.bo ?? f.etd ?? f.std, dDep = Math.round((dep - f.std) / MIN);
  const a = f.reg && airborne(f.reg), isAir = !f.on && !f.in && (f.off || f.noplan || (a && flightOf(f.reg) === f));
  const dArr = f.sta ? Math.round(((f.bi ?? f.eta ?? f.sta) - f.sta) / MIN) : 0;
  if (f.noplan && (f.on || f.lost)) return { k: 'done', t: f.on ? 'Gelandet' : 'Beendet', s: '', c: 'g', dDep: 0, dArr: 0 };
  const late = d => d > 0 ? `+${d} min` : d < 0 ? `${d} min` : 'pünktlich';
  if (f.cancelled) return { k: 'x', t: 'Annulliert', c: 'r', dDep, dArr };
  if (f.on || f.in) return { k: 'done', t: f.diverted ? 'Umgeleitet' : 'Gelandet', s: late(dArr), c: f.diverted ? 'r' : dArr > 15 ? 'a' : 'g', dDep, dArr };
  // Landung per ADS-B erkannt, bevor der Flugplandienst sie meldet
  const g = f.reg && (live?.live?.[f.reg] || live?.last?.[f.reg]);
  if (g?.ground && f.sta && g.t > f.std + (f.sta - f.std) * .6 && g.t < f.sta + 6 * H && A[f.to?.code] && nm([g.lat, g.lon], A[f.to.code]) < 5) return { k: 'done', t: 'Gelandet', s: 'laut ADS-B', c: 'g', dDep, dArr };
  if (isAir) {
    const A1 = A[f.from?.code], B1 = A[f.to?.code]; let p = null;
    if (a && A1 && B1) { const x = nm(A1, [a.lat, a.lon]), y = nm([a.lat, a.lon], B1); p = x / (x + y); } else if (f.off && f.eon) p = (n - f.off) / (f.eon - f.off);
    return { k: 'air', t: f.diverted ? 'Umgeleitet' : 'In der Luft', s: f.eta && !f.noplan ? (dArr > 0 ? `+${dArr} min` : 'pünktlich') : '', c: f.diverted ? 'r' : dArr > 15 ? 'a' : 'g', p, dDep, dArr };
  }
  if (f.bo) return { k: 'taxi', t: 'Off-Block', s: late(dDep), c: 'g', dDep, dArr };
  if (f.fixed && n > f.sta + 2 * H) return { k: 'done', t: 'Nicht erfasst', s: '', c: 'd', dDep: 0, dArr: 0 };
  if (n > dep + 15 * MIN) return { k: 'plan', t: 'Wartet auf Ist-Zeit', c: 'd', dDep, dArr };
  return { k: 'plan', t: dDep > 15 ? 'Verspätet' : 'Geplant', s: dDep > 0 ? `+${dDep} min` : f.fixed ? 'Saisonplan' : '', c: dDep > 15 ? 'a' : 'c', dDep, dArr };
}

/* ---------- Karte ---------- */
const map = L.map('map', { zoomSnap: .1, minZoom: 3, maxZoom: 11, attributionControl: false, zoomControl: false, maxBounds: [[8, -34], [68, 60]] }).setView([42, 14], 5);
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const landStyle = () => ({ color: css('--coast'), weight: 1, fillColor: css('--land'), fillOpacity: 1 }); let landLayer;
const land = L.canvas({ padding: .4 }), routes = L.layerGroup().addTo(map), apts = L.layerGroup().addTo(map);
fetch('vendor/land.json').then(r => r.json()).then(j => { landLayer = L.geoJSON(j, { renderer: land, interactive: false, style: landStyle }).addTo(map).bringToBack(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { landLayer?.setStyle(landStyle()); drawMap(); });
const setFollow = v => { follow = v; $('#fit').hidden = v; if (v) fit(); };
map.on('dragstart', () => setFollow(false));
map.getContainer().addEventListener('wheel', () => setFollow(false), { passive: true });
// A320 von oben: Rumpf, gepfeilte Flügel, zwei Triebwerke
const PLANE = t => `<svg viewBox="0 0 40 40" style="transform:rotate(${t || 0}deg)"><path fill="currentColor" stroke="var(--bg)" stroke-width="1" stroke-linejoin="round" d="M20 1.500C21.500 1.500 22.200 3.700 22.200 6V14.3L24.600 15.900V13.200C24.600 12 27.600 12 27.600 13.200V17.900L38.300 25V27.300L22.200 22.200V31.600L27.500 35.300V37L20 35.300L12.500 37V35.300L17.800 31.600V22.200L1.700 27.300V25L12.400 17.900V13.200C12.400 12 15.400 12 15.400 13.200V15.900L17.800 14.300V6C17.800 3.700 18.500 1.500 20 1.500Z"/></svg>`;

const APT = { BSL: { direction: 'left', offset: [-6, 0] }, OHD: { direction: 'left', offset: [-6, 0] }, SKP: { direction: 'right', offset: [6, 0] }, PRN: { direction: 'top', offset: [0, -5] } };
function routeOf(reg) { const a = airborne(reg), f = flightOf(reg); return { f, from: f?.from?.code || a?.from, to: f?.to?.code || a?.to }; }
function fit() {
  if (!follow || !$('#map').clientWidth) return; const b = [];
  for (const { reg } of FLEET) { const a = airborne(reg); if (!a) continue; b.push([a.lat, a.lon]); const r = routeOf(reg); [r.from, r.to].forEach(c => A[c] && b.push(A[c].slice(0, 2))); }
  if (!b.length) b.push([48.5, 5], [40, 24]);
  const s = $('#map').clientWidth, h = $('#map').clientHeight; map.invalidateSize({ pan: false });
  map.fitBounds(b, { paddingTopLeft: [s * .07, h * .1], paddingBottomRight: [Math.min(150, s * .2), h * .1], maxZoom: 8, animate: false });
}
function drawMap() {
  routes.clearLayers(); apts.clearLayers();
  const codes = new Set(['ZRH']), today = day(Date.now());
  (plan?.flights || []).forEach(f => { if (day(f.std) === today) { codes.add(f.from?.code); codes.add(f.to?.code); } });
  for (const { reg } of FLEET) {
    const a = airborne(reg); if (!a) continue; const { f, from, to } = routeOf(reg), col = css(f?.mine ? '--own' : '--plane'), p = [a.lat, a.lon];
    codes.add(from); codes.add(to);
    const tr = trails[reg]?.pts || [];
    if (A[from]) { const st = tr[0] || p; L.polyline(arc(A[from], st), { color: col, weight: 1.5, opacity: .55, interactive: false }).addTo(routes); }
    if (tr.length) L.polyline([...tr, p], { color: col, weight: 2.5, opacity: .9, interactive: false }).addTo(routes);
    if (A[to]) L.polyline(arc(p, A[to]), { color: col, weight: 1.5, opacity: .9, dashArray: '3 7', interactive: false }).addTo(routes);
  }
  for (const c of codes) if (A[c]) L.circleMarker(A[c].slice(0, 2), { radius: 3.5, color: css('--dim'), weight: 1.5, fillColor: css('--bg'), fillOpacity: 1, interactive: false }).bindTooltip(c, { permanent: true, ...(APT[c] || { direction: 'bottom', offset: [0, 5] }), className: 'apt' }).addTo(apts);
  tick();
}
// Datenblock dort hinsetzen, wo er am wenigsten andere überdeckt
function place(boxes, q) {
  const w = $('#map').clientWidth, u = parseFloat(getComputedStyle(document.documentElement).fontSize) || 14, tw = u * 9, th = u * 2.6; let best;
  for (const [dir, off, x, y] of [['right', [16, 0], 18, -th / 2], ['left', [-16, 0], -18 - tw, -th / 2], ['bottom', [0, 16], -tw / 2, 18], ['top', [0, -16], -tw / 2, -18 - th]]) {
    const r = [q.x + x, q.y + y, q.x + x + tw, q.y + y + th]; let c = r[0] < 0 || r[2] > w ? 3000 : 0;
    for (const b of boxes) c += Math.max(0, Math.min(r[2], b[2]) - Math.max(r[0], b[0])) * Math.max(0, Math.min(r[3], b[3]) - Math.max(r[1], b[1]));
    if (!best || c < best.c) best = { c, dir, off, r };
  }
  boxes.push(best.r); return best;
}
function tick() {
  const n = Date.now(), seen = new Set(), boxes = [];
  for (const { reg } of FLEET) { const a = airborne(reg); if (a) { const q = map.latLngToContainerPoint(deadReckon(a, n)); boxes.push([q.x - 16, q.y - 16, q.x + 16, q.y + 16]); } }
  for (const { reg } of FLEET) {
    const a = airborne(reg); if (!a) continue; seen.add(reg);
    const p = deadReckon(a, n), old = n - a.t > 240e3, f = flightOf(reg), pl = place(boxes, map.latLngToContainerPoint(p)), sig = `${pl.dir}|${Math.round(a.trk)}|${old}|${a.alt}|${a.gs}|${a.vs}|${f?.id}|${f?.mine}|${a.cs}`;
    let m = marks[reg]; if (!m) m = marks[reg] = L.marker(p, { interactive: false, keyboard: false }).addTo(map);
    m.setLatLng(p);
    if (m.sig !== sig) {
      m.sig = sig; m.setIcon(L.divIcon({ className: 'plane' + (old ? ' old' : '') + (f?.mine ? ' mine' : ''), html: PLANE(a.trk), iconSize: [40, 40] }));
      const v = a.vs > 300 ? '↑' : a.vs < -300 ? '↓' : '', alt = a.alt == null ? '' : a.alt >= 7000 ? 'FL' + String(Math.round(a.alt / 100)).padStart(3, '0') : Math.round(a.alt / 100) * 100 + ' ft';
      m.unbindTooltip().bindTooltip(`${esc(f?.iata || a.cs || reg)}<span>${esc(alt)}${v} ${a.gs == null ? '' : Math.round(a.gs) + ' kt'}${old ? '<br>Signal alt' : ''}</span>`, { permanent: true, direction: pl.dir, offset: pl.off, className: 'tag' + (f?.mine ? ' mine' : '') });
    }
  }
  for (const r in marks) if (!seen.has(r)) { marks[r].remove(); delete marks[r]; }
}

/* ---------- Tafel, Flotte, Statistik ---------- */
let lastRows = '', lastFleet = '', view = 'now', picked = null, feedOn = mem.get('feed') !== '0', dayOn = mem.get('day') !== '0';
const shortDay = t => new Intl.DateTimeFormat('de-CH', { timeZone: 'Europe/Zurich', weekday: 'short', day: 'numeric', month: 'numeric' }).format(t);
// Zubringer: woher kommt das Flugzeug, und reicht die Zeit am Boden?
const TURN = 35 * MIN; // Annahme für eine kurze Bodenzeit
const endOf = f => f.bi ?? f.on ?? Math.max(f.eta ?? f.sta ?? f.std + 2 * H, f.off || f.noplan ? Date.now() : 0);
function feeder(f) {
  const n = Date.now();
  if (!feedOn || f.bo || f.off || f.cancelled || f.std - n > 14 * H || f.std < n - 6 * H) return null;
  if (!f.reg) return { c: 'd', t: 'Flugzeug noch nicht zugeteilt' };
  const p = (rawPlan?.flights || []).filter(x => x.reg === f.reg && !x.cancelled && x.std < f.std && f.std - x.std < 24 * H).pop();
  if (!p) return { c: 'd', t: `${f.reg}, kein Zubringerflug bekannt` };
  const s = state(p), at = endOf(p), here = p.to?.code === f.from?.code, dep = f.etd ?? f.std, gnd = dep - at, need = Math.min(TURN, Math.max(0, f.std - (p.sta ?? 0)));
  const time = (p.biE || !p.bi ? '≈' : '') + fmt(at);
  if (!here) return { c: 'd', t: `${f.reg} ${s.k === 'done' ? 'zuletzt in' : 'fliegt zuerst nach'} ${city(p.to)}` };
  if (s.k === 'done') return p.lost && !p.on ? { c: 'd', t: `${f.reg} kam aus ${city(p.from)}, Ankunft unbekannt` } : { c: 'g', t: `${f.reg} ist da, Ankunft ${time} aus ${city(p.from)}` };
  const tight = gnd < need, way = s.k === 'air' || s.k === 'taxi' ? 'ist unterwegs' : 'kommt noch';
  return { c: tight ? 'a' : 'c', tight, t: `${f.reg} ${way} aus ${city(p.from)}, an ${time}` + (tight ? `. Abflug wohl nicht vor ${fmt(at + need)}` : `, ${gnd >= 2 * H ? dur(gnd / MIN) + ' h' : Math.round(gnd / MIN) + ' min'} am Boden`) };
}
const feedHtml = q => q ? `<small class="feed ${q.c}">${esc(q.t)}</small>` : '';

// Tagesplan: eine Zeile pro Flugzeug, Balken von Off-Block bis On-Block
function dayHtml() {
  const n = Date.now(), t = day(n), fl = (plan?.flights || []).filter(f => day(f.std) === t || day(f.bi ?? f.on ?? 0) === t);
  if (!fl.length) return `<div class="empty">${plan ? 'Heute sind keine Flüge gemeldet.' : 'Flugplan wird geladen.'}</div>`;
  const span = f => { const a = f.bo ?? f.off ?? f.etd ?? f.std; return [a, Math.max(a + 20 * MIN, f.lost && !f.on ? a + 2 * H : endOf(f))]; };
  let lo = Math.min(...fl.map(f => span(f)[0])), hi = Math.max(...fl.map(f => span(f)[1]));
  lo = Math.floor(lo / H) * H; hi = Math.max(Math.ceil(hi / H) * H, lo + 8 * H);
  const pc = v => ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo) * 100).toFixed(2) + '%', step = hi - lo > 12 * H ? 3 : 2, ticks = [];
  for (let v = lo; v <= hi; v += H) { const h = +fmt(v).slice(0, 2); if (h % step === 0) ticks.push([v, h]); }
  const grid = ticks.map(([v]) => `<i class="gl" style="left:${pc(v)}"></i>`).join('') + (n > lo && n < hi ? `<i class="now" style="left:${pc(n)}"></i>` : '');
  const regs = FLEET.filter(x => !onlyOn() || fl.some(f => f.reg === x.reg)).map(x => [x.reg, x.type, fl.filter(f => f.reg === x.reg)]), open = fl.filter(f => !FLEET.some(x => x.reg === f.reg));
  // Flüge ohne Flugzeug auf so viele Zeilen verteilen, dass sich nichts überdeckt
  const lanes = []; for (const f of open) { const l = lanes.find(q => span(q[q.length - 1])[1] <= span(f)[0]); l ? l.push(f) : lanes.push([f]); }
  lanes.forEach((l, i) => regs.push([i ? '' : 'Flugzeug offen', '', l]));
  const bar = f => {
    const [a, b] = span(f), s = state(f), late = Math.max(s.dDep || 0, s.dArr || 0) > 15 && !f.noplan;
    return `<button class="fb ${s.k}${f.mine ? ' mine' : ''}${late ? ' late' : ''}${picked === f.id ? ' on' : ''}" data-f="${esc(f.id)}" style="left:${pc(a)};width:calc(${pc(b)} - ${pc(a)})" aria-label="${esc(`${f.iata || f.icao} ${city(f.from)} nach ${city(f.to)}, ${fmt(a)} bis ${fmt(b)}, ${s.t}${late ? ', verspätet' : ''}`)}"><span>${esc(f.to?.code || '?')}</span></button>`;
  };
  const gaps = l => l.slice(1).map((f, i) => { const a = span(l[i])[1], b = span(f)[0]; return !f.bo && !f.off && !f.cancelled && !l[i].cancelled && b - a < TURN ? `<i class="gap" style="left:calc(${pc(Math.min(a, b))} - 2px);width:calc(${pc(Math.max(a, b))} - ${pc(Math.min(a, b))} + 4px)"></i>` : ''; }).join('');
  const lines = regs.map(([reg, type, l]) => `<div class="ln"><p>${reg ? `<b>${esc(reg)}</b> ${esc(type)}` : ''}${l.length ? '' : ' <span>heute kein Flug</span>'}</p><div class="tr">${grid}${l.map(bar).join('')}${gaps(l)}</div></div>`).join('');
  const f = fl.find(x => x.id === picked);
  return `<div class="day"><div class="ax" aria-hidden="true">${ticks.map(([v, h]) => `<span style="left:${pc(v)}">${h}</span>`).join('')}</div>${lines}<p class="key"><span class="k1">Geflogen</span><span class="k2">In der Luft</span><span class="k3">Geplant</span><span class="k4">Verspätet oder eng</span></p></div>${f ? rowHtml(f, state(f), true) : '<p class="sum">Tippe auf einen Flug für die Details.</p>'}`;
}
function rowHtml(f, s, hist) {
  const dep = f.bo ?? (f.noplan ? f.off : f.etd), arr = f.bi ?? (f.noplan ? f.on : f.eta);
  // Gross die Planzeit, darunter die effektive oder erwartete Zeit, falls sie abweicht
  const tm = (p, e, act, mark, late) => `<span class="t">${fmt(p) || '–'}${e && (mark || Math.abs(e - p) >= MIN) ? `<small class="${late > 15 ? 'a' : act ? 'g' : 'c'}">${mark || ''}${fmt(e)}</small>` : ''}</span>`;
  // Im Tagesverlauf zusätzlich die Blockzeit; am Telefon steht dort auch der Zustand
  const blk = hist ? `<small class="blk">${f.bo && f.bi > f.bo ? `Block ${f.boE || f.biE ? '≈' : ''}${dur((f.bi - f.bo) / MIN)}` : s.k === 'x' ? '' : s.k !== 'done' && f.sta ? `Block geplant ${dur((f.sta - f.std) / MIN)}` : 'Blockzeit unbekannt'}<span class="ph ${s.c}">${s.t}${s.s ? ' ' + s.s : ''}</span></small>` : '';
  const q = !hist && s.k === 'plan' ? feeder(f) : null, extra = q && (q.tight || (f.mine && onlyOn())) ? feedHtml(q) : '';
  return `<div class="row ${hist ? 'hist ' : ''}${f.mine ? 'mine ' : ''}${s.k}">${tm(f.noplan ? null : f.std, dep, f.bo || f.off, f.bo ? (f.boE ? '≈' : '') : f.noplan && f.off ? '↗' : '', s.dDep)}<span class="city">${esc(f.from ? city(f.from) : 'Unbekannt')} <i>nach</i> <strong>${esc(f.to ? city(f.to) : 'unbekannt')}</strong><small><b>${esc(f.iata || f.icao)}</b>${f.reg ? ' · ' + esc(f.reg) : ''}${f.mine ? ` · <span class="duty">${esc(words().flight)}</span>` : ''}</small>${blk}${extra}</span>${tm(f.sta, arr, f.bi || f.on, f.bi ? (f.biE ? '≈' : '') : f.noplan && f.on ? '↘' : '', s.dArr)}<span class="st ${s.c}">${s.t}${s.s ? `<small>${s.s}</small>` : ''}</span>${s.p != null ? `<i class="bar" style="width:${Math.min(100, Math.max(2, s.p * 100)).toFixed(1)}%"></i>` : ''}</div>`;
}
function drawBoard() {
  const n = Date.now(), today = day(n), all = plan?.flights || [];
  const list = all.filter(f => day(f.std) === today || day(f.bi ?? f.on ?? 0) === today || ((f.off || f.noplan) && !f.on && !f.lost && n - f.std < 9 * H) || (f.std > n && (onlyOn() || f.std < n + 5 * H))).sort((a, b) => a.std - b.std);
  const air = [], next = [], done = []; let html = '';
  for (const f of list) { const s = state(f), old = n > (f.sta ?? f.std) + 4 * H; (s.k === 'air' || s.k === 'taxi' ? air : s.k === 'done' || (s.k === 'x' && f.std < n - H) || (s.k === 'plan' && old) ? done : next).push([f, s]); }
  const rows = l => l.map(x => rowHtml(x[0], x[1], view === 'past')).join(''), head = (t, c) => `<h2 class="grp">${t}<span>${c}</span></h2>`;
  const cols = '<div class="cols" aria-hidden="true"><span>Ab</span><span></span><span>An</span><span></span></div>';
  $('#pastn').textContent = done.length || '';
  $('#view [data-v=day]').hidden = !dayOn;
  if (view === 'day') html = dayHtml();
  else if (view === 'past') {
    const bl = done.filter(([f]) => f.bo && f.bi > f.bo), sum = bl.reduce((t, [f]) => t + f.bi - f.bo, 0) / MIN;
    html = done.length ? cols + (bl.length ? `<p class="sum">Block total ${bl.some(([f]) => f.boE || f.biE) ? '≈' : ''}${dur(sum)}${bl.length < done.length ? ` (${bl.length} von ${done.length} Flügen)` : ''}</p>` : '') + rows(done.reverse())
      : `<div class="empty">${plan ? 'Heute ist noch kein Flug abgeschlossen.' : 'Flugplan wird geladen.'}</div>`;
  } else if (!list.length) html = onlyOn() ? '<div class="empty"><b>Keine Flüge im Dienstplan.</b><br>Angezeigt werden Flüge der nächsten 45 Tage.</div>'
    : plan && !plan.configured ? '<div class="empty"><b>Noch keine Flüge erkannt.</b><br>Flüge erscheinen hier, sobald ein Chair-Flugzeug startet.</div>'
    : `<div class="empty">${plan && !plan.error && !planErr ? 'Heute sind keine Flüge gemeldet.' : plan || planErr ? 'Der Flugplan ist gerade nicht erreichbar.' : 'Flugplan wird geladen.'}</div>`;
  else {
    html += cols;
    if (air.length) html += head('Unterwegs', air.length) + rows(air);
    if (next.length) {
      const days = new Map(); for (const x of next) { const k = day(x[0].std); days.has(k) || days.set(k, []); days.get(k).push(x); }
      for (const [k, l] of days) html += head(k === today ? 'Als Nächstes' : new Intl.DateTimeFormat('de-CH', { timeZone: 'Europe/Zurich', weekday: 'long', day: 'numeric', month: 'long' }).format(l[0][0].std), l.length) + rows(l);
    }
    if (!air.length && !next.length) html = '<div class="empty">Heute sind keine weiteren Flüge gemeldet.</div>';
  }
  if (view === 'now' && plan && !plan.configured && !onlyOn()) html += '<div class="empty">Planzeiten aller Flüge folgen, sobald ein Flugplan-Key eingetragen ist.</div>';
  if (html !== lastRows) $('#rows').innerHTML = lastRows = html;
  const nx = all.concat(plan ? [] : roster.map(q => ({ mine: true, std: q.std, iata: q.no, to: { code: q.to } }))).find(f => f.mine && !f.cancelled && !f.on && !f.off && !f.bo && f.std > n - H);
  $('#next').hidden = !nx || onlyOn();
  if (nx) $('#next').innerHTML = `<div><span>${esc(words().next)}</span><strong>${day(nx.std) === today ? 'Heute' : shortDay(nx.std)} ${fmt(nx.etd ?? nx.std)}</strong> ${esc(nx.iata)} nach ${esc(city(nx.to))}${feedHtml(feeder(nx))}</div>${window.airbus({ type: FLEET.find(x => x.reg === nx.reg)?.type, id: 'next' })}`;
}
function drawFleet() {
  const n = Date.now(), el = $('#fleet'); let html; el.style.setProperty('--n', Math.max(1, fleet().length));
  html = fleet().map(({ reg, type }) => {
    const a = airborne(reg), g = live?.live?.[reg] || live?.last?.[reg], fl = (plan?.flights || []).filter(f => f.reg === reg && !f.cancelled); let l1, l2 = '', c = 'd';
    if (a) { const r = routeOf(reg), to = r.to; c = 'g'; l1 = to ? `${esc(r.from || '?')} nach ${esc(A[to]?.[2] || to)}` : `Fliegt als ${esc(a.cs || reg)}`; l2 = r.f?.eta ? `Ankunft ${fmt(r.f.eta)}` : A[to] && a.gs > 80 ? `Noch ${Math.round(nm([a.lat, a.lon], A[to]))} NM` : ''; }
    else {
      const flown = fl.filter(f => f.on || f.in).pop(), cur = fl.find(f => (f.off || f.noplan) && !f.on && !f.lost), pos = g?.ground ? nearest([g.lat, g.lon]) : null;
      const at = flown && (!g || (flown.on ?? flown.in) > g.t) ? flown.to?.code : pos || flown?.to?.code;
      if (cur) { c = 'g'; l1 = `${esc(cur.from?.code)} nach ${esc(city(cur.to))}`; l2 = 'Ausserhalb ADS-B-Empfang'; }
      else { l1 = at ? `Am Boden, ${esc(A[at]?.[2] || at)}` : g && !g.ground ? 'Signal verloren' : 'Kein Standort bekannt'; const nx = fl.find(f => !f.off && !f.on && (f.etd ?? f.std) > n - 30 * MIN); l2 = nx ? `Nächster Flug ${day(nx.std) === day(n) ? '' : new Intl.DateTimeFormat('de-CH', { timeZone: 'Europe/Zurich', day: 'numeric', month: 'numeric' }).format(nx.std) + ' '}${fmt(nx.etd ?? nx.std)} nach ${esc(city(nx.to))}` : g ? `Zuletzt gesehen ${day(g.t) === day(n) ? '' : new Intl.DateTimeFormat('de-CH', { day: 'numeric', month: 'numeric' }).format(g.t) + ' '}${fmt(g.t)}` : ''; }
    }
    return `<div class="ac${flightOf(reg)?.mine ? ' mine' : ''}"><h2>${esc(reg)}<span>${esc(type)}</span></h2>${window.airbus({ type, id: reg, ground: !a && l2 !== 'Ausserhalb ADS-B-Empfang' })}<p class="${c}">${l1}</p><p class="d">${l2 || '&nbsp;'}</p></div>`;
  }).join(''); if (html !== lastFleet) el.innerHTML = lastFleet = html;
}
function drawStats() {
  const t = day(Date.now()), fl = (plan?.flights || []).filter(f => day(f.std) === t), ok = fl.filter(f => !f.cancelled), done = ok.filter(f => f.on || f.in || f.lost);
  const late = f => f.bo - f.std, dep = ok.filter(f => f.bo && !f.noplan), ot = dep.filter(f => late(f) <= 15 * MIN).length, avg = dep.length ? dep.reduce((s, f) => s + Math.max(0, late(f)), 0) / dep.length / MIN : null;
  const bl = done.filter(f => f.bo && f.bi), est = bl.some(f => f.boE || f.biE), blk = bl.reduce((s, f) => s + f.bi - f.bo, 0) / MIN;
  const air = FLEET.filter(f => airborne(f.reg)).length, has = !!plan?.flights?.length;
  const x = [['Heute gelandet', has ? `${done.length}/${ok.length}` : '–'], ['In der Luft', live ? air : '–', air ? 'g' : ''], ['Pünktlich ab', dep.length ? Math.round(ot / dep.length * 100) + '%' : '–', dep.length && ot / dep.length < .7 ? 'a' : ''], ['Ø Verspätung ab', avg == null ? '–' : Math.round(avg) + ' min'], ['Blockzeit total', bl.length ? (est ? '≈' : '') + dur(blk) : '–']];
  const cx = fl.length - ok.length; if (cx) x.push(['Annulliert', cx, 'r']);
  $('#mode').hidden = !onlyOn(); $('#mode').textContent = 'Nur ' + words().duty;
  $('#stats').innerHTML = x.map(([k, v, c]) => `<div><dt>${k}</dt><dd class="${c || ''}">${v}</dd></div>`).join('');
}
function drawHealth() {
  const p = [], n = Date.now();
  const off = offline || (!navigator.onLine && !DEMO);
  if (off) p.push(`<span class="a">Offline${live?.now ? ', Stand ' + (day(live.now) === day(n) ? '' : shortDay(live.now) + ' ') + fmt(live.now) : ''}</span>`);
  else if (liveErr || (live && !live.ok)) p.push('<span class="a">Live-Positionen gerade nicht verfügbar</span>'); else if (live?.paused) p.push(esc('Live-Abfrage pausiert bis kurz vor ' + words().pause)); else if (live) p.push(`Stand ${fmt(live.now)}`);
  if (off) ; else if (planErr) p.push('<span class="a">Flugplan-Abruf fehlgeschlagen</span>');
  else if (plan?.error) p.push(`<span class="a">${esc(plan.error)}</span>`);
  $('#cost').textContent = plan?.cost ? `FlightAware diesen Monat: ${plan.cost.spent.toFixed(2)} von ${plan.cost.cap.toFixed(2)} USD${plan.limited ? ' (Limit aktiv)' : ''}.` : ''; if (plan?.units != null) $('#cost').textContent += ` AeroDataBox heute: ${plan.units} von 12 Einheiten.`;
  if (dutyErr === 'code') p.push('<span class="a">Dienstplan-Code nicht mehr gültig</span>'); else if (dutyErr && dutyCode && !off) p.push('<span class="a">Dienstplan nicht aktualisiert</span>');
  $('#health').innerHTML = p.join(', '); document.body.classList.toggle('warn', p.some(x => x.includes('class="a"')));
  const none = live?.ok && !FLEET.some(f => airborne(f.reg)); $('#mapnote').hidden = !none; if (none) $('#mapnote').textContent = onlyOn() ? words().none : 'Gerade ist kein Chair-Flugzeug in der Luft.';
}
const drawAll = () => { drawBoard(); drawFleet(); drawStats(); drawHealth(); };

/* ---------- Daten ---------- */
const get = async u => { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); };
let airKey = null;
// Letzter Stand bleibt auf dem Gerät, damit die App auch ohne Netz etwas zeigt
let offline = false;
const keep = (k, v) => { if (!DEMO) mem.set(k, JSON.stringify(v)); };
const kept = k => { try { return DEMO ? null : JSON.parse(mem.get(k)); } catch { return null; } };
function onLive() {
  for (const { reg } of FLEET) {
    const a = airborne(reg); if (!a) { delete trails[reg]; continue; }
    const t = trails[reg] ||= { cs: a.cs, pts: [] }; if (t.cs !== a.cs) { t.cs = a.cs; t.pts = []; }
    const l = t.pts[t.pts.length - 1]; if (!l || nm(l, [a.lat, a.lon]) > 1.5) t.pts.push([a.lat, a.lon]); if (t.pts.length > 1500) t.pts.shift();
  }
  drawMap(); const k = FLEET.map(f => routeOf(f.reg)).map((r, i) => airborne(FLEET[i].reg) ? r.from + r.to : '').join();
  if (k !== airKey) { airKey = k; fit(); } drawAll();
}
// Abfragen nur bei sichtbarer Anzeige, nach 15 Minuten ohne Berührung seltener
let touched = Date.now(), tLive, tPlan, atLive = 0, atPlan = 0;
const idle = () => Date.now() - touched > 15 * MIN;
async function loadLive() {
  clearTimeout(tLive); if (document.hidden) return; atLive = Date.now();
  // Ohne eigenen Flug in der Nähe wird in der Voreinstellung nichts abgefragt
  try { const j = DEMO ? window.makeDemo().live : onlyOn() && !soon(H, 4 * H) ? { now: Date.now(), ok: true, paused: true, live: {}, last: live?.last || {} } : await get('/api/live'); if (j.ok || !live) live = j; else { live.ok = false; } if (j.ok && !j.paused) keep('live', j); liveErr = false; offline = false; } catch { liveErr = true; offline = !navigator.onLine; live ||= kept('live'); }
  // Alte Positionen nicht endlos als «in der Luft» zeigen
  if (live) for (const r in live.live) if (Date.now() - live.live[r].t > 15 * MIN) { live.last[r] = live.live[r]; delete live.live[r]; }
  onLive();
  clearTimeout(tLive); tLive = setTimeout(loadLive, idle() ? 10 * MIN : Object.values(live?.live || {}).some(a => Date.now() - a.t < 5 * MIN) ? 2 * MIN : 5 * MIN);
}
async function loadDuty(save = null) {
  if (DEMO) { roster = window.demoRoster(); return; }
  if (!dutyCode) return; atDuty = Date.now();
  try {
    const x = await fetch('/api/roster', { method: save === null ? 'GET' : 'POST', headers: { 'x-roster-code': dutyCode, ...(save !== null && { 'x-only': save ? '1' : '0' }) } }), j = await x.json().catch(() => ({}));
    if (x.ok) { roster = j.flights; dutyErr = null; who = { guest: !!j.guest, name: j.name || '' }; mem.set('duty', JSON.stringify(roster)); mem.set('dutyWho', JSON.stringify(who)); }
    else { dutyErr = j.error || 'calendar'; if (dutyErr === 'code') { roster = []; mem.set('duty', '[]'); if (save === null) { dutyCode = null; only = false; mem.set('dutyCode', ''); mem.set('only', '0'); setTimeout(refreshAll); } } }
  } catch { dutyErr = 'calendar'; }
  applyDuty(); if (live) onLive(); else drawAll();
}
async function loadPlan() {
  clearTimeout(tPlan); if (document.hidden) return; atPlan = Date.now();
  if (Date.now() - atDuty > 30 * MIN) loadDuty();
  try { if (!onlyOn() || DEMO || soon(12 * H, 6 * H)) rawPlan = DEMO ? window.makeDemo().flights : await get('/api/flights'); if (rawPlan) keep('plan', rawPlan); planErr = false; } catch { planErr = true; rawPlan ||= kept('plan') || (roster.length ? { configured: true, flights: [], updated: 0 } : null); }
  applyDuty();
  if (live) onLive(); else drawAll();
  clearTimeout(tPlan); tPlan = setTimeout(loadPlan, idle() ? 30 * MIN : 10 * MIN);
}

const refresh = () => { if (document.hidden) return; if (Date.now() - atLive > MIN) loadLive(); else { clearTimeout(tLive); tLive = setTimeout(loadLive, MIN); } if (Date.now() - atPlan > 5 * MIN) loadPlan(); else { clearTimeout(tPlan); tPlan = setTimeout(loadPlan, 5 * MIN); } };
document.addEventListener('visibilitychange', refresh);
document.addEventListener('pointerdown', () => { const w = idle(); touched = Date.now(); if (w) refresh(); });

/* ---------- Bedienung ---------- */
function refreshAll() { applyDuty(); atLive = atPlan = 0; loadLive(); loadPlan(); }
const DUTY = { setup: 'In Netlify fehlen ROSTER_ICS_URL oder ROSTER_CODE (mindestens 8 Zeichen).', code: 'Der Code stimmt nicht. Bitte nochmals eingeben.', calendar: 'Der Kalender ist gerade nicht erreichbar. Angezeigt wird der letzte bekannte Stand.' };
$('#set').onclick = () => { $('#dutymsg').textContent = dutyErr ? DUTY[dutyErr] : dutyCode ? (who.guest ? `Verbunden als Gast${who.name ? ' von ' + who.name : ''}.` : 'Dein Dienstplan ist verbunden.') : 'Mit deinem Code oder einem Gäste-Code werden die Flüge aus dem Dienstplan hervorgehoben.'; $('#tz').checked = utc; $('#feedon').checked = feedOn; $('#dayon').checked = dayOn; $('#watchset').hidden = !dutyCode; $('#dutycode').value = ''; $('#dutycode').placeholder = dutyCode ? 'Code gespeichert' : 'Code'; $('#dutyonly').checked = only; $('#dutyoff').hidden = !dutyCode; $('#dutybox').returnValue = ''; $('#dutybox').showModal(); };
$('#dutycode').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#dutyok').click(); } };
$('#dutybox').onclose = async () => {
  const v = $('#dutybox').returnValue, c = $('#dutycode').value.trim();
  const reload = refreshAll;
  if (v === 'off') { if (only && dutyCode && !who.guest) await loadDuty(false); dutyCode = null; roster = []; dutyErr = null; only = false; mem.set('only', '0'); mem.set('dutyCode', ''); mem.set('duty', '[]'); reload(); }
  else if (v === 'ok' && (c || dutyCode)) {
    const want = $('#dutyonly').checked; dutyCode = c || dutyCode;
    await loadDuty(want);
    if (dutyErr === 'code' || dutyErr === 'setup') { const e = dutyErr; dutyCode = null; mem.set('dutyCode', ''); only = false; mem.set('only', '0'); $('#set').onclick(); $('#dutymsg').textContent = DUTY[e]; $('#dutyonly').checked = want; reload(); }
    else { only = want; mem.set('only', want ? '1' : '0'); mem.set('dutyCode', dutyCode); reload(); follow && fit(); }
  }
};
const WATCH = { code: 'Bitte zuerst den Dienstplan verbinden.', id: 'Das ist kein gültiger Uhr-Code. Er hat 8 Zeichen.', voll: 'Es sind schon 8 Uhren verbunden. Trenne zuerst die alten.' };
async function pairWatch(method, id) {
  let e = null; try { const r = await fetch('/api/watch', { method, headers: { 'x-roster-code': dutyCode || '', 'x-watch': id } }); if (!r.ok) e = (await r.json().catch(() => ({}))).error || '-'; } catch { e = '-'; }
  $('#watchmsg').textContent = e ? WATCH[e] || 'Das hat nicht geklappt. Bitte später nochmals versuchen.' : method === 'POST' ? 'Verbunden. Drücke auf der Uhr START.' : 'Alle deine Uhren sind getrennt.';
  if (!e) $('#watchid').value = '';
}
$('#watchok').onclick = () => pairWatch('POST', $('#watchid').value.replace(/[^a-z0-9]/gi, ''));
$('#watchoff').onclick = () => pairWatch('DELETE', '');
$('#watchid').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#watchok').click(); } };
$('#tz').onchange = () => { utc = $('#tz').checked; mem.set('utc', utc ? '1' : '0'); clock(); drawAll(); };
$('#fit').onclick = () => setFollow(true);
function setView(v) { view = v; document.querySelectorAll('#view button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === v)); drawBoard(); $('#rows').scrollTop = 0; }
$('#view').onclick = e => { const b = e.target.closest('button'); if (!b) return; setView(b.dataset.v); };
$('#rows').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; const id = b.dataset.f; picked = picked === id ? null : id; drawBoard(); $(`[data-f="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); if (picked) $('#rows .row')?.scrollIntoView({ block: 'nearest' }); };
$('#feedon').onchange = () => { feedOn = $('#feedon').checked; mem.set('feed', feedOn ? '1' : '0'); drawBoard(); };
$('#dayon').onchange = () => { dayOn = $('#dayon').checked; mem.set('day', dayOn ? '1' : '0'); setView(!dayOn && view === 'day' ? 'now' : view); };
const go = t => { document.body.dataset.tab = t; document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.go === t ? 'page' : 'false')); map.invalidateSize({ pan: false }); fit(); tick(); };
document.querySelectorAll('nav button').forEach(b => { b.onclick = () => { go(b.dataset.go); scrollTo(0, 0); }; });
$('#full').onclick = () => { const d = document, e = d.documentElement; d.fullscreenElement || d.webkitFullscreenElement ? (d.exitFullscreen || d.webkitExitFullscreen).call(d) : (e.requestFullscreen || e.webkitRequestFullscreen)?.call(e); };
if (!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) $('#full').hidden = true;
const wake = async () => { try { if (!document.hidden) await navigator.wakeLock?.request('screen'); } catch {} };
document.addEventListener('visibilitychange', wake); document.addEventListener('click', wake, { once: true }); wake();
addEventListener('resize', () => { clearTimeout(window._r); window._r = setTimeout(fit, 200); });
function clock() { const n = Date.now(); $('#clock').textContent = fmt(n); $('#date').textContent = new Intl.DateTimeFormat('de-CH', { timeZone: tzName(), weekday: 'long', day: 'numeric', month: 'long' }).format(n) + (utc ? ', UTC' : ''); }
$('#demo').hidden = !DEMO; go('board'); clock(); drawAll();
setInterval(() => { clock(); tick(); }, 1000); setInterval(drawAll, 30e3);
loadLive(); loadPlan();
addEventListener('online', () => { offline = false; refreshAll(); }); addEventListener('offline', drawHealth);
if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('sw.js').catch(() => {});
