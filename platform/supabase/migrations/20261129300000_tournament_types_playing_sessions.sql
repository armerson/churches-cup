-- Tournament types + Playing Sessions, slice 1.
--
-- A tournament is now explicitly one of three types, chosen first when
-- an organiser creates it:
--   single_day — today's flow, unchanged. Its one "session" is still
--                described by starts_at + settings.schedule's start/end
--                times, so no playing_sessions rows are needed (or
--                created) for it yet.
--   multi_day  — one playing_sessions row per calendar date
--                (session_date set, weekday null).
--   weekly     — any set of recurring weekdays across a season
--                (starts_at..ends_at), one playing_sessions row per
--                weekday (weekday set, session_date null), each with
--                its own hours.
--
-- Later slices hang stage assignment, pitch availability, team
-- availability, excluded dates and the allocator off this same table,
-- so all three tournament types share one scheduling model rather than
-- each getting its own engine.
alter table public.tournaments
  add column tournament_type text not null default 'single_day'
  check (tournament_type in ('single_day', 'multi_day', 'weekly'));

create table public.playing_sessions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  -- Exactly one of these is set: a specific date (multi_day) or an ISO
  -- weekday, 1 = Monday .. 7 = Sunday (weekly).
  session_date date,
  weekday smallint check (weekday between 1 and 7),
  start_time time not null,
  end_time time not null,
  label text,
  created_at timestamptz not null default now(),
  constraint playing_sessions_date_xor_weekday check ((session_date is null) <> (weekday is null)),
  constraint playing_sessions_end_after_start check (end_time > start_time)
);

create index playing_sessions_tournament_idx on public.playing_sessions(tournament_id);
-- A weekly tournament plays each weekday at most once; a multi-day one
-- has at most one session per date. Partial unique indexes because the
-- other column is null for each kind.
create unique index playing_sessions_unique_date
  on public.playing_sessions(tournament_id, session_date) where session_date is not null;
create unique index playing_sessions_unique_weekday
  on public.playing_sessions(tournament_id, weekday) where weekday is not null;

alter table public.playing_sessions enable row level security;

-- Same visibility as the tournament itself: anyone who can see the
-- tournament row can see when it plays. Mirrors the notices policy.
create policy "playing sessions follow their tournament's visibility"
  on public.playing_sessions for select
  using (exists (
    select 1 from public.tournaments t
    where t.id = playing_sessions.tournament_id
      and (t.is_public or public.has_org_role(t.org_id, array[
        'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
      ]))
  ));

create policy "tournament admins manage playing sessions"
  on public.playing_sessions for all
  using (public.administers_tournament(tournament_id))
  with check (public.administers_tournament(tournament_id));

grant select, insert, update, delete on public.playing_sessions to authenticated;
-- anon still goes through the tournaments table's own restrictive
-- "published tournaments only" policy inside the EXISTS above, so a
-- draft tournament's sessions stay hidden from signed-out visitors.
grant select on public.playing_sessions to anon;
-- anon's grant on tournaments is column-restricted
-- (20261129075449_public_tournament_browsing.sql), and
-- getTournamentBySlug() now selects tournament_type for public pages.
grant select (tournament_type) on public.tournaments to anon;
