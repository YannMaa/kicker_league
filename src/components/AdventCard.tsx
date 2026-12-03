import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { PRIZES, berlinDate, isAdventOpen, rotationFor } from '../lib/advent';
import { LK_BEST, formatLk } from '../lib/rating';
import { useLeague } from '../lib/store';
import type { WheelSpin } from '../lib/types';
import { Wheel, prizeLabel } from './Wheel';

const COLLAPSE_KEY = 'kicker-advent-collapsed';
const SPIN_MS = 4600;

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

/** Adventskalender-Aktion auf der Startseite: ein Dreh pro Spielerprofil und Tag. */
export function AdventCard() {
  const { players, league, spins, wheelReady, reload } = useLeague();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  // absichtlich keine Vorauswahl, damit niemand aus Versehen für andere dreht
  const [playerId, setPlayerId] = useState('');
  const [rotation, setRotation] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'done'>('idle');
  const [result, setResult] = useState<{ spin: WheelSpin; before: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!isAdventOpen() || !wheelReady) return null;

  const today = berlinDate();
  const spunToday = new Map(spins.filter((s) => s.spin_date === today).map((s) => [s.player_id, s]));
  const sorted = [...players].sort((a, b) => a.name.localeCompare(b.name));
  const todays = playerId ? spunToday.get(playerId) : undefined;
  const stats = playerId ? league.players.get(playerId) : undefined;
  const spinning = phase === 'spinning';
  const player = players.find((p) => p.id === playerId);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  async function spin() {
    if (!stats || spinning) return;
    const before = stats.lk;
    setErr(null);
    setResult(null);
    setPhase('spinning');
    try {
      const s = await api.spinWheel(playerId);
      setRotation((r) => rotationFor(s.bonus, r, Math.random() * 2 - 1));
      // Erst nach der Animation anzeigen und neu laden, sonst ist das Ergebnis vorab sichtbar
      timer.current = window.setTimeout(async () => {
        setResult({ spin: s, before });
        setPhase('done');
        await reload();
      }, SPIN_MS);
    } catch (e) {
      setErr((e as Error).message);
      setPhase('idle');
      await reload();
    }
  }

  const select = (id: string) => {
    setPlayerId(id);
    setPhase('idle');
    setResult(null);
    setErr(null);
  };

  return (
    <section className="advent mb-6 overflow-hidden rounded-2xl">
      <button onClick={toggle} disabled={spinning} className="flex w-full items-center justify-between px-4 py-3 text-left">
        <span className="font-score text-3xl tracking-wider">🎄 Advent Calendar</span>
        <span className="text-sm font-bold">
          Day {Number(today.slice(8))} of 24 {collapsed ? '▾' : '▴'}
        </span>
      </button>

      {!collapsed && (
        <div className="px-4 pb-4 text-center">
          <p className="mb-3 text-sm">One spin per player and day. Win up to 1.0 LK!</p>
          <label className="mb-1 block text-left text-sm font-bold uppercase tracking-widest" htmlFor="advent-player">
            Spin for
          </label>
          <select id="advent-player" className="input mb-3" value={playerId} disabled={spinning} onChange={(e) => select(e.target.value)}>
            <option value="">– choose player –</option>
            {sorted.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {spunToday.has(p.id) && !(spinning && p.id === playerId) ? ' ✓ spun today' : ''}
              </option>
            ))}
          </select>

          <Wheel rotation={rotation} spinning={phase !== 'idle'} />
          <ul className="my-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs">
            {PRIZES.map((p) => (
              <li key={p.bonus} className="flex items-center gap-1">
                <span className="inline-block h-3 w-3 rounded-sm border border-white/60" style={{ background: p.color }} />
                {prizeLabel(p.bonus)} LK: {p.chance}%
              </li>
            ))}
          </ul>

          <div aria-live="polite">
            {result && stats && (
              <p className="mb-2 rounded-xl bg-white p-3 font-extrabold text-black">
                {result.spin.bonus > 0 ? (
                  <>
                    🎁 {player?.name} wins {prizeLabel(result.spin.bonus)} LK!
                    <br />
                    LK {formatLk(result.before)} → {formatLk(Math.max(LK_BEST, result.before - result.spin.bonus))}
                  </>
                ) : (
                  <>❄️ No luck today, {player?.name}. Try again tomorrow!</>
                )}
              </p>
            )}
            {!result && !spinning && todays && (
              <p className="mb-2 rounded-xl bg-black/30 p-3 font-bold">
                Already spun today: +{prizeLabel(todays.bonus)} LK. Come back tomorrow!
              </p>
            )}
          </div>
          {err && <p className="mb-2 rounded-xl bg-red-600 p-3 font-semibold">{err}</p>}

          <button className="btn-ball w-full py-4 text-xl" disabled={!playerId || !!todays || spinning} onClick={spin}>
            {spinning ? 'Spinning…' : playerId && player ? `🎁 Spin for ${player.name}` : '🎁 Spin the wheel'}
          </button>
        </div>
      )}
    </section>
  );
}
