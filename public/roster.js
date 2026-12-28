// Eigene Flüge (Dienstplan) mit der Flugtafel zusammenführen
globalThis.mergeRoster = (flights, roster) => {
  const H = 36e5, M = 6e4, num = s => /(\d+)[A-Z]?$/.exec(s || '')?.[1], used = new Set();
  const out = flights.map(f => ({ ...f }));
  for (const r of roster) {
    const ownPrefix = /^[A-Z]/.test(r.no) || /^[A-Z]\d.*\d{3}/.test(r.no);
    const m = out.filter(f => {
      if (used.has(f.id) || (f.from && f.from.code !== r.from) || (f.to && f.to.code !== r.to && !f.diverted)) return false;
      const d = f.std - r.std, same = num(f.iata || f.icao) === num(r.no) || (ownPrefix && f.from && f.to);
      return f.noplan ? d > -H && d < 8 * H && (same || f.reg === r.reg) : Math.abs(d) < 5 * H && same;
    }).sort((a, b) => Math.abs(a.std - r.std) - Math.abs(b.std - r.std))[0];
    const name = ownPrefix ? r.no : 'CS' + r.no;
    if (!m) { out.push({ id: `r-${r.no}-${r.std}`, mine: true, iata: name, icao: ownPrefix ? null : 'CSW' + r.no, reg: r.reg, from: { code: r.from }, to: { code: r.to }, std: r.std, etd: r.std, sta: r.sta, eta: r.sta, cancelled: false }); continue; }
    used.add(m.id); m.mine = true;
    if (m.noplan) { // ADS-B-Flug bekommt die Planzeiten aus dem Dienstplan, Rollzeit angenommen: 10 min ab, 5 min an
      m.noplan = false; m.iata = name; m.std = m.etd = r.std; m.sta = r.sta; m.from ||= { code: r.from }; m.to ||= { code: r.to };
      m.bo ??= m.off ? m.off - 10 * M : null; m.bi ??= m.on ? m.on + 5 * M : null; m.boE = m.biE = true;
      m.eta = r.sta + (m.bo ? Math.max(0, m.bo - r.std) : 0);
    }
  }
  return out.sort((a, b) => a.std - b.std);
};
