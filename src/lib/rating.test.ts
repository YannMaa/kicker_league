import { describe, expect, it } from 'vitest';
import type { Game, Lab, Player } from './types';
import { readFileSync } from 'node:fs';
import { PRIZES, berlinDate, drawPrize, isAdventOpen, isXmasTheme, rotationFor, segments } from './advent';
import { LK_START, bayesRate, computeLeague, formatLk, hurdleH, pointsP, sortRanking } from './rating';
import {
  NO_LAB,
  filterByLab,
  sideStats,
  bestDuo,
  biggestRivalry,
  duoStats,
  labStats,
  playerRelations,
  records,
} from './insights';

// 2026-01-01 ist ein Donnerstag: Jan 1–4 liegen in derselben Woche (Mo 29.12.–So 04.01.), Jan 5 beginnt die nächste.
const SAME_WEEK = new Date('2026-01-04T23:00:00Z');

const P = (id: string, lab: string | null = null): Player => ({
  id,
  name: id.toUpperCase(),
  lab_id: lab,
  avatar_style: 'adventurer',
  avatar_seed: id,
  avatar_options: null,
  created_at: '2026-01-01T00:00:00Z',
  archived_at: null,
});

let n = 0;
const G = (red: string[], blue: string[], sr: number, sb: number, day = 1): Game => ({
  id: `g${String(++n).padStart(4, '0')}`,
  created_at: `2026-01-${String(day).padStart(2, '0')}T12:${String(n % 60).padStart(2, '0')}:00Z`,
  mode: red.length === 2 ? '2v2' : '1v1',
  red_1: red[0],
  red_2: red[1] ?? null,
  blue_1: blue[0],
  blue_2: blue[1] ?? null,
  score_red: sr,
  score_blue: sb,
  deleted_at: null,
});

describe('Punktefunktion P (DTB Anhang A.1)', () => {
  it('Eckwerte', () => {
    expect(pointsP(-5)).toBe(10);
    expect(pointsP(-4)).toBeCloseTo(10);
    expect(pointsP(0)).toBe(50);
    expect(pointsP(4)).toBeCloseTo(110);
    expect(pointsP(7)).toBe(110);
  });
  it('steigt stetig: ein Sieg gegen Stärkere bringt mehr', () => {
    let prev = pointsP(-4);
    for (let d = -3.5; d <= 4; d += 0.5) {
      expect(pointsP(d)).toBeGreaterThan(prev);
      prev = pointsP(d);
    }
  });
});

describe('Hürde H (Anhang A.2)', () => {
  it('Werte', () => {
    expect(hurdleH(24)).toBe(60);
    expect(hurdleH(20)).toBe(100);
    expect(hurdleH(10)).toBe(200);
  });
  it('ist bei LK 10 stetig', () => {
    expect(hurdleH(9.999)).toBeCloseTo(hurdleH(10), 0);
  });
  it('bessere Spieler brauchen mehr Punkte pro Stufe', () => {
    expect(hurdleH(12)).toBeGreaterThan(hurdleH(20));
  });
});

describe('Anzeige', () => {
  it('schneidet auf eine Nachkommastelle ab (kein Runden)', () => {
    expect(formatLk(14.99)).toBe('14.9');
    expect(formatLk(24)).toBe('24.0');
  });
});

