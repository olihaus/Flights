import test from 'node:test'; import assert from 'node:assert';
import { decide, merge, charge, dayKey, applyMoves, present, slim, fromMove } from '../netlify/lib/plan.mjs';
import { normalise, detect, due } from '../netlify/lib/track.mjs';
const H = 36e5, M = 6e4, z = x => new Date(x).toISOString();

function month(seen, PD = 24) { // seen: Anteil der per ADS-B erkannten Flüge
  const st = {}, t0 = Date.parse('2026-07-01T00:00:00+02:00'); let calls = 0; const lag = [];
  const all = Array.from({ length: 31 * PD }, (_, n) => { const d = Math.floor(n / PD), i = n % PD, s = t0 + d * 24 * H + 5 * H + i * (16.8 / PD) * H;
    return { fa_flight_id: `${d}-${i}`, ident: 'CSW' + i, registration: 'HB-JOK', scheduled_out: z(s), scheduled_off: z(s + 6e5), estimated_off: z(s + 9e5), scheduled_on: z(s + 2.5 * H), estimated_on: z(s + 2.5 * H), scheduled_in: z(s + 2.6 * H), s, vis: (n * 7919 % 100) / 100 < seen }; });
  for (let t = t0; t < t0 + 31 * 24 * H; t += 5 * M) {
    const cur = all.filter(f => Math.abs(f.s - t) < 40 * H), moves = cur.filter(f => f.vis && f.s + 9e5 < t).map(f => ({ reg: 'HB-JOK', cs: f.ident, t: f.s + 9e5, off: f.s + 9e5, on: f.s + 2.5 * H < t ? f.s + 2.5 * H : null }));
    applyMoves(st.flights, moves); const p = decide(st, t, 4.5);
    for (const k of p.calls) {
      const l = cur.filter(f => k === 'scheduled' ? f.s > t && f.s < t + (p.full ? 26 : 5) * H : k === 'enroute' ? f.s + 9e5 < t && f.s + 2.5 * H > t : f.s + 2.5 * H < t && f.s + 2.5 * H > Math.max(t - 26 * H, (st.at?.arrivals || 0) - 2 * H))
        .map(f => k === 'scheduled' ? f : { ...f, actual_off: z(f.s + 9e5), ...(k === 'arrivals' ? { actual_on: z(f.s + 2.5 * H) } : {}) });
      merge(st, k, l, t, p.full); charge(st, l.length > 15 ? 2 : 1); calls++;
    }
    applyMoves(st.flights, moves);
    for (const f of Object.values(st.flights || {})) { const e = f.std + 9e5; if (e < t && !f.off && !f.aoff) lag.push([f.id, (t - e) / M]); }
  }
  const by = {}; for (const [k, v] of lag) by[k] = Math.max(by[k] || 0, v);
  const v = all.map(f => by[f.fa_flight_id] || 0).sort((a, b) => a - b);
  return { empfang: seen, calls, usd: +st.cost.spent.toFixed(2), medianMin: v[v.length >> 1], p90Min: v[Math.floor(v.length * .9)], maxMin: v.at(-1) };
}
test('Kostengrenze hält mit und ohne ADS-B-Empfang', () => { for (const [s, n] of [[1, 24], [.85, 24], [0, 24], [.85, 8]]) { const r = { fluege: n, ...month(s, n) }; console.log(JSON.stringify(r)); assert(r.usd <= 4.5); assert(r.calls > 100); } });
test('Erschöpftes Budget stoppt alle Abfragen', () => assert.deepEqual(decide({ cost: { month: '2026-07', day: '2026-07-20', spent: 4.5, today: 0 } }, Date.parse('2026-07-20T10:00:00Z'), 4.5).calls, []));
test('Tag folgt Zürcher Zeit', () => assert.equal(dayKey(Date.parse('2026-07-01T22:30:00Z')), '2026-07-02'));
test('ADS-B normalisieren', () => { const r = normalise([{ hex: '4b193e', flight: 'CSW101  ', lat: 47, lon: 8, alt_baro: 'ground', seen_pos: 2 }, { hex: 'abc', lat: 1, lon: 1 }], 1e6); assert.equal(r['HB-JOO'].cs, 'CSW101'); assert.equal(Object.keys(r).length, 1); });

