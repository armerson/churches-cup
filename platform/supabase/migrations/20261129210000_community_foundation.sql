-- Community platform, step 1 of 6: schema + moderation foundation ONLY.
-- Deliberately no UI/lib code lands alongside this migration — every
-- RLS policy and SECURITY DEFINER function here is verified locally
-- with real allowed/rejected scenarios (see the project's established
-- discipline) before any page exists to call it, same as every other
-- migration, but non-negotiable here specifically: this is the first
-- content in this app any non-admin user can freely publish, and
-- 'testimony'/'ministry' posts carry real safeguarding weight.

-- Who can participate in an org's community: any existing membership
-- role, OR a user who manages a team registered (any status) in one of
-- that org's tournaments — the "has a real stake in this org" bar,
-- generalised beyond admin roles since ordinary team managers/players
-- are exactly who should be able to post here, not just organisers.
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
        and public.manages_team(r.team_id)
    );
$$;

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete set null,
  author_user_id uuid references auth.users(id) on delete set null,
  author_team_id uuid references public.teams(id) on delete set null,
  post_type text not null check (post_type in (
    'announcement', 'tournament_update', 'photo', 'team_update', 'testimony', 'ministry', 'poll'
  )),
  title text,
  body text,
  image_url text,
  status text not null default 'published' check (status in ('published', 'pending_review', 'removed')),
  created_at timestamptz not null default now()
);
create index posts_org_idx on public.posts(org_id, created_at desc);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_user_id uuid not null references auth.users(id) on delete cascade,
  body text not null,
  status text not null default 'published' check (status in ('published', 'removed')),
  created_at timestamptz not null default now()
);
create index comments_post_idx on public.comments(post_id, created_at);

create table public.reactions (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction_type text not null default 'like' check (reaction_type in ('like', 'pray', 'celebrate')),
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create table public.polls (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null unique references public.posts(id) on delete cascade,
  question text not null,
  closes_at timestamptz
);

create table public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  label text not null,
  sort_order int not null default 0
);

create table public.poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls(id) on delete cascade,
  option_id uuid not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, user_id)
);

-- target_id intentionally has no FK — it points at either posts.id or
-- comments.id depending on target_type, and a single FK can't express
-- that. Validated inside the app layer / resolve_report, not here.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post', 'comment')),
  target_id uuid not null,
  reason text,
  status text not null default 'open' check (status in ('open', 'actioned', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_by uuid references auth.users(id),
  resolved_at timestamptz
);
create index reports_org_idx on public.reports(org_id, status);

-- A preference, not a security boundary — blocked content isn't
-- secret, a blocker just doesn't want to see it. Enforced by filtering
-- in the app's own queries (same convenience-layer convention as
-- lib/orgs.ts's isOrgAdmin()), not by RLS hiding rows from anyone else.
create table public.blocks (
  blocker_user_id uuid not null references auth.users(id) on delete cascade,
  blocked_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_user_id, blocked_user_id),
  check (blocker_user_id <> blocked_user_id)
);