describe('LK-Berechnung', () => {
  const players = ['a', 'b', 'c', 'd'].map((x) => P(x));

  it('Einzel: nur der Sieger verbessert sich um P/H, der Verlierer bleibt unberührt', () => {
    const league = computeLeague(players, [G(['a'], ['b'], 10, 9)], SAME_WEEK);
    expect(league.players.get('a')!.lk).toBeCloseTo(LK_START - 50 / 60); // d=0 → P=50, H(24)=60
    expect(league.players.get('b')!.lk).toBe(LK_START);
  });

  it('Doppel: P/H wird je zur Hälfte auf beide Sieger verteilt', () => {
    const league = computeLeague(players, [G(['a', 'b'], ['c', 'd'], 10, 4)], SAME_WEEK);
    expect(league.players.get('a')!.lk).toBeCloseTo(LK_START - 25 / 60);
    expect(league.players.get('b')!.lk).toBeCloseTo(LK_START - 25 / 60);
    expect(league.players.get('c')!.lk).toBe(LK_START);
    expect(league.players.get('d')!.lk).toBe(LK_START);
  });

  it('Doppel: Team-LK ist der Durchschnitt der Partner, beide Sieger bekommen gleich viel', () => {
    const g1 = G(['a'], ['c'], 10, 0, 5); // Woche 2: a verbessert sich
    const g2 = G(['a', 'b'], ['c', 'd'], 10, 5, 12); // Woche 3: starker + schwacher Partner
    const league = computeLeague(players, [g1, g2], new Date('2026-01-12T20:00:00Z'));
    const r = league.gameRatings.get(g2.id)!;
    expect(r.redLk).toBeCloseTo((23.2 + 24.0) / 2, 5);
    expect(r.blueLk).toBeCloseTo(24.0, 5);
    expect(r.gains['a']).toBeCloseTo(r.gains['b']);
    expect(r.gains['a']).toBeCloseTo((pointsP(r.lkDiff) / hurdleH(r.redLk)) * 0.5);
  });

  it('Aktueller Stand pro Spiel: nach einem Sieg sinkt der Gewinn des nächsten Siegs', () => {
    const g1 = G(['a'], ['b'], 10, 3, 1);
    const g2 = G(['a'], ['b'], 10, 3, 2);
    const league = computeLeague(players, [g1, g2], SAME_WEEK);
    const a1 = league.gameRatings.get(g1.id)!.gains['a'];
    const a2 = league.gameRatings.get(g2.id)!.gains['a'];
    expect(a1).toBeCloseTo(50 / 60);
    expect(a2).toBeLessThan(a1); // a hat jetzt LK 23.1 (bessere LK, höhere Hürde, Gegner schwächer)
    expect(league.gameRatings.get(g2.id)!.redLk).toBeCloseTo(23.1); // LK vor dem zweiten Spiel, abgeschnitten
  });

  it('Motivationsaufschlag: +0,025 pro Woche, höchstens LK 25', () => {
    const idle = [P('x')];
    expect(computeLeague(idle, [], new Date('2026-02-26T12:00:00Z')).players.get('x')!.lk).toBeCloseTo(24.2); // 8 Wochen
    expect(computeLeague(idle, [], new Date('2027-06-01T12:00:00Z')).players.get('x')!.lk).toBe(25);
  });

  it('ab dem Stichtag +0,1 pro Woche, davor weiter +0,025', () => {
    const at = (created: string, now: string) =>
      computeLeague([{ ...P('x'), created_at: created }], [], new Date(now)).players.get('x')!.lk;
    // nur neue Wochen: 4 × 0,1
    expect(at('2026-11-30T10:00:00Z', '2026-12-28T12:00:00Z')).toBeCloseTo(24.4);
    // bis Sonntag 29.11. gilt noch nichts Neues, am Montag 30.11. kommt erstmals 0,1 dazu
    expect(at('2026-11-16T10:00:00Z', '2026-11-29T23:00:00Z')).toBeCloseTo(24.025);
    expect(at('2026-11-16T10:00:00Z', '2026-11-30T01:00:00Z')).toBeCloseTo(24.125);
    // gemischt: 2 alte + 2 neue Wochen
    expect(at('2026-11-09T10:00:00Z', '2026-12-07T12:00:00Z')).toBeCloseTo(24.25);
    // Deckel
    expect(at('2026-11-30T10:00:00Z', '2027-06-01T12:00:00Z')).toBe(25);
  });

  it('ein Sieg gegen einen Stärkeren bringt mehr als gegen einen Schwächeren', () => {
    const pl = ['a', 'b', 'c'].map((x) => P(x));
    const setup: Game[] = [];
    for (let i = 0; i < 6; i++) setup.push(G(['a'], ['c'], 10, 2, 5)); // a wird viel besser (Woche 2)
    const upset = G(['b'], ['a'], 10, 8, 12);
    const fav = G(['a'], ['b'], 10, 8, 12);
    const l1 = computeLeague(pl, [...setup, upset], new Date('2026-01-12T20:00:00Z'));
    const l2 = computeLeague(pl, [...setup, fav], new Date('2026-01-12T20:00:00Z'));
    expect(l1.gameRatings.get(upset.id)!.gains['b']).toBeGreaterThan(l2.gameRatings.get(fav.id)!.gains['a']);
  });

  it('Ranking: kleinere LK zuerst, bei Gleichstand Siege, dann Tordifferenz', () => {
    const pl = ['a', 'b', 'c'].map((x) => P(x));
    const games = [G(['a'], ['c'], 10, 9), G(['b'], ['c'], 10, 2)];
    const league = computeLeague(pl, games, SAME_WEEK);
    const table = sortRanking([...league.players.values()]);
    expect(table.map((s) => s.playerId)).toEqual(['b', 'a', 'c']);
    expect(table[0]).toMatchObject({ points: 1, diff: 8, goalsFor: 10, goalsAgainst: 2 });
    expect(sortRanking([...league.players.values()])[2].playerId).toBe('c');
  });

  it('Bayes-Quote (nur Insights) bleibt geglättet', () => {
    expect(bayesRate(1, 1)).toBeLessThan(bayesRate(8, 10));
  });
});

