// Flüge aus dem Dienstplan. ROSTER_CODE: Inhaber. ROSTER_GUEST_CODE (optional): Gäste, nur lesen.
import { createHash, timingSafeEqual } from 'node:crypto';
import { fetchRoster, readDuty, writeDuty } from '../lib/roster.mjs';
const h = s => createHash('sha256').update(s).digest();
export default async req => {
  const reply = (b, status = 200) => Response.json(b, { status, headers: { 'Cache-Control': 'private, no-store' } });
  const url = process.env.ROSTER_ICS_URL, code = process.env.ROSTER_CODE || '';
  if (!url || code.length < 8) return reply({ error: 'setup' }, 503);
  const given = h(req.headers.get('x-roster-code') || ''), guestCode = process.env.ROSTER_GUEST_CODE || '';
  const owner = timingSafeEqual(given, h(code)), guest = !owner && guestCode.length >= 8 && timingSafeEqual(given, h(guestCode));
  if (!owner && !guest) return reply({ error: 'code' }, 401);
  const who = { guest, name: (process.env.ROSTER_NAME || '').trim().slice(0, 30) };
  if (guest) { // ändert nie Einstellungen, auch nicht per POST
    try { return reply({ now: Date.now(), flights: await fetchRoster(), ...who }); }
    catch (e) { console.error(e.message); return reply({ error: 'calendar' }, 502); }
  }
  const only = req.method === 'POST' ? req.headers.get('x-only') === '1' : null;
  try {
    let flights = null, failed = null;
    try { flights = await fetchRoster(); } catch (e) { failed = e; }
    const d = await readDuty();
    if (only !== null || (d.only && flights)) await writeDuty({ only: only ?? d.only, flights: flights || d.flights, t: flights ? Date.now() : d.t });
    if (failed) throw failed;
    return reply({ now: Date.now(), flights, ...who });
  } catch (e) { console.error(e.message); return reply({ error: 'calendar' }, 502); }
};
export const config = { path: '/api/roster' };