// Flug ZRH-PRN: Start bei 0 min, Landung bei 110 min
const ZRH = [47.465, 8.549], PRN = [42.573, 21.036], T = Date.parse('2026-07-10T08:00:00Z');
function at(min, cs = 'CSW100') {
  if (min < 0 || min > 110) { const p = min < 0 ? ZRH : PRN; return { reg: 'HB-JOK', lat: p[0], lon: p[1], ground: true, alt: 0, gs: 10, vs: 0, cs, t: T + min * M }; }
  const p = min / 110, alt = Math.min(36000, 1400 + min * 2200, 1789 + (110 - min) * 1500);
  return { reg: 'HB-JOK', lat: ZRH[0] + (PRN[0] - ZRH[0]) * p, lon: ZRH[1] + (PRN[1] - ZRH[1]) * p, ground: false, alt, gs: 420, vs: min < 16 ? 2200 : min > 87 ? -1500 : 0, cs, t: T + min * M };
}
function run(step, start, end, hide = () => false) { const st = {}; for (let m = start; m <= end; m += step) detect(st, hide(m) ? {} : { 'HB-JOK': at(m) }, T + m * M); return st; }
const err = (a, b) => (a - (T + b * M)) / M;
test('Start und Landung bei offener und geschlossener Anzeige', () => {
  for (const [n, step] of [['20 s', 1 / 3], ['5 min', 5], ['10 min', 10]]) { const m = run(step, -21, 140).moves; assert.equal(m.length, 1); console.log(n, 'Fehler min', err(m[0].off, 0).toFixed(1), err(m[0].on, 110).toFixed(1)); assert(Math.abs(err(m[0].off, 0)) < (step > 5 ? 5 : 2)); assert(Math.abs(err(m[0].on, 110)) < (step > 5 ? 7 : 4)); assert.equal(m[0].from + m[0].to, 'ZRHPRN'); }
});
test('Signal im Endanflug verloren', () => { const m = run(1, -5, 150, x => x > 107).moves; assert.equal(m.length, 1); assert(m[0].onEst && Math.abs(err(m[0].on, 110)) < 6); });
test('Kein Empfang ab Reiseflug: keine erfundene Landezeit', () => { const m = run(1, -5, 150, x => x > 60).moves; assert.equal(m[0].on, null); });
test('App startet mitten im Flug: keine erfundene Startzeit', () => { const m = run(1, 50, 130).moves; assert.equal(m[0].off, null); assert(m[0].on); });
test('Turnaround ohne Bodenempfang ergibt zwei Flüge', () => { const st = run(1, -5, 60); for (let m = 200; m < 210; m++) detect(st, { 'HB-JOK': { ...at(50, 'CSW101'), t: T + m * M } }, T + m * M); assert.equal(st.moves.length, 2); });
test('Zuordnung: Callsign, Registration und Flüge ohne Plan', () => {
  const f = (id, o, x) => slim({ fa_flight_id: id, ident: 'CSW' + id, registration: 'HB-JOK', origin: { code_iata: 'ZRH' }, destination: { code_iata: 'PRN' }, scheduled_out: z(T + o * M), scheduled_off: z(T + (o + 10) * M), scheduled_in: z(T + (o + 120) * M), ...x });
  const fl = { a: f('100', -10), b: f('102', 600), c: f('104', 5, { cancelled: true }) };
  const rest = applyMoves(fl, [{ reg: 'HB-JOK', cs: 'CSW7AB', t: T, off: T, on: null, from: 'ZRH', to: 'PRN' }, { reg: 'HB-JOP', cs: 'CSW901', t: T, off: T, on: null, from: 'BSL' }]);
  assert.equal(fl.a.aoff, T); assert.equal(fl.b.aoff, null); assert.equal(rest.length, 1); assert.equal(present(fl.a).bo, T - 10 * M); assert(present(fl.a).boE); assert.equal(fromMove(rest[0]).iata, 'CS901');
});

// Bodenablauf: Transponder an bei -25, Pushback bei -15 (2 kt), Halt, Rollen, Start 0; Landung 110, Rollhalt 113-116, Standplatz 119, Transponder aus 121
function gate(min) {
  const mv = (p, d) => [p[0] + d / 60, p[1]], g = (p, gs) => ({ reg: 'HB-JOK', lat: p[0], lon: p[1], ground: true, alt: 0, gs, vs: 0, cs: 'CSW100', t: T + min * M });
  if (min < -25 || min > 121) return null;
  if (min < -15) return g(ZRH, 0);
  if (min < -12) return g(mv(ZRH, (min + 15) * 2 / 60), 2);
  if (min < -9) return g(mv(ZRH, .1), 0);
  if (min < 0) return g(mv(ZRH, .1 + (min + 9) * .1), 12);
  if (min <= 110) return at(min);
  if (min < 113) return g(mv(PRN, (113 - min) * .2 + .4), 12);
  if (min < 116) return g(mv(PRN, .4), 0);
  if (min < 119) return g(mv(PRN, (119 - min) * .4 / 3), 8);
  return g(PRN, 0);
}
test('Off-Block und On-Block aus Bodenbewegung', () => {
  for (const [n, step] of [['20 s', 1 / 3], ['2 min', 2], ['5 min', 5], ['10 min', 10]]) {
    const st = {}; for (let m = -40; m < 150; m += step) { const a = gate(m); detect(st, a ? { 'HB-JOK': a } : {}, T + m * M); }
    const m = st.moves[0]; assert.equal(st.moves.length, 1);
    console.log(n, 'Fehler Off-Block', m.bout && err(m.bout, -15).toFixed(1), 'On-Block', m.bin && err(m.bin, 119).toFixed(1));
    if (step > 2) assert(m.bout == null || Math.abs(err(m.bout, -15)) < 5);
    if (step <= 2) { assert(Math.abs(err(m.bout, -15)) <= 2.5); assert(Math.abs(err(m.bin, 119)) <= 2.5); }
  }
});
test('Pushback vor dem Start zählt sofort als Off-Block', () => {
  const st = {}; for (let m = -40; m < -5; m++) { const a = gate(m); detect(st, a ? { 'HB-JOK': a } : {}, T + m * M); }
  const f = slim({ fa_flight_id: 'x', ident: 'CSW100', registration: 'HB-JOK', scheduled_out: z(T - 40 * M), scheduled_in: z(T + 100 * M) });
  applyMoves({ x: f }, st.moves, st.bout); assert(Math.abs((present(f).bo - f.std) / M - 25) < 2);
});
test('FlightAware-Blockzeit geht vor', () => { const p = present({ std: 0, soff: 10, out: 5, about: 7, off: 20 }); assert.equal(p.bo, 5); assert.equal(p.boE, false); });

