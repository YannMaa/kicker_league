-- =====================================================================
--  Adventskalender-Aktion (Glücksrad)
--  Ausführen: Supabase Dashboard → SQL Editor → New query → alles einfügen → Run
--  NUR diese Datei ausführen. Sie legt eine neue Tabelle und eine Funktion an und
--  verändert oder löscht NICHTS an labs, players und games. Mehrfaches Ausführen ist unbedenklich.
--  (Bei einer Wiederherstellung: erst schema.sql, dann diese Datei.)
-- =====================================================================

create table if not exists public.wheel_spins (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players(id) on delete restrict,
  spin_date   date not null,                       -- Tag in deutscher Zeit
  bonus       numeric(2,1) not null check (bonus between 0 and 1),  -- gewonnene LK
  created_at  timestamptz not null default now(),
  constraint one_spin_per_day unique (player_id, spin_date)
);

alter table public.wheel_spins enable row level security;
drop policy if exists "read spins" on public.wheel_spins;
create policy "read spins" on public.wheel_spins for select to anon, authenticated using (true);

-- Die Website darf nur lesen. Schreiben geht ausschließlich über die Funktion unten.
revoke all on public.wheel_spins from anon, authenticated;
grant select on public.wheel_spins to anon, authenticated;
grant all on public.wheel_spins to service_role;   -- Backup / Restore

-- Ein Dreh: Datum und Ergebnis bestimmt die Datenbank, nicht das Handy.
-- Gewinnchancen (identisch zu src/lib/advent.ts): 0:18 %, 0.1:22 %, 0.2:25 %, 0.3:18 %, 0.5:12 %, 1.0:5 %
create or replace function public.spin_wheel(p_player uuid)
returns public.wheel_spins
language plpgsql
security definer
set search_path = ''
as $$
declare
  today  date := (now() at time zone 'Europe/Berlin')::date;
  r      double precision := random();
  win    numeric(2,1);
  result public.wheel_spins;
begin
  if today < date '2026-12-01' or today > date '2026-12-24' then
    raise exception 'ADVENT_CLOSED';
  end if;
  if not exists (select 1 from public.players where id = p_player and archived_at is null) then
    raise exception 'PLAYER_NOT_FOUND';
  end if;
  win := case
    when r < 0.18 then 0.0
    when r < 0.40 then 0.1
    when r < 0.65 then 0.2
    when r < 0.83 then 0.3
    when r < 0.95 then 0.5
    else 1.0
  end;
  insert into public.wheel_spins (player_id, spin_date, bonus)
  values (p_player, today, win)
  on conflict on constraint one_spin_per_day do nothing
  returning * into result;
  if result.id is null then
    raise exception 'ALREADY_SPUN';
  end if;
  return result;
end;
$$;

revoke all on function public.spin_wheel(uuid) from public;
grant execute on function public.spin_wheel(uuid) to anon, authenticated;

notify pgrst, 'reload schema';  -- Supabase-API kennt die neue Tabelle sofort

-- Kontrolle: Zeilenzahlen (sollten zum letzten Backup passen)
select (select count(*) from public.players) as players,
       (select count(*) from public.labs)    as labs,
       (select count(*) from public.games)   as games,
       (select count(*) from public.wheel_spins) as wheel_spins;
