// FlightAware-Abruf mit Kostengrenze, gemeinsam genutzt von Anzeige und Hintergrundprüfung.
import { getStore } from '@netlify/blobs';
import { EXTRA, OPERATOR } from './fleet.mjs';
import { applyMoves, charge, dayKey, decide, merge, roll } from './plan.mjs';

const BASE = 'https://aeroapi.flightaware.com/aeroapi';
const iso = t => new Date(t).toISOString().slice(0, 19) + 'Z';

async function fetchKind(kind, state, now, key, full) {
  const extra = EXTRA.some(x => x.icao === kind), q = new URLSearchParams({ max_pages: extra ? '1' : '2' });
  if (kind === 'scheduled') q.set('end', iso(now + (full ? 26 : 5) * 36e5));
  if (kind === 'arrivals') q.set('start', iso(Math.max(now - 26 * 36e5, (state.at?.arrivals || 0) - 2 * 36e5)));
  if (extra) { q.set('ident_type', 'designator'); q.set('start', iso(now - 24 * 36e5)); q.set('end', iso(now + 30 * 36e5)); }
  const r = await fetch(extra ? `${BASE}/flights/${kind}?${q}` : `${BASE}/operators/${OPERATOR}/flights/${kind}?${q}`, {
    headers: { 'x-apikey': key }, signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`AeroAPI ${kind}: HTTP ${r.status}`);
  const j = await r.json();
  return { list: j[kind] ?? j.flights ?? [], pages: j.num_pages ?? 1 };
}

export const planStore = () => getStore({ name: 'chair-flights', consistency: 'strong' });

// background: nur einmal pro Tag den Flugplan holen, damit die Abflugfenster bekannt sind
export async function refresh(now, moves, bout, background = false) {
  const key = process.env.AEROAPI_KEY, cap = Number(process.env.AEROAPI_MONTHLY_USD || 4.5), store = planStore();
  // Ohne lesbaren Kostenstand wird nie abgefragt, damit die Grenze hält.
  const r = await store.getWithMetadata('state', { type: 'json' });
  const state = r?.data || {}, etag = r?.etag;
  roll(state, now);
  applyMoves(state.flights, moves, bout);
  let error = null;
  let plan = now < (state.retryAt || 0) || now < (state.busyUntil || 0) ? { calls: [], reason: state.lastError || null } : decide(state, now, cap);
  if (background) plan = { ...plan, calls: plan.full && !(state.at?.full && dayKey(state.at.full) === dayKey(now)) ? plan.calls.filter(k => k === 'scheduled' || EXTRA.some(x => x.icao === k)) : [] };
  if (plan.calls.length) {
    // Sperre setzen, damit zwei gleichzeitige Aufrufe nicht doppelt kosten.
    state.busyUntil = now + 30e3;
    const w = await store.setJSON('state', state, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
    if (w?.modified !== false) {
      const res = await Promise.allSettled(plan.calls.map(k => fetchKind(k, state, now, key, plan.full)));
      res.forEach((x, i) => {
        if (x.status === 'fulfilled') { charge(state, x.value.pages); merge(state, plan.calls[i], x.value.list, now, plan.full); }
        else { error = x.reason.message; charge(state, 1); }
      });
      state.busyUntil = 0;
      state.lastError = error;
      state.retryAt = error ? now + 15 * 60e3 : 0;
      await store.setJSON('state', state);
    }
  }
  return { state, plan, error, cap };
}
