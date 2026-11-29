import "server-only";
import { createClient } from "./supabase/server";
import { getCurrentMemberships } from "./auth";

export type CommunityComment = {
  id: string;
  authorUserId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

export type PollOptionTally = { optionId: string; label: string; votes: number };
export type CommunityPoll = {
  pollId: string;
  question: string;
  options: PollOptionTally[];
  myOptionId: string | null;
};

export type CommunityPost = {
  id: string;
  orgId: string;
  orgName: string;
  tournamentId: string | null;
  tournamentName: string | null;
  authorUserId: string | null;
  authorName: string | null;
  authorTeamName: string | null;
  postType: string;
  title: string | null;
  body: string | null;
  imageUrl: string | null;
  status: string;
  createdAt: string;
  reactionCounts: Record<string, number>;
  myReaction: string | null;
  comments: CommunityComment[];
  poll: CommunityPoll | null;
  // Whether the CURRENT viewer administers THIS post's own org — drives
  // whether moderation controls (approve/remove) render for this post,
  // computed from getCurrentMemberships() rather than a server round
  // trip per post.
  isModerator: boolean;
};

const ADMIN_ROLES = new Set(["org_admin", "tournament_admin"]);

// Read-only for now (step 2), extended in step 3 with the reaction
// counts/current-viewer's-own-reaction/comments every post needs to
// render its interactive controls. Deliberately no "which orgs is this
// user in" filter of its own: `posts`' RLS (20261129210000_community_
// foundation.sql) already restricts each row to orgs the caller
// participates in (or their own post, or a moderator's org), so this
// just asks for everything and lets Postgres filter it — the same
// pattern every other RLS-respecting read in this app uses. A
// signed-out visitor has no `anon` grant on `posts` at all, so the
// query errors — caught below and treated as "no posts", same
// graceful-degradation convention as lib/notices.ts.
export async function getCommunityFeed(): Promise<CommunityPost[]> {
  const supabase = await createClient();
  const [{ data: posts, error }, memberships] = await Promise.all([
    supabase
      .from("posts")
      .select(
        `id, org_id, tournament_id, author_user_id, author_team_id, post_type, title, body, image_url, status, created_at,
         organisations(name), tournaments(name), teams(name)`,
      )
      .order("created_at", { ascending: false })
      .limit(50),
    getCurrentMemberships(),
  ]);

  if (error || !posts || posts.length === 0) return [];

  const moderatorOrgIds = new Set(
    memberships.filter((m) => ADMIN_ROLES.has(m.role)).map((m) => m.orgId),
  );

  const postIds = posts.map((p) => p.id);
  const [{ data: reactions }, { data: comments }, { data: userData }] = await Promise.all([
    supabase.from("reactions").select("post_id, user_id, reaction_type").in("post_id", postIds),
    supabase
      .from("comments")
      .select("id, post_id, author_user_id, body, created_at")
      .in("post_id", postIds)
      .order("created_at", { ascending: true }),
    supabase.auth.getUser(),
  ]);
  const user = userData.user;

  // Resolve display names for every post/comment author in one extra
  // query, rather than per-post — `profiles` is publicly readable
  // (name only, never anything sensitive), so this works for any
  // viewer including signed-out ones reading someone else's feed.
  const authorIds = [
    ...new Set([
      ...posts.map((p) => p.author_user_id).filter((id): id is string => id != null),
      ...(comments ?? []).map((c) => c.author_user_id),
    ]),
  ];
  const { data: profiles } =
    authorIds.length > 0
      ? await supabase.from("profiles").select("id, full_name").in("id", authorIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || "A participant"]));

  // Blocking is a preference, not a security boundary (see the
  // blocks table's own comment) — filtered out here in the app layer,
  // not by RLS.
  const myBlocks = user ? await getMyBlockedUserIds() : new Set<string>();

  // Polls: one extra query for the poll rows themselves plus the
  // viewer's own vote (poll_votes' RLS only ever lets a plain
  // participant see their OWN vote row — see step 1 — so this stays
  // correct for everyone), then one get_poll_tally() RPC call per poll
  // for aggregated counts. Tally is server-side aggregation, never a
  // raw poll_votes read, so no viewer ever sees who voted for what.
  const pollPostIds = posts.filter((p) => p.post_type === "poll").map((p) => p.id);
  const pollByPostId = new Map<string, CommunityPoll>();
  if (pollPostIds.length > 0) {
    const { data: polls } = await supabase.from("polls").select("id, post_id, question").in("post_id", pollPostIds);
    const pollIds = (polls ?? []).map((p) => p.id);
    const { data: myVotes } = user
      ? await supabase.from("poll_votes").select("poll_id, option_id").in("poll_id", pollIds)
      : { data: [] as { poll_id: string; option_id: string }[] };
    const myVoteByPoll = new Map((myVotes ?? []).map((v) => [v.poll_id, v.option_id]));

    const tallies = await Promise.all(
      (polls ?? []).map((p) => supabase.rpc("get_poll_tally", { p_poll_id: p.id })),
    );
    (polls ?? []).forEach((p, i) => {
      const options = (tallies[i].data ?? []) as { option_id: string; label: string; votes: number }[];
      pollByPostId.set(p.post_id, {
        pollId: p.id,
        question: p.question,
        options: options.map((o) => ({ optionId: o.option_id, label: o.label, votes: o.votes })),
        myOptionId: myVoteByPoll.get(p.id) ?? null,
      });
    });
  }

  const reactionCountsByPost = new Map<string, Record<string, number>>();
  const myReactionByPost = new Map<string, string>();
  for (const r of reactions ?? []) {
    const counts = reactionCountsByPost.get(r.post_id) ?? {};
    counts[r.reaction_type] = (counts[r.reaction_type] ?? 0) + 1;
    reactionCountsByPost.set(r.post_id, counts);
    if (user && r.user_id === user.id) myReactionByPost.set(r.post_id, r.reaction_type);
  }

  const commentsByPost = new Map<string, CommunityComment[]>();
  for (const c of comments ?? []) {
    if (myBlocks.has(c.author_user_id)) continue;
    const list = commentsByPost.get(c.post_id) ?? [];
    list.push({
      id: c.id,
      authorUserId: c.author_user_id,
      authorName: nameById.get(c.author_user_id) ?? "A participant",
      body: c.body,
      createdAt: c.created_at,
    });
    commentsByPost.set(c.post_id, list);
  }

  return posts
    .filter((row) => !row.author_user_id || !myBlocks.has(row.author_user_id))
    .map((row) => {
      const org = Array.isArray(row.organisations) ? row.organisations[0] : row.organisations;
      const tournament = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return {
        id: row.id,
        orgId: row.org_id,
        orgName: org?.name ?? "",
        tournamentId: row.tournament_id,
        tournamentName: tournament?.name ?? null,
        authorUserId: row.author_user_id,
        authorName: row.author_user_id ? (nameById.get(row.author_user_id) ?? "A participant") : null,
        authorTeamName: team?.name ?? null,
        postType: row.post_type,
        title: row.title,
        body: row.body,
        imageUrl: row.image_url,
        status: row.status,
        createdAt: row.created_at,
        reactionCounts: reactionCountsByPost.get(row.id) ?? {},
        myReaction: myReactionByPost.get(row.id) ?? null,
        comments: commentsByPost.get(row.id) ?? [],
        poll: pollByPostId.get(row.id) ?? null,
        isModerator: moderatorOrgIds.has(row.org_id),
      };
    });
}

