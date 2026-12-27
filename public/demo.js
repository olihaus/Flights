// Erfundene Daten für die Vorschau: ?demo=1
window.makeDemo = () => {
  const M = 6e4, n = Date.now(), base = Math.floor(n / (5 * M)) * 5 * M, A = window.AIRPORTS;
  const plan = [ // Reg, Nr, von, nach, STD-Offset min, Block min, Verspätung min
    ['JOK', 100, 'ZRH', 'PRN', -390, 130, 4], ['JOK', 101, 'PRN', 'ZRH', -215, 135, 9], ['JOK', 304, 'ZRH', 'SKP', -35, 140, 6], ['JOK', 305, 'SKP', 'ZRH', 155, 145, 0],
    ['JOP', 444, 'ZRH', 'HRG', -165, 270, 12], ['JOP', 445, 'HRG', 'ZRH', 170, 290, 12],
    ['JOS', 630, 'ZRH', 'PMI', -330, 115, 0], ['JOS', 631, 'PMI', 'ZRH', -110, 120, 27], ['JOS', 106, 'ZRH', 'PRN', 70, 130, 0],
    ['JOO', 700, 'BSL', 'PRN', -270, 130, 2], ['JOO', 701, 'PRN', 'BSL', -80, 140, 3], ['JOO', 704, 'BSL', 'SKP', 110, 140, 25],
    ['JOJ', 176, 'ZRH', 'OPO', -20, 160, 31], ['JOJ', 177, 'OPO', 'ZRH', 200, 155, 20], ['JOJ', 820, 'ZRH', 'OHD', 390, 130, 0],
  ];
  const live = {}, last = { 'HB-JOJ': { reg: 'HB-JOJ', lat: A.ZRH[0], lon: A.ZRH[1], ground: true, t: n - 9 * 36e5 } }, flights = plan.map(([r, no, f, t, o, b, d]) => {
    const std = base + o * M, off = std + (d + 12) * M, on = std + (b + d - 6) * M, inn = std + (b + d) * M, reg = 'HB-' + r;
    const x = { id: 'd' + no, icao: 'CSW' + no, iata: 'CS' + no, reg, from: { code: f }, to: { code: t }, std, etd: std + d * M, out: std + d * M < n ? std + d * M : null, off: off < n ? off : null,
      sta: std + b * M, eta: inn, eon: on, on: on < n ? on : null, in: inn < n ? inn : null, cancelled: no === 820, diverted: false, bo: std + d * M < n ? std + d * M : null, bi: inn < n ? inn : null, soff: std + 12 * M, son: std + (b - 6) * M };
    if ([101, 701].includes(no)) { x.boE = x.biE = true; } // aus ADS-B geschätzt
    if (x.off && !x.on) {
      const p = (n - off) / (on - off), g = window.gcPoint(A[f], A[t], p), h = window.gcPoint(A[f], A[t], Math.min(1, p + .01)), left = (on - n) / M, up = (n - off) / M;
      live[reg] = { reg, lat: g[0], lon: g[1], ground: false, t: n - 3000, alt: Math.round(Math.min(36000, up * 1900 + 1500, left * 1500 + 1500) / 25) * 25, gs: 448, trk: window.bearing(g, h), vs: up < 18 ? 1800 : left < 23 ? -1500 : 0, cs: x.icao };
    } else if (x.on) last[reg] = { reg, lat: A[t][0], lon: A[t][1], ground: true, t: inn };
    return x;
  }).sort((a, b) => a.std - b.std);
  return { live: { now: n, ok: true, source: 'Demo', live, last }, flights: { now: n, configured: true, updated: n, flights } };
};
window.demoRoster = () => window.makeDemo().flights.flights.filter(f => ['CS304', 'CS305'].includes(f.iata)).map(f => ({ no: f.iata.slice(2), from: f.from.code, to: f.to.code, std: f.std, sta: f.sta, reg: f.reg }));
