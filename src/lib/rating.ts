/**
 * Rating-Logik der AIBE Kicker-Liga.
 *
 * Die LK (Leistungsklasse) folgt dem Verfahren des Deutschen Tennis Bundes
 * (Durchführungsbestimmungen zur LKO, Stand 01.01.2024). Paragrafen-Verweise unten beziehen sich darauf.
 * Alles hier sind reine Funktionen über die Rohdaten (players + games):
 * Alle Werte lassen sich jederzeit aus dem Backup neu berechnen.
 *
 * NICHT übernommen (für das Büro irrelevant): Altersklassenfaktor A (=100 %), Zählweisenfaktor Z (=100 %),
 * Bonus für Mannschaftsspiele/Meisterschaften, Nichtantreten, Ranglisten-Einstufung, 50-%-Erlass des
 * Motivationsaufschlags nach 12 Monaten Pause (§ 10.6).
 */
import type { Game, Player, Side, WheelSpin } from './types';

/** § 10.1: Ersteinstufung normalerweise LK 24,0 */
export const LK_START = 24;
/** § 6.2: rechnerisch bessere Werte als 1,5 werden auf 1,5 gesetzt */
export const LK_BEST = 1.5;
/** § 6.2 / § 5: schlechtester Wert 25,0 */
export const LK_WORST = 25;
/** § 5: jede Woche ein Aufschlag auf die LK (also eine Verschlechterung), bis 25. Hier bewusst +0,1 statt Tennis (+0,025). */
export const LK_WEEKLY_SURCHARGE = 0.1;
/** Alter Satz für alle Wochen vor dem Stichtag, damit sich die Vergangenheit nicht rückwirkend ändert. */
export const LK_OLD_WEEKLY_SURCHARGE = 0.025;
/** Montag der ersten Woche mit neuem Satz. Verbucht wird er jeweils am folgenden Montag, erstmals am 30.11.2026. */
export const LK_SURCHARGE_CHANGE = '2026-11-23';
/** § 4: im Doppel wird P/H zu je 50 % auf die beiden Sieger verteilt */
export const DOUBLES_SHARE = 0.5;
/** Bayes-Prior (nur für Insights wie "beste Paarung"): so tun, als gäbe es schon 5 Spiele mit 50 %. */
export const PRIOR_GAMES = 5;
export const PRIOR_RATE = 0.5;

export type Result = 'W' | 'L';

export interface PlayerStats {
  playerId: string;
  games: number;
  wins: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  diff: number;
  points: number;
  /** LK-Begleitwert (volle Genauigkeit). Anzeige mit formatLk(). Kleiner = besser. */
  lk: number;
  /** Alle Ergebnisse chronologisch (ältestes zuerst) */
  results: Result[];
  /** Letzte 5 Ergebnisse, ältestes zuerst */
  form: Result[];
  currentStreak: { type: Result | null; length: number };
  longestWinStreak: number;
  longestLossStreak: number;
  lastPlayed: string | null;
  /** durch das Advents-Glücksrad gewonnene LK (Summe) */
  adventBonus: number;
}

export interface GameRating {
  gameId: string;
  /** Team-LK vor dem Spiel (Durchschnitt der Partner, § 4) */
  redLk: number;
  blueLk: number;
  /** d = LK Sieger − LK Verlierer (positiv = der Schwächere hat gewonnen) */
  lkDiff: number;
  /** Punktzahl P (Anhang A.1) und Hürde H (Anhang A.2) */
  points: number;
  hurdle: number;
  /** LK-Verbesserung je Sieger (nur Sieger bewegen sich, § 3). Verlierer fehlen hier. */
  gains: Record<string, number>;
}

export interface LkPoint {
  t: string;
  lk: number;
}

export interface LeagueStats {
  players: Map<string, PlayerStats>;
  gameRatings: Map<string, GameRating>;
  lkHistory: Map<string, LkPoint[]>;
}

export function teamOf(game: Game, side: Side): string[] {
  return side === 'red'
    ? [game.red_1, game.red_2].filter((x): x is string => !!x)
    : [game.blue_1, game.blue_2].filter((x): x is string => !!x);
}

export function winnerOf(game: Game): Side {
  return game.score_red > game.score_blue ? 'red' : 'blue';
}

export function sideOf(game: Game, playerId: string): Side | null {
  if (teamOf(game, 'red').includes(playerId)) return 'red';
  if (teamOf(game, 'blue').includes(playerId)) return 'blue';
  return null;
}

