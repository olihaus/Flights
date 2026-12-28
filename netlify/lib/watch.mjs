// Kompakte Daten für die Garmin-Uhr und Verwaltung der verbundenen Uhren.
import { createHash } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import '../../public/roster.js';
import AIRPORTS from './airports.mjs';
import NAMES from './cities.mjs';

const H = 36e5, M = 6e4, TZ = 'Europe/Zurich';
export const hash = s => createHash('sha256').update(s).digest('hex');
// 8 Zeichen ohne verwechselbare (0/O, 1/I)
export const cleanId = s => { const x = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-HJ-NP-Z2-9]{8}$/.test(x) ? x : null; };

const store = () => getStore({ name: 'chair-duty', consistency: 'strong' });
export const readWatches = async () => (await store().get('watches', { type: 'json' })) || [];
export const writeWatches = list => store().setJSON('watches', list);
// Eine Uhr gilt nur, solange der Code gilt, mit dem sie verbunden wurde
export function roleOf(list, id) {
  const w = list.find(x => x.id === hash(id)); if (!w) return null;
  const own = process.env.ROSTER_CODE || '', guest = process.env.ROSTER_GUEST_CODE || '';
  return own.length >= 8 && w.code === hash(own) ? 'owner' : guest.length >= 8 && w.code === hash(guest) ? 'guest' : null;
}

const tf = new Intl.DateTimeFormat('de-CH', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hm = t => (t ? tf.format(t) : '');
const key = t => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(t);
const dayName = (t, now) => key(t) === key(now) ? 'Heute' : key(t) === key(now + 24 * H) ? 'Morgen'
  : new Intl.DateTimeFormat('de-CH', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'numeric' }).format(t).replace(',', '');
const nm = (p, q) => { const k = Math.PI / 180, x = (q[1] - p[1]) * k * Math.cos((p[0] + q[0]) / 2 * k), y = (q[0] - p[0]) * k; return Math.hypot(x, y) * 3440; };
const tzOffset = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / M) * M) / 1000); };
const city = c => NAMES[c] || c || '';
const progress = (a, from, to) => { const A = AIRPORTS[from], B = AIRPORTS[to]; if (!a || !A || !B) return null; const x = nm(A, [a.lat, a.lon]), y = nm([a.lat, a.lon], B); return Math.round(100 * x / (x + y)); };

// c: 0 grau, 1 blau geplant, 2 grün, 3 orange, 4 annulliert
function row(f, live, now) {
  const a = f.reg && live[f.reg], from = f.from?.code || '', to = f.to?.code || '';
  const dep = f.bo ?? f.etd ?? f.std, arr = f.bi ?? f.eta ?? f.sta, dd = Math.round((dep - f.std) / M), da = f.sta && arr ? Math.round((arr - f.sta) / M) : 0;
  const seen = a && now > f.std - 45 * M && (!a.cs || !/^CSW\d+$/.test(a.cs) || a.cs.slice(3) === /\d+/.exec(f.iata || '')?.[0]);
  const air = !f.on && !f.in && !f.cancelled && (f.off || seen);
  let s, c, p = -1;
  if (f.cancelled) { s = 'Annulliert'; c = 4; }
  else if (f.on || f.in) { s = 'Gelandet'; c = da > 15 ? 3 : 2; p = 100; }
  else if (air) { s = 'In der Luft'; c = da > 15 ? 3 : 2; p = progress(a, from, to) ?? (f.off && f.eon ? Math.round(100 * (now - f.off) / (f.eon - f.off)) : -1); p = Math.max(-1, Math.min(99, p)); }
  else if (f.bo) { s = 'Off-Block'; c = dd > 15 ? 3 : 2; }
  else { s = dd > 15 ? 'Verspätet' : 'Geplant'; c = dd > 15 ? 3 : 1; }
  return { n: f.iata || f.icao || '', a: from, b: to, z: city(to), r: f.reg || '', w: dayName(f.std, now), sd: hm(f.std), sa: hm(f.sta), d: hm(dep), e: hm(arr), de: f.bo && f.boE ? 1 : 0, ae: f.bi && f.biE ? 1 : 0, dd, da, s, c, p, t: Math.round(dep / 1000), ts: Math.round(f.std / 1000), ta: f.sta ? Math.round(f.sta / 1000) : 0, te: arr ? Math.round(arr / 1000) : 0, ob: f.bo || air || f.on || f.in ? 1 : 0, x: f.on || f.in ? 1 : 0 };
}

