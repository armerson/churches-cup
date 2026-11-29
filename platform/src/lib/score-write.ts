import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
type ScoreValues = {
  fixture_id: string; score1: number; score2: number;
  scorers1: string[]; scorers2: string[]; pen_score1: number | null; pen_score2: number | null;
  status: "confirmed"; submitted_by: string | null; confirmed_by: string | null; dispute_note: null;
};
// Keep every write on the caller's RLS client. ON CONFLICT DO UPDATE
// requires SELECT on EXCLUDED scorer columns; separate literal-value
// INSERT/UPDATE statements don't, so protected names stay unreadable.
export async function writeAdminScore(db: SupabaseClient, values: ScoreValues) {
  const { data: existing, error: readError } = await db.from("scores").select("fixture_id").eq("fixture_id", values.fixture_id).maybeSingle();
  if (readError) return { error: readError };
  const update = () => db.from("scores").update(values).eq("fixture_id", values.fixture_id).select("fixture_id").single();
  if (existing) return update();
  const inserted = await db.from("scores").insert(values).select("fixture_id").single();
  // Another organiser may have entered this result after our read.
  return inserted.error?.code === "23505" ? update() : inserted;
}
