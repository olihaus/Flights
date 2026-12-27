// Eigene Flüge aus dem Dienstplan. Nur mit persönlichem Code abrufbar.
import { createHash, timingSafeEqual } from 'node:crypto';
import { fetchRoster, readDuty, writeDuty } from '../lib/roster.mjs';
const h = s => createHash('sha256').update(s).digest();
export default async req => {
  const reply = (b, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const url = process.env.ROSTER_ICS_URL, code = process.env.ROSTER_CODE || '';
  if (!url || code.length < 8) return reply({ error: 'setup' }, 503);
  if (!timingSafeEqual(h(req.headers.get('x-roster-code') || ''), h(code))) return reply({ error: 'code' }, 401);
  const only = req.method === 'POST' ? req.headers.get('x-only') === '1' : null;
  try {
    let flights = null, failed = null;
    try { flights = await fetchRoster(); } catch (e) { failed = e; }
    const d = await readDuty();
    if (only !== null || (d.only && flights)) await writeDuty({ only: only ?? d.only, flights: flights || d.flights, t: flights ? Date.now() : d.t });
    if (failed) throw failed;
    return reply({ now: Date.now(), flights });
  } catch (e) { console.error(e.message); return reply({ error: 'calendar' }, 502); }
};
export const config = { path: '/api/roster' };
