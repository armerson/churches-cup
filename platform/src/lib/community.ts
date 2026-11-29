import "server-only";
import { createClient } from "./supabase/server";

export type CommunityPost = {
  id: string;
  orgId: string;
  orgName: string;
  tournamentId: string | null;
  tournamentName: string | null;
  authorTeamName: string | null;
  postType: string;
  title: string | null;
  body: string | null;
  imageUrl: string | null;
  createdAt: string;
};

// Read-only for now (step 2 of the community platform — see AGENTS.md).
// Deliberately a single plain SELECT with no "which orgs is this user
// in" logic of its own: posts' own RLS ("org participants view
// published posts" / "org moderators view all their org's posts" / "authors
// view their own posts" — 20261129210000_community_foundation.sql)
// already restricts each ROW to orgs this caller actually participates
// in, so this just asks for everything and lets Postgres do the
// filtering, the same way every other RLS-respecting read in this app
// works. A signed-out visitor has no anon grant on `posts` at all, so
// the query errors — caught below and treated as "no posts", same
// graceful-degradation convention as lib/notices.ts.
export async function getCommunityFeed(): Promise<CommunityPost[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("posts")
    .select(
      `id, org_id, tournament_id, author_team_id, post_type, title, body, image_url, created_at,
       organisations(name), tournaments(name), teams(name)`,
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (error || !data) return [];

  return data.map((row) => {
    const org = Array.isArray(row.organisations) ? row.organisations[0] : row.organisations;
    const tournament = Array.isArray(row.tournaments) ? row.tournaments[0] : row.tournaments;
    const team = Array.isArray(row.teams) ? row.teams[0] : row.teams;
    return {
      id: row.id,
      orgId: row.org_id,
      orgName: org?.name ?? "",
      tournamentId: row.tournament_id,
      tournamentName: tournament?.name ?? null,
      authorTeamName: team?.name ?? null,
      postType: row.post_type,
      title: row.title,
      body: row.body,
      imageUrl: row.image_url,
      createdAt: row.created_at,
    };
  });
}