export type PostableOrg = { orgId: string; orgName: string; isModerator: boolean };

// Every org the current user can post to: any membership role (an
// org_admin/tournament_admin/volunteer/referee/club_admin — matches
// is_org_participant()'s own definition), OR managing a team registered
// in one of that org's tournaments. Mirrors is_org_participant() in SQL
// deliberately — this is only ever used to decide what the "New post"
// form OFFERS; create_post() re-checks the real rule server-side
// regardless of what this returns.
export async function getPostableOrgs(): Promise<PostableOrg[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const byOrg = new Map<string, PostableOrg>();
  const memberships = await getCurrentMemberships();
  for (const m of memberships) {
    const isModerator = ADMIN_ROLES.has(m.role);
    const existing = byOrg.get(m.orgId);
    byOrg.set(m.orgId, {
      orgId: m.orgId,
      orgName: m.orgName,
      isModerator: isModerator || (existing?.isModerator ?? false),
    });
  }

  const [owned, managed] = await Promise.all([
    supabase.from("teams").select("id").eq("created_by", user.id),
    supabase.from("team_managers").select("team_id").eq("user_id", user.id),
  ]);
  const myTeamIds = [
    ...new Set([
      ...(owned.data ?? []).map((t) => t.id as string),
      ...(managed.data ?? []).map((m) => m.team_id as string),
    ]),
  ];

  if (myTeamIds.length > 0) {
    const { data: regs } = await supabase
      .from("registrations")
      .select("tournaments(org_id, organisations(name))")
      .in("team_id", myTeamIds);
    for (const r of regs ?? []) {
      const tournament = Array.isArray(r.tournaments) ? r.tournaments[0] : r.tournaments;
      if (!tournament) continue;
      const org = Array.isArray(tournament.organisations) ? tournament.organisations[0] : tournament.organisations;
      if (!byOrg.has(tournament.org_id)) {
        byOrg.set(tournament.org_id, { orgId: tournament.org_id, orgName: org?.name ?? "", isModerator: false });
      }
    }
  }

  return [...byOrg.values()];
}

