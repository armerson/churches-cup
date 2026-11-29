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
