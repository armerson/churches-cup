-- Core multi-organisation tournament schema (Phase 1 foundation).
--
-- Design notes:
-- - Every tenant-scoped table carries (directly or via its parent) an
--   org_id, and RLS enforces isolation through that column — see the
--   has_org_role()/is_platform_admin() helpers below.
-- - Team contact details (email/phone) are split into team_contacts,
--   separately RLS-protected, so a public tournament page can list team
--   names without exposing a parent/manager's personal contact details.
-- - `fixtures`/`scores` are intentionally generic (round as text,
--   group_label as text) — the scheduling engine (brackets-manager)
--   generates the shape; this schema just stores the result, it doesn't
--   encode any one bracket format.
-- - churches-cup's historical 2026 results are migrated into this schema
--   in a later, separate migration/script — this file only creates
--   structure.

create extension if not exists pgcrypto;

-- ── Organisations & platform-level roles ────────────────────────────────────

create table if not exists public.organisations (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    slug text not null unique,
    logo_url text,
    created_at timestamptz not null default now()
);

create table if not exists public.platform_admins (
    user_id uuid primary key references auth.users(id) on delete cascade,
    created_at timestamptz not null default now()
);

-- One row per authenticated user, mirroring auth.users (display info only —
-- never store anything here that a public tournament page could leak).
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text,
    avatar_url text,
    created_at timestamptz not null default now()
);

