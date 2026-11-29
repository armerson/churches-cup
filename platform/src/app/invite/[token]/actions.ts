"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// join_team_via_invite() (SECURITY DEFINER) is the real gate — it
// re-checks the token resolves to a real team and that the caller is
// signed in, same as every other RPC-backed action in this app.
export async function joinTeamByInviteAction(token: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/sign-in`);

  const { data: teamId, error } = await supabase.rpc("join_team_via_invite", { p_token: token });
  if (error || !teamId) redirect(`/invite/${token}`);

  redirect("/community");
}
