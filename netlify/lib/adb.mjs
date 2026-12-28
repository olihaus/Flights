// AeroDataBox (über RapidAPI): Abflug- und Ankunftstafeln von Zürich, Basel und Stuttgart.
// Gratisplan: 400 Einheiten pro Monat, 2 pro Abfrage (12 h, beide Richtungen). Feste Tagesgrenze, damit es nie teurer wird.
import { getStore } from '@netlify/blobs';
import { FLEET } from './fleet.mjs';
import { dayKey, msIntoDay } from './plan.mjs';

const MIN = 6e4, H = 36e5, UNITS = 2, MAX_CALLS = 3; // höchstens 3 pro Lauf (1 Abfrage pro Sekunde erlaubt)
const HOST = 'aerodatabox.p.rapidapi.com';
export const adbStore = () => getStore({ name: 'chair-adb', consistency: 'strong' });
const ms = t => (t?.utc ? Date.parse(t.utc.replace(' ', 'T')) || null : null);

export function parseBoard(j, ap) {
  const out = [];
  for (const [dir, list] of [['dep', j?.departures], ['arr', j?.arrivals]]) for (const x of list || []) {
    if (x.isCargo || x.codeshareStatus === 'IsCodeshared') continue;
    const d = x.departure || (dir === 'dep' ? x.movement : null) || {}, a = x.arrival || (dir === 'arr' ? x.movement : null) || {};
    const from = dir === 'dep' ? ap : d.airport?.iata, to = dir === 'arr' ? ap : a.airport?.iata, no = String(x.number || '').replace(/\s+/g, '').toUpperCase();
    const reg = x.aircraft?.reg ? x.aircraft.reg.toUpperCase() : null, ours = FLEET.some(f => f.reg === reg);
    const chair = x.airline?.icao === 'CSW' || x.airline?.iata === 'CS' || /^CS\d/.test(no);
    // Enter-Air-Nummern Stuttgart–Pristina, die Chair fliegt. Mit fremder Registration nicht unsere.
    const enter = (x.airline?.icao === 'ENT' || /^(E4|ENT)\d/.test(no)) && [from, to].includes('STR') && [from, to].includes('PRN') && (!reg || ours);
    const std = ms(d.scheduledTime) ?? ms(d.revisedTime), sta = ms(a.scheduledTime) ?? ms(a.revisedTime);
    if (!(chair || enter || ours) || !from || !to || !(std || sta)) continue;
    const gone = /^(Departed|EnRoute|Approaching|Arrived|Diverted)$/i.test(x.status || ''), landed = /^Arrived$/i.test(x.status || '');
    const etd = ms(d.revisedTime) ?? ms(d.predictedTime) ?? std, eta = ms(a.revisedTime) ?? ms(a.predictedTime) ?? sta;
    const s = std ?? sta - 2 * H;
    out.push({
      id: `adb-${no}-${from}-${to}-${dayKey(s)}`, iata: no.replace(/^CSW(?=\d)/, 'CS').replace(/^ENT(?=\d)/, 'E4'), icao: x.callSign || no.replace(/^CS(?=\d)/, 'CSW'), atc: x.callSign || null, reg,
      from: { code: from, city: d.airport?.municipalityName || null }, to: { code: to, city: a.airport?.municipalityName || null },
      std: s, etd, sta, eta, soff: s + 10 * MIN, son: sta ? sta - 5 * MIN : null, eoff: (etd ?? s) + 10 * MIN, eon: eta ? eta - 5 * MIN : null,
      out: null, in: null, off: gone ? ms(d.runwayTime) : null, on: landed ? ms(a.runwayTime) : null,
      eout: gone ? ms(d.revisedTime) : null, ein: landed ? ms(a.revisedTime) : null,
      cancelled: /^Cancell?ed$/i.test(x.status || ''), diverted: /^Diverted$/i.test(x.status || ''),
    });
  }
  return out;
}