export type PostableTeam = { teamId: string; teamName: string };

// A user's own teams, for "post AS this team" — reuses the same
// owned/managed lookup as getMyTeams() (lib/teams.ts) rather than
// importing it directly, since this only needs id+name, not the fuller
// shape that module returns elsewhere.
export async function getMyPostableTeams(): Promise<PostableTeam[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const [owned, managed] = await Promise.all([
    supabase.from("teams").select("id, name").eq("created_by", user.id),
    supabase.from("team_managers").select("teams(id, name)").eq("user_id", user.id),
  ]);
  const byId = new Map<string, PostableTeam>();
  for (const t of owned.data ?? []) byId.set(t.id, { teamId: t.id, teamName: t.name });
  for (const row of managed.data ?? []) {
    const t = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    if (t) byId.set(t.id, { teamId: t.id, teamName: t.name });
  }
  return [...byId.values()];
}

const MODERATION_PAGE_SIZE = 20;

export type OrgReport = {
  id: string;
  targetType: string;
  targetId: string;
  reason: string | null;
  createdAt: string;
  reporterUserId: string;
  // A short preview of the reported content, resolved separately below
  // since target_id has no FK (it points at either posts or comments —
  // see the migration's own comment on why) — null if the content was
  // since deleted outright.
  preview: string | null;
};

export type Page<T> = { items: T[]; hasMore: boolean };

// The organiser-facing moderation queue: open reports, each with a
// short preview of what's actually being reported. isOrgAdmin() (the
// caller) is a UI convenience as always — the real gate is
// "org moderators view their org's reports"' RLS policy, which this
// plain select relies on exactly like every other RLS-respecting read.
// `page` is 0-indexed; fetches one extra row beyond the page size to
// know whether a next page exists without a separate count query.
export async function getOrgReports(orgId: string, page = 0): Promise<Page<OrgReport>> {
  const supabase = await createClient();
  const from = page * MODERATION_PAGE_SIZE;
  const { data: reports } = await supabase
    .from("reports")
    .select("id, target_type, target_id, reason, created_at, reporter_user_id")
    .eq("org_id", orgId)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .range(from, from + MODERATION_PAGE_SIZE);
  if (!reports || reports.length === 0) return { items: [], hasMore: false };

  const hasMore = reports.length > MODERATION_PAGE_SIZE;
  const pageRows = hasMore ? reports.slice(0, MODERATION_PAGE_SIZE) : reports;

  const postIds = pageRows.filter((r) => r.target_type === "post").map((r) => r.target_id);
  const commentIds = pageRows.filter((r) => r.target_type === "comment").map((r) => r.target_id);
  const [{ data: posts }, { data: comments }] = await Promise.all([
    postIds.length > 0
      ? supabase.from("posts").select("id, title, body").in("id", postIds)
      : Promise.resolve({ data: [] as { id: string; title: string | null; body: string | null }[] }),
    commentIds.length > 0
      ? supabase.from("comments").select("id, body").in("id", commentIds)
      : Promise.resolve({ data: [] as { id: string; body: string }[] }),
  ]);
  const postPreview = new Map((posts ?? []).map((p) => [p.id, p.title || p.body || ""]));
  const commentPreview = new Map((comments ?? []).map((c) => [c.id, c.body]));

  return {
    items: pageRows.map((r) => ({
      id: r.id,
      targetType: r.target_type,
      targetId: r.target_id,
      reason: r.reason,
      createdAt: r.created_at,
      reporterUserId: r.reporter_user_id,
      preview: r.target_type === "post" ? (postPreview.get(r.target_id) ?? null) : (commentPreview.get(r.target_id) ?? null),
    })),
    hasMore,
  };
}

