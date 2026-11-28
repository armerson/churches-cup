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
