"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type RosterActionState = { error: string | null };

// Replaces the whole squad in one go (delete then insert) — same "save
// the team sheet" UX as the old churches-cup app, not per-player CRUD.
// No explicit authorisation re-check here: the "rosters" RLS policy
// already restricts both the delete and the insert to manages_team(team_id)
// for this registration's own team (or a tournament admin), and an
// unauthorised insert attempt fails with Postgres's own clear
// row-level-security error rather than silently succeeding.
export async function saveRoster(
  registrationId: string,
  _prevState: RosterActionState,
  formData: FormData,
): Promise<RosterActionState> {
  const names = formData.getAll("playerName").map((v) => String(v).trim());
  const shirtNumbersRaw = formData.getAll("shirtNumber").map(String);

  const players = names
    .map((name, i) => {
      const raw = shirtNumbersRaw[i]?.trim();
      const shirtNumber = raw ? Number.parseInt(raw, 10) : null;
      return { name, shirtNumber: Number.isFinite(shirtNumber) ? shirtNumber : null };
    })
    .filter((p) => p.name.length > 0);

  if (players.length === 0) {
    return { error: "Add at least one player." };
  }

  const supabase = await createClient();

  const { error: deleteError } = await supabase
    .from("rosters")
    .delete()
    .eq("registration_id", registrationId);
  if (deleteError) {
    return { error: deleteError.message };
  }

  const { error: insertError } = await supabase.from("rosters").insert(
    players.map((p) => ({
      registration_id: registrationId,
      player_name: p.name,
      shirt_number: p.shirtNumber,
    })),
  );
  if (insertError) {
    return { error: insertError.message };
  }

  redirect(`/registrations/${registrationId}/roster`);
}