const HALVES = [['T00:00', 'T11:59'], ['T12:00', 'T23:59']];
const local = t => { const m = msIntoDay(t) / MIN; return `${dayKey(t)}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

export function roll(state, now) { const day = dayKey(now); if (state.day !== day) { state.day = day; state.today = 0; state.base = {}; } state.seen ||= {}; state.flights ||= {}; }

// Welche Tafeln jetzt? Zürich täglich ganz. Basel und Stuttgart nur Tageshälften mit Chair-Flügen, sonst alle 4 Tage nachsehen.
export function choose(state, now, { airports, perDay, open }) {
  roll(state, now);
  const want = [];
  for (const ap of airports) HALVES.forEach((h, i) => {
    const k = `${ap}${i}`, s = state.seen[k] || {};
    if (state.base[k] || (i === 0 && msIntoDay(now) > 13 * H)) return;
    if (ap === 'ZRH' || !s.asked || now - (s.hit || 0) < 8.5 * 24 * H || now - s.asked > 3.5 * 24 * H) want.push({ k, ap, from: state.day + h[0], to: state.day + h[1] });
  });
  let left = Math.floor(perDay / UNITS) - state.today / UNITS;
  const calls = want.slice(0, Math.max(0, Math.min(left, MAX_CALLS)));
  left -= want.length;
  const active = Object.values(state.flights).some(f => !f.cancelled && !f.in && !f.ein && now > f.std - 3 * H && now < (f.sta ?? f.std) + 2 * H && [f.from.code, f.to.code].includes('ZRH'));
  if (!want.length && open && active && left >= 1 && airports.includes('ZRH') && now - (state.fresh || 0) > 45 * MIN) calls.push({ k: null, ap: 'ZRH', from: local(now - 3 * H), to: local(now + 8.5 * H) });
  return calls;
}

export async function refreshAdb(now, { airports, open }) {
  const key = process.env.AERODATABOX_KEY, perDay = Math.floor(Number(process.env.AERODATABOX_UNITS || 380) / 31);
  const store = adbStore(), r = await store.getWithMetadata('state', { type: 'json' }), state = r?.data || {}, etag = r?.etag;
  const calls = now < (state.retryAt || 0) || now < (state.busyUntil || 0) ? (roll(state, now), []) : choose(state, now, { airports, perDay, open });
  if (!calls.length) return state;
  state.busyUntil = now + 30e3;
  const w = await store.setJSON('state', state, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
  if (w?.modified === false) return state;
  state.error = null;
  for (const [i, c] of calls.entries()) {
    if (i) await new Promise(f => setTimeout(f, 1100));
    state.today += UNITS;
    try {
      const q = 'withLeg=true&direction=Both&withCancelled=true&withCodeshared=false&withCargo=false&withPrivate=true&withLocation=false';
      const x = await fetch(`https://${HOST}/flights/airports/iata/${c.ap}/${c.from}/${c.to}?${q}`, { headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': HOST }, signal: AbortSignal.timeout(3500) });
      if (!x.ok) throw new Error(`AeroDataBox: HTTP ${x.status}`);
      const list = x.status === 204 ? [] : parseBoard(await x.json(), c.ap);
      for (const f of list) state.flights[f.id] = merge(state.flights[f.id], f);
      if (c.k) { state.base[c.k] = 1; state.seen[c.k] = { asked: now, hit: list.length ? now : state.seen[c.k]?.hit || 0 }; }
      if (c.ap === 'ZRH') state.fresh = now;
      state.at = now;
    } catch (e) { state.error = e.message; state.retryAt = now + (/40[13]|429/.test(e.message) ? 3 * H : 15 * MIN); console.error(e.message); break; }
  }
  for (const [k, f] of Object.entries(state.flights)) if (now - f.std > 40 * H) delete state.flights[k];
  state.busyUntil = 0;
  await store.setJSON('state', state);
  return state;
}
// Neuere Angaben gewinnen, bekannte Ist-Zeiten und Registration gehen nicht verloren
export const merge = (a, b) => (a ? { ...a, ...Object.fromEntries(Object.entries(b).filter(([, v]) => v != null)) } : b);
