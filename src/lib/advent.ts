/** Adventskalender-Aktion: Zeitraum, Gewinnchancen und Rad-Geometrie. */

/** Chancen in Prozent. MUSS zur Funktion spin_wheel in supabase/advent.sql passen (Test prüft das). */
export const PRIZES = [
  { bonus: 0, chance: 18, color: '#64748b' },
  { bonus: 0.1, chance: 22, color: '#166534' },
  { bonus: 0.2, chance: 25, color: '#b91c1c' },
  { bonus: 0.3, chance: 18, color: '#15803d' },
  { bonus: 0.5, chance: 12, color: '#7f1d1d' },
  { bonus: 1.0, chance: 5, color: '#d4a017' },
];

export const ADVENT_FIRST = '2026-12-01';
export const ADVENT_LAST = '2026-12-24';
/** Weihnachtsdesign bis einschließlich */
export const XMAS_THEME_LAST = '2027-01-06';

/** Datum (YYYY-MM-DD) in deutscher Zeit */
export function berlinDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export const isAdventOpen = (now: Date = new Date()) => {
  const d = berlinDate(now);
  return d >= ADVENT_FIRST && d <= ADVENT_LAST;
};
export const isXmasTheme = (now: Date = new Date()) => berlinDate(now) <= XMAS_THEME_LAST;

/** Nur für den Demo-Modus; echt würfelt die Datenbank. */
export function drawPrize(r: number = Math.random()): number {
  let acc = 0;
  for (const p of PRIZES) {
    acc += p.chance;
    if (r * 100 < acc) return p.bonus;
  }
  return PRIZES[PRIZES.length - 1].bonus;
}

/** Felder in Grad, im Uhrzeigersinn ab 12 Uhr; Größe = Gewinnchance. */
export function segments() {
  let acc = 0;
  return PRIZES.map((p) => {
    const start = acc * 3.6;
    acc += p.chance;
    return { ...p, start, end: acc * 3.6 };
  });
}

/**
 * Neue Drehung (Grad), nach der der Zeiger oben im Feld von `bonus` steht.
 * jitter in [-1, 1] verschiebt innerhalb des Feldes (max. 35 % der Feldbreite von der Mitte).
 */
export function rotationFor(bonus: number, current: number, jitter = 0, turns = 5): number {
  const s = segments().find((x) => x.bonus === bonus) ?? segments()[0];
  const target = (s.start + s.end) / 2 + jitter * 0.35 * (s.end - s.start);
  const delta = (((-target - current) % 360) + 360) % 360;
  return current + turns * 360 + delta;
}
