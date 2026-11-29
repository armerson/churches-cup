import "server-only";
import { createClient } from "./supabase/server";
import { getCurrentMemberships } from "./auth";

export type CommunityComment = {
  id: string;
  authorUserId: string;
  body: string;
  createdAt: string;
};

export type CommunityPost = {
  id: string;
  orgId: string;
  orgName: string;
  tournamentId: string | null;
  tournamentName: string | null;
  authorUserId: string | null;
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
    const list = commentsByPost.get(c.post_id) ?? [];
    list.push({ id: c.id, authorUserId: c.author_user_id, body: c.body, createdAt: c.created_at });
    commentsByPost.set(c.post_id, list);
  }

  return posts.map((row) => {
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
