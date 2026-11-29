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
