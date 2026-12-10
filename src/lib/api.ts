/**
 * Datenzugriff. Mit gesetzten VITE_SUPABASE_* Variablen → Supabase.
 * Ohne → Demo-Modus mit Beispieldaten im localStorage (zum Ausprobieren).
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Game, Lab, NewGame, Player, WheelSpin } from './types';
import { berlinDate, drawPrize, isAdventOpen } from './advent';
import { demoData } from './demo';

export interface LeagueData {
  labs: Lab[];
  players: Player[];
  games: Game[];
  spins: WheelSpin[];
  /** false, solange supabase/advent.sql noch nicht ausgeführt wurde */
  wheelReady: boolean;
}

export type PlayerPatch = Partial<Pick<Player, 'name' | 'lab_id' | 'avatar_style' | 'avatar_seed' | 'avatar_options'>>;

export interface Api {
  demo: boolean;
  load(): Promise<LeagueData>;
  addLab(name: string): Promise<Lab>;
  addPlayer(p: Pick<Player, 'name' | 'lab_id' | 'avatar_style' | 'avatar_seed' | 'avatar_options'>): Promise<Player>;
  updatePlayer(id: string, patch: PlayerPatch): Promise<Player>;
  archivePlayer(id: string): Promise<void>;
  addGame(g: NewGame): Promise<Game>;
  deleteGame(id: string): Promise<void>;
  spinWheel(playerId: string): Promise<WheelSpin>;
  subscribe(onChange: () => void): () => void;
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim();
// Nur die Basisadresse verwenden (falls versehentlich /rest/v1/ o.ä. mitkopiert wurde)
const url = rawUrl ? new URL(rawUrl).origin : undefined;

function friendlyError(e: { message?: string; code?: string } | null): Error {
  const msg = e?.message ?? 'Unknown error';
  if (e?.code === '23505') return new Error('That name is already taken – please pick another one.');
  return new Error(msg);
}

/** Supabase begrenzt Abfragen auf 1000 Zeilen → seitenweise laden. */
async function fetchAll<T>(sb: SupabaseClient, table: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select('*').order('created_at').range(from, from + 999);
    if (error) throw friendlyError(error);
    out.push(...(data as T[]));
    if (!data || data.length < 1000) return out;
  }
}

function spinError(message: string): Error {
  if (message.includes('ALREADY_SPUN')) return new Error('This player has already spun today. Come back tomorrow!');
  if (message.includes('ADVENT_CLOSED')) return new Error('The advent calendar is closed.');
  if (message.includes('PLAYER_NOT_FOUND')) return new Error('Player not found.');
  return new Error(message);
}

/** null = Tabelle gibt es (noch) nicht. Andere Fehler werden weitergereicht, damit die LK nie still ohne Bonus rechnet. */
async function loadSpins(sb: SupabaseClient): Promise<WheelSpin[] | null> {
  const probe = await sb.from('wheel_spins').select('id').limit(1);
  if (probe.error?.code === 'PGRST205' || probe.error?.code === '42P01') return null;
  if (probe.error) throw friendlyError(probe.error);
  return fetchAll<WheelSpin>(sb, 'wheel_spins');
}

