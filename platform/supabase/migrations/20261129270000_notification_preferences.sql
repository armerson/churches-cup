-- Per-user push notification preferences. Until now push was all-or-
-- nothing: enabling push on a device meant receiving every category
-- this app sends (tournament announcements via postNotice(), and
-- community announcement/tournament_update posts via
-- createPostAction() — see lib/push.ts). This lets a user turn either
-- category off independently while leaving their subscription itself
-- intact (unsubscribing from push entirely already existed and is
-- unrelated to this).
create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tournament_updates boolean not null default true,
  community_announcements boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_preferences enable row level security;

create policy "users manage their own notification preferences"
  on public.notification_preferences for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.notification_preferences to authenticated;

-- A user with no row yet is treated as opted into everything (the
-- table's own column defaults), so this only ever needs to EXCLUDE
-- someone who has explicitly opted out — a missing row is never
-- itself a reason to skip someone. Called from sendPushToUsers() with
-- the full candidate audience; returns only those who have not turned
-- the given category off. SECURITY DEFINER because the caller side
-- (lib/push.ts) already runs as the service-role client fanning out a
-- send to many users at once, not any single user's own RLS view.
create or replace function public.filter_push_opt_outs(p_user_ids uuid[], p_category text)
returns uuid[]
language sql
security definer
set search_path = public
as $$
  select coalesce(array_agg(uid), array[]::uuid[])
  from unnest(p_user_ids) as uid
  where uid not in (
    select user_id from public.notification_preferences
    where user_id = any(p_user_ids)
    and (
      (p_category = 'tournament_updates' and tournament_updates = false)
      or (p_category = 'community_announcements' and community_announcements = false)
    )
  );
$$;