test('Öffnen 6-mal am Tag kostet wenig bei FlightAware', () => {
  const st = {}, t0 = Date.parse('2026-07-01T00:00:00+02:00'); let n = 0;
  for (let d = 0; d < 31; d++) for (const h of [6, 9, 12, 15, 18, 21]) for (const q of [0, 10]) { const t = t0 + (d * 24 + h) * H + q * M; const p = decide(st, t, 4.5);
    for (const k of p.calls) { const l = Array.from({ length: 24 }, (_, i) => t0 + d * 24 * H + (5 + i * .7) * H).filter(s => k === 'scheduled' ? s > t : k === 'enroute' ? s < t && s > t - 2.5 * H : s < t - 2.5 * H).map(s => ({ fa_flight_id: 'x' + s, ident: 'C', scheduled_out: z(s), scheduled_off: z(s + 6e5), scheduled_in: z(s + 2.6 * H), ...(k !== 'scheduled' && { actual_off: z(s + 6e5) }), ...(k === 'arrivals' && { actual_on: z(s + 2.5 * H) }) }));
      merge(st, k, l, t, p.full); charge(st, l.length > 15 ? 2 : 1); n++; } }
  console.log('Oeffnen empfang', n, st.cost.spent.toFixed(2)); assert(st.cost.spent < 4);
});

test('5-Minuten-Raster: Blockzeiten bei jeder Phasenlage', () => {
  const o = [], i = [], t = [], l = []; let none = 0;
  for (let ph = 0; ph < 5; ph += .25) { const st = {}; for (let m = -40 + ph; m < 150; m += 5) { const a = gate(m); detect(st, a ? { 'HB-JOK': a } : {}, T + m * M); }
    const m = st.moves[0]; assert.equal(st.moves.length, 1); t.push(err(m.off, 0)); l.push(err(m.on, 110)); m.bout ? o.push(err(m.bout, -15)) : none++; m.bin ? i.push(err(m.bin, 119)) : none++; }
  const r = x => x.length ? `${Math.min(...x).toFixed(1)}..${Math.max(...x).toFixed(1)} (n=${x.length})` : '-';
  console.log('Raster Fehler Off-Block', r(o), 'On-Block', r(i), 'Start', r(t), 'Landung', r(l), 'ohne', none);
  for (const x of [...o, ...i]) assert(Math.abs(x) <= 5);
});

test('Off-Block mit zufälligen Pushbacks', () => {
  let seed = 7; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
  const sim = (mode, n = 400) => { const e = []; let polls = 0, miss = 0;
    for (let k = 0; k < n; k++) {
      const kt = rnd(1.5, 4), dist = rnd(.05, .13), hold = rnd(1.5, 6), taxi = rnd(4, 12), xp = rnd(0, 8), delay = rnd(-5, 35), late = rnd(0, 10) < 1;
      const tp = dist / kt * 60, off0 = tp + hold + taxi, B = T + delay * M; // Off-Block = B
      const pos = t => { const m = (t - B) / M; if (m < (late ? .5 : -xp)) return null; const g = (d, gs) => ({ reg: 'HB-JOK', lat: ZRH[0] + d / 60, lon: ZRH[1], ground: true, alt: 0, gs, vs: 0, cs: 'CSW100', t });
        if (m < 0) return g(0, 0); if (m < tp) return g(m * kt / 60, kt); if (m < tp + hold) return g(dist, 0); if (m < off0) return g(dist + (m - tp - hold) * .2, 12);
        const a = at(Math.min(100, m - off0 + .01)); return { ...a, t }; };
      const st = { polled: 0, last: { 'HB-JOK': { reg: 'HB-JOK', lat: ZRH[0], lon: ZRH[1], ground: true, alt: 0, gs: 0, t: T - 9 * H } }, park: { 'HB-JOK': { lat: ZRH[0], lon: ZRH[1], since: T - 10 * H, seen: T - 9 * H, gs: 0, gap: 0 } }, moves: [], bout: {} };
      const fl = [{ reg: 'HB-JOK', std: T, etd: T }], ph = Math.floor(rnd(0, 10)) * M;
      for (let t = T - 60 * M + ph; t < B + (off0 + 8) * M; t += (mode === 5 ? 5 : 2) * M) { if (mode !== 5 && !due(st, fl, t)) continue; polls++; const a = pos(t); detect(st, a ? { 'HB-JOK': a } : {}, t); st.polled = t; }
      const m = st.moves[0]; m?.bout ? e.push(Math.abs(m.bout - B) / M) : miss++;
    }
    e.sort((a, b) => a - b); return { mode, median: +e[e.length >> 1].toFixed(1), p90: +e[Math.floor(e.length * .9)].toFixed(1), max: +e.at(-1).toFixed(1), miss, pollsProFlug: +(polls / n).toFixed(1) }; };
  const alt = sim(5), neu = sim('adaptiv'); console.log('Pushback Fehler', JSON.stringify(alt), JSON.stringify(neu));
  assert(neu.p90 <= alt.p90); assert(neu.p90 < 2);
});

