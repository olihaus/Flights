// Flugplan und Ist-Zeiten für die Anzeige.
import { applyMoves, fromMove, present } from '../lib/plan.mjs';
import { readMoves } from '../lib/track.mjs';
import { hasPlan, loadPlan } from '../lib/source.mjs';

export default async () => {
  const now = Date.now();
  const reply = (body, s) => Response.json({ now, ...body }, {
    headers: { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${s}` },
  });
  const { moves, bout } = await readMoves();
  if (!hasPlan()) return reply({ configured: false, flights: moves.map(fromMove).sort((a, b) => a.std - b.std) }, 60);
  const { flights, ...info } = await loadPlan(now, moves, bout), rest = applyMoves(flights, moves, bout);
  return reply({ configured: true, ...info, flights: [...Object.values(flights).map(f => present(f)), ...rest.map(fromMove)].sort((a, b) => a.std - b.std) }, 90);
};
export const config = { path: '/api/flights' };
