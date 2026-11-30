"use server";

import { redirect } from "next/navigation";
import { randomBytes } from "node:crypto";
import { createClient } from "@/lib/supabase/server";

export type FormState = { error: string | null };

// team_profiles' own RLS ("team managers edit their own team's
// profile") is the real gate — this upsert works for a manager and is
// silently rejected for anyone else, same as every other RLS-gated
// write in this app.
export async function updateTeamProfileAction(
  teamId: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const bio = String(formData.get("bio") ?? "").trim() || null;
  const crestUrl = String(formData.get("crestUrl") ?? "").trim() || null;
  const homeVenue = String(formData.get("homeVenue") ?? "").trim() || null;
  const foundedYearRaw = String(formData.get("foundedYear") ?? "").trim();
  const foundedYear = foundedYearRaw ? Number.parseInt(foundedYearRaw, 10) : null;

  const supabase = await createClient();
  const { error } = await supabase.from("team_profiles").upsert({
    team_id: teamId,
    bio,
    crest_url: crestUrl,
    home_venue: homeVenue,
    founded_year: foundedYear,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    return { error: error.message };
  }

  redirect(`/teams/${teamId}`);
}

export async function followTeamAction(teamId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  await supabase.from("team_follows").upsert({ team_id: teamId, user_id: user.id });
  redirect(`/teams/${teamId}`);
}

export async function unfollowTeamAction(teamId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  await supabase.from("team_follows").delete().eq("team_id", teamId).eq("user_id", user.id);
  redirect(`/teams/${teamId}`);
}

// team_invite_links' own RLS ("team managers manage their own invite
// link") is the real gate. Upserting with a fresh token is how
// "regenerate" works — same row (team_id is the primary key), new
// token, so the old link stops resolving immediately (see
// get_team_by_invite_token()).
export async function createOrRegenerateInviteAction(teamId: string) {
  const supabase = await createClient();
  const token = randomBytes(18).toString("base64url");
  await supabase.from("team_invite_links").upsert({ team_id: teamId, token });
  redirect(`/teams/${teamId}`);
}

// approve_team_supporters() (SECURITY DEFINER, 20261130130000) re-checks
// manages_team(); there is no UPDATE grant on team_supporters, so this
// is the only way a request becomes approved. userId null approves all.
export async function approveSupporterAction(teamId: string, userId: string | null) {
  const supabase = await createClient();
  await supabase.rpc("approve_team_supporters", { p_team_id: teamId, p_user_id: userId });
  redirect(`/teams/${teamId}`);
}

// Declining a request and removing an approved supporter are the same
// delete, allowed by "team managers remove their team's supporters".
// They can ask again through the link, which starts a new request.
export async function removeSupporterAction(teamId: string, userId: string) {
  const supabase = await createClient();
  await supabase.from("team_supporters").delete().eq("team_id", teamId).eq("user_id", userId);
  redirect(`/teams/${teamId}`);
}