describe('Insights', () => {
  const labs: Lab[] = [
    { id: 'L1', name: 'Lab Eins', created_at: '' },
    { id: 'L2', name: 'Lab Zwei', created_at: '' },
  ];
  const players = [P('a', 'L1'), P('b', 'L1'), P('c', 'L2'), P('d', 'L2')];
  const games = [
    G(['a', 'b'], ['c', 'd'], 10, 5, 1),
    G(['a', 'b'], ['c', 'd'], 10, 0, 2),
    G(['a', 'b'], ['c', 'd'], 10, 8, 3),
    G(['a', 'c'], ['b', 'd'], 7, 10, 4),
  ];
  const league = computeLeague(players, games, new Date('2026-01-05T00:00:00Z'));

  it('beste Paarung', () => {
    const best = bestDuo(duoStats(games));
    expect(best?.ids).toEqual(['a', 'b']);
    expect(best?.wins).toBe(3);
  });

  it('Lab-Ranking (kleinere Ø-LK = besser)', () => {
    const ls = labStats(labs, players, league);
    expect(ls[0].labId).toBe('L1');
    expect(ls[0].wins).toBe(7);
  });

  it('Rekorde: Zu-Null und Seiten', () => {
    const r = records(games, league);
    expect(r.shutouts).toHaveLength(1);
    expect(r.sides).toEqual({ red: 3, blue: 1 });
    expect(Math.abs(r.biggestWin!.score_red - r.biggestWin!.score_blue)).toBe(10);
  });

  it('Rivalität und Nemesis', () => {
    expect(biggestRivalry(games)?.games).toBeGreaterThanOrEqual(3);
    const rel = playerRelations('c', games);
    expect(rel.nemesis?.playerId).toBe('b'); // c hat 4× gegen b verloren
    expect(rel.bestPartner?.playerId).toBe('d'); // einziger Partner mit ≥ 2 Spielen
  });
});

