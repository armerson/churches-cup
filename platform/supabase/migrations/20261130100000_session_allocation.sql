-- Playing Sessions, slice 2: which sessions each stage may use, how a
-- stage's fixtures are spread across them, and which pitches each
-- session has. lib/session-scheduler.ts reads these to build a calendar.

-- A label for where a session is played (a weekly league might use a
-- different ground on Tuesdays than on Thursdays). Display only; pitch
-- availability below is what the scheduler actually uses.
alter table public.playing_sessions add column venue text;

-- Which of the tournament's pitches are available in a session. No rows
-- for a session means "all the tournament's pitches".
create table public.playing_session_pitches (
  session_id uuid not null references public.playing_sessions(id) on delete cascade,
  pitch_id uuid not null references public.pitches(id) on delete cascade,
  primary key (session_id, pitch_id)
);

-- Which sessions a competition (stage) may use, e.g. the group stage on
-- Tuesday and Thursday nights, the knockout rounds on a separate
-- evening, the final on its own night. No rows means "any session".
create table public.competition_sessions (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  session_id uuid not null references public.playing_sessions(id) on delete cascade,
  primary key (competition_id, session_id)
);

-- How a competition's fixtures are spread over its sessions:
--   flexible — any of its sessions, earliest free slot first.
--   fixed    — each group always plays on the same session
--              (competition_group_sessions below).
--   rotating — groups take turns across the competition's sessions
--              round by round.
--   manual   — the scheduler leaves it alone; set times per fixture.
alter table public.competitions
  add column session_allocation text not null default 'flexible'
  check (session_allocation in ('flexible', 'fixed', 'rotating', 'manual'));

create table public.competition_group_sessions (
  competition_id uuid not null references public.competitions(id) on delete cascade,
  group_label text not null,
  session_id uuid not null references public.playing_sessions(id) on delete cascade,
  primary key (competition_id, group_label)
);

alter table public.playing_session_pitches enable row level security;
alter table public.competition_sessions enable row level security;
alter table public.competition_group_sessions enable row level security;

-- Organiser-side configuration: readable by the org's people (same set
-- that can see a private tournament's fixtures), written only by
-- tournament admins. WITH CHECK also pins every row to a single
-- tournament, so a session from one tournament can never be attached
-- to a pitch or competition from another.
create policy "org members read session pitches"
  on public.playing_session_pitches for select
  using (exists (
    select 1 from public.playing_sessions s join public.tournaments t on t.id = s.tournament_id
    where s.id = playing_session_pitches.session_id
      and public.has_org_role(t.org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
  ));
create policy "tournament admins manage session pitches"
  on public.playing_session_pitches for all
  using (exists (
    select 1 from public.playing_sessions s
    where s.id = playing_session_pitches.session_id and public.administers_tournament(s.tournament_id)
  ))
  with check (exists (
    select 1 from public.playing_sessions s join public.pitches p on p.tournament_id = s.tournament_id
    where s.id = playing_session_pitches.session_id and p.id = playing_session_pitches.pitch_id
      and public.administers_tournament(s.tournament_id)
  ));

create policy "org members read competition sessions"
  on public.competition_sessions for select
  using (exists (
    select 1 from public.competitions c join public.tournaments t on t.id = c.tournament_id
    where c.id = competition_sessions.competition_id
      and public.has_org_role(t.org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
  ));
create policy "tournament admins manage competition sessions"
  on public.competition_sessions for all
  using (exists (
    select 1 from public.competitions c
    where c.id = competition_sessions.competition_id and public.administers_tournament(c.tournament_id)
  ))
  with check (exists (
    select 1 from public.competitions c join public.playing_sessions s on s.tournament_id = c.tournament_id
    where c.id = competition_sessions.competition_id and s.id = competition_sessions.session_id
      and public.administers_tournament(c.tournament_id)
  ));

create policy "org members read group sessions"
  on public.competition_group_sessions for select
  using (exists (
    select 1 from public.competitions c join public.tournaments t on t.id = c.tournament_id
    where c.id = competition_group_sessions.competition_id
      and public.has_org_role(t.org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
  ));
create policy "tournament admins manage group sessions"
  on public.competition_group_sessions for all
  using (exists (
    select 1 from public.competitions c
    where c.id = competition_group_sessions.competition_id and public.administers_tournament(c.tournament_id)
  ))
  with check (exists (
    select 1 from public.competitions c join public.playing_sessions s on s.tournament_id = c.tournament_id
    where c.id = competition_group_sessions.competition_id and s.id = competition_group_sessions.session_id
      and public.administers_tournament(c.tournament_id)
  ));

grant select, insert, update, delete on public.playing_session_pitches to authenticated;
grant select, insert, update, delete on public.competition_sessions to authenticated;
grant select, insert, update, delete on public.competition_group_sessions to authenticated;
-- No new anon grant needed for playing_sessions.venue: slice 1 granted
-- anon whole-table SELECT on playing_sessions, which covers new columns.
-- competitions.session_allocation is organiser configuration and stays
-- out of anon's column-restricted competitions grant on purpose.