// Zubringer des nächsten eigenen Fluges, gleiche Regeln wie in der Webapp
const TURN = 35 * M;
export function feeder(f, all, live, now) {
  if (!f || f.bo || f.off || f.cancelled || f.std - now > 14 * H || f.std < now - 6 * H) return null;
  if (!f.reg) return { r: 'Noch offen', a: '', e: '', s: 'Nicht zugeteilt', h: '', c: 0 };
  const g = { r: f.reg, a: '', e: '', s: '', h: '', c: 0 };
  const p = all.filter(x => x.reg === f.reg && !x.cancelled && x.std < f.std && f.std - x.std < 24 * H).pop();
  if (!p) return { ...g, s: 'Standort unbekannt' };
  const done = !!(p.on || p.in || p.lost), going = !done && !!(p.off || p.bo || p.noplan || (live[f.reg] && now > p.std));
  const at = p.bi ?? p.on ?? Math.max(p.eta ?? p.sta ?? p.std + 2 * H, p.off || p.noplan ? now : 0);
  if (p.to?.code !== f.from?.code) return { ...g, a: city(p.to?.code), s: done ? 'Zuletzt dort' : 'Fliegt zuerst dorthin' };
  g.a = p.from ? 'aus ' + city(p.from.code) : '';
  if (done) return p.lost && !p.on ? { ...g, s: 'Ankunft unbekannt' } : { ...g, e: hm(at), s: 'Ist da', h: 'Angekommen' + (p.biE || !p.bi ? ' (ca.)' : ''), c: 2 };
  const gnd = (f.etd ?? f.std) - at, need = Math.min(TURN, Math.max(0, f.std - (p.sta ?? 0))), tight = gnd < need, m = Math.round(gnd / M);
  return { ...g, e: hm(at), s: going ? 'Unterwegs' : 'Kommt noch', h: tight ? 'Abflug wohl ab ' + hm(at + need) : (m < 120 ? m + ' min' : Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0')) + ' am Boden', c: tight ? 3 : 1 };
}

export function summary({ flights, roster, live, now, owner, name }) {
  const fresh = Object.fromEntries(Object.entries(live || {}).filter(([, a]) => !a.ground && now - a.t < 15 * M));
  const all = globalThis.mergeRoster(flights || [], roster || []);
  // Eigene: laufende, kommende und bis 2 h nach der Landung
  const mine = all.filter(f => f.mine && ((f.bi ?? f.on) ? now - (f.bi ?? f.on) < 2 * H : now < Math.max(f.sta || 0, f.eta || 0, f.std) + 4 * H)).slice(0, 6), next = mine.find(f => !f.bo && !f.off && !f.on && !f.in && !f.cancelled);
  const rows = mine.map(f => { const r = row(f, fresh, now), g = f === next && !r.ob ? feeder(f, all, fresh, now) : null; return g ? { ...r, g } : r; });
  const air = Object.values(fresh).sort((a, b) => a.reg < b.reg ? -1 : 1).slice(0, 6).map(a => {
    const f = all.find(x => x.reg === a.reg && !x.on && !x.in && !x.cancelled && x.std < now + 45 * M && now - x.std < 9 * H);
    const from = f?.from?.code || a.from || '', to = f?.to?.code || a.to || '';
    return { n: f?.iata || a.cs || a.reg, a: from, b: to, f: a.alt >= 7000 ? 'FL' + String(Math.round(a.alt / 100)).padStart(3, '0') : a.alt == null ? '' : Math.round(a.alt / 100) * 100 + ' ft', m: f?.mine ? 1 : 0 };
  });
  return { v: 2, z: tzOffset(now), t: Math.round(now / 1000), u: hm(now), o: owner ? 1 : 0, h: name || '', f: rows, l: air };
}