import { parseRoster, activeDuty } from '../netlify/lib/roster.mjs';
import { readFileSync } from 'node:fs';
const ev = (sum, start, loc, desc) => `BEGIN:VEVENT\r\nSUMMARY:${sum}\r\n${start}\r\nDTEND;TZID=Europe/Zurich:20260712T235900\r\nLOCATION:${loc}\r\nDESCRIPTION:${desc}\\n\\n--- Created by the \r\n AIMS eCrew app ---\r\nEND:VEVENT\r\n`;
const ICS = 'BEGIN:VCALENDAR\r\n' + ev('901  ZRH-PRN', 'DTSTART;TZID=Europe/Zurich:20260710T090000', '(0800Z-1005Z) ZRH', 'AC type: 320 · Tail: HB-JOK') + ev('XX9777  PRN-STR', 'DTSTART:20260710T110000Z', '(1100Z-1300Z) PRN', 'Tail: HB-JOK')
  + ev('903  PRN-ZRH', 'DTSTART;TZID=Europe/Zurich:20260710T234500', '(2145Z-0005Z) PRN', 'x') + ev('SBY1 ZRH-ZRH', 'DTSTART:20260711T040000Z', '(0400Z-1300Z) ZRH', 'x') + ev('SIM  ZRH-ZRH', 'DTSTART:20260711T040000Z', '(0400Z-1300Z) ZRH', 'x') + 'BEGIN:VEVENT\r\nSUMMARY:123 ABC-DEF Paket\r\nDTSTART:20260711T040000Z\r\nEND:VEVENT\r\n';
await import("../public/roster.js");
test('Dienstplan: nur Flüge, STD statt Reporting', () => {
  const r = parseRoster(ICS, T); assert.deepEqual(r.map(x => x.no), ['901', 'XX9777', '903']);
  assert.equal(z(r[0].std), '2026-07-10T08:00:00.000Z'); assert.equal(z(r[0].sta), '2026-07-10T10:05:00.000Z'); assert.equal(r[0].reg, 'HB-JOK'); assert.equal(z(r[2].sta), '2026-07-11T00:05:00.000Z');
});
test('Dienstplan: Zuordnung', () => {
  const r = parseRoster(ICS, T), mk = (id, iata, a, b, std, x) => ({ id, iata, from: { code: a }, to: { code: b }, std, reg: 'HB-JOS', ...x });
  const m = globalThis.mergeRoster([mk('a', 'CS901', 'ZRH', 'PRN', T), mk('gestern', 'CS901', 'ZRH', 'PRN', T - 24 * H), mk('b', 'CS905', 'ZRH', 'PRN', T + 1e6), { id: 'c', noplan: true, iata: 'ENT77X', reg: 'HB-JOK', from: { code: 'PRN' }, to: null, std: T + 3.5 * H, off: T + 3.5 * H, on: null, bo: null, bi: null }], r);
  assert.deepEqual(m.filter(f => f.mine).map(f => f.iata), ['CS901', 'XX9777', 'CS903']); assert.equal(m.length, 5);
  const c = m.find(f => f.id === 'c'); assert.equal(Math.round((c.bo - c.std) / M), 20);
});
test('Dienstplan: Zugriff nur mit Code', async () => {
  const h = (await import('../netlify/functions/roster.mjs')).default, q = c => h(new Request('http://x/', { headers: c ? { 'x-roster-code': c } : {} })), f0 = globalThis.fetch;
  const { BlobsServer } = await import('@netlify/blobs/server'), { mkdtempSync } = await import('node:fs');
  const srv = new BlobsServer({ directory: mkdtempSync('/tmp/bl'), token: 'x', port: 0 }), { port } = await srv.start(), b = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: b, uncachedEdgeURL: b, token: 'x', siteID: 's', deployID: 'd' })).toString('base64');
  const { readDuty } = await import('../netlify/lib/roster.mjs');
  assert.equal((await q()).status, 503); process.env.ROSTER_ICS_URL = 'webcal://k/x'; process.env.ROSTER_CODE = 'geheim-1234';
  let u; const via = fn => { globalThis.fetch = (a, o) => String(a.url || a).startsWith(b) ? f0(a, o) : fn(a); };
  via(async a => { u = a; return new Response(ICS); });
  assert.equal((await q()).status, 401); assert.equal((await q('falsch')).status, 401); assert.equal((await q('geheim-1234')).status, 200); assert.equal(u, 'https://k/x');
  const post = v => h(new Request('http://x/', { method: 'POST', headers: { 'x-roster-code': 'geheim-1234', 'x-only': v } }));
  await post('1'); assert.equal((await readDuty()).only, true); await q('geheim-1234'); assert.equal((await readDuty()).only, true); await post('0'); assert.equal((await readDuty()).only, false);
  const guest = (m = 'GET', c = 'gast-5678') => h(new Request('http://x/', { method: m, headers: { 'x-roster-code': c, 'x-only': '1' } }));
  assert.equal((await guest()).status, 401); process.env.ROSTER_GUEST_CODE = 'kurz'; assert.equal((await guest('GET', 'kurz')).status, 401);
  process.env.ROSTER_GUEST_CODE = 'gast-5678'; process.env.ROSTER_NAME = 'Max'; const before = JSON.stringify(await readDuty());
  const gj = await (await guest('POST')).json(); assert.deepEqual([gj.guest, gj.name, Array.isArray(gj.flights)], [true, 'Max', true]); assert.equal(JSON.stringify(await readDuty()), before);
  assert.equal((await (await q('geheim-1234')).json()).guest, false);
  via(async () => new Response('<html>')); assert.equal((await q('geheim-1234')).status, 502); globalThis.fetch = f0; await srv.stop();
});

