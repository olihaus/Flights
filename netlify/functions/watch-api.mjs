// Garmin-Uhr. GET: Daten für eine verbundene Uhr. POST/DELETE: Uhr mit Dienstplan-Code verbinden oder trennen.
import { timingSafeEqual } from 'node:crypto';
import { applyMoves, fromMove, present } from '../lib/plan.mjs';
import { hasPlan, loadPlan } from '../lib/source.mjs';
import { fetchRoster, readDuty, writeDuty } from '../lib/roster.mjs';
import { poll, readState } from '../lib/track.mjs';
import { cleanId, hash, readWatches, roleOf, summary, writeWatches } from '../lib/watch.mjs';

const H = 36e5, MAX = 8;
const same = (a, b) => b.length >= 8 && timingSafeEqual(Buffer.from(hash(a)), Buffer.from(hash(b)));

export default async req => {
  const reply = (b, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const id = cleanId(req.headers.get('x-watch'));

  if (req.method !== 'GET') {
    const given = req.headers.get('x-roster-code') || '', code = [process.env.ROSTER_CODE || '', process.env.ROSTER_GUEST_CODE || ''].find(c => same(given, c));
    if (!code) return reply({ error: 'code' }, 401);
    const list = (await readWatches()).filter(w => w.id !== (id && hash(id))), mine = hash(code);
    if (req.method === 'DELETE') { await writeWatches(list.filter(w => w.code !== mine)); return reply({ ok: true }); }
    if (!id) return reply({ error: 'id' }, 400);
    if (list.length >= MAX) return reply({ error: 'voll' }, 409);
    await writeWatches([...list, { id: hash(id), code: mine, t: Date.now() }]);
    return reply({ ok: true });
  }

  const role = id && roleOf(await readWatches(), id);
  if (!role) return reply({ error: 'pair' }, 401);
  const now = Date.now(), quiet = req.headers.get('x-background') === '1';
  const duty = await readDuty();
  if (process.env.ROSTER_ICS_URL && now - duty.t > (quiet ? 6 : 1) * H) {
    try { duty.flights = await fetchRoster(); duty.t = now; await writeDuty({ ...await readDuty(), flights: duty.flights, t: now }); } catch (e) { console.error(e.message); }
  }
  let state = await readState();
  const near = duty.flights.some(f => now > f.std - H && now < f.sta + 4 * H);
  // Positionen nur neu holen, wenn die App offen ist oder ein eigener Flug läuft
  if ((!quiet || near) && now - (state.polled || 0) > 100e3) { await poll(now); state = await readState(); }
  const moves = state.moves || [], bout = state.bout || {};
  let flights;
  if (hasPlan()) {
    const open = !quiet && duty.flights.some(f => Math.abs(now - f.std) < 12 * H), p = (await loadPlan(now, moves, bout, { background: true, open })).flights;
    const rest = applyMoves(p, moves, bout);
    flights = [...Object.values(p).map(f => present(f)), ...rest.map(fromMove)];
  } else flights = moves.map(fromMove);
  return reply(summary({ flights, roster: duty.flights, live: state.last, now, owner: role === 'owner', name: (process.env.ROSTER_NAME || '').trim().slice(0, 20) }));
};
export const config = { path: '/api/watch' };
