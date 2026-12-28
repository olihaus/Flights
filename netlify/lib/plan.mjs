// Entscheidet, wann eine kostenpflichtige FlightAware-Abfrage nötig ist, und führt den Tagesstand.
import { EXTRA, FLEET } from './fleet.mjs';
const MIN = 60e3, H = 3600e3;
export const PRICE = 0.005; // USD pro Seite (15 Flüge) bei /operators/{id}/flights/{scheduled|enroute|arrivals}
const ms = s => (s ? Date.parse(s) : null);

const zparts = t => Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(t)).map(p => [p.type, p.value]));
export const dayKey = t => { const p = zparts(t); return `${p.year}-${p.month}-${p.day}`; };
export const msIntoDay = t => { const p = zparts(t); return (+p.hour * 60 + +p.minute) * MIN; };

// Ohne Empfang am Ziel (Pristina, Hurghada) meldet FlightAware die Landung zur Startzeit: verwerfen.
function noSignal(s) {
  if (s.on && s.off && s.on - s.off < 0.4 * Math.max(20 * MIN, (s.son ?? s.sta ?? s.off) - (s.soff ?? s.std))) { s.on = null; s.in = null; s.nosig = true; }
  return s;
}
export function slim(f) {
  const ap = a => (a ? { code: a.code_iata || a.code_icao || a.code || null, city: a.city || a.name || null } : null);
  const s = {
    id: f.fa_flight_id || `${f.ident}-${f.scheduled_out || f.scheduled_off}`,
    icao: f.ident_icao || f.ident, iata: f.ident_iata || null, atc: f.atc_ident || null, reg: f.registration || null,
    from: ap(f.origin), to: ap(f.destination),
    std: ms(f.scheduled_out) ?? ms(f.scheduled_off), etd: ms(f.estimated_out) ?? ms(f.estimated_off),
    soff: ms(f.scheduled_off), son: ms(f.scheduled_on),
    out: ms(f.actual_out), off: ms(f.actual_off), eoff: ms(f.estimated_off) ?? ms(f.scheduled_off),
    sta: ms(f.scheduled_in) ?? ms(f.scheduled_on), eta: ms(f.estimated_in) ?? ms(f.estimated_on), eon: ms(f.estimated_on) ?? ms(f.scheduled_on),
    on: ms(f.actual_on), in: ms(f.actual_in),
    cancelled: !!f.cancelled, diverted: !!f.diverted,
  };
  noSignal(s);
  // Startzeit genau gleich Planzeit und kein Off-Block: nur angenommen, keine Messung
  s.assumed = !!s.off && !s.out && s.off === s.soff;
  return s;
}

export function merge(state, kind, list, now, full = true) {
  state.flights ||= {};
  const extra = EXTRA.find(x => x.icao === kind);
  if (extra) (state.diag ||= {})[kind] = list.slice(0, 4).map(f => [f.origin?.code_iata || f.origin?.code || null, f.destination?.code_iata || f.destination?.code || null, f.registration || null, f.scheduled_out || f.scheduled_off || null, f.status || null].join('|'));
  for (const raw of list) { const f = slim(raw);
    // Bei fremden Nummern nur unsere Strecke und keine fremden Flugzeuge
    if (extra) { if ((f.from?.code && f.from.code !== extra.from) || (f.to?.code && f.to.code !== extra.to) || (f.reg && !FLEET.some(x => x.reg === f.reg))) continue; f.iata = extra.iata; f.icao = extra.icao; f.from = { code: extra.from }; f.to = { code: extra.to }; }
    if (f.std) state.flights[f.id] = { ...f, upd: now }; }
  for (const [k, f] of Object.entries(state.flights)) if (now - f.std > 40 * H) delete state.flights[k];
  (state.at ||= {})[kind] = now;
  if (kind === 'scheduled' && full) state.at.full = now;
}

export function roll(state, now) {
  const day = dayKey(now), month = day.slice(0, 7);
  state.cost ||= {};
  if (state.cost.month !== month) state.cost = { month, spent: 0, day, today: 0 };
  if (state.cost.day !== day) { state.cost.day = day; state.cost.today = 0; }
}
export function charge(state, pages) { const c = Math.max(1, pages) * PRICE; state.cost.spent += c; state.cost.today += c; }

