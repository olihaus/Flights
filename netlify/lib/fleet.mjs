// Flotte hier pflegen: Registration, Mode-S-Hex, Typ. (public/config.js gleich halten)
export const FLEET = [
  { reg: 'HB-JOJ', hex: '4b1939', type: 'A319' },
  { reg: 'HB-JOK', hex: '4b193a', type: 'A320' },
  { reg: 'HB-JOO', hex: '4b193e', type: 'A320' },
  { reg: 'HB-JOP', hex: '4b193f', type: 'A320' },
  { reg: 'HB-JOS', hex: '4b1942', type: 'A320' },
];
export const OPERATOR = 'CSW';
// Flüge, die Chair unter fremder Nummer fliegt (Callsign, Nummer, Strecke)
export const EXTRA = [
  { icao: 'ENT2620', iata: 'E42620', from: 'PRN', to: 'STR' },
  { icao: 'ENT2621', iata: 'E42621', from: 'STR', to: 'PRN' },
];
// Veröffentlichter Saisonflugplan dieser Flüge (täglich, Lokalzeit; Quelle airprishtina.com, Winter-Abflüge in Stuttgart nach Wochentag, So zuerst).
// FlightAware kennt sie im Voraus nicht. air: übliche Flugzeit in Minuten. Bei neuer Saison hier ergänzen.
export const SEASON = [
  { icao: 'ENT2620', start: '2026-10-25', end: '2027-03-27', dep: '14:35', arr: '16:35', air: 107 },
  { icao: 'ENT2621', start: '2026-10-25', end: '2027-03-27', dep: ['17:10', '17:15', '17:15', '17:15', '17:20', '17:10', '17:15'], arr: '19:15', air: 88 },
  { icao: 'ENT2620', start: '2027-03-28', end: '2027-10-30', dep: '15:05', arr: '17:10', air: 107 },
  { icao: 'ENT2621', start: '2027-03-28', end: '2027-10-30', dep: '17:55', arr: '20:00', air: 88 },
];
