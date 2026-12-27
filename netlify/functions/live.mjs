// Live-Positionen der Flotte für die Anzeige.
import { poll } from '../lib/track.mjs';
export default async () => {
  const r = await poll();
  return Response.json(r, { headers: { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${r.ok ? 40 : 60}` } });
};
export const config = { path: '/api/live' };
