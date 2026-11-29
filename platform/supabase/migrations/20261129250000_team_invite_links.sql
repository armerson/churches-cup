-- Closes a real gap: is_org_participant() only ever recognised an org
-- role or a TEAM MANAGER — an ordinary player or supporter with no
-- management role had no route into that org's community at all. A
-- team manager can now share one durable invite link; anyone who
-- follows it while signed in joins that team's community as a
-- "supporter" (no roster/schedule/profile-editing rights — just
-- community participation), which is deliberately "controlled" rather
-- than an open join-any-org signup: it only works for someone a real
-- team manager chose to hand the link to.

-- One link per team, not a one-time-use code — a manager shares it
-- broadly with their own squad/parents/supporters, and regenerating it
-- (same row, new token) is how a leaked link gets invalidated, rather
-- than needing to track many individual invite codes.
create table public.team_invite_links (
  team_id uuid primary key references public.teams(id) on delete cascade,
  token text not null unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.team_invite_links enable row level security;

-- Deliberately NO public/authenticated SELECT policy at all — if there
-- were one, `select * from team_invite_links` would hand out every
-- team's token to anyone, not just the one a caller already holds.
-- Resolving a token to a team happens only through
-- get_team_by_invite_token() below (SECURITY DEFINER, looks up by the
-- exact token a caller already has from the URL — never lists them).
create policy "team managers manage their own invite link"
  on public.team_invite_links for all
  using (public.manages_team(team_id))
  with check (public.manages_team(team_id));

grant select, insert, update, delete on public.team_invite_links to authenticated;

-- Supporter status: the actual "controlled community membership" this
-- grants. No roster/schedule/profile rights — just an org_participant
-- path alongside manages_team(). A user can see and remove (leave)
-- their own rows directly; a team manager can see who's joined their
-- own team; nobody can INSERT directly (see the no-insert-grant note
-- below) — joining only ever happens through join_team_via_invite().
create table public.team_supporters (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);

alter table public.team_supporters enable row level security;

create policy "users view and leave their own supporter membership"
  on public.team_supporters for select
  using (user_id = auth.uid());

create policy "users leave their own supporter membership"
  on public.team_supporters for delete
  using (user_id = auth.uid());

create policy "team managers view their own team's supporters"
  on public.team_supporters for select
  using (public.manages_team(team_id));

-- Deliberately NO INSERT grant for authenticated at all: if there were
-- one, a plain "user_id = auth.uid()" WITH CHECK would let anyone add
-- themselves as a supporter of ANY team with no invite link involved
-- whatsoever, defeating the entire point of this being
-- invite-controlled rather than open signup. The only INSERT path is
-- join_team_via_invite()'s SECURITY DEFINER insert below.
grant select, delete on public.team_supporters to authenticated;

-- Public-facing lookup for the /invite/[token] landing page — shows
-- "Join <team>'s community?" before anyone commits to anything. Safe
-- to expose broadly: it only ever resolves the EXACT token a caller
-- already has (from the URL), never enumerates teams or tokens.
create or replace function public.get_team_by_invite_token(p_token text)
returns table(team_id uuid, team_name text)
language sql
stable
security definer
set search_path = public
as $$
  select t.id, t.name
  from public.team_invite_links l
  join public.teams t on t.id = l.team_id
  where l.token = p_token;
$$;

grant execute on function public.get_team_by_invite_token(text) to authenticated, anon;

-- The actual join — requires a signed-in caller (auth.uid() is null
-- for anon, and the insert's not-null team_supporters.user_id column
-- would reject that anyway, but checking explicitly gives a real error
-- message instead of a bare constraint violation).
create or replace function public.join_team_via_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to join a team''s community';
  end if;

  select team_id into v_team_id from public.team_invite_links where token = p_token;
  if v_team_id is null then
    raise exception 'That invite link is no longer valid';
  end if;

  insert into public.team_supporters (team_id, user_id)
  values (v_team_id, auth.uid())
  on conflict (team_id, user_id) do nothing;

  return v_team_id;
end;
$$;

grant execute on function public.join_team_via_invite(text) to authenticated;

-- Extends is_org_participant() (20261129210000) with the one new path
-- this migration adds: a supporter of a team with an active
-- (non-withdrawn/cancelled — same bar 20261129220000 already applies
-- to managers) registration in one of the org's tournaments.
create or replace function public.is_org_participant(p_org_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select
    public.has_org_role(p_org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
    or exists (
      select 1
      from public.registrations r
      join public.tournaments t on t.id = r.tournament_id
      where t.org_id = p_org_id
        and r.status not in ('withdrawn', 'cancelled')
        and public.manages_team(r.team_id)
    )
    or exists (
      select 1
      from public.team_supporters ts
      join public.registrations r on r.team_id = ts.team_id
      join public.tournaments t on t.id = r.tournament_id
      where t.org_id = p_org_id
        and r.status not in ('withdrawn', 'cancelled')
        and ts.user_id = auth.uid()
    );
$$;