export function bayesRate(wins: number, games: number): number {
  return (wins + PRIOR_GAMES * PRIOR_RATE) / (games + PRIOR_GAMES);
}

/** Anhang A.1: Punktzahl P aus d = LK(Sieger) − LK(Verlierer) */
export function pointsP(d: number): number {
  if (d <= -4) return 10;
  if (d <= 0) return -1.25 * d ** 3 - 7.5 * d ** 2 + 50;
  if (d < 4) return -1.875 * d ** 3 + 11.25 * d ** 2 + 50;
  return 110;
}

/** Anhang A.2: Hürde H aus der eigenen LK (Punktzahl, die für eine ganze LK-Stufe nötig ist) */
export function hurdleH(lk: number): number {
  const base = 10 * (30 - lk);
  if (lk >= 10) return base;
  return base + (6435 / 289) * ((20 * (5 - lk)) / (lk * lk) + 1);
}

/** Anzeige: eine Nachkommastelle, abgeschnitten, nicht gerundet (§ 3) */
export function truncLk(lk: number): number {
  return Math.floor(lk * 10 + 1e-9) / 10;
}
export const formatLk = (lk: number): string => truncLk(lk).toFixed(1);

export function sortGamesChrono(games: Game[]): Game[] {
  return [...games].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id));
}

/** Wochennummer (Woche beginnt Montag, UTC). 1970-01-05 war ein Montag. */
function weekOf(t: string | number): number {
  return Math.floor((new Date(t).getTime() / 86_400_000 - 4) / 7);
}

/** Summe der Wochen-Aufschläge für die abgeschlossenen Wochen von `from` bis ausschließlich `to`. */
function surcharge(from: number, to: number): number {
  const change = weekOf(LK_SURCHARGE_CHANGE);
  const oldWeeks = Math.max(0, Math.min(to, change) - from);
  const newWeeks = Math.max(0, to - Math.max(from, change));
  return oldWeeks * LK_OLD_WEEKLY_SURCHARGE + newWeeks * LK_WEEKLY_SURCHARGE;
}

function emptyStats(playerId: string): PlayerStats {
  return {
    playerId,
    games: 0,
    wins: 0,
    losses: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    diff: 0,
    points: 0,
    lk: LK_START,
    results: [],
    form: [],
    currentStreak: { type: null, length: 0 },
    longestWinStreak: 0,
    longestLossStreak: 0,
    lastPlayed: null,
    adventBonus: 0,
  };
}

interface Meta {
  joinWeek: number;
}

/**
 * Berechnet Tabelle und LK für alle Spieler.
 * - Jedes Spiel wird gegen die LK bewertet, die die Spieler direkt vor dem Spiel hatten (angezeigte LK, eine Stelle abgeschnitten).
 * - Nur Sieger verbessern sich um P/H (Doppel: je 50 %), Verlierer bleiben unverändert (§ 3, § 4).
 * - Zum Wochenwechsel kommen 0,1 auf jede LK (vor dem Stichtag 0,025, § 5), begrenzt auf 1,5 … 25,0 (§ 6.2).
 * Abweichung vom Tennis (§ 6.1): Dort werden alle Ergebnisse einer Woche gegen die LK vom Wochenanfang gerechnet
 * und erst mittwochs ausgewiesen. Hier zählt der aktuelle Stand pro Spiel, die Anzeige ist sofort aktuell.
 */
