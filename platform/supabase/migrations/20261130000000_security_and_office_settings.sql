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
