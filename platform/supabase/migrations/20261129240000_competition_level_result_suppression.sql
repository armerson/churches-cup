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
