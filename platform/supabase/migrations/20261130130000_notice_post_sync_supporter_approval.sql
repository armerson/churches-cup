-- Closed-beta consolidation: (1) a tournament notice and the community
-- post it's mirrored into (postNotice) are deleted together, from either
-- side; (2) joining a team's community through its invite link now
-- needs the team manager's approval, and managers can remove supporters.

-- ---------------------------------------------------------------------
-- 1. Notice <-> mirrored post link
-- ---------------------------------------------------------------------

-- Deleting the post (community delete, by its author or an org
-- moderator) cascades to the notice; deleting the notice (admin page, or
-- the tournament itself) removes the post via the trigger below.
alter table public.notices
  add column post_id uuid unique references public.posts(id) on delete cascade;

-- A link may only point at this same tournament's tournament_update
-- post. Without this, a tournament admin could link their notice to
-- someone else's post and have the delete trigger remove it, or let an
-- unrelated post's author delete their notice by deleting that post.
create or replace function public.check_notice_post_link()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.post_id is not null and not exists (
    select 1 from public.posts p
    where p.id = new.post_id
      and p.post_type = 'tournament_update'
      and p.tournament_id = new.tournament_id
  ) then
    raise exception 'A notice can only be linked to its own tournament''s update post';
  end if;
  return new;
end;
$$;

create trigger notices_check_post_link
  before insert or update of post_id, tournament_id on public.notices
  for each row execute function public.check_notice_post_link();

-- SECURITY DEFINER because the notice's deleter (administers_tournament)
-- may not be the post's author, and a tournament_admin of one tournament
-- is an org moderator anyway. The link check above is what makes this
-- safe: the linked row is always this tournament's own update post.
create or replace function public.delete_notice_mirrored_post()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.post_id is not null then
    delete from public.posts where id = old.post_id and post_type = 'tournament_update';
  end if;
  return old;
end;
$$;

create trigger notices_delete_mirrored_post
  after delete on public.notices
  for each row execute function public.delete_notice_mirrored_post();

-- Backfill notices posted before this link existed: postNotice created
-- the post with the same tournament and body moments after the notice.
-- Only unambiguous one-to-one matches are linked.
with matches as (
  select n.id as notice_id, p.id as post_id
  from public.notices n
  join public.posts p
    on p.post_type = 'tournament_update'
   and p.tournament_id = n.tournament_id
   and p.body = n.message
   and p.created_at between n.created_at and n.created_at + interval '2 minutes'
  where n.post_id is null
),
unique_matches as (
  select notice_id, min(post_id::text)::uuid as post_id
  from matches
  where notice_id in (select notice_id from matches group by notice_id having count(*) = 1)
    and post_id in (select post_id from matches group by post_id having count(*) = 1)
  group by notice_id
)
update public.notices n
set post_id = u.post_id
from unique_matches u
where n.id = u.notice_id;

-- ---------------------------------------------------------------------
-- 2. Supporter approval and removal
-- ---------------------------------------------------------------------

-- Existing supporters joined before approval existed and keep access.
alter table public.team_supporters
  add column status text not null default 'approved'
    check (status in ('pending', 'approved')),
  add column approved_at timestamptz,
  add column approved_by uuid references auth.users(id) on delete set null;

-- Managers can now remove (decline or revoke) a supporter. The existing
-- policy still lets a supporter leave on their own.
create policy "team managers remove their team's supporters"
  on public.team_supporters for delete
  using (public.manages_team(team_id));

-- Joining now creates a pending request. Re-following the link while
-- pending or approved changes nothing; someone removed by the manager
-- can ask again, and it's pending again.
create or replace function public.join_team_via_invite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_team_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to join a team''s community';
  end if;

  select team_id into v_team_id from public.team_invite_links where token = p_token;
  if v_team_id is null then
    raise exception 'That invite link is no longer valid';
  end if;

  insert into public.team_supporters (team_id, user_id, status)
  values (v_team_id, auth.uid(), 'pending')
  on conflict (team_id, user_id) do nothing;

  return v_team_id;
end;
$$;

-- Approving goes through a function (no UPDATE grant on the table), so
-- a supporter can never approve themselves and approved_by is always
-- the real manager. p_user_id null approves every pending request.
create or replace function public.approve_team_supporters(p_team_id uuid, p_user_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if not public.manages_team(p_team_id) then
    raise exception 'Only this team''s manager can approve supporters';
  end if;

  update public.team_supporters
  set status = 'approved', approved_at = now(), approved_by = auth.uid()
  where team_id = p_team_id
    and status = 'pending'
    and (p_user_id is null or user_id = p_user_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.approve_team_supporters(uuid, uuid) from public, anon;
grant execute on function public.approve_team_supporters(uuid, uuid) to authenticated;

-- Only an APPROVED supporter counts as a community participant.
create or replace function public.is_org_participant(p_org_id uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select
    public.has_org_role(p_org_id, array['org_admin', 'tournament_admin', 'volunteer', 'referee', 'club_admin'])
    or exists (
      select 1
      from public.registrations r
      join public.tournaments t on t.id = r.tournament_id
      where t.org_id = p_org_id
        and r.status not in ('withdrawn', 'cancelled')
        and public.manages_team(r.team_id)
    )
    or exists (
      select 1
      from public.team_supporters ts
      join public.registrations r on r.team_id = ts.team_id
      join public.tournaments t on t.id = r.tournament_id
      where t.org_id = p_org_id
        and r.status not in ('withdrawn', 'cancelled')
        and ts.user_id = auth.uid()
        and ts.status = 'approved'
    );
$$;
