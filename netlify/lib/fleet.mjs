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