test('Nur meine Flüge: Zeitfenster', () => {
  const f = [{ no: '901', from: 'ZRH', to: 'PRN', std: T, sta: T + 2 * H, reg: 'HB-JOK' }], a = (h, mv) => activeDuty(f, mv, T + h * H).length;
  assert.deepEqual([a(-1), a(-.5), a(3), a(7)], [0, 1, 1, 0]);
  assert.equal(a(3, [{ reg: 'HB-JOK', on: T + 2 * H, to: 'PRN' }]), 0); assert.equal(a(1, [{ reg: 'HB-JOK', on: T - H, to: 'ZRH' }]), 1);
});

test('Garmin: Zusammenfassung', async () => {
  const { summary, cleanId } = await import('../netlify/lib/watch.mjs');
  const r = parseRoster(ICS, T), live = { 'HB-JOK': { reg: 'HB-JOK', lat: 45, lon: 15, alt: 35000, gs: 440, cs: 'CSW901', ground: false, t: T + H } };
  const s = summary({ flights: [{ id: 'm', noplan: true, icao: 'CSW901', iata: 'CS901', reg: 'HB-JOK', from: { code: 'ZRH' }, to: { code: 'PRN' }, std: T + 30 * M, off: T + 30 * M, on: null, bo: T + 20 * M, bi: null, boE: true }], roster: r, live, now: T + H, owner: true, name: 'Max' });
  assert.deepEqual([s.f.length, s.f[0].n, s.f[0].s, s.f[0].dd, s.f[0].c, s.f[0].de, s.l.length, s.l[0].f, s.l[0].m], [3, 'CS901', 'In der Luft', 20, 3, 1, 1, 'FL350', 1]);
  assert(s.f[0].p > 40 && s.f[0].p < 70); assert.equal(s.f[1].s, 'Geplant'); assert.equal(s.f[0].z, 'Pristina'); assert(JSON.stringify(s).length < 3000);
  assert.equal(cleanId('abcd-2345'), 'ABCD2345'); assert.equal(cleanId('ABCD0345'), null);
});
test('Garmin: verbinden, abrufen, sperren', async () => {
  const { BlobsServer } = await import('@netlify/blobs/server'), { mkdtempSync } = await import('node:fs'), f0 = globalThis.fetch;
  const srv = new BlobsServer({ directory: mkdtempSync('/tmp/bl'), token: 'x', port: 0 }), { port } = await srv.start(), b = `http://localhost:${port}`;
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({ edgeURL: b, uncachedEdgeURL: b, token: 'x', siteID: 's', deployID: 'd' })).toString('base64');
  Object.assign(process.env, { ROSTER_ICS_URL: 'https://k/x', ROSTER_CODE: 'geheim-1234', ROSTER_GUEST_CODE: 'gast-5678' }); let adsb = 0;
  globalThis.fetch = async (a, o) => { const u = String(a.url || a); if (u.startsWith(b)) return f0(a, o); if (u.includes('adsb.fi')) { adsb++; return Response.json({ ac: [] }); } return new Response(ICS); };
  const h = (await import('../netlify/functions/watch-api.mjs')).default, q = (method, hd) => h(new Request('http://x/', { method, headers: hd }));
  assert.equal((await q('GET', { 'x-watch': 'ABCD2345' })).status, 401); assert.equal((await q('POST', { 'x-watch': 'ABCD2345', 'x-roster-code': 'falsch' })).status, 401);
  assert.equal((await q('POST', { 'x-watch': 'kurz', 'x-roster-code': 'geheim-1234' })).status, 400);
  assert.equal((await q('POST', { 'x-watch': 'abcd 2345', 'x-roster-code': 'geheim-1234' })).status, 200); assert.equal((await q('POST', { 'x-watch': 'GAST2345', 'x-roster-code': 'gast-5678' })).status, 200);
  assert.equal((await q('GET', { 'x-watch': 'ABCD2345', 'x-background': '1' })).status, 200); assert.equal(adsb, 0);
  assert.equal((await (await q('GET', { 'x-watch': 'ABCD2345' })).json()).o, 1); assert.equal(adsb, 1);
  assert.equal((await (await q('GET', { 'x-watch': 'GAST2345' })).json()).o, 0);
  process.env.ROSTER_GUEST_CODE = 'neuer-gast'; assert.equal((await q('GET', { 'x-watch': 'GAST2345' })).status, 401); assert.equal((await q('GET', { 'x-watch': 'ABCD2345' })).status, 200);
  await q('DELETE', { 'x-roster-code': 'geheim-1234' }); assert.equal((await q('GET', { 'x-watch': 'ABCD2345' })).status, 401);
  globalThis.fetch = f0; await srv.stop();
});