function supabaseApi(sb: SupabaseClient): Api {
  return {
    demo: false,
    async load() {
      const [labs, players, games] = await Promise.all([
        fetchAll<Lab>(sb, 'labs'),
        fetchAll<Player>(sb, 'players'),
        fetchAll<Game>(sb, 'games'),
      ]);
      const spins = await loadSpins(sb);
      return { labs, players, games, spins: spins ?? [], wheelReady: spins !== null };
    },
    async addLab(name) {
      const { data, error } = await sb.from('labs').insert({ name: name.trim() }).select().single();
      if (error) throw friendlyError(error);
      return data as Lab;
    },
    async addPlayer(p) {
      const { data, error } = await sb.from('players').insert({ ...p, name: p.name.trim() }).select().single();
      if (error) throw friendlyError(error);
      return data as Player;
    },
    async updatePlayer(id, patch) {
      const body = { ...patch, ...(patch.name !== undefined ? { name: patch.name.trim() } : {}) };
      const { data, error } = await sb.from('players').update(body).eq('id', id).select();
      if (error) throw friendlyError(error);
      if (!data?.length) throw new Error('Could not save the changes (was the player removed?).');
      return data[0] as Player;
    },
    async archivePlayer(id) {
      const { data, error } = await sb
        .from('players')
        .update({ archived_at: new Date().toISOString() })
        .eq('id', id)
        .select();
      if (error) throw friendlyError(error);
      if (!data?.length) throw new Error('Could not remove this player (already removed?).');
    },
    async spinWheel(playerId) {
      const { data, error } = await sb.rpc('spin_wheel', { p_player: playerId });
      if (error) throw spinError(error.message);
      const spin = data as WheelSpin;
      return { ...spin, bonus: Number(spin.bonus) };
    },
    async addGame(g) {
      // `fun` nur mitschicken, wenn gesetzt: normale Spiele bleiben exakt wie bisher
      const { fun, ...rest } = g;
      const { data, error } = await sb.from('games').insert(fun ? g : rest).select().single();
      if (error) throw friendlyError(error);
      return data as Game;
    },
    async deleteGame(id) {
      const { data, error } = await sb
        .from('games')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
        .select();
      if (error) throw friendlyError(error);
      if (!data?.length) throw new Error('Could not delete this match (already deleted?).');
    },
    subscribe(onChange) {
      // Leichtgewichtig: alle 30 s und beim Zurückkehren in den Tab neu laden.
      const iv = setInterval(onChange, 30_000);
      const vis = () => document.visibilityState === 'visible' && onChange();
      document.addEventListener('visibilitychange', vis);
      return () => {
        clearInterval(iv);
        document.removeEventListener('visibilitychange', vis);
      };
    },
  };
}

const DEMO_KEY = 'kicker-demo-v1';
function demoApi(): Api {
  const read = (): LeagueData => {
    try {
      const raw = localStorage.getItem(DEMO_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      /* ignore */
    }
    return demoData();
  };
  let state = read();
  const save = () => {
    try {
      localStorage.setItem(DEMO_KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  };
  const id = () => crypto.randomUUID();
  const now = () => new Date().toISOString();
  return {
    demo: true,
    async load() {
      return { ...structuredClone(state), spins: structuredClone(state.spins ?? []), wheelReady: true };
    },
    async addLab(name) {
      if (state.labs.some((l) => l.name.toLowerCase() === name.trim().toLowerCase()))
        throw new Error('That lab already exists.');
      const lab = { id: id(), name: name.trim(), created_at: now() };
      state.labs.push(lab);
      save();
      return lab;
    },
    async addPlayer(p) {
      if (state.players.some((x) => x.name.toLowerCase() === p.name.trim().toLowerCase()))
        throw new Error('That name is already taken – please pick another one.');
      const player = { ...p, name: p.name.trim(), id: id(), created_at: now(), archived_at: null };
      state.players.push(player);
      save();
      return player;
    },
    async updatePlayer(pid, patch) {
      const pl = state.players.find((x) => x.id === pid && !x.archived_at);
      if (!pl) throw new Error('Player not found.');
      const nm = patch.name?.trim();
      if (nm !== undefined && state.players.some((x) => x.id !== pid && !x.archived_at && x.name.toLowerCase() === nm.toLowerCase()))
        throw new Error('That name is already taken – please pick another one.');
      Object.assign(pl, patch, nm !== undefined ? { name: nm } : {});
      save();
      return { ...pl };
    },
    async archivePlayer(pid) {
      const pl = state.players.find((x) => x.id === pid);
      if (!pl) throw new Error('Player not found.');
      pl.archived_at = now();
      save();
    },
    async spinWheel(playerId) {
      if (!isAdventOpen()) throw spinError('ADVENT_CLOSED');
      const today = berlinDate();
      state.spins ??= [];
      if (state.spins.some((s) => s.player_id === playerId && s.spin_date === today)) throw spinError('ALREADY_SPUN');
      const spin = { id: id(), player_id: playerId, spin_date: today, bonus: drawPrize(), created_at: now() };
      state.spins.push(spin);
      save();
      return spin;
    },
    async addGame(g) {
      const game = { ...g, id: id(), created_at: now(), deleted_at: null };
      state.games.push(game);
      save();
      return game;
    },
    async deleteGame(gid) {
      const g = state.games.find((x) => x.id === gid);
      if (!g) throw new Error('Match not found.');
      g.deleted_at = now();
      save();
    },
    subscribe() {
      return () => {};
    },
  };
}

export function resetDemo() {
  try {
    localStorage.removeItem(DEMO_KEY);
  } catch {
    /* ignore */
  }
}

export const api: Api = url && key ? supabaseApi(createClient(url, key)) : demoApi();