describe('Adventskalender', () => {
  const players = ['a', 'b'].map((x) => P(x));
  const spin = (bonus: number, day: number, player = 'a') => ({
    id: `s${day}${player}`,
    player_id: player,
    spin_date: `2026-01-0${day}`,
    bonus,
    created_at: `2026-01-0${day}T08:00:00Z`,
  });

  it('ohne Drehs ändert sich nichts', () => {
    const games = [G(['a'], ['b'], 10, 3, 2)];
    expect(computeLeague(players, games, SAME_WEEK, [])).toEqual(computeLeague(players, games, SAME_WEEK));
  });
  it('Gewinn verbessert die LK ab dem Zeitpunkt des Drehs, frühere Spiele bleiben gleich', () => {
    const g1 = G(['a'], ['b'], 10, 3, 1);
    const g2 = G(['a'], ['b'], 10, 3, 3);
    const without = computeLeague(players, [g1, g2], SAME_WEEK);
    const withSpin = computeLeague(players, [g1, g2], SAME_WEEK, [spin(1, 2)]);
    expect(withSpin.gameRatings.get(g1.id)).toEqual(without.gameRatings.get(g1.id));
    expect(withSpin.players.get('a')!.adventBonus).toBeCloseTo(1);
    // vor dem zweiten Spiel steht a um den Gewinn besser da
    expect(withSpin.gameRatings.get(g2.id)!.redLk).toBeLessThan(without.gameRatings.get(g2.id)!.redLk);
    expect(withSpin.players.get('b')!.lk).toBe(without.players.get('b')!.lk);
  });
  it('auch ohne Spiele wird der Gewinn verrechnet', () => {
    expect(computeLeague(players, [], SAME_WEEK, [spin(0.5, 2)]).players.get('a')!.lk).toBeCloseTo(23.5);
  });
  it('Chancen: Summe 100 %, identisch zur SQL-Funktion', () => {
    expect(PRIZES.reduce((s, p) => s + p.chance, 0)).toBe(100);
    const sql = readFileSync('supabase/advent.sql', 'utf8');
    let acc = 0;
    for (const p of PRIZES.slice(0, -1)) {
      acc += p.chance;
      expect(sql).toContain(`when r < ${(acc / 100).toFixed(2)} then ${p.bonus.toFixed(1)}`);
    }
    expect(sql).toContain(`else ${PRIZES.at(-1)!.bonus.toFixed(1)}`);
    expect(drawPrize(0)).toBe(0);
    expect(drawPrize(0.999)).toBe(1);
  });
  it('das Rad bleibt immer im gewonnenen Feld stehen', () => {
    let rotation = 0;
    for (let i = 0; i < 300; i++) {
      const prize = PRIZES[i % PRIZES.length].bonus;
      const next = rotationFor(prize, rotation, (i % 21) / 10 - 1);
      expect(next).toBeGreaterThan(rotation + 4 * 360);
      rotation = next;
      const underPointer = ((-rotation % 360) + 360) % 360;
      const hit = segments().find((s) => underPointer >= s.start && underPointer < s.end)!;
      expect(hit.bonus).toBe(prize);
    }
  });
  it('Zeitraum in deutscher Zeit', () => {
    expect(berlinDate(new Date('2026-12-03T23:30:00Z'))).toBe('2026-12-04');
    expect(isAdventOpen(new Date('2026-12-24T22:59:00Z'))).toBe(true);
    expect(isAdventOpen(new Date('2026-12-24T23:01:00Z'))).toBe(false);
    expect(isXmasTheme(new Date('2027-01-06T12:00:00Z'))).toBe(true);
    expect(isXmasTheme(new Date('2027-01-07T12:00:00Z'))).toBe(false);
  });
});

