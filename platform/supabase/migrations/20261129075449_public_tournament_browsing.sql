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