export function computeLeague(
  players: Player[],
  games: Game[],
  now: Date = new Date(),
  spins: WheelSpin[] = [],
): LeagueStats {
  const stats = new Map<string, PlayerStats>();
  const meta = new Map<string, Meta>();
  const lkHistory = new Map<string, LkPoint[]>();
  const gameRatings = new Map<string, GameRating>();
  const sorted = sortGamesChrono(games);

  const ensure = (id: string, joinWeek: number): PlayerStats => {
    let s = stats.get(id);
    if (!s) {
      s = emptyStats(id);
      stats.set(id, s);
      meta.set(id, { joinWeek });
      lkHistory.set(id, []);
    }
    return s;
  };
  for (const p of players) {
    ensure(p.id, weekOf(p.created_at));
    lkHistory.get(p.id)!.push({ t: p.created_at, lk: LK_START });
  }

  let cur = Math.min(
    ...[...meta.values()].map((m) => m.joinWeek),
    sorted.length ? weekOf(sorted[0].created_at) : Infinity,
  );

  /** Wochenwechsel: Motivationsaufschlag (§ 5) für jede abgeschlossene Woche. */
  const rollover = (to: number) => {
    if (to <= cur) return;
    for (const [id, m] of meta) {
      const s = stats.get(id)!;
      if (s.lk < LK_WORST) s.lk = Math.min(LK_WORST, s.lk + surcharge(Math.max(cur, m.joinWeek), to));
      s.lk = Math.max(LK_BEST, s.lk);
    }
    cur = to;
  };

  // Advents-Glücksrad: Gewinne werden in zeitlicher Reihenfolge zwischen den Spielen verrechnet.
  const pending = [...spins].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let nextSpin = 0;
  const applySpinsUntil = (time: number) => {
    while (nextSpin < pending.length && Date.parse(pending[nextSpin].created_at) <= time) {
      const spin = pending[nextSpin++];
      const week = weekOf(spin.created_at);
      rollover(week);
      const s = ensure(spin.player_id, week);
      const before = s.lk;
      s.lk = Math.max(LK_BEST, s.lk - Number(spin.bonus));
      s.adventBonus += before - s.lk;
      if (before !== s.lk) lkHistory.get(s.playerId)!.push({ t: spin.created_at, lk: s.lk });
    }
  };

  for (const g of sorted) {
    applySpinsUntil(Date.parse(g.created_at));
    const w = weekOf(g.created_at);
    rollover(w);
    const joinWeek = w;
    const red = teamOf(g, 'red').map((id) => ensure(id, joinWeek));
    const blue = teamOf(g, 'blue').map((id) => ensure(id, joinWeek));
    const side = winnerOf(g);
    const win = side === 'red' ? red : blue;
    const lose = side === 'red' ? blue : red;
    const teamLk = (team: PlayerStats[]) => team.reduce((s, p) => s + truncLk(p.lk), 0) / team.length;

    const winLk = teamLk(win);
    const loseLk = teamLk(lose);
    const lkDiff = winLk - loseLk;
    const points = pointsP(lkDiff);
    const hurdle = hurdleH(winLk);
    const share = win.length === 2 ? DOUBLES_SHARE : 1;
    // A = 1, Z = 1. Spaß-Spiele (fun) zählen für Siege/Tore, ändern aber keine LK.
    const improvement = g.fun ? 0 : (points / hurdle) * share;
    const gains: Record<string, number> = {};

    for (const [team, won] of [
      [win, true],
      [lose, false],
    ] as const) {
      const isRed = team === red;
      const gf = isRed ? g.score_red : g.score_blue;
      const ga = isRed ? g.score_blue : g.score_red;
      for (const p of team) {
        p.games++;
        p.goalsFor += gf;
        p.goalsAgainst += ga;
        const r: Result = won ? 'W' : 'L';
        p.results.push(r);
        if (won) p.wins++;
        else p.losses++;
        if (p.currentStreak.type === r) p.currentStreak.length++;
        else p.currentStreak = { type: r, length: 1 };
        if (r === 'W') p.longestWinStreak = Math.max(p.longestWinStreak, p.currentStreak.length);
        else p.longestLossStreak = Math.max(p.longestLossStreak, p.currentStreak.length);
        p.lastPlayed = g.created_at;
        if (won) {
          const before = p.lk;
          p.lk = Math.max(LK_BEST, p.lk - improvement);
          gains[p.playerId] = before - p.lk;
        }
        lkHistory.get(p.playerId)!.push({ t: g.created_at, lk: p.lk });
      }
    }
    gameRatings.set(g.id, {
      gameId: g.id,
      redLk: side === 'red' ? winLk : loseLk,
      blueLk: side === 'red' ? loseLk : winLk,
      lkDiff,
      points,
      hurdle,
      gains,
    });
  }

  applySpinsUntil(Infinity);
  rollover(weekOf(now.getTime()));

  for (const s of stats.values()) {
    s.diff = s.goalsFor - s.goalsAgainst;
    s.points = s.wins;
    s.form = s.results.slice(-5);
  }
  return { players: stats, gameRatings, lkHistory };
}

/** Tabelle/Ranking: kleinere LK = besser. Bei Gleichstand: mehr Siege, bessere Tordifferenz, weniger Spiele. */
export function sortRanking(list: PlayerStats[]): PlayerStats[] {
  return [...list].sort(
    (a, b) =>
      a.lk - b.lk ||
      b.wins - a.wins ||
      b.diff - a.diff ||
      a.games - b.games ||
      a.playerId.localeCompare(b.playerId),
  );
}
