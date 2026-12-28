// Positionen holen und daraus Start- und Landezeiten ableiten (gratis, ohne FlightAware).
import { getStore } from '@netlify/blobs';
import { EXTRA, FLEET } from './fleet.mjs';
import AIRPORTS from './airports.mjs';

const MIN = 60e3, HEX = FLEET.map(f => f.hex).join(',');
const SOURCES = [
  ['adsb.fi', `https://opendata.adsb.fi/api/v2/icao/${HEX}`],
  ['airplanes.live', `https://api.airplanes.live/v2/hex/${HEX}`],
  ['adsb.lol', `https://api.adsb.lol/v2/hex/${HEX}`],
];
const getJson = async (url, ms = 5000) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'chair-flights-display (privat)' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};
const nm = (p, q) => { const k = Math.PI / 180, x = (q[1] - p[1]) * k * Math.cos((p[0] + q[0]) / 2 * k), y = (q[0] - p[0]) * k; return Math.hypot(x, y) * 3440; };
const nearest = (a, max) => { let k = null, m = max; for (const c in AIRPORTS) { const d = nm([a.lat, a.lon], AIRPORTS[c]); if (d < m) { m = d; k = c; } } return k; };
const near = (a, code, max) => (code && AIRPORTS[code] && nm([a.lat, a.lon], AIRPORTS[code]) < max ? code : null);
const agl = (a, code) => Math.max(0, a.alt - (AIRPORTS[code]?.[2] ?? 0));

export function normalise(list, now) {
  const out = {};
  for (const a of list || []) {
    const f = FLEET.find(x => x.hex === String(a.hex || '').toLowerCase());
    const p = a.lat != null ? a : a.lastPosition;
    if (!f || !p || p.lat == null) continue;
    const ground = a.alt_baro === 'ground';
    out[f.reg] = {
      reg: f.reg, lat: p.lat, lon: p.lon, ground,
      t: Math.round(now - (p.seen_pos ?? a.seen ?? 0) * 1000),
      alt: ground ? 0 : (a.alt_baro ?? a.alt_geom ?? null),
      gs: a.gs ?? null, trk: a.track ?? a.true_heading ?? null,
      vs: a.baro_rate ?? a.geom_rate ?? 0,
      cs: (a.flight || '').trim() || null, sq: a.squawk ?? null,
    };
  }
  return out;
}

const phase = a => (a.ground ? 'G' : a.alt != null && a.gs > 100 ? 'A' : null);

// Off-Block: erste Bewegung weg vom Standplatz. On-Block: letzter Halt nach der Landung.
const FINE = 6 * MIN; // bei grösseren Lücken gilt Runway-Zeit mit geplanter Rollzeit als bessere Schätzung
const STILL = 0.03; // NM, rund 55 m (Rauschen am Boden)
function ground(state, reg, a, now) {
  const P = (state.park ||= {}), B = (state.bout ||= {}), lm = state.moves.findLast(m => m.reg === reg && m.closed && m.on);
  const arriving = lm && !lm.binDone && (a ? a.t : now) - lm.on < 30 * MIN ? lm : null, p = P[reg];
  if (!a) { // Transponder aus: stand die Maschine schon, war das der Standplatz
    if (arriving && p && now - p.seen > 4 * MIN && p.gs <= 3) { if (p.gap <= FINE) arriving.bin = p.since; arriving.binDone = true; return true; }
    return false;
  }
  if (!p) { P[reg] = { lat: a.lat, lon: a.lon, since: a.t, seen: a.t, gs: a.gs ?? 0, gap: Infinity }; return true; }
  const d = nm([p.lat, p.lon], [a.lat, a.lon]);
  if (d <= STILL) {
    const w = a.t - p.seen > 50e3; p.gs = a.gs ?? 0; if (w) p.seen = a.t;
    if (arriving && a.t - p.since > 5 * MIN) { if (p.gap <= FINE) arriving.bin = p.since; arriving.binDone = true; return true; }
    if (B[reg] && a.t - p.since > 45 * MIN) { delete B[reg]; return true; } // geschleppt oder zurück am Gate
    return w;
  }
  if (!arriving && !B[reg] && d < 1 && (a.t - p.seen <= FINE || d < 0.4)) {
    // Zurückrechnen: Pushback mit rund 2.5 kt über 0.1 NM, danach Anlassen, danach Rollen mit rund 12 kt
    const back = d <= 0.15 ? d / 2.5 * 60 + ((a.gs ?? 0) < 1 ? 1 : 0) : 5.5 + (d - 0.1) / 12 * 60;
    B[reg] = Math.round(Math.min(a.t, Math.max(p.seen, a.t - back * MIN)));
  }
  P[reg] = { lat: a.lat, lon: a.lon, since: a.t, seen: a.t, gs: a.gs ?? 0, gap: a.t - p.seen };
  return true;
}

