export interface Lab {
  id: string;
  name: string;
  created_at: string;
}

export type Mood = 'happy' | 'funny' | 'relaxed' | 'cool' | 'angry' | 'surprised' | 'sad';

/** Auswahl bei der Registrierung (nur Adventurer/Comic). null = alter Avatar, nur Stil + Seed. */
export interface AvatarOptions {
  skinColor: string;
  hairColor: string;
  mood: Mood;
}

export interface Player {
  id: string;
  name: string;
  lab_id: string | null;
  avatar_style: string;
  avatar_seed: string;
  avatar_options: AvatarOptions | null;
  created_at: string;
  /** gesetzt = Spieler wurde entfernt (Historie bleibt) */
  archived_at: string | null;
}

/** 2v1: genau ein Team ist zu zweit (welches, ergibt sich aus red_2/blue_2). */
export type Mode = '1v1' | '2v2' | '2v1';
/** Intern/DB-Namen bleiben aus Kompatibilität: 'red' = Team Black, 'blue' = Team White. */
export type Side = 'red' | 'blue';

export interface Game {
  id: string;
  created_at: string;
  mode: Mode;
  red_1: string;
  red_2: string | null;
  blue_1: string;
  blue_2: string | null;
  score_red: number;
  score_blue: number;
  /** gesetzt = Spiel wurde gelöscht (bleibt im Backup, zählt nicht mehr) */
  deleted_at: string | null;
  /** Spaß-Spiel: zählt für Siege/Tore, aber nicht für die LK. Fehlt bei Spielen vor supabase/2v1.sql. */
  fun?: boolean;
}

export type NewGame = Omit<Game, 'id' | 'created_at' | 'deleted_at'>;

/** Ein Dreh am Adventskalender-Glücksrad (höchstens einer pro Spieler und Tag). */
export interface WheelSpin {
  id: string;
  player_id: string;
  /** YYYY-MM-DD in deutscher Zeit */
  spin_date: string;
  /** gewonnene LK (0 bis 1) */
  bonus: number;
  created_at: string;
}
