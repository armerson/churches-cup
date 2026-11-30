"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { withNext } from "@/lib/safe-next";

// join_team_via_invite() (SECURITY DEFINER) is the real gate — it
// re-checks the token resolves to a real team and that the caller is
// signed in. Joining creates a request the team manager approves
// (20261130130000), so this returns to the invite page, which then
// shows "waiting for approval" rather than a feed with no access yet.
export async function joinTeamByInviteAction(token: string) {
  const invitePath = `/invite/${encodeURIComponent(token)}`;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(withNext("/sign-in", invitePath));

  await supabase.rpc("join_team_via_invite", { p_token: token });
  redirect(invitePath);
}