describe('Statistik-Erweiterungen', () => {
  const players = [P('a', 'L1'), P('b', 'L1'), P('c', 'L2'), P('d')];
  const byId = new Map(players.map((p) => [p.id, p]));
  // a und b je 2 Siege (Gleichstand), c verliert 3× in Folge
  const games = [
    G(['a'], ['c'], 10, 1, 1),
    G(['b'], ['c'], 10, 2, 1),
    G(['a'], ['c'], 10, 3, 2),
    G(['c'], ['b'], 4, 10, 2),
    G(['d'], ['c'], 2, 10, 3),
  ];
  const league = computeLeague(players, games, SAME_WEEK);

  it('Gleichstände: alle Spieler mit den meisten Siegen', () => {
    expect(records(games, league).mostWins.map((s) => s.playerId)).toEqual(['a', 'b']);
  });
  it('Niederlagenserie', () => {
    expect(league.players.get('c')!.longestLossStreak).toBe(4);
    expect(league.players.get('c')!.currentStreak).toEqual({ type: 'W', length: 1 });
    expect(records(games, league).longestLossStreak.map((s) => s.playerId)).toEqual(['c']);
  });
  it('Seitenstatistik (red = Black, blue = White)', () => {
    const c = sideStats('c', games);
    expect(c.red).toEqual({ games: 1, wins: 0 });
    expect(c.blue).toEqual({ games: 4, wins: 1 });
    expect(c.better).toBeNull(); // auf Black nur 1 Spiel → noch keine Aussage
    expect(sideStats('a', games).better).toBeNull(); // nur eine Seite gespielt
    const more = [
      G(['x'], ['y'], 10, 1, 1),
      G(['x'], ['y'], 10, 2, 1),
      G(['y'], ['x'], 10, 3, 2),
      G(['y'], ['x'], 4, 10, 2),
      G(['y'], ['x'], 10, 4, 2),
    ];
    const x = sideStats('x', more);
    expect(x).toEqual({ red: { games: 2, wins: 2 }, blue: { games: 3, wins: 1 }, better: 'red' });
  });
  it('Lab-Filter: nur Lab-Mitglieder, Reihenfolge bleibt', () => {
    const ranked = sortRanking([...league.players.values()]);
    const l1 = filterByLab(ranked, byId, 'L1');
    expect(l1.map((s) => s.playerId).sort()).toEqual(['a', 'b']);
    expect(l1.map((s) => s.playerId)).toEqual(ranked.filter((s) => ['a', 'b'].includes(s.playerId)).map((s) => s.playerId));
    expect(filterByLab(ranked, byId, NO_LAB).map((s) => s.playerId)).toEqual(['d']);
    expect(filterByLab(ranked, byId, '')).toHaveLength(4);
  });
});

describe('2 vs 1', () => {
  const players = ['a', 'b', 'c'].map((x) => P(x));
  const g21 = (red: string[], blue: string[], sr: number, sb: number, fun = false): Game => ({
    ...G(red, blue, sr, sb),
    mode: '2v1',
    fun,
  });

  it('Duo gewinnt: jeder bekommt die Hälfte, Team-LK = Durchschnitt', () => {
    const g = g21(['a', 'b'], ['c'], 10, 4);
    const r = computeLeague(players, [g], SAME_WEEK).gameRatings.get(g.id)!;
    expect(r.gains['a']).toBeCloseTo(25 / 60);
    expect(r.gains['b']).toBeCloseTo(25 / 60);
    expect(r.gains['c']).toBeUndefined();
  });
  it('Einzelspieler gewinnt: voller Gewinn', () => {
    const g = g21(['a', 'b'], ['c'], 7, 10);
    const r = computeLeague(players, [g], SAME_WEEK).gameRatings.get(g.id)!;
    expect(r.gains['c']).toBeCloseTo(50 / 60);
  });
  it('White kann zu zweit sein', () => {
    const g = g21(['c'], ['a', 'b'], 3, 10);
    const r = computeLeague(players, [g], SAME_WEEK).gameRatings.get(g.id)!;
    expect(r.gains['a']).toBeCloseTo(25 / 60);
    expect(r.blueLk).toBeCloseTo(24);
  });
  it('Spaß-Spiel: Siege und Tore zählen, LK bleibt', () => {
    const g = g21(['a', 'b'], ['c'], 10, 4, true);
    const l = computeLeague(players, [g], SAME_WEEK);
    expect(l.players.get('a')!.lk).toBe(LK_START);
    expect(l.players.get('a')!.wins).toBe(1);
    expect(l.players.get('c')!.goalsAgainst).toBe(10);
    expect(l.gameRatings.get(g.id)!.gains['a']).toBe(0);
  });
  it('beste Paarung zählt weiterhin nur 2 vs 2', () => {
    expect(duoStats([g21(['a', 'b'], ['c'], 10, 4)])).toHaveLength(0);
  });
});
