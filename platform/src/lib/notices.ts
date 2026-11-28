import "server-only";
import { createClient } from "./supabase/server";

export type Notice = { id: string; message: string; createdAt: string };

// Not cached — same reason as everything else here (reads the session
// cookie via an RLS-respecting query), must sit behind Suspense.
export async function getNotices(tournamentId: string): Promise<Notice[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notices")
    .select("id, message, created_at")
    .eq("tournament_id", tournamentId)
    .order("created_at", { ascending: false });

  return (data ?? []).map((n) => ({ id: n.id, message: n.message, createdAt: n.created_at }));
}