import { parseBoard, choose, merge as mergeAdb } from '../netlify/lib/adb.mjs';
const u = t => ({ utc: z(t).slice(0, 16).replace('T', ' ') + 'Z' });
const leg = (number, icao, a, b, t, x = {}) => ({ number, callSign: x.cs, status: x.status || 'Expected', codeshareStatus: 'IsOperator', isCargo: false, aircraft: x.reg ? { reg: x.reg } : { model: 'A320' }, airline: { icao },
  departure: { ...(a && { airport: { iata: a } }), scheduledTime: u(t), ...x.d }, arrival: { ...(b && { airport: { iata: b } }), scheduledTime: u(t + 2 * H), ...x.a } });
test('AeroDataBox: nur Chair und Enter Air STR-PRN', () => {
  const zrh = parseBoard({ departures: [leg('CS 100', 'CSW', null, 'PMI', T, { reg: 'HB-JOO', status: 'Departed', d: { revisedTime: u(T + 20 * M), runwayTime: u(T + 33 * M) } }), leg('LX 1', 'SWR', null, 'JFK', T), leg('XX 7', 'XXX', null, 'BER', T, { reg: 'HB-JOK' })], arrivals: [leg('CS 101', 'CSW', 'PMI', null, T + 3 * H, { status: 'Canceled' })] }, 'ZRH');
  assert.deepEqual(zrh.map(f => f.iata), ['CS100', 'XX7', 'CS101']); assert.equal(zrh[2].cancelled, true); assert.equal(zrh[0].icao, 'CSW100');
  const p = present(zrh[0]); assert.deepEqual([(p.bo - p.std) / M, p.boE, p.from.code, p.to.code], [20, true, 'ZRH', 'PMI']);
  const str = parseBoard({ arrivals: [leg('E4 2620', 'ENT', 'PRN', null, T), leg('E4 9999', 'ENT', 'PRN', null, T, { reg: 'SP-ESA' }), leg('E4 55', 'ENT', 'HRG', null, T)], departures: [leg('E4 2621', 'ENT', null, 'PRN', T + 3 * H, { reg: 'HB-JOP' })] }, 'STR');
  assert.deepEqual(str.map(f => f.iata), ['E42621', 'E42620']); assert.deepEqual(parseBoard({}, 'BSL'), []);
  const m = globalThis.mergeRoster(str.map(f => present(f)), [{ no: 'E42620', from: 'PRN', to: 'STR', std: T, sta: T + 2 * H, reg: 'HB-JOP' }]); assert.equal(m.filter(f => f.mine).length, 1); assert.equal(m.length, 2);
  assert.equal(mergeAdb({ reg: 'HB-JOK', off: 5 }, { reg: null, off: null, etd: 7 }).reg, 'HB-JOK');
});
test('AeroDataBox: Tagesgrenze und Monatsverbrauch', () => {
  const st = {}; let month = 0, maxDay = 0, zrh = 0, fresh = 0; const t0 = Date.parse('2026-07-01T04:00:00+02:00');
  for (let d = 0; d < 31; d++) { for (let m = 0; m < 20 * 60; m += 2) { const now = t0 + d * 24 * H + m * M, open = m % 60 === 0;
      const c = choose(st, now, { airports: ['ZRH', 'STR', 'BSL'], perDay: 12, open }); assert(c.length <= 3);
      for (const x of c) { st.today += 2; month += 2; if (x.k) { const hit = x.ap === 'ZRH' || x.k === 'STR1' || (x.k === 'BSL0' && d % 7 === 5); st.base[x.k] = 1; st.seen[x.k] = { asked: now, hit: hit ? now : st.seen[x.k]?.hit || 0 }; if (x.ap === 'ZRH') zrh++; } else { st.fresh = now; fresh++; }
        st.flights = { a: { std: now, sta: now + 2 * H, from: { code: 'ZRH' }, to: { code: 'PRN' } } }; } } maxDay = Math.max(maxDay, st.today); }
  console.log('AeroDataBox Einheiten', { month, maxDay, zrhProTag: zrh / 31, auffrischungenProTag: +(fresh / 31).toFixed(1) }); assert(month <= 372); assert(maxDay <= 12); assert(zrh >= 61);
});