export function decide(state, now, cap) {
  roll(state, now);
  const { spent, today, day } = state.cost, at = state.at || {};
  const [y, m, d] = day.split('-').map(Number);
  const daysLeft = new Date(y, m, 0).getDate() - d + 1;
  const left = Math.min(cap - spent, (cap - (spent - today)) / daysLeft - today);
  if (cap - spent < 2 * PRICE) return { calls: [], reason: 'budget' };
  if (!at.enroute) return { calls: ['scheduled', 'enroute', 'arrivals'], full: true };
  const full = !at.full || dayKey(at.full) !== day || now - at.full > 12 * H;
  const calls = full ? ['scheduled'] : [];

  // Drei Abfragearten teilen sich das Tagesbudget bis Mitternacht.
  const left1 = (left - calls.length * 2 * PRICE) / PRICE;
  const gap = left1 < 1 ? Infinity : Math.max(30 * MIN, 3 * (24 * H - msIntoDay(now)) / left1);
  const since = k => now - (at[k] || 0);
  const fl = Object.values(state.flights || {}).filter(f => !f.cancelled && !f.on && !f.nosig);
  const off = f => f.off || f.aoff;
  // Abflug fällig, aber weder von ADS-B noch von FlightAware gesehen
  if (since('enroute') > gap && fl.some(f => !off(f) && !f.aon && f.eoff + 20 * MIN < now && now - f.eoff < 8 * H)) calls.push('enroute');
  // Landung fällig und nicht gesehen, sonst Blockzeiten gesammelt alle paar Stunden nachholen
  if (since('arrivals') > gap && fl.some(f => !f.aon && (f.eon ?? f.sta) + 15 * MIN < now && (off(f) || f.sta + 20 * MIN < now))) calls.push('arrivals');
  else if (since('arrivals') > Math.max(gap, 1.5 * H) && fl.some(f => f.aon && now - f.aon > 30 * MIN)) calls.push('arrivals');
  // Neue Abflugprognosen für die nächsten Flüge
  if (!full && since('scheduled') > Math.max(1.5 * gap, H) && fl.some(f => !off(f) && !f.aon && f.std - now < 3 * H && now - f.std < 3 * H)) calls.push('scheduled');
  // Fremde Nummern (Enter Air): einmal täglich, danach nur wenn eine Landung noch fehlt
  if (left1 >= 2 * EXTRA.length) for (const x of EXTRA) {
    const f = Object.values(state.flights || {}).filter(q => q.icao === x.icao && !q.cancelled && !q.in);
    const last = at[x.icao] || 0;
    if (dayKey(last) !== day || (now - last > 3 * H && f.some(q => (q.eon ?? q.sta) + 30 * MIN < now && now - q.std < 12 * H))) calls.push(x.icao);
  }
  return { calls, full, reason: calls.length ? null : (left1 < 1 ? 'tagesbudget' : null) };
}

// Per ADS-B erkannte Starts und Landungen den Flügen zuordnen. Gibt nicht zuordenbare zurück.
export function applyMoves(flights, moves, bout = {}) {
  const list = Object.values(flights || {}).filter(f => !f.cancelled), used = new Set(), rest = [];
  for (const f of list) { f.aoff = f.aon = f.about = f.abin = null; }
  for (const mv of moves) {
    const m = swap(mv);
    const ref = m.off ?? m.t, time = f => Math.abs(ref - (f.off ?? f.eoff ?? f.std));
    const free = list.filter(f => !used.has(f.id));
    const pick = (test, max) => free.filter(f => test(f) && time(f) < max).sort((a, b) => time(a) - time(b))[0];
    const f = pick(x => m.cs && (x.icao === m.cs || x.atc === m.cs), 8 * H)
      || pick(x => x.reg === m.reg && (!m.from || m.from === x.from?.code) && (!m.to || m.to === x.to?.code), 3 * H);
    if (!f) { rest.push(mv); continue; }
    used.add(f.id); f.aoff = m.off ?? null; f.aon = m.on ?? null; f.about = m.bout ?? null; f.abin = m.bin ?? null; f.reg ||= m.reg;
  }
  // Pushback erkannt, aber noch nicht gestartet
  for (const [reg, t] of Object.entries(bout)) {
    const f = list.filter(x => x.reg === reg && !x.off && !x.aoff && !x.on && !x.aon && t > x.std - 45 * MIN && t - x.std < 6 * H).sort((a, b) => a.std - b.std).pop();
    if (f) f.about = t;
  }
  return rest;
}

// Antwort für die Anzeige: FlightAware-Zeiten gehen vor, ADS-B füllt die Lücken.
// Blockzeiten bo/bi: 1. FlightAware, 2. Bewegung am Boden (ADS-B), 3. Angabe des Flughafens (AeroDataBox), 4. Runway-Zeit mit geplanter Rollzeit. boE/biE = geschätzt.
// Geplante Rollzeit, unplausible Werte durch einen üblichen ersetzt
const taxi = (t, max, usual) => (t > 0 && t <= max * MIN ? t : usual * MIN);
export function present(f0, now = Date.now()) {
  const f = noSignal({ ...f0 });
  // Erst wenn die Prognose vorbei ist, gilt sie als geschätzte Ankunft
  if (f.nosig && !f.on && !f.aon && f.eon && f.eon - f.off > 20 * MIN && f.eon < now) { f.on = f.eon; f.ein = f.eta; }
  const off = f.off ?? f.aoff ?? null, on = f.on ?? f.aon ?? null;
  const bo = f.out ?? f.about ?? f.eout ?? (off && f.soff && !(f.assumed && !f.aoff) ? off - taxi(f.soff - f.std, 25, 10) : null), bi = f.in ?? f.abin ?? f.ein ?? (on && f.son && f.sta ? on + taxi(f.sta - f.son, 15, 6) : null);
  return { ...f, off, on, bo, bi, boE: !!bo && !f.out, biE: !!bi && !f.in };
}
const swap = m => { const x = EXTRA.find(e => e.icao === m.cs); return x ? { ...m, from: x.from, to: x.to } : m.from && m.from === m.to ? { ...m, from: null } : m; };
export const fromMove = mv => ((m => ({
  id: `adsb-${m.reg}-${m.t}`, noplan: true, icao: m.cs || m.reg, iata: EXTRA.find(x => x.icao === m.cs)?.iata || m.cs?.replace(/^CSW(?=\d+$)/, 'CS') || m.reg, reg: m.reg,
  from: m.from ? { code: m.from } : null, to: m.to ? { code: m.to } : null, std: m.off ?? m.t, sta: null,
  off: m.off ?? null, on: m.on, bo: m.bout ?? null, bi: m.bin ?? null, boE: true, biE: true, lost: m.closed && !m.on, cancelled: false, diverted: false,
}))(swap(mv)));
