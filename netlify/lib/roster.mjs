// Liest Flüge aus den Kalendereinträgen der AIMS-eCrew-App (ICS). Standby, SIM, Kurse usw. werden übergangen.
import { getStore } from '@netlify/blobs';
const H = 36e5;
const unesc = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

// ICS-Datum in Unix-ms. Ohne «Z» gilt Zürcher Zeit.
function when(v) {
  const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)$/.exec(v); if (!m) return null;
  const u = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]); if (m[7]) return u;
  const off = t => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / 6e4) * 6e4; };
  return u - off(u - off(u));
}
// Erster Zeitpunkt ab t, an dem es HHMM UTC ist
const nextUtc = (t, hhmm) => { const d = new Date(t); let x = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +hhmm.slice(0, 2), +hhmm.slice(2)); if (x < t) x += 24 * H; return x; };

export function parseRoster(ics, now = Date.now()) {
  const out = new Map();
  for (const block of ics.replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)) {
    const g = k => { const m = new RegExp(`^${k}(?:;[^:\\r\\n]*)?:(.*)$`, 'm').exec(block); return m ? unesc(m[1].trim()) : ''; };
    if (g('STATUS') === 'CANCELLED') continue;
    const text = g('DESCRIPTION'), t = /^([A-Z0-9]*\d{2,5}[A-Z]?)\s+([A-Z]{3})-([A-Z]{3})\b/.exec(g('SUMMARY').trim());
    if (!t || t[2] === t[3] || !/AIMS/i.test(text)) continue;
    const start = when(g('DTSTART')), end = when(g('DTEND')), z = /\((\d{4})Z\s*-\s*(\d{4})Z\)/.exec(g('LOCATION'));
    if (!start || start < now - 3 * 24 * H || start > now + 45 * 24 * H) continue;
    const std = z ? nextUtc(start, z[1]) : start, sta = z ? nextUtc(std, z[2]) : end;
    const f = { no: t[1], from: t[2], to: t[3], std, sta, reg: /Tail:\s*(HB-?[A-Z]{3})/i.exec(text)?.[1].toUpperCase().replace(/^HB-?/, 'HB-') || null };
    out.set(`${f.no}|${f.std}`, f);
  }
  return [...out.values()].sort((a, b) => a.std - b.std);
}

export async function fetchRoster() {
  const r = await fetch(process.env.ROSTER_ICS_URL.trim().replace(/^webcal:/i, 'https:'), { signal: AbortSignal.timeout(8000) });
  const t = r.ok ? await r.text() : '';
  if (!t.includes('BEGIN:VCALENDAR')) throw new Error(`Kalender HTTP ${r.status}`);
  return parseRoster(t);
}

// Voreinstellung «nur meine Flüge» für die Hintergrundprüfung
const store = () => getStore({ name: 'chair-duty', consistency: 'strong' });
export const readDuty = async () => (await store().get('settings', { type: 'json' })) || { only: false, flights: [], t: 0 };
export const writeDuty = v => store().setJSON('settings', v);
export async function currentDuty(now) {
  const d = await readDuty();
  if (!d.only || !process.env.ROSTER_ICS_URL || now - d.t < 6 * H) return d;
  try { d.flights = await fetchRoster(); d.t = now; } catch (e) { console.error(e.message); d.t = now - 5 * H; }
  await writeDuty(d); return d;
}
// Eigene Flüge, die jetzt verfolgt werden sollen: 45 min vor STD bis 30 min nach der Landung, höchstens 4 h nach STA
export const activeDuty = (flights, moves, now) => flights.filter(f => now > f.std - .75 * H && now < f.sta + 4 * H
  && !(moves || []).some(m => m.reg === f.reg && m.on && m.on > f.std + .3 * H && (!m.to || m.to === f.to) && now - m.on > .5 * H));
