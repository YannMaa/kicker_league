-- =====================================================================
--  Spielmodus 2 vs 1 + Spaß-Modus (zählt nicht für die LK)
--  Ausführen: Supabase Dashboard → SQL Editor → New query → alles einfügen → Run
--  NUR diese Datei ausführen. Sie löscht und ändert KEINE Daten:
--   - neue Spalte games.fun (alle bestehenden Spiele: false = zählt wie bisher für die LK)
--   - zwei Prüfregeln von games werden durch erweiterte Versionen ersetzt
--     (alles bisher Erlaubte bleibt erlaubt, dazu 2v1)
--  Läuft als eine Transaktion: entweder alles oder nichts. Mehrfaches Ausführen ist unbedenklich.
-- =====================================================================
begin;

alter table public.games add column if not exists fun boolean not null default false;

alter table public.games drop constraint if exists games_mode_check;
alter table public.games add constraint games_mode_check check (mode in ('1v1', '2v2', '2v1'));

alter table public.games drop constraint if exists mode_matches_players;
alter table public.games add constraint mode_matches_players check (
  (mode = '1v1' and red_2 is null and blue_2 is null) or
  (mode = '2v2' and red_2 is not null and blue_2 is not null) or
  (mode = '2v1' and ((red_2 is null) <> (blue_2 is null)))
);

grant insert (mode, red_1, red_2, blue_1, blue_2, score_red, score_blue, fun) on public.games to anon, authenticated;

commit;

notify pgrst, 'reload schema';  -- Supabase-API kennt die neue Spalte sofort

-- Kontrolle: Zeilenzahlen (sollten zum letzten Backup passen) und neue Spalte
select (select count(*) from public.players) as players,
       (select count(*) from public.labs)    as labs,
       (select count(*) from public.games)   as games,
       (select count(*) from public.wheel_spins) as wheel_spins,
       (select count(*) from public.games where fun) as fun_games;
