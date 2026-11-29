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
