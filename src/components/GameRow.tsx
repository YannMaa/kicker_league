import { Link } from 'react-router-dom';
import { useLeague } from '../lib/store';
import { teamOf, winnerOf } from '../lib/rating';
import type { Game, Mode } from '../lib/types';
import { Avatar } from './Avatar';

export const modeLabel = (m: Mode) => (m === '2v2' ? '2 vs 2' : m === '2v1' ? '2 vs 1' : '1 vs 1');

export function formatDate(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? `today ${time}` : `${d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })} ${time}`;
}

export function GameRow({ game, highlight, to }: { game: Game; highlight?: string; to?: string }) {
  const { playersById, league } = useLeague();
  const w = winnerOf(game);
  const rating = league.gameRatings.get(game.id);
  const team = (side: 'red' | 'blue') => (
    <div className={`flex min-w-0 flex-1 items-center gap-1 ${side === 'blue' ? 'flex-row-reverse text-right' : ''}`}>
      <div className={`flex shrink-0 -space-x-2 ${side === 'blue' ? 'flex-row-reverse space-x-reverse' : ''}`}>
        {teamOf(game, side).map((id) =>
          to ? (
            <span key={id}>
              <Avatar player={playersById.get(id)} size={30} ring={side} />
            </span>
          ) : (
            <Link key={id} to={`/players/${id}`}>
              <Avatar player={playersById.get(id)} size={30} ring={side} />
            </Link>
          ),
        )}
      </div>
      <div className={`min-w-0 truncate text-xs ${w === side ? 'font-extrabold' : 'text-white/70'}`}>
        {teamOf(game, side)
          .map((id) => playersById.get(id)?.name ?? '?')
          .join(' & ')}
      </div>
    </div>
  );
  const gain = highlight && rating ? (rating.gains[highlight] ?? 0) : undefined;
  const body = (
    <div className="flex items-center gap-2 rounded-xl bg-black/20 px-2 py-2">
      {team('red')}
      <div className="flex flex-col items-center">
        <div className="scoreboard rounded-md px-2 text-2xl leading-tight">
          <span className={w === 'red' ? '' : 'opacity-60'}>{game.score_red}</span>:
          <span className={w === 'blue' ? '' : 'opacity-60'}>{game.score_blue}</span>
        </div>
        <span className="text-[10px] text-white/60">{formatDate(game.created_at)}</span>
        {(game.mode === '2v1' || game.fun) && (
          <span className="text-[10px] font-bold text-yellow-200">
            {game.mode === '2v1' ? '2 vs 1' : ''}
            {game.mode === '2v1' && game.fun ? ' · ' : ''}
            {game.fun ? '🎉 fun' : ''}
          </span>
        )}
        {gain !== undefined && (
          <span className={`text-[10px] font-bold ${gain > 0 ? 'text-lime-300' : 'text-white/50'}`}>
            +{gain.toFixed(2)} LK
          </span>
        )}
      </div>
      {team('blue')}
    </div>
  );
  return to ? (
    <Link to={to} className="block transition active:scale-[0.98]">
      {body}
    </Link>
  ) : (
    body
  );
}