test('Enter-Air-Nummern über FlightAware', () => {
  const now = Date.parse('2026-07-10T05:00:00Z'), st = { at: { scheduled: now, full: now, enroute: now, arrivals: now } };
  const f = (id, reg, a, b, x) => ({ fa_flight_id: id, ident: 'ENT2620', registration: reg, origin: { code_iata: a }, destination: { code_iata: b }, scheduled_out: z(now + 8 * H), scheduled_in: z(now + 10 * H), ...x });
  merge(st, 'ENT2620', [f('1', 'HB-JOP', 'PRN', 'STR'), f('2', 'SP-ESA', 'PRN', 'STR'), f('3', null, 'WAW', 'STR')], now); assert.equal(st.diag.ENT2620.length, 3);
  assert.deepEqual(Object.values(st.flights).map(q => q.foreign), [false, true]); delete st.flights['2'];
  const rest = applyMoves(st.flights, [{ reg: 'HB-JOP', cs: 'ENT2620', t: now + 8.3 * H, off: null, on: now + 9.8 * H, from: 'PRN', to: 'STR' }]); assert.equal(rest.length, 0);
  const live = { a: { reg: 'HB-JOP', cs: 'ENT2620' } }; assert.equal(fromMove({ reg: 'HB-JOP', cs: 'ENT2621', t: now }).iata, 'E42621');
});
test('Verschlüsselte Callsigns wie CSW6KP werden über Registration und Strecke zugeordnet', () => {
  const now = Date.parse('2026-12-28T05:01:00Z'), fl = { x: slim({ fa_flight_id: 'x', ident: 'CSW600', ident_icao: 'CSW600', registration: 'HB-JOO', origin: { code_iata: 'ZRH' }, destination: { code_iata: 'PRN' }, scheduled_out: z(now - 16 * M), scheduled_off: z(now - 6 * M) }) };
  assert.equal(applyMoves(fl, [{ reg: 'HB-JOO', cs: 'CSW6KP', t: now + 5 * M, off: now, on: null, from: 'ZRH', to: 'PRN' }]).length, 0); assert.equal(fl.x.aoff, now);
});

test('Echte FlightAware-Fälle: keine Landung zur Startzeit, plausible Rollzeiten', () => {
  const g = o => present(slim({ ident: 'CSW602', origin: { code_iata: 'ZRH' }, destination: { code_iata: 'PRN' }, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, z(v * 1000)])) }));
  // CS602 ohne Empfang in Pristina: Landung = Startzeit
  let p = g({ scheduled_out: 1798389600, scheduled_off: 1798390200, scheduled_on: 1798395720, scheduled_in: 1798396800, actual_out: 1798390080, actual_off: 1798390720, actual_on: 1798390720, estimated_on: 1798396758, estimated_in: 1798397358 });
  assert.equal(Math.round((p.bi - p.sta) / M), 9); assert(p.biE); assert(p.on > p.off + H);
  // CS630: geplante Rollzeit 48 min ist unplausibel
  p = g({ scheduled_out: 1798388400, scheduled_off: 1798389000, scheduled_on: 1798392720, scheduled_in: 1798395600, actual_out: 1798390680, actual_off: 1798391640, actual_on: 1798397705 });
  assert.equal((p.bi - p.on) / M, 6);
  // CS445 aus Hurghada: Startzeit nur angenommen, also kein «pünktlich»
  p = g({ scheduled_out: 1798452900, scheduled_off: 1798453500, scheduled_on: 1798469400, scheduled_in: 1798470000, actual_off: 1798453500, actual_on: 1798471467 });
  assert.equal(p.bo, null); assert.equal(Math.round((p.bi - p.sta) / M), 34);
});
test('Landung ohne Empfang gilt erst nach der Prognose, auch bei alten Einträgen', () => {
  const old = { id: 'x', std: T, sta: T + 2 * H, soff: T + 10 * M, son: T + 110 * M, out: T, off: T + 10 * M, on: T + 10 * M, eon: T + 110 * M, eta: T + 2 * H };
  let p = present(old, T + H); assert.equal(p.on, null); assert(!p.bi);
  p = present(old, T + 3 * H); assert.equal(p.on, T + 110 * M); assert.equal(p.bi, T + 2 * H); assert(p.biE);
});
test('Enter Air: Strecke stimmt auch bei falschem Standort', () => { const m = fromMove({ reg: 'HB-JOP', cs: 'ENT2620', t: T, off: null, on: T + H, from: 'STR', to: 'STR' }); assert.deepEqual([m.from.code, m.to.code], ['PRN', 'STR']); });