-- ── Posting, with the business rules RLS alone can't safely express ──────────
--
-- Deliberately the ONLY way a post is ever created (posts has no
-- authenticated-role INSERT grant at all — see below) — same reasoning
-- as register_team_for_tournament()/submit_score(): "who may post an
-- official announcement" and "testimonies always need review" are rules
-- a blanket RLS policy would either get wrong or have to duplicate this
-- same logic into anyway.
create or replace function public.create_post(
  p_org_id uuid,
  p_post_type text,
  p_title text,
  p_body text,
  p_image_url text default null,
  p_tournament_id uuid default null,
  p_author_team_id uuid default null,
  p_poll_question text default null,
  p_poll_options text[] default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post_id uuid;
  v_is_moderator boolean;
  v_status text;
  v_poll_id uuid;
  v_idx int;
begin
  if not public.is_org_participant(p_org_id) then
    raise exception 'Not a participant of this organisation';
  end if;

  if p_author_team_id is not null and not public.manages_team(p_author_team_id) then
    raise exception 'You do not manage that team';
  end if;

  if p_post_type not in (
    'announcement', 'tournament_update', 'photo', 'team_update', 'testimony', 'ministry', 'poll'
  ) then
    raise exception 'Invalid post type';
  end if;

  v_is_moderator := public.has_org_role(p_org_id, array['org_admin', 'tournament_admin']);

  -- Official-sounding post types are organiser-only — re-checked here
  -- regardless of what the UI offers, same as every SECURITY DEFINER
  -- function in this app.
  if p_post_type in ('announcement', 'tournament_update') and not v_is_moderator then
    raise exception 'Only an organiser can post an announcement or tournament update';
  end if;

  -- Testimonies/ministry stories ALWAYS start pending review, even a
  -- moderator's own — the one content type sensitive enough that
  -- nobody self-publishes it outright, not just non-admins.
  if p_post_type in ('testimony', 'ministry') then
    v_status := 'pending_review';
  else
    v_status := 'published';
  end if;

  insert into public.posts (org_id, tournament_id, author_user_id, author_team_id, post_type, title, body, image_url, status)
  values (p_org_id, p_tournament_id, auth.uid(), p_author_team_id, p_post_type, p_title, p_body, p_image_url, v_status)
  returning id into v_post_id;

  if p_post_type = 'poll' then
    if p_poll_question is null or p_poll_options is null or array_length(p_poll_options, 1) < 2 then
      raise exception 'A poll needs a question and at least two options';
    end if;
    insert into public.polls (post_id, question) values (v_post_id, p_poll_question) returning id into v_poll_id;
    for v_idx in 1 .. array_length(p_poll_options, 1) loop
      insert into public.poll_options (poll_id, label, sort_order) values (v_poll_id, p_poll_options[v_idx], v_idx);
    end loop;
  end if;

  return v_post_id;
end;
$$;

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
end;
$$;

-- One vote per user per poll — re-voting changes the existing row
-- rather than erroring, so "change your mind" doesn't need a separate
-- delete-then-insert dance client-side.
create or replace function public.cast_poll_vote(p_poll_id uuid, p_option_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
  v_status text;
begin
  select p.org_id, p.status into v_org_id, v_status
    from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = p_poll_id;
  if v_org_id is null then
    raise exception 'Poll not found';
  end if;
  if v_status <> 'published' then
    raise exception 'This poll is not open';
  end if;
  if not public.is_org_participant(v_org_id) then
    raise exception 'Not a participant of this organisation';
  end if;
  if not exists (select 1 from public.poll_options where id = p_option_id and poll_id = p_poll_id) then
    raise exception 'Invalid option for this poll';
  end if;

  insert into public.poll_votes (poll_id, option_id, user_id)
  values (p_poll_id, p_option_id, auth.uid())
  on conflict (poll_id, user_id) do update set option_id = excluded.option_id, created_at = now();
end;
$$;

-- Aggregated counts only — individual poll_votes rows stay restricted
-- (see RLS below) so an ordinary participant can see results without
-- seeing who voted for what.
create or replace function public.get_poll_tally(p_poll_id uuid)
returns table(option_id uuid, label text, votes bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_org_id uuid;
begin
  select p.org_id into v_org_id from public.polls pl join public.posts p on p.id = pl.post_id where pl.id = p_poll_id;
  if v_org_id is null then
    raise exception 'Poll not found';
  end if;
  if not public.is_org_participant(v_org_id) then
    raise exception 'Not authorised';
  end if;
  return query
    select po.id, po.label, count(pv.id)
    from public.poll_options po
    left join public.poll_votes pv on pv.option_id = po.id
    where po.poll_id = p_poll_id
    group by po.id, po.label, po.sort_order
    order by po.sort_order;
end;
$$;

-- ── Row Level Security ───────────────────────────────────────────────────────

alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.reactions enable row level security;
alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;
alter table public.reports enable row level security;
alter table public.blocks enable row level security;

create policy "org participants view published posts"
  on public.posts for select
  using (status = 'published' and public.is_org_participant(org_id));

create policy "authors view their own posts"
  on public.posts for select
  using (author_user_id = auth.uid());

create policy "org moderators view all their org's posts"
  on public.posts for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "authors delete their own posts"
  on public.posts for delete
  using (author_user_id = auth.uid());

create policy "org moderators delete any post in their org"
  on public.posts for delete
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "comments follow their post's visibility"
  on public.comments for select
  using (
    status = 'published' and exists (
      select 1 from public.posts p
      where p.id = comments.post_id
        and (
          (p.status = 'published' and public.is_org_participant(p.org_id))
          or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
        )
    )
  );

create policy "authors view their own comments"
  on public.comments for select
  using (author_user_id = auth.uid());

create policy "org participants comment on visible published posts"
  on public.comments for insert
  with check (
    author_user_id = auth.uid()
    and exists (
      select 1 from public.posts p
      where p.id = comments.post_id and p.status = 'published' and public.is_org_participant(p.org_id)
    )
  );

create policy "authors delete their own comments"
  on public.comments for delete
  using (author_user_id = auth.uid());

create policy "org moderators moderate comments"
  on public.comments for all
  using (exists (
    select 1 from public.posts p where p.id = comments.post_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ))
  with check (exists (
    select 1 from public.posts p where p.id = comments.post_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ));

create policy "reactions follow their post's visibility"
  on public.reactions for select
  using (exists (
    select 1 from public.posts p
    where p.id = reactions.post_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "users react to visible published posts as themselves"
  on public.reactions for insert
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.posts p where p.id = reactions.post_id and p.status = 'published' and public.is_org_participant(p.org_id))
  );

create policy "users update their own reaction"
  on public.reactions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "users remove their own reaction"
  on public.reactions for delete
  using (user_id = auth.uid());

create policy "polls follow their post's visibility"
  on public.polls for select
  using (exists (
    select 1 from public.posts p
    where p.id = polls.post_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "poll options follow their poll's post visibility"
  on public.poll_options for select
  using (exists (
    select 1 from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = poll_options.poll_id
      and ((p.status = 'published' and public.is_org_participant(p.org_id)) or public.has_org_role(p.org_id, array['org_admin', 'tournament_admin']))
  ));

create policy "users view their own poll vote"
  on public.poll_votes for select
  using (user_id = auth.uid());

create policy "org moderators view all poll votes in their org"
  on public.poll_votes for select
  using (exists (
    select 1 from public.polls pl join public.posts p on p.id = pl.post_id
    where pl.id = poll_votes.poll_id and public.has_org_role(p.org_id, array['org_admin', 'tournament_admin'])
  ));

create policy "reporters view their own reports"
  on public.reports for select
  using (reporter_user_id = auth.uid());

create policy "org moderators view their org's reports"
  on public.reports for select
  using (public.has_org_role(org_id, array['org_admin', 'tournament_admin']));

create policy "org participants file a report"
  on public.reports for insert
  with check (reporter_user_id = auth.uid() and public.is_org_participant(org_id));

create policy "users manage their own blocks"
  on public.blocks for all
  using (blocker_user_id = auth.uid())
  with check (blocker_user_id = auth.uid());

-- ── Grants ────────────────────────────────────────────────────────────────
-- Required in addition to the RLS policies above on a real Supabase
-- project with the Data API enabled — see AGENTS.md's "blind spot" note.
-- posts/poll_votes/polls/poll_options deliberately have NO authenticated
-- insert/update grant — every write with a business rule to enforce
-- goes through the functions below instead (status defaults, who may
-- post what, one-vote-per-poll). comments/reactions/reports/blocks have
-- no nuance beyond "is this your own row", so plain RLS-gated grants
-- are enough for them.

grant execute on function public.is_org_participant(uuid) to authenticated;
grant execute on function public.create_post(uuid, text, text, text, text, uuid, uuid, text, text[]) to authenticated;
grant execute on function public.moderate_post(uuid, text) to authenticated;
grant execute on function public.moderate_comment(uuid, text) to authenticated;
grant execute on function public.resolve_report(uuid, text) to authenticated;
grant execute on function public.cast_poll_vote(uuid, uuid) to authenticated;
grant execute on function public.get_poll_tally(uuid) to authenticated;

grant select, delete on public.posts to authenticated;
grant select, insert, delete on public.comments to authenticated;
grant select, insert, update, delete on public.reactions to authenticated;
grant select on public.polls to authenticated;
grant select on public.poll_options to authenticated;
grant select on public.poll_votes to authenticated;
grant select, insert on public.reports to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;
