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