// Vergleicht neue Positionen mit den letzten bekannten und führt state.moves nach.
export function detect(state, live, now) {
  state.moves ||= []; state.last ||= {};
  let dirty = false;
  const open = reg => state.moves.findLast(m => m.reg === reg && !m.closed);
  for (const { reg } of FLEET) {
    const a = live[reg], prev = state.last[reg]; let m = open(reg);
    // Signal im Anflug verloren: Landung aus Resthöhe schätzen
    if (m && prev && !prev.ground && now - prev.t > 15 * MIN && prev.vs < 0 && (!a || a.t === prev.t || a.ground)) {
      const ap = near(prev, m.to, 25) || nearest(prev, 20);
      if (ap && agl(prev, ap) < 8000 && !(a?.ground && a.t - prev.t < 15 * MIN)) {
        m.on = Math.round(prev.t + agl(prev, ap) / 900 * MIN); m.to = ap; m.onEst = true; m.closed = true; dirty = true; m = null;
      }
    }
    if (!a || (prev && a.t <= prev.t)) { if (ground(state, reg, null, now)) dirty = true; continue; }
    const ph = phase(a);
    if (ph === 'A') {
      if (m && m.cs && a.cs && m.cs !== a.cs && a.t - m.t > 20 * MIN) { m.closed = true; m = null; dirty = true; } // Turnaround ohne Empfang
      if (!m) {
        const g = prev?.ground ? prev : null, from = (g && nearest(g, 4)) || near(a, a.from, 40) || (a.alt < 12000 && a.vs > 300 ? nearest(a, 20) : null);
        const h = from ? agl(a, from) : Infinity, gap = g ? a.t - g.t : Infinity;
        let off = null, est = true;
        if (h < 15000 && a.vs > 300) { off = a.t - h / 2200 * MIN; est = h > 6000; }
        else if (gap < 12 * MIN) off = a.t - gap / 2;
        if (off && g && gap < 30 * MIN) off = Math.max(off, g.t);
        m = { reg, cs: a.cs, t: a.t, off: off && Math.round(off), offEst: est, on: null, from: from || a.from || null, to: a.to || null, bout: null, bin: null, closed: false };
        const b = state.bout?.[reg], ref = m.off ?? a.t; if (b && b < ref && ref - b < 90 * MIN) m.bout = b;
        if (state.bout) delete state.bout[reg]; if (state.park) delete state.park[reg];
        state.moves.push(m); dirty = true;
      }
      if (!m.cs && a.cs) { m.cs = a.cs; dirty = true; }
      if (!m.from && a.from) { m.from = a.from; dirty = true; }
      if (!m.to && a.to) { m.to = a.to; dirty = true; }
    } else if (ph === 'G' && m) {
      const ap = nearest(a, 4); m.to = ap || m.to; if (m.from === m.to) m.from = null; m.closed = true; dirty = true;
      const gap = prev && !prev.ground ? a.t - prev.t : Infinity;
      if (gap < 15 * MIN) { m.on = Math.round(Math.min(a.t, prev.t + agl(prev, ap) / 900 * MIN)); m.onEst = gap > 3 * MIN; }
    }
    if (ph === 'G' && ground(state, reg, a, now)) dirty = true;
    if (ph && (!prev || prev.ground !== a.ground || a.t - prev.t > 60e3 || (!a.ground && a.alt < 10000))) { state.last[reg] = a; dirty = true; }
  }
  const n = state.moves.length; state.moves = state.moves.filter(m => now - m.t < 40 * 60 * MIN);
  // Hängengebliebene Flüge schliessen
  for (const m of state.moves) if (!m.closed && now - m.t > 9 * 60 * MIN) { m.closed = true; dirty = true; }
  return dirty || n !== state.moves.length;
}

