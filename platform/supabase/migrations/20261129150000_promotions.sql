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
