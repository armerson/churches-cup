-- A moderation audit trail: who approved/removed/restored a post or
-- comment, or resolved a report, and when. Every moderation action in
-- this app already goes through one of three SECURITY DEFINER
-- functions (moderate_post, moderate_comment, resolve_report —
-- 20261129210000_community_foundation.sql) specifically so the
-- business rule ("only an org/tournament admin may do this") can't be
-- bypassed — this just adds one more thing each of those already-
-- trusted functions does on the way out, the same way `audit_log`
-- elsewhere in this schema (core_schema.sql) records other admin
-- actions.
create table public.moderation_audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null check (action in (
    'post_approved', 'post_removed', 'post_restored',
    'comment_removed', 'comment_restored',
    'report_actioned', 'report_dismissed'
  )),
  target_type text not null check (target_type in ('post', 'comment', 'report')),
  target_id uuid not null,
  created_at timestamptz not null default now()
);

create index moderation_audit_log_org_idx on public.moderation_audit_log(org_id, created_at desc);

alter table public.moderation_audit_log enable row level security;

create policy "org moderators view their org's moderation log"
  on public.moderation_audit_log for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

-- Deliberately no INSERT/UPDATE/DELETE grant for authenticated at
-- all — the only writer is the three SECURITY DEFINER functions below,
-- which already run with elevated privileges and re-check
-- has_org_role() themselves before doing anything. A direct insert
-- here would let anyone forge an audit entry claiming an action they
-- never actually (and may not even be authorised to) take.
grant select on public.moderation_audit_log to authenticated;

create or replace function public.moderate_post(p_post_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.posts where id = p_post_id;
  if v_org_id is null then
    raise exception 'Post not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed', 'pending_review') then
    raise exception 'Invalid status';
  end if;
  update public.posts set status = p_status where id = p_post_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'removed' then 'post_removed' when 'published' then 'post_approved' else 'post_restored' end,
    'post', p_post_id
  );
end;
$$;

create or replace function public.moderate_comment(p_comment_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select p.org_id into v_org_id from public.comments c join public.posts p on p.id = c.post_id where c.id = p_comment_id;
  if v_org_id is null then
    raise exception 'Comment not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('published', 'removed') then
    raise exception 'Invalid status';
  end if;
  update public.comments set status = p_status where id = p_comment_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'removed' then 'comment_removed' else 'comment_restored' end,
    'comment', p_comment_id
  );
end;
$$;

create or replace function public.resolve_report(p_report_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select org_id into v_org_id from public.reports where id = p_report_id;
  if v_org_id is null then
    raise exception 'Report not found';
  end if;
  if not public.has_org_role(v_org_id, array['org_admin', 'tournament_admin']) then
    raise exception 'Not authorised';
  end if;
  if p_status not in ('actioned', 'dismissed') then
    raise exception 'Invalid status';
  end if;
  update public.reports set status = p_status, resolved_by = auth.uid(), resolved_at = now() where id = p_report_id;

  insert into public.moderation_audit_log (org_id, actor_user_id, action, target_type, target_id)
  values (
    v_org_id, auth.uid(),
    case p_status when 'actioned' then 'report_actioned' else 'report_dismissed' end,
    'report', p_report_id
  );
end;
$$;
