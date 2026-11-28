-- Web Push subscription storage. One row per browser/device a user has
-- enabled notifications on (a user can have several — phone, laptop,
-- etc.), keyed by the endpoint the browser's push service assigned,
-- which is already globally unique per subscription.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_key text not null,
  created_at timestamptz not null default now()
);

create index push_subscriptions_user_id_idx on public.push_subscriptions(user_id);

alter table public.push_subscriptions enable row level security;

-- A user only ever needs to manage their OWN subscriptions (subscribe on
-- this device, unsubscribe). Sending a notification is a server-only
-- operation via the service-role client (see lib/push.ts) — no
-- authenticated-role read policy is needed, or wanted, for "read anyone
-- else's subscription", so there isn't one.
create policy "users manage their own push subscriptions"
  on public.push_subscriptions
  for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Required in addition to the RLS policy above on a real Supabase
-- project with the Data API enabled — see AGENTS.md's "blind spot" note.
-- RLS restricts which rows an operation can touch; it does not grant the
-- operation at all without this.
grant select, insert, delete on public.push_subscriptions to authenticated;