-- Org-scoped roles. 'spectator' deliberately has no row here — spectators
-- are just anyone without a membership, including anonymous visitors.
create table if not exists public.memberships (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organisations(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    role text not null check (role in (
        'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
    )),
    created_at timestamptz not null default now(),
    unique (org_id, user_id, role)
);

-- ── Teams ────────────────────────────────────────────────────────────────────

-- Team identity is intentionally org-independent: a team can be entered
-- into tournaments run by organisations it has no other relationship to.
create table if not exists public.teams (
    id uuid primary key default gen_random_uuid(),
    name text not null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

-- Split from `teams` so public tournament pages can list team names
-- without exposing a manager's personal contact details.
create table if not exists public.team_contacts (
    team_id uuid primary key references public.teams(id) on delete cascade,
    contact_name text,
    contact_email text,
    contact_phone text,
    updated_at timestamptz not null default now()
);

-- Grants management rights over one team (replaces churches-cup's
-- shared-PIN model with real per-user accounts). A team's creator is
-- always implicitly a manager; this table is for adding others.
create table if not exists public.team_managers (
    team_id uuid not null references public.teams(id) on delete cascade,
    user_id uuid not null references auth.users(id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (team_id, user_id)
);

-- ── Tournaments ──────────────────────────────────────────────────────────────

create table if not exists public.tournaments (
    id uuid primary key default gen_random_uuid(),
    org_id uuid not null references public.organisations(id) on delete cascade,
    name text not null,
    slug text not null,
    format text not null default 'custom',
    age_category text,
    starts_at date,
    ends_at date,
    venue jsonb not null default '{}'::jsonb,
    settings jsonb not null default '{}'::jsonb,
    is_public boolean not null default true,
    -- app-exclusive early access (brief §6): registration windows are
    -- enforced server-side by registration-write policies/functions, not
    -- just by hiding a button client-side.
    app_registration_opens_at timestamptz,
    website_registration_opens_at timestamptz,
    registration_closes_at timestamptz,
    max_teams int,
    status text not null default 'draft' check (status in (
        'draft', 'registration_open', 'in_progress', 'completed', 'archived'
    )),
    -- Placeholder for per-tournament public-visibility rules (e.g. league
    -- rules forbidding published scores for junior age groups). Enforcing
    -- this per age-group/competition needs more granularity than one flag
    -- gives — revisit once real age-category data exists.
    suppress_public_results boolean not null default false,
    created_at timestamptz not null default now(),
    unique (org_id, slug)
);

create table if not exists public.competitions (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null references public.tournaments(id) on delete cascade,
    name text not null,
    format text not null default 'knockout' check (format in (
        'round_robin', 'knockout', 'groups_then_knockout'
    )),
    created_at timestamptz not null default now()
);

create table if not exists public.pitches (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null references public.tournaments(id) on delete cascade,
    name text not null,
    colour text,
    created_at timestamptz not null default now()
);

-- ── Registration & payments ─────────────────────────────────────────────────

create table if not exists public.registrations (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null references public.tournaments(id) on delete cascade,
    team_id uuid not null references public.teams(id) on delete cascade,
    competition_id uuid references public.competitions(id) on delete set null,
    group_label text,
    status text not null default 'pending' check (status in (
        'pending', 'reserved', 'confirmed', 'waitlisted', 'withdrawn', 'cancelled'
    )),
    registered_by uuid references auth.users(id) on delete set null,
    -- Temporary hold during checkout (brief §7/§6) — a background job (or a
    -- check in the read path) expires unpaid reservations past this time.
    reservation_expires_at timestamptz,
    created_at timestamptz not null default now(),
    unique (tournament_id, team_id)
);

create table if not exists public.rosters (
    id uuid primary key default gen_random_uuid(),
    registration_id uuid not null references public.registrations(id) on delete cascade,
    player_name text not null,
    shirt_number int,
    created_at timestamptz not null default now()
);

create table if not exists public.payments (
    id uuid primary key default gen_random_uuid(),
    registration_id uuid not null references public.registrations(id) on delete cascade,
    provider text not null default 'stripe',
    provider_ref text,
    amount_cents int not null,
    currency text not null default 'gbp',
    status text not null default 'pending' check (status in (
        'pending', 'paid', 'failed', 'refunded', 'cancelled'
    )),
    idempotency_key text unique,
    created_at timestamptz not null default now()
);

-- ── Fixtures & scores ────────────────────────────────────────────────────────

create table if not exists public.fixtures (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null references public.tournaments(id) on delete cascade,
    competition_id uuid references public.competitions(id) on delete set null,
    round text,
    group_label text,
    team1_registration_id uuid references public.registrations(id) on delete set null,
    team2_registration_id uuid references public.registrations(id) on delete set null,
    pitch_id uuid references public.pitches(id) on delete set null,
    scheduled_at timestamptz,
    status text not null default 'scheduled' check (status in (
        'scheduled', 'in_progress', 'completed', 'postponed', 'cancelled'
    )),
    created_at timestamptz not null default now()
);

create table if not exists public.scores (
    id uuid primary key default gen_random_uuid(),
    fixture_id uuid not null unique references public.fixtures(id) on delete cascade,
    score1 int,
    score2 int,
    pen_score1 int,
    pen_score2 int,
    scorers1 jsonb not null default '[]'::jsonb,
    scorers2 jsonb not null default '[]'::jsonb,
    status text not null default 'pending' check (status in (
        'pending', 'confirmed', 'disputed'
    )),
    submitted_by uuid references auth.users(id) on delete set null,
    confirmed_by uuid references auth.users(id) on delete set null,
    dispute_note text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.notices (
    id uuid primary key default gen_random_uuid(),
    tournament_id uuid not null references public.tournaments(id) on delete cascade,
    message text not null,
    created_by uuid references auth.users(id) on delete set null,
    created_at timestamptz not null default now()
);

create table if not exists public.audit_log (
    id uuid primary key default gen_random_uuid(),
    org_id uuid references public.organisations(id) on delete set null,
    actor_user_id uuid references auth.users(id) on delete set null,
    action text not null,
    entity_type text not null,
    entity_id uuid,
    before jsonb,
    after jsonb,
    created_at timestamptz not null default now()
);

-- ── RLS helper functions ─────────────────────────────────────────────────────
-- security definer + explicit search_path: these read across RLS boundaries
-- on purpose (that's the point of a helper), so search_path is pinned to
-- stop a malicious search_path substitution from hijacking the lookup.

create or replace function public.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
    select exists (
        select 1 from public.platform_admins where user_id = auth.uid()
    );
$$;

create or replace function public.has_org_role(p_org_id uuid, p_roles text[])
returns boolean
language sql stable security definer
set search_path = public
as $$
    select
        public.is_platform_admin()
        or exists (
            select 1 from public.memberships m
            where m.org_id = p_org_id
              and m.user_id = auth.uid()
              and m.role = any(p_roles)
        );
$$;

create or replace function public.manages_team(p_team_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select
        public.is_platform_admin()
        or exists (
            select 1 from public.teams t
            where t.id = p_team_id and t.created_by = auth.uid()
        )
        or exists (
            select 1 from public.team_managers tm
            where tm.team_id = p_team_id and tm.user_id = auth.uid()
        );
$$;

-- True if the caller administers the tournament this fixture/registration
-- belongs to (org_admin or tournament_admin of its org).
create or replace function public.administers_tournament(p_tournament_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
    select public.has_org_role(
        (select org_id from public.tournaments where id = p_tournament_id),
        array['org_admin', 'tournament_admin']
    );
$$;

-- ── Row Level Security ───────────────────────────────────────────────────────

alter table public.organisations enable row level security;
alter table public.platform_admins enable row level security;
alter table public.profiles enable row level security;
alter table public.memberships enable row level security;
alter table public.teams enable row level security;
alter table public.team_contacts enable row level security;
alter table public.team_managers enable row level security;
alter table public.tournaments enable row level security;
alter table public.competitions enable row level security;
alter table public.pitches enable row level security;
alter table public.registrations enable row level security;
alter table public.rosters enable row level security;
alter table public.payments enable row level security;
alter table public.fixtures enable row level security;
alter table public.scores enable row level security;
alter table public.notices enable row level security;
alter table public.audit_log enable row level security;

-- Organisations: public directory (brief §12 tournament discovery browses
-- by organisation), but only a platform admin creates/edits one in Phase 1
-- (self-service organiser onboarding is a Phase 4 concern).
create policy "organisations are publicly readable"
    on public.organisations for select
    using (true);

create policy "only platform admins manage organisations"
    on public.organisations for all
    using (public.is_platform_admin())
    with check (public.is_platform_admin());

create policy "only platform admins manage platform_admins"
    on public.platform_admins for all
    using (public.is_platform_admin())
    with check (public.is_platform_admin());

create policy "users manage their own profile"
    on public.profiles for all
    using (id = auth.uid())
    with check (id = auth.uid());

create policy "profiles are publicly readable"
    on public.profiles for select
    using (true);

create policy "members see their org's memberships"
    on public.memberships for select
    using (
        user_id = auth.uid()
        or public.has_org_role(org_id, array['org_admin', 'tournament_admin'])
    );

create policy "org_admins manage their org's memberships"
    on public.memberships for all
    using (public.has_org_role(org_id, array['org_admin']))
    with check (public.has_org_role(org_id, array['org_admin']));

-- Teams: names are public (tournament pages list entrants); any signed-in
-- user can register a team; only its manager(s) or a relevant admin edit it.
create policy "teams are publicly readable"
    on public.teams for select
    using (true);

create policy "signed-in users create teams"
    on public.teams for insert
    with check (auth.uid() is not null);

create policy "team managers update their team"
    on public.teams for update
    using (public.manages_team(id))
    with check (public.manages_team(id));

create policy "team managers and platform admins delete teams"
    on public.teams for delete
    using (public.manages_team(id));

-- Team contacts: never public. Visible only to the team's own managers and
-- to admins of a tournament that team is actually registered in.
create policy "team contacts visible to managers and tournament admins"
    on public.team_contacts for select
    using (
        public.manages_team(team_id)
        or exists (
            select 1 from public.registrations r
            where r.team_id = team_contacts.team_id
              and public.administers_tournament(r.tournament_id)
        )
    );

create policy "team managers write their team's contact details"
    on public.team_contacts for insert
    with check (public.manages_team(team_id));

create policy "team managers update their team's contact details"
    on public.team_contacts for update
    using (public.manages_team(team_id))
    with check (public.manages_team(team_id));

create policy "team managers remove their team's contact details"
    on public.team_contacts for delete
    using (public.manages_team(team_id));

create policy "team managers list is visible to managers and admins"
    on public.team_managers for select
    using (
        public.manages_team(team_id)
        or exists (
            select 1 from public.registrations r
            where r.team_id = team_managers.team_id
              and public.administers_tournament(r.tournament_id)
        )
    );

create policy "existing managers add other managers"
    on public.team_managers for insert
    with check (public.manages_team(team_id));

create policy "existing managers remove other managers"
    on public.team_managers for delete
    using (public.manages_team(team_id));

-- Tournaments: public ones are world-readable (brief §10/§12); private or
-- invitation-only ones (is_public = false) are visible only to org members.
create policy "public tournaments are readable by anyone"
    on public.tournaments for select
    using (is_public or public.has_org_role(org_id, array[
        'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
    ]));

create policy "org/tournament admins manage tournaments"
    on public.tournaments for all
    using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']))
    with check (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "competitions follow their tournament's visibility"
    on public.competitions for select
    using (exists (
        select 1 from public.tournaments t
        where t.id = competitions.tournament_id
          and (t.is_public or public.has_org_role(t.org_id, array[
              'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
          ]))
    ));

create policy "tournament admins manage competitions"
    on public.competitions for all
    using (public.administers_tournament(tournament_id))
    with check (public.administers_tournament(tournament_id));

create policy "pitches follow their tournament's visibility"
    on public.pitches for select
    using (exists (
        select 1 from public.tournaments t
        where t.id = pitches.tournament_id
          and (t.is_public or public.has_org_role(t.org_id, array[
              'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
          ]))
    ));

create policy "tournament admins manage pitches"
    on public.pitches for all
    using (public.administers_tournament(tournament_id))
    with check (public.administers_tournament(tournament_id));

-- Registrations: readable wherever the parent tournament is readable (team
-- entry lists are normally public); writable by the team's own manager
-- (self-service registration) or a tournament admin.
create policy "registrations follow their tournament's visibility"
    on public.registrations for select
    using (exists (
        select 1 from public.tournaments t
        where t.id = registrations.tournament_id
          and (t.is_public or public.has_org_role(t.org_id, array[
              'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
          ]))
    ));

create policy "team managers register their team"
    on public.registrations for insert
    with check (public.manages_team(team_id));

create policy "team managers and tournament admins update registrations"
    on public.registrations for update
    using (public.manages_team(team_id) or public.administers_tournament(tournament_id))
    with check (public.manages_team(team_id) or public.administers_tournament(tournament_id));

create policy "team managers and tournament admins withdraw registrations"
    on public.registrations for delete
    using (public.manages_team(team_id) or public.administers_tournament(tournament_id));

create policy "rosters visible to team managers and tournament admins"
    on public.rosters for select
    using (exists (
        select 1 from public.registrations r
        where r.id = rosters.registration_id
          and (public.manages_team(r.team_id) or public.administers_tournament(r.tournament_id))
    ));

create policy "team managers write their roster"
    on public.rosters for all
    using (exists (
        select 1 from public.registrations r
        where r.id = rosters.registration_id and public.manages_team(r.team_id)
    ))
    with check (exists (
        select 1 from public.registrations r
        where r.id = rosters.registration_id and public.manages_team(r.team_id)
    ));

-- Payments: never public. Visible to the paying team's manager and to
-- tournament admins; written only by server-side code (service role),
-- never directly by a client — no insert/update policy for regular users.
create policy "payments visible to payer and tournament admins"
    on public.payments for select
    using (exists (
        select 1 from public.registrations r
        where r.id = payments.registration_id
          and (public.manages_team(r.team_id) or public.administers_tournament(r.tournament_id))
    ));

-- Fixtures/scores: readable wherever the tournament is readable, subject
-- to the suppress_public_results flag for non-admins.
create policy "fixtures follow their tournament's visibility"
    on public.fixtures for select
    using (exists (
        select 1 from public.tournaments t
        where t.id = fixtures.tournament_id
          and (
              public.has_org_role(t.org_id, array[
                  'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
              ])
              or (t.is_public and not t.suppress_public_results)
          )
    ));

create policy "tournament admins manage fixtures"
    on public.fixtures for all
    using (public.administers_tournament(tournament_id))
    with check (public.administers_tournament(tournament_id));

create policy "scores follow their fixture's tournament visibility"
    on public.scores for select
    using (exists (
        select 1 from public.fixtures f
        join public.tournaments t on t.id = f.tournament_id
        where f.id = scores.fixture_id
          and (
              public.has_org_role(t.org_id, array[
                  'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
              ])
              or (t.is_public and not t.suppress_public_results)
          )
    ));

-- A score is submitted/confirmed by a manager of either team in the fixture,
-- or by a tournament admin (organiser override) — mirrors churches-cup's
-- confirm/dispute flow, now backed by real accounts instead of shared PINs.
create policy "team managers and tournament admins write scores"
    on public.scores for all
    using (exists (
        select 1 from public.fixtures f
        where f.id = scores.fixture_id
          and (
              public.administers_tournament(f.tournament_id)
              or exists (
                  select 1 from public.registrations r
                  where r.id in (f.team1_registration_id, f.team2_registration_id)
                    and public.manages_team(r.team_id)
              )
          )
    ))
    with check (exists (
        select 1 from public.fixtures f
        where f.id = scores.fixture_id
          and (
              public.administers_tournament(f.tournament_id)
              or exists (
                  select 1 from public.registrations r
                  where r.id in (f.team1_registration_id, f.team2_registration_id)
                    and public.manages_team(r.team_id)
              )
          )
    ));

create policy "notices follow their tournament's visibility"
    on public.notices for select
    using (exists (
        select 1 from public.tournaments t
        where t.id = notices.tournament_id
          and (t.is_public or public.has_org_role(t.org_id, array[
              'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
          ]))
    ));

create policy "tournament admins post notices"
    on public.notices for all
    using (public.administers_tournament(tournament_id))
    with check (public.administers_tournament(tournament_id));

-- Audit log: write-only from the app's perspective, readable only by the
-- org's own admins or a platform admin — never by ordinary members.
create policy "org admins read their audit log"
    on public.audit_log for select
    using (org_id is null and public.is_platform_admin() or public.has_org_role(org_id, array['org_admin']));

create policy "authenticated users append audit log entries"
    on public.audit_log for insert
    with check (auth.uid() is not null);

-- ── Seed data ────────────────────────────────────────────────────────────────

insert into public.organisations (name, slug)
values ('Ambassadors FC', 'ambassadors')
on conflict (slug) do nothing;
-- Auto-create a public.profiles row whenever a new auth.users row appears,
-- so every sign-up method (password, OAuth, magic link) gets one uniformly
-- instead of relying on application code to remember to create it.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, full_name)
    values (new.id, new.raw_user_meta_data ->> 'full_name')
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
-- Atomic team registration: capacity check + insert happen inside one
-- transaction, under a row lock on the tournament, so concurrent
-- registrations for the same tournament serialize instead of racing on the
-- "how many teams so far" count (brief §6: "prevent overselling ... race
-- conditions when multiple teams attempt to book simultaneously").
--
-- p_channel distinguishes app-exclusive early access from general website
-- registration (brief §6) — there's no mobile app yet, but the function is
-- ready for it: pass p_channel => 'app' once it exists.

create or replace function public.register_team_for_tournament(
    p_tournament_id uuid,
    p_team_id uuid,
    p_channel text default 'website'
)
returns public.registrations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_tournament public.tournaments%rowtype;
    v_opens_at timestamptz;
    v_count int;
    v_status text;
    v_registration public.registrations;
begin
    if p_channel not in ('website', 'app') then
        raise exception 'Invalid channel.';
    end if;

    -- Replicated here because this function runs as security definer and
    -- so bypasses the teams/registrations RLS policies entirely.
    if not public.manages_team(p_team_id) then
        raise exception 'Not authorised to register this team.';
    end if;

    select * into v_tournament
    from public.tournaments
    where id = p_tournament_id
    for update;

    if not found then
        raise exception 'Tournament not found.';
    end if;

    if v_tournament.status <> 'registration_open' then
        raise exception 'Registration is not open for this tournament.';
    end if;

    if v_tournament.registration_closes_at is not null
       and now() > v_tournament.registration_closes_at then
        raise exception 'Registration has closed.';
    end if;

    v_opens_at := case
        when p_channel = 'app' then v_tournament.app_registration_opens_at
        else coalesce(v_tournament.website_registration_opens_at, v_tournament.app_registration_opens_at)
    end;

    if v_opens_at is not null and now() < v_opens_at then
        raise exception 'Registration has not opened yet.';
    end if;

    select count(*) into v_count
    from public.registrations
    where tournament_id = p_tournament_id
      and status in ('pending', 'reserved', 'confirmed');

    v_status := case
        when v_tournament.max_teams is not null and v_count >= v_tournament.max_teams
            then 'waitlisted'
        else 'pending'
    end;

    insert into public.registrations (tournament_id, team_id, status, registered_by)
    values (p_tournament_id, p_team_id, v_status, auth.uid())
    returning * into v_registration;

    return v_registration;
exception
    when unique_violation then
        raise exception 'This team is already registered for this tournament.';
end;
$$;

grant execute on function public.register_team_for_tournament(uuid, uuid, text) to authenticated;
-- Score submit/confirm/dispute, ported from churches-cup's proven
-- Code.gs submitScore/confirmKOMatch/updateStatus flow onto the new
-- schema, now backed by real accounts instead of shared team PINs.
--
-- Tightens the blanket "team managers and tournament admins write scores"
-- policy from the core schema migration: a team manager can no longer
-- directly UPDATE an arbitrary score row (that let a manager silently
-- rewrite a confirmed result). Submission and confirm/dispute now go
-- through these two functions, which replicate churches-cup's actual
-- rules (the submitting side cannot confirm its own result); admins keep
-- direct edit/delete rights for organiser overrides.

drop policy if exists "team managers and tournament admins write scores" on public.scores;

create policy "tournament admins manage scores directly"
    on public.scores for all
    using (exists (
        select 1 from public.fixtures f
        where f.id = scores.fixture_id and public.administers_tournament(f.tournament_id)
    ))
    with check (exists (
        select 1 from public.fixtures f
        where f.id = scores.fixture_id and public.administers_tournament(f.tournament_id)
    ));

create or replace function public.submit_score(
    p_fixture_id uuid,
    p_score1 int,
    p_score2 int,
    p_scorers1 jsonb default '[]'::jsonb,
    p_scorers2 jsonb default '[]'::jsonb
)
returns public.scores
language plpgsql
security definer
set search_path = public
as $$
declare
    v_fixture public.fixtures%rowtype;
    v_team1 uuid;
    v_team2 uuid;
    v_result public.scores;
begin
    select * into v_fixture from public.fixtures where id = p_fixture_id for update;
    if not found then
        raise exception 'Fixture not found.';
    end if;

    select team_id into v_team1 from public.registrations where id = v_fixture.team1_registration_id;
    select team_id into v_team2 from public.registrations where id = v_fixture.team2_registration_id;

    if not (
        public.administers_tournament(v_fixture.tournament_id)
        or public.manages_team(v_team1)
        or public.manages_team(v_team2)
    ) then
        raise exception 'Not authorised to submit a score for this fixture.';
    end if;

    insert into public.scores (fixture_id, score1, score2, scorers1, scorers2, status, submitted_by)
    values (p_fixture_id, p_score1, p_score2, p_scorers1, p_scorers2, 'pending', auth.uid())
    returning * into v_result;

    return v_result;
exception
    when unique_violation then
        raise exception 'A score has already been submitted for this fixture.';
end;
$$;

grant execute on function public.submit_score(uuid, int, int, jsonb, jsonb) to authenticated;

-- Only the OPPONENT of the submitting team (or a tournament admin) may
-- resolve a pending score — the submitter can never confirm its own
-- result, mirroring churches-cup's Code.gs confirmKOMatch/updateStatus.
create or replace function public.resolve_score(
    p_fixture_id uuid,
    p_status text,
    p_dispute_note text default null
)
returns public.scores
language plpgsql
security definer
set search_path = public
as $$
declare
    v_fixture public.fixtures%rowtype;
    v_score public.scores%rowtype;
    v_team1 uuid;
    v_team2 uuid;
    v_is_admin boolean;
begin
    if p_status not in ('confirmed', 'disputed') then
        raise exception 'Invalid status.';
    end if;

    select * into v_fixture from public.fixtures where id = p_fixture_id;
    if not found then
        raise exception 'Fixture not found.';
    end if;

    select * into v_score from public.scores where fixture_id = p_fixture_id for update;
    if not found then
        raise exception 'No score submitted for this fixture yet.';
    end if;

    if v_score.status <> 'pending' then
        raise exception 'This score has already been resolved.';
    end if;

    select team_id into v_team1 from public.registrations where id = v_fixture.team1_registration_id;
    select team_id into v_team2 from public.registrations where id = v_fixture.team2_registration_id;

    v_is_admin := public.administers_tournament(v_fixture.tournament_id);

    if not v_is_admin then
        if auth.uid() = v_score.submitted_by then
            raise exception 'The submitting team cannot confirm its own result.';
        end if;
        if not (public.manages_team(v_team1) or public.manages_team(v_team2)) then
            raise exception 'Not authorised to resolve this fixture''s score.';
        end if;
    end if;

    update public.scores
    set status = p_status,
        dispute_note = case when p_status = 'disputed' then p_dispute_note else dispute_note end,
        confirmed_by = auth.uid(),
        updated_at = now()
    where fixture_id = p_fixture_id
    returning * into v_score;

    return v_score;
end;
$$;

grant execute on function public.resolve_score(uuid, text, text) to authenticated;
-- Support for knockout bracket progression. Unlike round-robin, a
-- knockout round's pairings depend on the previous round's results, so
-- generating a bracket doesn't fully determine every fixture up front —
-- later rounds start as "TBD vs TBD" and get filled in as earlier rounds
-- are confirmed.
--
-- The actual bracket-progression logic (propagating a winner through an
-- arbitrary single/double-elimination topology) lives in brackets-manager,
-- a JS library — Postgres can't run it. bracket_stages stores that
-- library's own serialized state (one row per competition) so the app
-- layer can rehydrate an in-memory instance, feed it a confirmed result,
-- and read back which newly-resolved matches to sync into `fixtures`.

alter table public.fixtures add column if not exists bracket_match_id int;

create unique index if not exists fixtures_competition_bracket_match_uidx
    on public.fixtures (competition_id, bracket_match_id)
    where bracket_match_id is not null;

create table if not exists public.bracket_stages (
    competition_id uuid primary key references public.competitions(id) on delete cascade,
    -- registrationIds in the exact order passed as brackets-manager's
    -- seeding array — participant id i always means participant_map[i],
    -- verified against the real library (see commit message).
    participant_map jsonb not null,
    -- Full brackets-manager storage snapshot (participant/stage/group/
    -- round/match/match_game tables) — opaque to SQL, read/written only
    -- by lib/bracket.ts.
    data jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.bracket_stages enable row level security;

-- No insert/update/delete policy for ordinary users: this table is only
-- ever written by server-side code using the service-role client, as the
-- trusted consequence of a score already confirmed through
-- resolve_score()'s own (fully RLS-checked) authorization path — see
-- lib/bracket.ts's advanceBracket(). Tournament admins can still read the
-- raw state if they want to inspect it.
create policy "tournament admins read bracket stage state"
    on public.bracket_stages for select
    using (exists (
        select 1 from public.competitions c
        where c.id = bracket_stages.competition_id
          and public.administers_tournament(c.tournament_id)
    ));
-- Knockout ties need a penalty shootout result to produce a winner —
-- submit_score previously had nowhere to record one. Postgres resolves
-- functions by name *and* argument list, so just adding parameters would
-- leave the old 5-argument version callable alongside this one; drop it
-- explicitly instead of letting two overloads coexist pointlessly (no
-- real Supabase project has ever called the old signature).

drop function if exists public.submit_score(uuid, int, int, jsonb, jsonb);

create or replace function public.submit_score(
    p_fixture_id uuid,
    p_score1 int,
    p_score2 int,
    p_scorers1 jsonb default '[]'::jsonb,
    p_scorers2 jsonb default '[]'::jsonb,
    p_pen_score1 int default null,
    p_pen_score2 int default null
)
returns public.scores
language plpgsql
security definer
set search_path = public
as $$
declare
    v_fixture public.fixtures%rowtype;
    v_team1 uuid;
    v_team2 uuid;
    v_result public.scores;
begin
    select * into v_fixture from public.fixtures where id = p_fixture_id for update;
    if not found then
        raise exception 'Fixture not found.';
    end if;

    select team_id into v_team1 from public.registrations where id = v_fixture.team1_registration_id;
    select team_id into v_team2 from public.registrations where id = v_fixture.team2_registration_id;

    if not (
        public.administers_tournament(v_fixture.tournament_id)
        or public.manages_team(v_team1)
        or public.manages_team(v_team2)
    ) then
        raise exception 'Not authorised to submit a score for this fixture.';
    end if;

    insert into public.scores (
        fixture_id, score1, score2, scorers1, scorers2, pen_score1, pen_score2, status, submitted_by
    )
    values (
        p_fixture_id, p_score1, p_score2, p_scorers1, p_scorers2, p_pen_score1, p_pen_score2, 'pending', auth.uid()
    )
    returning * into v_result;

    return v_result;
exception
    when unique_violation then
        raise exception 'A score has already been submitted for this fixture.';
end;
$$;

grant execute on function public.submit_score(uuid, int, int, jsonb, jsonb, int, int) to authenticated;
-- Stripe Connect payments. Each organisation gets its own connected
-- Express account and receives its own tournament income — the platform
-- never holds organiser revenue itself (brief §7: "Do not assume all
-- tournament revenue belongs to Ambassadors"). Checkout uses the
-- "destination charge" pattern: one Checkout Session per registration,
-- with the charge created on the platform account and the organiser's
-- share transferred to their connected account via
-- payment_intent_data.transfer_data.

alter table public.organisations
    add column if not exists stripe_account_id text,
    add column if not exists stripe_onboarding_complete boolean not null default false;

alter table public.tournaments
    add column if not exists entry_fee_cents int not null default 0;

alter table public.payments
    add column if not exists stripe_checkout_session_id text;

create unique index if not exists payments_stripe_checkout_session_uidx
    on public.payments (stripe_checkout_session_id)
    where stripe_checkout_session_id is not null;

-- Webhook idempotency: Stripe can and does redeliver the same event: a
-- primary-key conflict on insert is how the webhook handler detects and
-- skips a duplicate, rather than reprocessing a payment twice.
create table if not exists public.webhook_events (
    id text primary key,
    provider text not null default 'stripe',
    created_at timestamptz not null default now()
);

alter table public.webhook_events enable row level security;
-- No policy at all: only the service-role webhook handler ever touches
-- this table; it isn't meant to be queried by any authenticated client.

-- A 'reserved' registration holds a place during checkout but shouldn't
-- count against capacity forever if payment never completes — register_
-- team_for_tournament now excludes expired reservations from both the
-- capacity count and (defensively) sweeps them to 'cancelled' first, so
-- the slot genuinely frees up rather than just being undercounted.
create or replace function public.register_team_for_tournament(
    p_tournament_id uuid,
    p_team_id uuid,
    p_channel text default 'website'
)
returns public.registrations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_tournament public.tournaments%rowtype;
    v_opens_at timestamptz;
    v_count int;
    v_status text;
    v_registration public.registrations;
begin
    if p_channel not in ('website', 'app') then
        raise exception 'Invalid channel.';
    end if;

    if not public.manages_team(p_team_id) then
        raise exception 'Not authorised to register this team.';
    end if;

    select * into v_tournament
    from public.tournaments
    where id = p_tournament_id
    for update;

    if not found then
        raise exception 'Tournament not found.';
    end if;

    if v_tournament.status <> 'registration_open' then
        raise exception 'Registration is not open for this tournament.';
    end if;

    if v_tournament.registration_closes_at is not null
       and now() > v_tournament.registration_closes_at then
        raise exception 'Registration has closed.';
    end if;

    v_opens_at := case
        when p_channel = 'app' then v_tournament.app_registration_opens_at
        else coalesce(v_tournament.website_registration_opens_at, v_tournament.app_registration_opens_at)
    end;

    if v_opens_at is not null and now() < v_opens_at then
        raise exception 'Registration has not opened yet.';
    end if;

    -- Sweep this tournament's own expired reservations before counting —
    -- still correct under concurrency, since the row lock above already
    -- serializes every registration attempt for this tournament.
    update public.registrations
    set status = 'cancelled'
    where tournament_id = p_tournament_id
      and status = 'reserved'
      and reservation_expires_at is not null
      and reservation_expires_at < now();

    select count(*) into v_count
    from public.registrations
    where tournament_id = p_tournament_id
      and status in ('pending', 'reserved', 'confirmed');

    v_status := case
        when v_tournament.max_teams is not null and v_count >= v_tournament.max_teams
            then 'waitlisted'
        else 'pending'
    end;

    insert into public.registrations (tournament_id, team_id, status, registered_by)
    values (p_tournament_id, p_team_id, v_status, auth.uid())
    returning * into v_registration;

    return v_registration;
exception
    when unique_violation then
        raise exception 'This team is already registered for this tournament.';
end;
$$;

grant execute on function public.register_team_for_tournament(uuid, uuid, text) to authenticated;
-- The registrations UPDATE policy from the core schema let a team
-- manager set their OWN registration to any status via a direct client
-- update — including 'confirmed', with no check that a paid tournament's
-- entry fee was ever paid. Found while wiring the free-tournament
-- auto-confirm path in this payments slice; a malicious team manager
-- could otherwise self-confirm a paid entry for free. Split into two
-- policies: a team manager can only withdraw their own registration;
-- everything else (including confirming) requires a tournament admin or
-- this dedicated function.

drop policy if exists "team managers and tournament admins update registrations" on public.registrations;

create policy "tournament admins update any registration"
    on public.registrations for update
    using (public.administers_tournament(tournament_id))
    with check (public.administers_tournament(tournament_id));

create policy "team managers withdraw their own registration"
    on public.registrations for update
    using (public.manages_team(team_id))
    with check (public.manages_team(team_id) and status = 'withdrawn');

-- The one case a team manager legitimately confirms their own
-- registration without an admin or a payment: a free tournament. Payment
-- confirmation instead goes through the Stripe webhook using the
-- service-role client (bypasses RLS as the trusted consequence of a
-- verified Stripe event, same pattern as advanceBracket).
create or replace function public.confirm_free_registration(p_registration_id uuid)
returns public.registrations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_registration public.registrations%rowtype;
    v_tournament public.tournaments%rowtype;
begin
    select * into v_registration from public.registrations where id = p_registration_id for update;
    if not found then
        raise exception 'Registration not found.';
    end if;

    select * into v_tournament from public.tournaments where id = v_registration.tournament_id;

    if v_tournament.entry_fee_cents > 0 then
        raise exception 'This tournament requires payment and cannot be confirmed without it.';
    end if;

    if not (
        public.manages_team(v_registration.team_id)
        or public.administers_tournament(v_tournament.id)
    ) then
        raise exception 'Not authorised.';
    end if;

    if v_registration.status <> 'pending' then
        raise exception 'Registration is not pending.';
    end if;

    update public.registrations
    set status = 'confirmed'
    where id = p_registration_id
    returning * into v_registration;

    return v_registration;
end;
$$;

grant execute on function public.confirm_free_registration(uuid) to authenticated;

-- The paid-tournament counterpart: claims the reservation window used
-- while a Checkout Session is open. Same reasoning as
-- confirm_free_registration — a plain client update can't be trusted
-- with a status transition that matters, even one as unglamorous as
-- "pending -> reserved".
create or replace function public.reserve_registration_for_payment(p_registration_id uuid)
returns public.registrations
language plpgsql
security definer
set search_path = public
as $$
declare
    v_registration public.registrations%rowtype;
    v_tournament public.tournaments%rowtype;
begin
    select * into v_registration from public.registrations where id = p_registration_id for update;
    if not found then
        raise exception 'Registration not found.';
    end if;

    select * into v_tournament from public.tournaments where id = v_registration.tournament_id;

    if v_tournament.entry_fee_cents <= 0 then
        raise exception 'This tournament has no entry fee.';
    end if;

    if not public.manages_team(v_registration.team_id) then
        raise exception 'Not authorised.';
    end if;

    if v_registration.status <> 'pending' then
        raise exception 'Registration is not pending.';
    end if;

    -- Matches the 30-minute minimum Stripe enforces on a Checkout
    -- Session's own expires_at — the two have to agree, or a completed
    -- payment could land after our own reservation already lapsed.
    update public.registrations
    set status = 'reserved', reservation_expires_at = now() + interval '30 minutes'
    where id = p_registration_id
    returning * into v_registration;

    return v_registration;
end;
$$;

grant execute on function public.reserve_registration_for_payment(uuid) to authenticated;
-- Projects with opt-in Data API exposure do not grant table access when
-- migrations create tables. RLS policies alone do not provide those grants.
-- Scope this fix to the existing create-team and team-list queries.

do $$
begin
  if exists (
    select 1
    from (values ('teams'), ('team_contacts'), ('team_managers'),
                 ('registrations'), ('tournaments')) required(table_name)
    where not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = required.table_name
        and c.relrowsecurity
    )
  ) then
    raise exception 'Team API grants require the core tables and their RLS policies first';
  end if;
end;
$$;

-- A client may only create a team owned by the signed-in caller.
alter policy "signed-in users create teams" on public.teams
  to authenticated
  with check (created_by = (select auth.uid()));

grant usage on schema public to authenticated;
grant select, insert on public.teams to authenticated;
grant select, insert on public.team_contacts to authenticated;
grant select on public.team_managers to authenticated;

-- Team-manager/contact SELECT policies inspect registration/tournament
-- visibility. These reads remain filtered by those tables' existing RLS.
grant select on public.registrations, public.tournaments to authenticated;

grant execute on function public.manages_team(uuid) to authenticated;
grant execute on function public.administers_tournament(uuid) to authenticated;
grant execute on function public.has_org_role(uuid, text[]) to authenticated;
grant execute on function public.is_platform_admin() to authenticated;
-- A parallel session found and fixed this for teams/team_contacts/
-- team_managers/registrations/tournaments (20261128091741): a Supabase
-- project with the Data API enabled does not grant table access just
-- because a migration creates a table with RLS policies — RLS only
-- restricts *rows* once a base SQL-level privilege already allows the
-- operation. That fix only covered 5 tables; this covers the rest.
-- Caught by that session actually testing against a real project, which
-- this sandbox's network policy doesn't allow — every grant below is a
-- real, previously-missing gap, not a defensive guess.
--
-- RLS continues to do the real restricting in every case — these grants
-- are deliberately broad (e.g. authenticated gets `insert` on
-- `organisations` even though only a platform_admin's insert actually
-- succeeds) because that's exactly how every other table here already
-- works: the grant is necessary but not sufficient, RLS is what's
-- sufficient.
--
-- Deliberately NOT granted here, unchanged from their original design:
-- `bracket_stages` and `webhook_events` have no authenticated-role grant
-- at all — they are only ever written by the service-role client (see
-- AGENTS.md's security model section). Granting them here would quietly
-- undo that boundary.

-- 20261128091741 only granted select on tournaments (enough for reading
-- a tournament, not for an org_admin to create or publish one).
grant insert, update, delete on public.tournaments to authenticated;

grant select, insert, update, delete on public.organisations to authenticated;
grant select, insert, update, delete on public.platform_admins to authenticated;
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.memberships to authenticated;
grant select, insert, update, delete on public.competitions to authenticated;
grant select, insert, update, delete on public.pitches to authenticated;
grant select, insert, update, delete on public.fixtures to authenticated;
grant select, insert, update, delete on public.scores to authenticated;
grant select, insert, update, delete on public.notices to authenticated;
grant select, insert, update, delete on public.rosters to authenticated;
grant select, insert on public.payments to authenticated;
grant select, insert on public.audit_log to authenticated;

-- Separate, genuine bug found alongside the grants above while checking
-- every table's RLS against what the app actually does: lib/payments.ts
-- inserts a `payments` row (via the regular, RLS-respecting client)
-- right after reserve_registration_for_payment() has already verified
-- the caller manages that registration's team — but no INSERT policy on
-- `payments` ever existed for authenticated users at all, independent of
-- the grant above. Every real Checkout Session creation would have
-- failed at that insert.
create policy "team managers create their own payment record"
    on public.payments for insert
    with check (exists (
        select 1 from public.registrations r
        where r.id = payments.registration_id and public.manages_team(r.team_id)
    ));
-- Supports a 3-tier group->knockout structure like Churches Cup's
-- Championship/Shield/Plate: a competition can be seeded directly from
-- group standings (a position range, e.g. "top 2 per group" or "bottom
-- team per group"), and/or receive the LOSERS of another competition's
-- first knockout round once that round is fully confirmed (Shield taking
-- Championship's round-1 losers, alongside its own directly-seeded
-- 3rd-place teams).
--
-- advance_from_position_start/end: 1-indexed, inclusive, group finishing
-- position range that feeds this competition directly (e.g. 1..2 for
-- Championship, 4..4 for Plate, 3..3 for Shield's direct portion).
-- feeder_competition_id: the OTHER competition whose round-1 losers also
-- feed this one (Shield -> Championship). A competition can be a direct
-- group feed, a loser feed, both, or neither (knockout generated from
-- "all confirmed registrations", the original behaviour).

alter table public.competitions
    add column if not exists advance_from_position_start int,
    add column if not exists advance_from_position_end int,
    add column if not exists feeder_competition_id uuid references public.competitions(id) on delete set null;

alter table public.competitions
    add constraint competitions_advance_position_range_chk
    check (
        (advance_from_position_start is null) = (advance_from_position_end is null)
        and (advance_from_position_start is null or advance_from_position_start <= advance_from_position_end)
    );

-- competitions already has an insert/update/delete-via-admin RLS policy
-- and a broad authenticated grant from 20261128100000 — the two new
-- nullable columns and the FK need no new policy or grant.
-- Supports "preview tournament setup" (admin dashboard): generating N
-- dummy teams + confirmed registrations so group/knockout fixtures can
-- be generated and inspected before any real team has entered, to check
-- competition seeding options (group counts, Championship/Plate/Shield
-- position ranges) are right. Dummy teams are flagged so the "clear test
-- data" action can find and remove exactly what it created.
alter table public.teams
    add column if not exists is_test boolean not null default false;

-- Found while building the above: registrations' INSERT policy let a
-- team manager insert their OWN registration at ANY status, including
-- 'confirmed' — the same class of hole as the registrations UPDATE
-- policy fixed in 20261127250000 (a malicious team manager could
-- self-confirm a paid entry with no payment, since the real app only
-- ever inserts through register_team_for_tournament(), which is
-- SECURITY DEFINER and unaffected by this policy either way — this was
-- simply never exercised, not deliberately permissive). A team manager
-- creating a registration directly (bypassing that function) can now
-- only do so as 'pending'; a tournament admin can insert at any status,
-- which the "preview tournament setup" feature above relies on.
drop policy if exists "team managers register their team" on public.registrations;

create policy "team managers register their team as pending"
    on public.registrations for insert
    with check (public.manages_team(team_id) and status = 'pending');

create policy "tournament admins insert any registration"
    on public.registrations for insert
    with check (public.administers_tournament(tournament_id));

-- Found while verifying the above: registrations only ever had SELECT
-- granted to authenticated (20261128091741) — INSERT/UPDATE/DELETE were
-- never granted at all, for any caller, despite RLS policies existing
-- for all three (including "team managers and tournament admins
-- withdraw registrations", a DELETE policy with no matching GRANT).
-- Dormant until now because the real app only ever inserts through
-- register_team_for_tournament(), a SECURITY DEFINER function that
-- doesn't need the caller's own table grants — but the "preview
-- tournament setup" admin action above does a direct insert, and any
-- future direct withdraw/admin-remove feature would hit the same wall.
grant insert, update, delete on public.registrations to authenticated;

-- Same gap, found the same way, on `teams`: only SELECT/INSERT were ever
-- granted (20261128091741) despite RLS policies existing for UPDATE
-- ("team managers update their team") and DELETE ("team managers and
-- platform admins delete teams") too. Dormant for the same reason —
-- nothing in the app has directly updated or deleted a team yet — until
-- the "clear test data" admin action above needs to delete the test
-- teams it created.
grant update, delete on public.teams to authenticated;
-- The backend service role bypasses RLS, but still needs SQL table grants
-- on projects that require explicit Data API exposure. These are only for
-- server-side knockout creation, progression, feeder seeding and cleanup.
-- No browser-facing role is granted bracket-state access.
do $$
begin
  if exists (
    select 1
    from (values ('bracket_stages'), ('fixtures'), ('scores'),
                 ('competitions'), ('registrations'), ('teams')) required(table_name)
    where not exists (
      select 1 from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = required.table_name
        and c.relrowsecurity
    )
  ) then
    raise exception 'Knockout server grants require the existing tables and RLS first';
  end if;
end;
$$;

grant usage on schema public to service_role;
grant select, insert, update, delete on public.bracket_stages to service_role;
grant select, insert, update on public.fixtures to service_role;
grant select on public.scores, public.competitions,
  public.registrations, public.teams to service_role;
-- Found while building squad/roster management: a team manager could only
-- SELECT their own registration row if the tournament happened to be
-- public (or they held an org role) — "registrations follow their
-- tournament's visibility" was the only SELECT policy. For a private
-- tournament, a plain team manager couldn't see their own registration's
-- status at all, which would also have silently hidden the "manage
-- squad" link this migration's feature depends on. Adds a second,
-- permissive SELECT policy (Postgres ORs multiple permissive policies
-- together) rather than editing the existing one, so nothing already
-- allowed is narrowed — a team manager can now also see their own
-- registration regardless of the tournament's visibility, which reveals
-- nothing beyond "my own team's registration status" to anyone but that
-- team's own manager.
create policy "team managers view their own registrations"
    on public.registrations for select
    using (public.manages_team(team_id));
-- Public discovery and match-centre reads, without exposing manager/user
-- identities, contact details, payment records, rosters or bracket snapshots.
-- SQL privileges and row policies are independent: both must permit a read.
-- Restrictive policies below apply only to anon, leaving existing signed-in
-- manager/organiser workflows unchanged.

do $$
begin
  if exists (
    select 1 from (values ('organisations'), ('tournaments'), ('teams'),
      ('registrations'), ('competitions'), ('pitches'), ('fixtures'),
      ('scores'), ('notices')) required(table_name)
    where not exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = required.table_name
        and c.relrowsecurity
    )
  ) then
    raise exception 'Public browsing requires the core tables with RLS enabled';
  end if;
end;
$$;

-- A new public tournament defaults to draft. It must not become publicly
-- readable just because is_public is true while an organiser prepares it.
create policy "anonymous visitors see published tournaments only"
  on public.tournaments as restrictive for select to anon
  using (is_public and status in ('registration_open', 'in_progress', 'completed'));

-- The original teams SELECT policy permits every name. Limit anonymous
-- visitors to entrants in a visible, published tournament instead of making
-- teams from private tournaments (or teams with no entry) discoverable.
create policy "anonymous visitors see published tournament teams only"
  on public.teams as restrictive for select to anon
  using (exists (
    select 1 from public.registrations r
    join public.tournaments t on t.id = r.tournament_id
    where r.team_id = teams.id and r.status = 'confirmed'
      and t.is_public and t.status in ('registration_open', 'in_progress', 'completed')
  ));

-- Pending/disputed submissions stay with the signed-in match workflow.
-- Existing fixture/score policies additionally respect suppress_public_results.
create policy "anonymous visitors see confirmed scores only"
  on public.scores as restrictive for select to anon
  using (status = 'confirmed');

grant usage on schema public to anon;
grant select (id, name, slug, logo_url) on public.organisations to anon;
grant select (
  id, org_id, name, slug, status, format, age_category, max_teams,
  starts_at, ends_at, venue, settings, is_public, suppress_public_results,
  entry_fee_cents, registration_closes_at, website_registration_opens_at,
  app_registration_opens_at
) on public.tournaments to anon;
grant select (id, name) on public.teams to anon;
grant select (id, tournament_id, team_id, status) on public.registrations to anon;
grant select (id, tournament_id, name) on public.competitions to anon;
grant select (id, tournament_id, name, colour) on public.pitches to anon;
grant select (
  id, tournament_id, competition_id, round, group_label, bracket_match_id,
  pitch_id, scheduled_at, team1_registration_id, team2_registration_id
) on public.fixtures to anon;
grant select (
  id, fixture_id, score1, score2, pen_score1, pen_score2, scorers1, scorers2, status
) on public.scores to anon;
grant select (id, tournament_id, message, created_at) on public.notices to anon;

-- Deliberately no anonymous writes and no grants on contacts, managers,
-- memberships, profiles, rosters, payments, audit_log or bracket_stages.
notify pgrst, 'reload schema';
-- Web Push subscription storage. One row per browser/device a user has
-- enabled notifications on (a user can have several — phone, laptop,
-- etc.), keyed by the endpoint the browser's push service assigned,
-- which is already globally unique per subscription.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_id_idx on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

-- A user only ever needs to manage their OWN subscriptions (subscribe on
-- this device, unsubscribe). Sending a notification is a server-only
-- operation via the service-role client (see lib/push.ts) — no
-- authenticated-role read policy is needed, or wanted, for "read anyone
-- else's subscription", so there isn't one.
create policy "users manage their own push subscriptions"
  on public.push_subscriptions
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Required in addition to the RLS policy above on a real Supabase
-- project with the Data API enabled — see AGENTS.md's "blind spot" note.
-- RLS restricts which rows an operation can touch; it does not grant the
-- operation at all without this.
grant select, insert, delete on public.push_subscriptions to authenticated;
-- Platform-wide promotional content ("other Ambassadors events, apps and
-- services") shown on the home hub. Deliberately platform-scoped, not
-- org-scoped — unlike notices (tournament-specific announcements), this
-- is Ambassadors' own cross-tournament real estate, so it's gated by
-- is_platform_admin(), not any org's own admin roles.
create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  link_url text,
  image_url text,
  is_active boolean not null default true,
  starts_at timestamptz,
  ends_at timestamptz,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create index promotions_active_idx on public.promotions(is_active, sort_order);

alter table public.promotions enable row level security;

-- Public visibility: active AND (no start date, or it's arrived) AND (no
-- end date, or it hasn't passed yet) — so scheduling a promo for next
-- week, or letting one expire, doesn't need a second write at the right
-- moment, same convenience as the existing is_public-style flags
-- elsewhere in this schema.
create policy "active promotions are publicly readable"
  on public.promotions for select
  using (
    is_active
    and (starts_at is null or starts_at <= now())
    and (ends_at is null or ends_at >= now())
  );

-- A platform admin's own view/writes are NOT limited to currently-active
-- rows — they need to see and edit scheduled/expired/paused ones too.
-- This is a second permissive SELECT policy (combined with the one
-- above via OR, same pattern notices uses for "tournament admins see
-- everything, everyone else sees what's meant for them") plus the only
-- write path.
create policy "platform admins manage promotions"
  on public.promotions for all
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

-- Required in addition to the RLS policies above on a real Supabase
-- project with the Data API enabled — see AGENTS.md's "blind spot" note.
grant select, insert, update, delete on public.promotions to authenticated;
-- How long a fixture actually runs for, in minutes. Until now the
-- bulk-scheduling tools (lib/scheduling.ts) asked for a match length to
-- CALCULATE kickoff times, then threw that number away — only the
-- resulting scheduled_at timestamp was ever persisted, so neither the
-- admin's own "last scheduled kickoff" summary nor the player-facing
-- fixtures page could ever show a finish time. Stored per fixture
-- (like pitch_id/scheduled_at already are) rather than per competition,
-- since the scheduling tools already let different competitions —
-- or even one admin's later manual override of a single fixture — use
-- different lengths.
alter table public.fixtures add column duration_minutes integer;

-- No new RLS policy or table-level GRANT needed for authenticated/
-- service_role: this is a new column on an existing table whose RLS
-- policies and whole-row GRANTs already cover it. The ANONYMOUS path is
-- different, though — public_tournament_browsing.sql grants `anon`
-- SELECT on an explicit column LIST for fixtures (Postgres column-level
-- privileges, not whole-row), which did not and could not already
-- include a column that didn't exist yet. Signed-out visitors should
-- see finish times too (that's the whole point of a public match
-- centre), so extend that grant here rather than leaving it stuck at
-- kickoff-time-only for anonymous visitors specifically. Column-level
-- GRANTs accumulate per role/table in Postgres — this adds to the
-- existing set, it doesn't need to repeat the whole column list.
grant select (duration_minutes) on public.fixtures to anon;
-- Community platform, step 1 of 6: schema + moderation foundation ONLY.
-- Deliberately no UI/lib code lands alongside this migration — every
-- RLS policy and SECURITY DEFINER function here is verified locally
-- with real allowed/rejected scenarios (see the project's established
-- discipline) before any page exists to call it, same as every other
-- migration, but non-negotiable here specifically: this is the first
-- content in this app any non-admin user can freely publish, and
-- 'testimony'/'ministry' posts carry real safeguarding weight.

-- Who can participate in an org's community: any existing membership
-- role, OR a user who manages a team registered (any status) in one of
-- that org's tournaments — the "has a real stake in this org" bar,
-- generalised beyond admin roles since ordinary team managers/players
-- are exactly who should be able to post here, not just organisers.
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
        and public.manages_team(r.team_id)
    );
$$;

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  author_user_id uuid references auth.users(id) on delete set null,
  author_team_id uuid references public.teams(id) on delete set null,
  post_type text not null check (post_type in (
    'announcement', 'tournament_update', 'photo', 'team_update', 'testimony', 'ministry', 'poll'
  )),
  title text,
  body text,
  image_url text,
  status text not null default 'published' check (status in ('published', 'pending_review', 'removed')),
  created_at timestamptz not null default now()
);
create index posts_org_idx on public.posts(org_id, created_at desc);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  status text not null default 'published' check (status in ('published', 'removed')),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments(post_id, created_at);

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction_type text not null default 'like' check (reaction_type in ('like', 'pray', 'celebrate')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.posts(id) on delete cascade,
  question text not null,
  closes_at timestamptz
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null,
  sort_order int not null default 0
);

create table public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)
);

-- target_id intentionally has no FK — it points at either posts.id or
-- comments.id depending on target_type, and a single FK can't express
-- that. Validated inside the app layer / resolve_report, not here.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id uuid not null,
  reason text,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz
);
create index reports_org_idx on public.reports(org_id, status);

-- A preference, not a security boundary — blocked content isn't
-- secret, a blocker just doesn't want to see it. Enforced by filtering
-- in the app's own queries (same convenience-layer convention as
-- lib/orgs.ts's isOrgAdmin()), not by RLS hiding rows from anyone else.
create table public.blocks (
  blocker_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  check (blocker_user_id <> blocked_user_id)
);

-- ── Posting, with the business rules RLS alone can't safely express ──────────
--
-- Deliberately the ONLY way a post is ever created (posts has no
-- authenticated-role INSERT grant at all — see below) — same reasoning
-- as register_team_for_tournament()/submit_score(): "who may post an
-- official announcement" and "testimonies always need review" are rules
-- a blanket RLS policy would either get wrong or have to duplicate this
-- same logic into anyway.
create or replace function public.create_post(
  p_org_id uuid,
  p_post_type text,
  p_title text,
  p_body text,
  p_image_url text default null,
  p_tournament_id uuid default null,
  p_author_team_id uuid default null,
  p_poll_question text default null,
  p_poll_options text[] default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_id uuid;
  v_is_moderator boolean;
  v_status text;
  v_poll_id uuid;
  v_idx int;
begin
  if not public.is_org_participant(p_org_id) then
    raise exception 'Not a participant of this organisation';
  end if;

  if p_author_team_id is not null and not public.manages_team(p_author_team_id) then
    raise exception 'You do not manage that team';
  end if;

  if p_post_type not in (
    'announcement', 'tournament_update', 'photo', 'team_update', 'testimony', 'ministry', 'poll'
  ) then
    raise exception 'Invalid post type';
  end if;

  v_is_moderator := public.has_org_role(p_org_id, array['org_admin', 'tournament_admin']);

  -- Official-sounding post types are organiser-only — re-checked here
  -- regardless of what the UI offers, same as every SECURITY DEFINER
  -- function in this app.
  if p_post_type in ('announcement', 'tournament_update') and not v_is_moderator then
    raise exception 'Only an organiser can post an announcement or tournament update';
  end if;

  -- Testimonies/ministry stories ALWAYS start pending review, even a
  -- moderator's own — the one content type sensitive enough that
  -- nobody self-publishes it outright, not just non-admins.
  if p_post_type in ('testimony', 'ministry') then
    v_status := 'pending_review';
  else
    v_status := 'published';
  end if;

  insert into public.posts (org_id, tournament_id, author_user_id, author_team_id, post_type, title, body, image_url, status)
  values (p_org_id, p_tournament_id, auth.uid(), p_author_team_id, p_post_type, p_title, p_body, p_image_url, v_status)
  returning id into v_post_id;

  if p_post_type = 'poll' then
    if p_poll_question is null or p_poll_options is null or array_length(p_poll_options, 1) < 2 then
      raise exception 'A poll needs a question and at least two options';
    end if;
    insert into public.polls (post_id, question) values (v_post_id, p_poll_question) returning id into v_poll_id;
    for v_idx in 1 .. array_length(p_poll_options, 1) loop
      insert into public.poll_options (poll_id, label, sort_order) values (v_poll_id, p_poll_options[v_idx], v_idx);
    end loop;
  end if;

  return v_post_id;
end;
$$;

create or replace function public.moderate_post(p_post_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.posts where id = p_post_id;
  if v_org_id is null then
    raise exception 'Post not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed', 'pending_review') then
    raise exception 'Invalid status';
  end if;
  update public.posts set status = p_status where id = p_post_id;
end;
$$;

create or replace function public.moderate_comment(p_comment_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select p.org_id into v_org_id from public.comments c join public.posts p on p.id = c.post_id where c.id = p_comment_id;
  if v_org_id is null then
    raise exception 'Comment not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed') then
    raise exception 'Invalid status';
  end if;
  update public.comments set status = p_status where id = p_comment_id;
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.reports where id = p_report_id;
  if v_org_id is null then
    raise exception 'Report not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('actioned', 'dismissed') then
    raise exception 'Invalid status';
  end if;
  update public.reports set status = p_status, resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;
end;
$$;

-- One vote per user per poll — re-voting changes the existing row
-- rather than erroring, so "change your mind" doesn't need a separate
-- delete-then-insert dance client-side.
create or replace function public.cast_poll_vote(p_poll_id uuid, p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_status text;
begin
  select p.org_id, p.status into v_org_id, v_status
    from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = p_poll_id;
  if v_org_id is null then
    raise exception 'Poll not found';
  end if;
  if v_status <> 'published' then
    raise exception 'This poll is not open';
  end if;
  if not public.is_org_participant(v_org_id) then
    raise exception 'Not a participant of this organisation';
  end if;
  if not exists (select 1 from public.poll_options where id = p_option_id and poll_id = p_poll_id) then
    raise exception 'Invalid option for this poll';
  end if;

  insert into public.poll_votes (poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, auth.uid())
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id, created_at = now();
end;
$$;

-- Aggregated counts only — individual poll_votes rows stay restricted
-- (see RLS below) so an ordinary participant can see results without
-- seeing who voted for what.
create or replace function public.get_poll_tally(p_poll_id uuid)
returns table(option_id uuid, label text, votes bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select p.org_id into v_org_id from public.polls pl join public.posts p on p.id = pl.post_id where pl.id = p_poll_id;
  if v_org_id is null then
    raise exception 'Poll not found';
  end if;
  if not public.is_org_participant(v_org_id) then
    raise exception 'Not authorised';
  end if;
  return query
    select po.id, po.label, count(pv.id)
    from public.poll_options po
    left join public.poll_votes pv on pv.option_id = po.id
    where po.poll_id = p_poll_id
    group by po.id, po.label, po.sort_order
    order by po.sort_order;
end;
$$;

-- ── Row Level Security ───────────────────────────────────────────────────────

alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.reactions enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;

create policy "org participants view published posts"
  on public.posts for select
  using (status = 'published' and public.is_org_participant(org_id));

create policy "authors view their own posts"
  on public.posts for select
  using (author_user_id = auth.uid());

create policy "org moderators view all their org's posts"
  on public.posts for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "authors delete their own posts"
  on public.posts for delete
  using (author_user_id = auth.uid());

create policy "org moderators delete any post in their org"
  on public.posts for delete
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "comments follow their post's visibility"
  on public.comments for select
  using (
    status = 'published' and exists (
      select 1 from public.posts p
      where p.id = comments.post_id
        and (
          (p.status = 'published' and public.is_org_participant(p.org_id))
          or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
        )
    )
  );

create policy "authors view their own comments"
  on public.comments for select
  using (author_user_id = auth.uid());

create policy "org participants comment on visible published posts"
  on public.comments for insert
  with check (
    author_user_id = auth.uid()
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id and p.status = 'published' and public.is_org_participant(p.org_id)
    )
  );

create policy "authors delete their own comments"
  on public.comments for delete
  using (author_user_id = auth.uid());

create policy "org moderators moderate comments"
  on public.comments for all
  using (exists (
    select 1 from public.posts p where p.id = comments.post_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ))
  with check (exists (
    select 1 from public.posts p where p.id = comments.post_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ));

create policy "reactions follow their post's visibility"
  on public.reactions for select
  using (exists (
    select 1 from public.posts p
    where p.id = reactions.post_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "users react to visible published posts as themselves"
  on public.reactions for insert
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = reactions.post_id and p.status = 'published' and public.is_org_participant(p.org_id))
  );

create policy "users update their own reaction"
  on public.reactions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "users remove their own reaction"
  on public.reactions for delete
  using (user_id = auth.uid());

create policy "polls follow their post's visibility"
  on public.polls for select
  using (exists (
    select 1 from public.posts p
    where p.id = polls.post_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "poll options follow their poll's post visibility"
  on public.poll_options for select
  using (exists (
    select 1 from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = poll_options.poll_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "users view their own poll vote"
  on public.poll_votes for select
  using (user_id = auth.uid());

create policy "org moderators view all poll votes in their org"
  on public.poll_votes for select
  using (exists (
    select 1 from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = poll_votes.poll_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ));

create policy "reporters view their own reports"
  on public.reports for select
  using (reporter_user_id = auth.uid());

create policy "org moderators view their org's reports"
  on public.reports for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "org participants file a report"
  on public.reports for insert
  with check (reporter_user_id = auth.uid() and public.is_org_participant(org_id));

create policy "users manage their own blocks"
  on public.blocks for all
  using (blocker_user_id = auth.uid())
  with check (blocker_user_id = auth.uid());

-- ── Grants ────────────────────────────────────────────────────────────────
-- Required in addition to the RLS policies above on a real Supabase
-- project with the Data API enabled — see AGENTS.md's "blind spot" note.
-- posts/poll_votes/polls/poll_options deliberately have NO authenticated
-- insert/update grant — every write with a business rule to enforce
-- goes through the functions below instead (status defaults, who may
-- post what, one-vote-per-poll). comments/reactions/reports/blocks have
-- no nuance beyond "is this your own row", so plain RLS-gated grants
-- are enough for them.

grant execute on function public.is_org_participant(uuid) to authenticated;
grant execute on function public.create_post(uuid, text, text, text, text, uuid, uuid, text, text[]) to authenticated;
grant execute on function public.moderate_post(uuid, text) to authenticated;
grant execute on function public.moderate_comment(uuid, text) to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;
grant execute on function public.get_poll_tally(uuid) to authenticated;

grant select, delete on public.posts to authenticated;
grant select, insert, delete on public.comments to authenticated;
grant select, insert, update, delete on public.reactions to authenticated;
grant select on public.polls to authenticated;
grant select on public.poll_options to authenticated;
grant select on public.poll_votes to authenticated;
grant select, insert on public.reports to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;
-- is_org_participant() previously granted community access to anyone
-- who has EVER had a registration for a team they manage, regardless
-- of that registration's status — so a withdrawn or cancelled
-- registration kept granting posting rights forever. Only an
-- active-or-completed registration should count; a withdrawn/cancelled
-- one shouldn't.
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
    );
$$;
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
-- Per-age-category safeguarding, step 1 of however many this needs:
-- `tournaments.suppress_public_results` was tournament-wide, which
-- AGENTS.md flagged as a known gap — a real event (like Churches Cup)
-- routinely runs a junior/U19 competition alongside open-age ones in
-- the SAME tournament, and league rules can require suppressing only
-- the junior results while the adult competitions stay fully public.
-- A competition-level override makes that possible: null means
-- "inherit the tournament's own flag" (every existing tournament keeps
-- its current behaviour unchanged with zero data migration), true/false
-- overrides it for just that competition's fixtures.
alter table public.competitions add column suppress_public_results boolean;
alter table public.competitions add column age_category text;

-- Replaces the tournament-only check with
-- coalesce(competition override, tournament default) — every fixture
-- already carries a competition_id (round-robin group fixtures are
-- tagged at generation time, same as knockout ones), so this never
-- falls through to "no competition, no opinion" in practice.
drop policy "fixtures follow their tournament's visibility" on public.fixtures;
create policy "fixtures follow their tournament's visibility"
    on public.fixtures for select
    using (exists (
        select 1 from public.tournaments t
        left join public.competitions c on c.id = fixtures.competition_id
        where t.id = fixtures.tournament_id
          and (
              public.has_org_role(t.org_id, array[
                  'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
              ])
              or (t.is_public and not coalesce(c.suppress_public_results, t.suppress_public_results))
          )
    ));

drop policy "scores follow their fixture's tournament visibility" on public.scores;
create policy "scores follow their fixture's tournament visibility"
    on public.scores for select
    using (exists (
        select 1 from public.fixtures f
        join public.tournaments t on t.id = f.tournament_id
        left join public.competitions c on c.id = f.competition_id
        where f.id = scores.fixture_id
          and (
              public.has_org_role(t.org_id, array[
                  'org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'
              ])
              or (t.is_public and not coalesce(c.suppress_public_results, t.suppress_public_results))
          )
    ));

-- No new GRANT needed for `authenticated`: `competitions` already has
-- a whole-table grant to it (20261128100000), which covers these two
-- new columns automatically — table-level grants aren't
-- column-restricted the way anon's grant on this table is.
--
-- `anon` DOES need one, though, and this was only caught by actually
-- running the fixtures/scores policies above as `anon`, not by reading
-- them as SQL text: a USING clause's subquery is evaluated with the
-- EXECUTING role's own privileges, not definer privileges (these are
-- plain RLS policies, not SECURITY DEFINER functions) — so
-- `coalesce(c.suppress_public_results, ...)` inside the policy itself
-- needs `anon` to have SELECT on that column, even though `anon` never
-- includes it in their own query's output list. Without this grant,
-- anon's read of `fixtures`/`scores` fails outright with "permission
-- denied for table competitions", not a silently-wrong row count.
grant select (suppress_public_results, age_category) on public.competitions to anon;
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
-- A moderation audit trail: who approved/removed/restored a post or
-- comment, or resolved a report, and when. Every moderation action in
-- this app already goes through one of three SECURITY DEFINER
-- functions (moderate_post, moderate_comment, resolve_report —
-- 20261129210000_community_foundation.sql) specifically so the
-- business rule ("only an org/tournament admin may do this") can't be
-- bypassed — this just adds one more thing each of those already-
-- trusted functions does on the way out, the same way `audit_log`
-- elsewhere in this schema (core_schema.sql) records other admin
-- actions.
create table public.moderation_audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in (
    'post_approved', 'post_removed', 'post_restored',
    'comment_removed', 'comment_restored',
    'report_actioned', 'report_dismissed'
  )),
  target_type text not null check (target_type in ('post', 'comment', 'report')),
  target_id uuid not null,
  created_at timestamptz not null default now()
);

create index moderation_audit_log_org_idx on public.moderation_audit_log(org_id, created_at desc);

alter table public.moderation_audit_log enable row level security;

create policy "org moderators view their org's moderation log"
  on public.moderation_audit_log for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

-- Deliberately no INSERT/UPDATE/DELETE grant for authenticated at
-- all — the only writer is the three SECURITY DEFINER functions below,
-- which already run with elevated privileges and re-check
-- has_org_role() themselves before doing anything. A direct insert
-- here would let anyone forge an audit entry claiming an action they
-- never actually (and may not even be authorised to) take.
grant select on public.moderation_audit_log to authenticated;

create or replace function public.moderate_post(p_post_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.posts where id = p_post_id;
  if v_org_id is null then
    raise exception 'Post not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed', 'pending_review') then
    raise exception 'Invalid status';
  end if;
  update public.posts set status = p_status where id = p_post_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'removed' then 'post_removed' when 'published' then 'post_approved' else 'post_restored' end,
    'post', p_post_id
  );
end;
$$;

create or replace function public.moderate_comment(p_comment_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select p.org_id into v_org_id from public.comments c join public.posts p on p.id = c.post_id where c.id = p_comment_id;
  if v_org_id is null then
    raise exception 'Comment not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed') then
    raise exception 'Invalid status';
  end if;
  update public.comments set status = p_status where id = p_comment_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'removed' then 'comment_removed' else 'comment_restored' end,
    'comment', p_comment_id
  );
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.reports where id = p_report_id;
  if v_org_id is null then
    raise exception 'Report not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('actioned', 'dismissed') then
    raise exception 'Invalid status';
  end if;
  update public.reports set status = p_status, resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'actioned' then 'report_actioned' else 'report_dismissed' end,
    'report', p_report_id
  );
end;
$$;
-- Per-user push notification preferences. Until now push was all-or-
-- nothing: enabling push on a device meant receiving every category
-- this app sends (tournament announcements via postNotice(), and
-- community announcement/tournament_update posts via
-- createPostAction() — see lib/push.ts). This lets a user turn either
-- category off independently while leaving their subscription itself
-- intact (unsubscribing from push entirely already existed and is
-- unrelated to this).
create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tournament_updates boolean not null default true,
  community_announcements boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

create policy "users manage their own notification preferences"
  on public.notification_preferences for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.notification_preferences to authenticated;

-- A user with no row yet is treated as opted into everything (the
-- table's own column defaults), so this only ever needs to EXCLUDE
-- someone who has explicitly opted out — a missing row is never
-- itself a reason to skip someone. Called from sendPushToUsers() with
-- the full candidate audience; returns only those who have not turned
-- the given category off. SECURITY DEFINER because the caller side
-- (lib/push.ts) already runs as the service-role client fanning out a
-- send to many users at once, not any single user's own RLS view.
create or replace function public.filter_push_opt_outs(p_user_ids uuid[], p_category text)
returns uuid[]
language sql
security definer
set search_path = public
as $$
  select coalesce(array_agg(uid), array[]::uuid[])
  from unnest(p_user_ids) as uid
  where uid not in (
    select user_id from public.notification_preferences
    where user_id = any(p_user_ids)
    and (
      (p_category = 'tournament_updates' and tournament_updates = false)
      or (p_category = 'community_announcements' and community_announcements = false)
    )
  );
$$;
-- Real photo upload for community posts. Until now "photo"/image posts
-- only accepted a pasted external URL (create_post()'s p_image_url is
-- just stored as-is, no validation that it's even an image) — this
-- adds a Supabase Storage bucket so a user can upload a file directly
-- from their device instead of needing to host it somewhere else
-- first. create_post() itself is unchanged: it still just stores
-- whatever URL it's given, which is now either a pasted external URL
-- (still allowed, nothing removed) or this bucket's own public URL.
--
-- Supabase Storage is implemented as ordinary Postgres tables
-- (storage.buckets, storage.objects) with RLS, managed the same way
-- as everything else in this schema — but unlike every other
-- migration here, this can't be exercised against the local
-- verification harness (pg_ctlcluster 16 main + the auth stub): that
-- harness has no storage schema at all, and the real Storage API's
-- own upload/signing/public-URL-serving behaviour lives outside
-- Postgres entirely. This is the same already-documented gap as
-- Realtime/Edge Functions (see "Database" in AGENTS.md's Architecture
-- section) — the RLS policy *shape* below mirrors Supabase's own
-- documented per-user-folder pattern exactly, but has only been
-- reasoned about, not run.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-photos', 'community-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

-- A user may only upload into their OWN folder (object path
-- "<user_id>/<filename>") — this is what actually stops one user
-- from filling another user's "namespace" with junk, not anything
-- about the post itself (create_post()'s own authorization is
-- unaffected either way: a forged image_url pointing at someone
-- else's upload would still work, same as a forged external URL
-- already would). storage.foldername() is Supabase's own helper,
-- splitting "a/b/c.jpg" into ARRAY['a','b'] — [1] is the top-level
-- folder.
create policy "users upload into their own folder"
  on storage.objects for insert
  with check (
    bucket_id = 'community-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "users delete their own uploads"
  on storage.objects for delete
  using (
    bucket_id = 'community-photos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- The bucket's own `public = true` flag is what actually serves a
-- public URL without any auth check at the Storage API's
-- `/object/public/...` route — this SELECT policy only matters for
-- anything hitting storage.objects through PostgREST/the
-- authenticated `/object/...` route instead, which this app doesn't
-- use, but is still worth having so an authenticated listing isn't
-- silently empty if anything ever does.
create policy "community photos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'community-photos');
-- Two real safeguarding gaps, both flagged in AGENTS.md as "known,
-- not solved" and now closed:
--
-- 1. Per-competition result suppression (20261129240000) only ever
--    suppressed `anon`/the plain public — the role branch of the
--    fixtures/scores SELECT policies let ANY org member with the
--    volunteer/referee/club_admin role see a suppressed junior
--    competition's full fixtures and scores (including full scorer
--    names) regardless of suppression, even someone with no
--    connection to that specific junior competition at all. Only
--    org_admin/tournament_admin ever WRITE scores (see "team managers
--    and tournament admins write scores") — volunteer/referee/
--    club_admin have no operational need to bypass suppression, so
--    the bypass is narrowed to just the two roles that actually
--    administer the tournament.
-- 2. "First names only" for junior scorer display was never built.
--    Adds `competitions.is_junior` (an explicit admin-set flag, not a
--    string-match against the existing free-text `age_category` —
--    see AGENTS.md's own note on why that field is informational
--    only). The actual truncation happens in the app layer
--    (lib/fixtures.ts / components/match-card.tsx), read-only display
--    only — the full name is still stored and still used to pre-fill
--    the score-edit form, so editing a score doesn't silently lose
--    data by re-saving a truncated name over the real one.
alter table public.competitions
  add column is_junior boolean not null default false;

-- `authenticated` already has a whole-table grant on competitions
-- (20261128100000), which covers this new column automatically —
-- table-level grants aren't column-restricted. `anon`'s grant on this
-- table IS column-restricted though (20261129075449/20261129240000),
-- and getFixtures()'s public query selects is_junior directly off the
-- competition relation (to drive first-name-only display even for a
-- signed-out visitor), so it needs its own explicit grant — same
-- blind spot AGENTS.md already warns about: a column read needs its
-- own GRANT regardless of what any RLS policy does or doesn't check.
grant select (is_junior) on public.competitions to anon;

-- Note on what this preserves, not just what it narrows: a
-- volunteer/referee/club_admin still needs to see fixtures/scores for
-- a PRIVATE tournament they help run (that's the ONLY reason the role
-- branch exists at all — a private tournament has no `t.is_public`
-- branch to fall back on). This policy keeps that, it only stops that
-- same role bypassing an explicit SUPPRESSION on top of it.
-- org_admin/tournament_admin are the only roles that administer the
-- tournament (write scores, fix mistakes) and still see everything
-- regardless of suppression, same as before.
drop policy "fixtures follow their tournament's visibility" on public.fixtures;
create policy "fixtures follow their tournament's visibility"
    on public.fixtures for select
    using (exists (
        select 1 from public.tournaments t
        left join public.competitions c on c.id = fixtures.competition_id
        where t.id = fixtures.tournament_id
          and (
              public.has_org_role(t.org_id, array['org_admin', 'tournament_admin'])
              or (
                  not coalesce(c.suppress_public_results, t.suppress_public_results)
                  and (
                      t.is_public
                      or public.has_org_role(t.org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
                  )
              )
          )
    ));

drop policy "scores follow their fixture's tournament visibility" on public.scores;
create policy "scores follow their fixture's tournament visibility"
    on public.scores for select
    using (exists (
        select 1 from public.fixtures f
        join public.tournaments t on t.id = f.tournament_id
        left join public.competitions c on c.id = f.competition_id
        where f.id = scores.fixture_id
          and (
              public.has_org_role(t.org_id, array['org_admin', 'tournament_admin'])
              or (
                  not coalesce(c.suppress_public_results, t.suppress_public_results)
                  and (
                      t.is_public
                      or public.has_org_role(t.org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
                  )
              )
          )
    ));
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
-- Generated with supabase migration new; ordered after this repository's
-- pre-existing 20261129290000 migration so fresh installs have is_junior.
-- Raw scorer identities stay stored, but never readable through a broad
-- browser SELECT. Scores and existing score submission/confirmation stay put.
revoke select on public.scores from anon, authenticated;
revoke select (scorers1, scorers2) on public.scores from anon, authenticated;
grant select (id, fixture_id, score1, score2, pen_score1, pen_score2, status,
  submitted_by, confirmed_by, dispute_note, created_at, updated_at)
  on public.scores to authenticated;
grant select (id, fixture_id, score1, score2, pen_score1, pen_score2, status)
  on public.scores to anon;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated;

-- A private per-install salt produces opaque scorer keys so equally named
-- juniors remain separate in the chart without returning stored surnames.
create table private.scorer_redaction_key (singleton boolean primary key default true check(singleton), secret uuid not null default gen_random_uuid());
alter table private.scorer_redaction_key enable row level security;
insert into private.scorer_redaction_key(singleton) values (true);
revoke all on private.scorer_redaction_key from public, anon, authenticated, service_role;

create or replace function private.read_fixture_scorers(p_fixture_ids uuid[])
returns table (fixture_id uuid, scorers1 jsonb, scorers2 jsonb, scorer_ids1 jsonb, scorer_ids2 jsonb)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(cardinality(p_fixture_ids), 0) > 512 then
    raise exception 'Request at most 512 fixtures';
  end if;
  return query
  with authorised as (
    select f.competition_id, s.fixture_id, s.scorers1, s.scorers2, coalesce(c.is_junior, false) junior,
      (auth.uid() is not null and (
        public.has_org_role(t.org_id, array['org_admin','tournament_admin'])
        or public.manages_team(r1.team_id) or public.manages_team(r2.team_id)
      )) editor,
      (not coalesce(c.suppress_public_results, t.suppress_public_results)
        and ((t.is_public and t.status in ('registration_open','in_progress','completed'))
          or (auth.uid() is not null and public.has_org_role(t.org_id, array['volunteer','referee','club_admin'])))) visible,
      s.status
    from public.scores s
    join public.fixtures f on f.id = s.fixture_id
    join public.tournaments t on t.id = f.tournament_id
    left join public.competitions c on c.id = f.competition_id
    left join public.registrations r1 on r1.id = f.team1_registration_id
    left join public.registrations r2 on r2.id = f.team2_registration_id
    where f.id = any(p_fixture_ids)
  )
  select a.fixture_id,
    case when not a.junior or a.editor then a.scorers1 else
      (select coalesce(jsonb_agg(regexp_replace(btrim(n.value), '[[:space:]].*$', '') order by n.ordinality), '[]'::jsonb)
       from jsonb_array_elements_text(case when jsonb_typeof(a.scorers1) = 'array' then a.scorers1 else '[]'::jsonb end) with ordinality n)
    end,
    case when not a.junior or a.editor then a.scorers2 else
      (select coalesce(jsonb_agg(regexp_replace(btrim(n.value), '[[:space:]].*$', '') order by n.ordinality), '[]'::jsonb)
       from jsonb_array_elements_text(case when jsonb_typeof(a.scorers2) = 'array' then a.scorers2 else '[]'::jsonb end) with ordinality n)
    end,
    (select coalesce(jsonb_agg(encode(sha256(convert_to(k.secret::text || ':' || coalesce(a.competition_id::text, '') || ':' || n.value || ':' || k.secret::text, 'UTF8')), 'hex') order by n.ordinality), '[]'::jsonb)
     from jsonb_array_elements_text(case when jsonb_typeof(a.scorers1) = 'array' then a.scorers1 else '[]'::jsonb end) with ordinality n cross join private.scorer_redaction_key k),
    (select coalesce(jsonb_agg(encode(sha256(convert_to(k.secret::text || ':' || coalesce(a.competition_id::text, '') || ':' || n.value || ':' || k.secret::text, 'UTF8')), 'hex') order by n.ordinality), '[]'::jsonb)
     from jsonb_array_elements_text(case when jsonb_typeof(a.scorers2) = 'array' then a.scorers2 else '[]'::jsonb end) with ordinality n cross join private.scorer_redaction_key k)
  from authorised a
  where a.editor or (a.visible and (auth.uid() is not null or a.status = 'confirmed'));
end;
$$;
revoke all on function private.read_fixture_scorers(uuid[]) from public;
grant execute on function private.read_fixture_scorers(uuid[]) to anon, authenticated;

create or replace function public.get_fixture_scorers(p_fixture_ids uuid[])
returns table (fixture_id uuid, scorers1 jsonb, scorers2 jsonb, scorer_ids1 jsonb, scorer_ids2 jsonb)
language sql stable security invoker set search_path = ''
as $$ select * from private.read_fixture_scorers(p_fixture_ids); $$;
revoke all on function public.get_fixture_scorers(uuid[]) from public;
grant execute on function public.get_fixture_scorers(uuid[]) to anon, authenticated;

-- Preference fan-out is a backend operation, not a public preference oracle.
revoke all on function public.filter_push_opt_outs(uuid[], text) from public, anon, authenticated;
grant execute on function public.filter_push_opt_outs(uuid[], text) to service_role;

create table public.organisation_settings (
  org_id uuid primary key references public.organisations(id) on delete cascade,
  legal_name text not null check (char_length(legal_name) between 1 and 200),
  country text not null check (country ~ '^[A-Z]{2}$'),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  time_zone text not null,
  default_language text not null default 'en' check (default_language in ('en','es','sq','cs')),
  updated_at timestamptz not null default now()
);
alter table public.organisation_settings enable row level security;
create policy "national office admins manage own settings" on public.organisation_settings
  for all to authenticated
  using (public.has_org_role(org_id, array['org_admin']))
  with check (public.has_org_role(org_id, array['org_admin']));
grant select, insert, update, delete on public.organisation_settings to authenticated;
grant select on public.organisation_settings to service_role;
notify pgrst, 'reload schema';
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
-- Weekly tournaments: a stated per-match fee alongside the entry fee.
--
-- For a weekly tournament, entry_fee_cents is shown as a non-refundable
-- deposit that holds a team's place (still paid online at registration,
-- exactly as today). match_fee_cents is what each team pays per game,
-- collected on the night — it is displayed, never charged online, so
-- nothing in the payments path reads it. Null means no match fee stated.
-- Weekly tournaments also no longer take an end date at creation; their
-- ends_at is set from the last scheduled fixture when a schedule is
-- published (scheduleFromSessions in admin/actions.ts).
alter table public.tournaments
  add column match_fee_cents integer
  check (match_fee_cents is null or (match_fee_cents >= 0 and match_fee_cents <= 99999999));

-- anon's tournaments grant is column-restricted; the public tournament
-- page and discovery cards show the match fee.
grant select (match_fee_cents) on public.tournaments to anon;
-- Add French to the languages an organisation can set as its default
-- (organisation_settings, 20261130000000_security_and_office_settings.sql).
alter table public.organisation_settings
  drop constraint if exists organisation_settings_default_language_check;
alter table public.organisation_settings
  add constraint organisation_settings_default_language_check
  check (default_language in ('en', 'es', 'sq', 'cs', 'fr'));