test('Zubringer für die Uhr', async () => {
  const { summary } = await import('../netlify/lib/watch.mjs'), r = [{ no: '901', from: 'ZRH', to: 'PRN', std: T + 3 * H, sta: T + 5 * H, reg: 'HB-JOK' }];
  const inb = o => ({ id: 'i', iata: 'CS603', icao: 'CSW603', reg: 'HB-JOK', from: { code: 'PRN' }, to: { code: 'ZRH' }, std: T, sta: T + 2 * H, eta: T + 2 * H, off: T + 10 * M, bo: T, ...o });
  const own = { id: 'o', iata: 'CS901', icao: 'CSW901', reg: 'HB-JOK', from: { code: 'ZRH' }, to: { code: 'PRN' }, std: T + 3 * H, etd: T + 3 * H, sta: T + 5 * H, eta: T + 5 * H };
  const g = (o, w = {}) => summary({ flights: [inb(o), { ...own, ...w }], roster: r, live: {}, now: T + H, owner: true }).f[0];
  let x = g({}); assert.equal(x.g.s, 'Unterwegs'); assert.equal(x.g.h, '60 min am Boden'); assert.equal(x.g.c, 1); assert.equal(x.ob, 0);
  x = g({ eta: T + 2.75 * H }).g; assert.equal(x.c, 3); assert.match(x.h, /^Abflug wohl ab/);
  assert.equal(g({ on: T + 50 * M, bi: T + 55 * M }).g.s, 'Ist da'); assert.equal(g({ to: { code: 'STR' } }).g.s, 'Fliegt zuerst dorthin');
  x = g({}, { bo: T + H }); assert.equal(x.ob, 1); assert.equal(x.g, undefined);
});

test('Enter Air aus dem Saisonflugplan', async () => {
  const { fixedFlights, withFixed } = await import('../netlify/lib/plan.mjs'), day = Date.parse('2026-12-29T07:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 16);
  const [a, b] = fixedFlights(day).filter(f => f.id.endsWith('2026-12-29')); assert.deepEqual([a, b].map(f => [f.iata, iso(f.std), iso(f.sta)]), [['E42620', '2026-12-29T13:35', '2026-12-29T15:35'], ['E42621', '2026-12-29T16:15', '2026-12-29T18:15']]);
  assert.equal(iso(fixedFlights(Date.parse('2027-07-01T08:00Z')).find(f => f.id === 'fix-ENT2620-2027-07-01').std), '2027-07-01T13:05'); assert.equal(fixedFlights(Date.parse('2028-01-10T08:00Z')).length, 0);
  // Echte FlightAware-Antwort vom 28.12.: Koordinate statt Pristina, nur Startzeit
  const st = {}, night = Date.parse('2026-12-28T22:00:00Z');
  merge(st, 'ENT2620', [{ fa_flight_id: 'e', ident: 'ENT2620', registration: 'HB-JOP', origin: { code: 'L 42.53137 20.91092' }, destination: { code_iata: 'STR' }, scheduled_off: '2026-12-28T13:35:19Z', actual_off: '2026-12-28T13:35:19Z', actual_on: '2026-12-28T15:28:20Z' }], night);
  const fl = withFixed({ ...st.flights }, night), moves = [{ reg: 'HB-JOP', cs: 'ENT2620', t: Date.parse('2026-12-28T13:45Z'), off: null, on: Date.parse('2026-12-28T15:28Z'), from: 'STR', to: 'STR' }, { reg: 'HB-JOP', cs: 'ENT2621', t: Date.parse('2026-12-28T16:48Z'), off: Date.parse('2026-12-28T16:47Z'), on: null, closed: true, from: 'STR', to: 'STR' }];
  assert.equal(applyMoves(fl, moves).length, 0); assert(!fl.e);
  const o = present(fl['fix-ENT2620-2026-12-28'], night), r = present(fl['fix-ENT2621-2026-12-28'], night);
  assert.equal(o.reg, 'HB-JOP'); assert.equal(iso(o.off), '2026-12-28T13:35'); assert.equal(iso(o.on), '2026-12-28T15:28'); assert(o.bo && o.boE && o.bi);
  assert.equal(r.reg, 'HB-JOP'); assert.equal(iso(r.on), '2026-12-28T18:15'); assert(r.biE);
  // Fremdes Flugzeug: an dem Tag nicht zeigen. Während des Fluges geschätzte Ankunft, noch nicht gelandet
  merge(st, 'ENT2620', [{ fa_flight_id: 'e', ident: 'ENT2620', registration: 'SP-ESA', origin: { code_iata: 'PRN' }, destination: { code_iata: 'STR' }, scheduled_off: '2026-12-28T13:35:19Z' }], night);
  assert(!withFixed({ ...st.flights }, night)['fix-ENT2620-2026-12-28']);
  const p = present({ ...b, aoff: b.std + 30 * M }, b.std + H); assert.equal(p.on, null); assert.equal(p.eta, b.std + (30 + 88 + 6) * M);
  // FlightAware nur nach der Ankunft fragen
  const d = { at: { scheduled: day, full: day, enroute: day, arrivals: day, ENT2620: day, ENT2621: day }, flights: {} }; assert.deepEqual(decide(d, day + H, 4.5).calls, []);
  assert(decide(d, a.sta + 20 * M, 4.5).calls.includes('ENT2620')); d.at.ENT2620 = a.sta + 20 * M; assert(!decide(d, a.sta + H, 4.5).calls.includes('ENT2620'));
});
