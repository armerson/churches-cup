-- Team profiles: a permanent, public page per team — bio, crest, and a
-- follow relationship — separate from `teams` itself (which stays the
-- bare id/name/created_by every fixture/registration already
-- references) so this is purely additive, no existing query shape
-- changes.
create table public.team_profiles (
  team_id uuid primary key references public.teams(id) on delete cascade,
  bio text,
  crest_url text,
  founded_year int,
  home_venue text,
  updated_at timestamptz not null default now()
);

alter table public.team_profiles enable row level security;

-- Same visibility as `teams` itself ("teams are publicly readable") —
-- a bio/crest is no more sensitive than the team name already is.
create policy "team profiles are publicly readable"
  on public.team_profiles for select
  using (true);

create policy "team managers edit their own team's profile"
  on public.team_profiles for all
  using (public.manages_team(team_id))
  with check (public.manages_team(team_id));

grant select, insert, update, delete on public.team_profiles to authenticated;
-- The "publicly readable" policy above means nothing without this —
-- RLS only restricts rows once a base GRANT already allows the
-- operation at all (see AGENTS.md's "blind spot" note); caught by
-- testing this migration with a real `anon` role query, not just read
-- as SQL text.
grant select on public.team_profiles to anon;

-- Following: who's interested in a team, for year-round engagement
-- beyond tournament days. Deliberately NOT publicly readable row by
-- row (see `blocks`' own reasoning in 20261129210000 for the same
-- shape of decision) — a follow is a private signal about what a user
-- is interested in, not something every other visitor should be able
-- to browse. A public follower COUNT is still useful on a team's
-- profile page, so get_follower_count() below provides that via
-- SECURITY DEFINER aggregation, the same "aggregate function, never a
-- raw row read" pattern get_poll_tally() already established.
create table public.team_follows (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table public.team_follows enable row level security;

create policy "users manage their own follows"
  on public.team_follows for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, delete on public.team_follows to authenticated;

create or replace function public.get_follower_count(p_team_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select count(*) from public.team_follows where team_id = p_team_id;
$$;

grant execute on function public.get_follower_count(uuid) to authenticated, anon;
