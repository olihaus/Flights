// Hintergrundprüfung: startet alle 2 Minuten, fragt aber nur dann ADS-B ab, wenn
//  a) bald ein Abflug fällig ist oder eine Maschine mit Transponder am Boden steht (für genaues Off-Block), oder
//  b) 5 Minuten seit der letzten Prüfung vorbei sind.
// Mit der Voreinstellung «nur meine Flüge» läuft das nur rund um die eigenen Flüge, ohne FlightAware.
import { due, poll, readState } from '../lib/track.mjs';
import { activeDuty, currentDuty } from '../lib/roster.mjs';
import { planStore, refresh } from '../lib/refresh.mjs';

let sleepUntil = 0; // spart Laufzeit, solange die Funktion warm bleibt
export default async () => {
  const now = Date.now(); if (now < sleepUntil) return;
  let s = {}, flights = {};
  try {
    s = await readState();
    const duty = await currentDuty(now).catch(e => (console.error('Dienstplan', e), { only: false }));
    if (duty.only) {
      const act = activeDuty(duty.flights, s.moves, now); if (!act.length) {
        const next = Math.min(...duty.flights.filter(f => f.std > now).map(f => f.std - 46 * 6e4), Infinity);
        sleepUntil = Math.min(now + 20 * 6e4, next); return;
      }
      flights = act;
    } else if (process.env.AEROAPI_KEY) {
      const st = await planStore().get('state', { type: 'json' });
      flights = st?.flights || {};
      if (now - (st?.at?.full || 0) > 20 * 36e5) flights = (await refresh(now, s.moves || [], s.bout || {}, true)).state.flights || {};
    }
  } catch (e) { console.error('Flugplan', e); }
  if (!due(s, Object.values(flights), now)) return;
  const r = await poll(now); if (!r.ok) console.error('ADS-B', r.errors.join(', '));
};
export const config = { schedule: '*/2 3-23 * * *' };