// Testimonies/ministry stories awaiting approval for this org — the
// other half of the moderation queue (create_post() always lands these
// in pending_review, see step 1).
//
// Queries `posts` directly, scoped to this org and pending_review,
// rather than filtering getCommunityFeed()'s output as a previous
// version did. That was a real bug, not just a missing pagination
// nicety: getCommunityFeed() caps itself at the 50 most recently
// created posts PLATFORM-WIDE (across every org) before this function
// ever filtered by org — a pending testimony could silently vanish
// from the moderation queue the moment 50 newer posts existed anywhere
// on the platform, long before any pagination control would have been
// needed to reach it.
export async function getOrgPendingPosts(orgId: string, page = 0): Promise<Page<CommunityPost>> {
  const supabase = await createClient();
  const from = page * MODERATION_PAGE_SIZE;
  const { data: rows } = await supabase
    .from("posts")
    .select(
      `id, org_id, tournament_id, author_user_id, author_team_id, post_type, title, body, image_url, status, created_at,
       organisations(name), tournaments(name), teams(name)`,
    )
    .eq("org_id", orgId)
    .eq("status", "pending_review")
    .order("created_at", { ascending: false })
    .range(from, from + MODERATION_PAGE_SIZE);
  if (!rows || rows.length === 0) return { items: [], hasMore: false };

  const hasMore = rows.length > MODERATION_PAGE_SIZE;
  const pageRows = hasMore ? rows.slice(0, MODERATION_PAGE_SIZE) : rows;

  const authorIds = [...new Set(pageRows.map((r) => r.author_user_id).filter((id): id is string => id != null))];
  const { data: profiles } =
    authorIds.length > 0
      ? await supabase.from("profiles").select("id, full_name").in("id", authorIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || "A participant"]));

  return {
    items: pageRows.map((row) => {
      const org = Array.isArray(row.organisations) ? row.organisations[0] : row.organisations;
      const tournament = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
      return {
        id: row.id,
        orgId: row.org_id,
        orgName: org?.name ?? "",
        tournamentId: row.tournament_id,
        tournamentName: tournament?.name ?? null,
        authorUserId: row.author_user_id,
        authorName: row.author_user_id ? (nameById.get(row.author_user_id) ?? "A participant") : null,
        authorTeamName: team?.name ?? null,
        postType: row.post_type,
        title: row.title,
        body: row.body,
        imageUrl: row.image_url,
        status: row.status,
        createdAt: row.created_at,
        reactionCounts: {},
        myReaction: null,
        comments: [],
        poll: null,
        isModerator: true,
      };
    }),
    hasMore,
  };
}

// A preference, not a security boundary — see the blocks table's own
// comment in 20261129210000_community_foundation.sql. Used by
// getCommunityFeed() to filter a blocked user's posts/comments out of
// the CURRENT viewer's own feed; blocks RLS already restricts this to
// the caller's own blocker_user_id rows, so no org/participant check
// is needed here.
async function getMyBlockedUserIds(): Promise<Set<string>> {
  const supabase = await createClient();
  const { data } = await supabase.from("blocks").select("blocked_user_id");
  return new Set((data ?? []).map((b) => b.blocked_user_id as string));
}

export type BlockedUser = { userId: string; name: string };

export async function getMyBlocks(): Promise<BlockedUser[]> {
  const supabase = await createClient();
  const { data: blocks } = await supabase.from("blocks").select("blocked_user_id");
  const userIds = (blocks ?? []).map((b) => b.blocked_user_id as string);
  if (userIds.length === 0) return [];

  const { data: profiles } = await supabase.from("profiles").select("id, full_name").in("id", userIds);
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || "A participant"]));
  return userIds.map((userId) => ({ userId, name: nameById.get(userId) ?? "A participant" }));
}

export type ModerationLogEntry = {
  id: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
};

// moderation_audit_log's own RLS ("org moderators view their org's
// moderation log") is the real gate; this is a plain RLS-respecting
// read, same as every other admin-facing list in this app. Every row
// here was written by moderate_post()/moderate_comment()/
// resolve_report() themselves (20261129260000) — nothing in the app
// ever writes this table directly (no grant exists for that).
export async function getModerationLog(orgId: string, page = 0): Promise<Page<ModerationLogEntry>> {
  const supabase = await createClient();
  const from = page * MODERATION_PAGE_SIZE;
  const { data: rows } = await supabase
    .from("moderation_audit_log")
    .select("id, actor_user_id, action, target_type, target_id, created_at")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .range(from, from + MODERATION_PAGE_SIZE);
  if (!rows || rows.length === 0) return { items: [], hasMore: false };

  const hasMore = rows.length > MODERATION_PAGE_SIZE;
  const pageRows = hasMore ? rows.slice(0, MODERATION_PAGE_SIZE) : rows;

  const actorIds = [...new Set(pageRows.map((r) => r.actor_user_id).filter((id): id is string => id != null))];
  const { data: profiles } =
    actorIds.length > 0
      ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
      : { data: [] as { id: string; full_name: string | null }[] };
  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name || "An admin"]));

  return {
    items: pageRows.map((r) => ({
      id: r.id,
      actorName: r.actor_user_id ? (nameById.get(r.actor_user_id) ?? "An admin") : "An admin",
      action: r.action,
      targetType: r.target_type,
      targetId: r.target_id,
      createdAt: r.created_at,
    })),
    hasMore,
  };
}
