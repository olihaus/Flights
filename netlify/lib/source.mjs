// Führt die Flugplanquellen zusammen: FlightAware (falls der Key funktioniert), sonst AeroDataBox.
// Enter-Air-Nummern (Stuttgart–Pristina) fragt FlightAware einzeln ab, siehe EXTRA in fleet.mjs.
import { refresh } from './refresh.mjs';
import { refreshAdb } from './adb.mjs';
import { dayKey } from './plan.mjs';

export const hasPlan = () => !!(process.env.AEROAPI_KEY || process.env.AERODATABOX_KEY);
export async function loadPlan(now, moves, bout, { background = false, open = !background } = {}) {
  let fa = null, adb = null, error = null;
  if (process.env.AEROAPI_KEY) try { fa = await refresh(now, moves, bout, background); } catch (e) { error = 'Speicher nicht erreichbar'; console.error(e); }
  const faOk = !!fa?.state.at?.full && now - fa.state.at.full < 40 * 36e5;
  // Kennt FlightAware die Enter-Air-Flüge nicht, liefert AeroDataBox (falls eingerichtet) nur Stuttgart
  const enter = faOk && Object.values(fa.state.flights || {}).some(f => f.iata?.startsWith('E4') && now - f.std < 30 * 36e5);
  if (process.env.AERODATABOX_KEY && !enter) try { adb = await refreshAdb(now, { airports: faOk ? ['STR'] : ['ZRH', 'STR', 'BSL'], open }); } catch (e) { error = 'Speicher nicht erreichbar'; console.error(e); }
  const flights = {}, key = f => `${f.iata}|${f.from?.code}|${dayKey(f.std)}`, known = new Set();
  if (faOk) for (const [k, f] of Object.entries(fa.state.flights || {})) { flights[k] = f; known.add(key(f)); }
  for (const [k, f] of Object.entries(adb?.flights || {})) if (!known.has(key(f))) flights[k] = f;
  if (faOk) error = fa.error || fa.state.lastError || null;
  else if (adb) error = adb.error || error;
  else if (fa) error = fa.error || fa.state.lastError || null;
  return {
    flights, error, updated: Math.max(0, adb?.at || 0, ...(faOk ? Object.values(fa.state.at) : [])),
    limited: faOk && ['budget', 'tagesbudget'].includes(fa.plan.reason),
    cost: fa ? { spent: +fa.state.cost.spent.toFixed(3), cap: fa.cap } : null, units: adb ? adb.today : null, diag: fa?.state.diag || null,
  };
}