async function addRoutes(state, live, now) {
  state.routes ||= {};
  let changed = false;
  for (const a of Object.values(live)) {
    if (a.ground || !a.cs) continue;
    const x = EXTRA.find(e => e.icao === a.cs); if (x) { a.from = x.from; a.to = x.to; continue; }
    let r = state.routes[a.cs];
    if (!r || now - r.t > 864e5) {
      r = { t: now, from: null, to: null };
      try {
        const x = (await getJson(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(a.cs)}`, 2500)).response?.flightroute;
        r.from = x?.origin?.iata_code ?? null; r.to = x?.destination?.iata_code ?? null;
      } catch { /* unbekannt: morgen wieder versuchen */ }
      state.routes[a.cs] = r; changed = true;
    }
    a.from = r.from; a.to = r.to === r.from ? null : r.to;
  }
  for (const [k, r] of Object.entries(state.routes)) if (now - r.t > 1728e5) delete state.routes[k];
  return changed;
}

// Lohnt sich jetzt eine Abfrage im Hintergrund?
export function due(state, flights, now) {
  const last = state.last || {}, polled = state.polled || 0, age = now - polled;
  if (age < 100e3) return false; // offene Anzeige fragt schon ab
  if (now % (10 * MIN) < 2 * MIN || age >= 5 * MIN || now % (5 * MIN) < MIN) return true;
  return FLEET.some(({ reg }) => {
    const a = last[reg]; if (state.bout?.[reg] || (a && !a.ground && now - a.t < 30 * MIN)) return false;
    if (a?.ground && now - a.t < 8 * MIN) { const m = (state.moves || []).findLast(x => x.reg === reg); return !(m?.on && now - m.on < 20 * MIN); }
    // Abflugprognose, sonst STD: 6 min vorher bis 40 min nachher
    return flights.some(f => f.reg === reg && !f.cancelled && !f.off && !f.out && !f.aoff && now > Math.min(f.std, f.etd ?? f.std) - 6 * MIN && now < Math.max(f.std, f.etd ?? f.std) + 40 * MIN);
  });
}

export async function poll(now = Date.now()) {
  const store = getStore({ name: 'chair-live', consistency: 'strong' });
  let state = {}, etag, readable = true;
  try { const r = await store.getWithMetadata('state', { type: 'json' }); state = r?.data || {}; etag = r?.etag; }
  catch (e) { readable = false; console.error('Blobs lesen', e); }
  let live = null, source = null; const errors = [];
  for (const [name, url] of SOURCES) {
    try { const j = await getJson(url); live = normalise(j.ac ?? j.aircraft, now); source = name; break; }
    catch (e) { errors.push(`${name}: ${e.message}`); }
  }
  if (live) {
    const r = await addRoutes(state, live, now), d = detect(state, live, now);
    // Bei gleichzeitigem Schreiben gewinnt der erste, der nächste Abruf holt den Rest nach.
    const p = now - (state.polled || 0) > 50e3; state.polled = now;
    if ((r || d || p) && readable) try { await store.setJSON('state', state, etag ? { onlyIfMatch: etag } : { onlyIfNew: true }); } catch (e) { console.error('Blobs schreiben', e); }
  }
  return { now, ok: !!live, source, errors, live: live || {}, last: state.last || {} };
}

export const readState = async () => (await getStore({ name: 'chair-live', consistency: 'strong' }).get('state', { type: 'json' })) || {};
export async function readMoves() {
  try { const s = await readState(); return { moves: s.moves || [], bout: s.bout || {} }; }
  catch (e) { console.error('Moves lesen', e); return { moves: [], bout: {} }; }
}
