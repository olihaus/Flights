// Flugplan und Ist-Zeiten für die Anzeige.
import { applyMoves, fromMove, present } from '../lib/plan.mjs';
import { readMoves } from '../lib/track.mjs';
import { refresh } from '../lib/refresh.mjs';

export default async () => {
  const now = Date.now();
  const reply = (body, s) => Response.json({ now, ...body }, {
    headers: { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${s}` },
  });
  const { moves, bout } = await readMoves();
  if (!process.env.AEROAPI_KEY) return reply({ configured: false, flights: moves.map(fromMove).sort((a, b) => a.std - b.std) }, 60);
  let r;
  try { r = await refresh(now, moves, bout); }
  catch (e) { console.error(e); return reply({ configured: true, flights: [], error: 'Speicher nicht erreichbar' }, 60); }
  const { state, plan, error, cap } = r, rest = applyMoves(state.flights, moves, bout);
  return reply({
    configured: true, error: error || state.lastError || null, limited: plan.reason === 'budget' || plan.reason === 'tagesbudget',
    updated: Math.max(0, ...Object.values(state.at || {})), cost: { spent: +state.cost.spent.toFixed(3), cap },
    flights: [...Object.values(state.flights || {}).map(present), ...rest.map(fromMove)].sort((a, b) => a.std - b.std),
  }, 90);
};
export const config = { path: '/api/flights' };
