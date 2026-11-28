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
