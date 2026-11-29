"use server";

import { redirect } from "next/navigation";
import { parseUKDateTime, scheduleWindowError } from "@/lib/tournament-schedule";
import { createClient } from "@/lib/supabase/server";
import { advanceBracket, maybeAutoGenerateGroupFedCompetitions } from "@/lib/bracket";
import { getTournamentBySlug, listPitches } from "@/lib/tournaments";
import { getFixtures } from "@/lib/fixtures";
import { scheduleConflict } from "@/lib/scheduling";
import { writeAdminScore } from "@/lib/score-write";
import { isOrgAdmin } from "@/lib/orgs";

export type ScoreActionState = { error: string | null };

// The scorer pickers in fixture-controls.tsx feed a hidden input holding a
// JSON array of names, one entry per goal. Malformed/missing input is
// treated as "no scorers entered" rather than an error — scorers are
// informational and shouldn't block a score submission.
function parseScorers(formData: FormData, field: string): string[] {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string" && v.length > 0) : [];
  } catch {
    return [];
  }
}

// These three redirect back to the same fixtures page on success instead
// of just returning a "success" flag for the client to render inline.
// Every other mutation in this app does the same (redirect after a
// successful write) — these were the only exception, relying instead on
// Next's implicit router-refresh-after-a-server-action behaviour, which
// turned out to be the one mutation path in the app that had never
// actually been exercised against a real deployment. Redirecting takes
// the same full-navigation code path every other action already uses
// successfully, rather than the untested partial-refresh one.

export async function submitScore(
  fixtureId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: ScoreActionState,
  formData: FormData,
): Promise<ScoreActionState> {
  const score1 = Number.parseInt(String(formData.get("score1") ?? ""), 10);
  const score2 = Number.parseInt(String(formData.get("score2") ?? ""), 10);
  const penRaw1 = String(formData.get("penScore1") ?? "").trim();
  const penRaw2 = String(formData.get("penScore2") ?? "").trim();
  const penScore1 = penRaw1 ? Number.parseInt(penRaw1, 10) : null;
  const penScore2 = penRaw2 ? Number.parseInt(penRaw2, 10) : null;

  if (!Number.isFinite(score1) || !Number.isFinite(score2) || score1 < 0 || score2 < 0) {
    return { error: "Enter both scores." };
  }

  const supabase = await createClient();

  // A draw is a normal, scoreable result in a round-robin group match —
  // only a knockout fixture (one tied to a bracket match) needs a
  // decisive winner to be able to advance.
  if (score1 === score2 && penScore1 === penScore2) {
    const { data: fixture } = await supabase
      .from("fixtures")
      .select("bracket_match_id")
      .eq("id", fixtureId)
      .maybeSingle();
    if (fixture?.bracket_match_id != null) {
      return { error: "Scores are level — enter a penalty shootout result to decide a winner." };
    }
  }

  // All authorisation + "one score per fixture" enforcement happens
  // inside this function — see
  // supabase/migrations/20261127210000_score_functions.sql and
  // 20261127230000_submit_score_penalties.sql.
  const { error } = await supabase.rpc("submit_score", {
    p_fixture_id: fixtureId,
    p_score1: score1,
    p_score2: score2,
    p_scorers1: parseScorers(formData, "scorers1"),
    p_scorers2: parseScorers(formData, "scorers2"),
    p_pen_score1: penScore1,
    p_pen_score2: penScore2,
  });

  if (error) {
    return { error: error.message };
  }
  redirect(`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`);
}

export async function confirmScore(
  fixtureId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: ScoreActionState,
  _formData: FormData,
): Promise<ScoreActionState> {
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_score", {
    p_fixture_id: fixtureId,
    p_status: "confirmed",
  });
  if (error) {
    return { error: error.message };
  }

  // Only runs the bracket-sync logic (and its service-role writes) as the
  // trusted consequence of the RLS-checked confirm above succeeding — see
  // lib/bracket.ts. A no-op for round-robin fixtures (no bracket_match_id).
  await advanceBracket(fixtureId);

  // A no-op for a knockout fixture (its competition already has no group
  // position to seed from) — only matters the moment a GROUP fixture
  // confirmation completes the very last group, which is exactly when a
  // direct group-fed competition (Championship, Plate — anything without
  // its own feeder) becomes generatable. See lib/bracket.ts for why this
  // exists: it used to need a manual "Generate knockout bracket" click
  // every time, easy to forget.
  const { data: fixture } = await supabase.from("fixtures").select("tournament_id").eq("id", fixtureId).maybeSingle();
  if (fixture?.tournament_id) {
    await maybeAutoGenerateGroupFedCompetitions(fixture.tournament_id);
  }

  redirect(`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`);
}

export async function disputeScore(
  fixtureId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: ScoreActionState,
  formData: FormData,
): Promise<ScoreActionState> {
  const note = String(formData.get("note") ?? "").trim();
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_score", {
    p_fixture_id: fixtureId,
    p_status: "disputed",
    p_dispute_note: note || null,
  });
  if (error) {
    return { error: error.message };
  }
  redirect(`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`);
}

// A tournament admin's direct override — unlike submit/confirm/dispute
// above, this works on a fixture in ANY score state, including a
// confirmed or disputed one, since the whole point is to let an admin
// fix a wrong or stuck result (e.g. an accidental dispute with no way
// back, or a dispute that's been resolved in person). The "scores" RLS
// policy already permits a tournament admin a direct write regardless of
// status ("tournament admins manage scores directly") — this re-checks
// explicitly rather than relying on that alone, same reasoning as every
// other admin-only action in this app. Always sets status to 'confirmed'
// (an override is itself the resolution), and re-runs advanceBracket so
// a corrected knockout result actually propagates — closing the gap
// noted in AGENTS.md where a direct score edit never used to do that.
export async function adminSetScore(
  fixtureId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: ScoreActionState,
  formData: FormData,
): Promise<ScoreActionState> {
  if (!(await isOrgAdmin(orgSlug))) {
    return { error: "Not authorised." };
  }

  const score1 = Number.parseInt(String(formData.get("score1") ?? ""), 10);
  const score2 = Number.parseInt(String(formData.get("score2") ?? ""), 10);
  const penRaw1 = String(formData.get("penScore1") ?? "").trim();
  const penRaw2 = String(formData.get("penScore2") ?? "").trim();
  const penScore1 = penRaw1 ? Number.parseInt(penRaw1, 10) : null;
  const penScore2 = penRaw2 ? Number.parseInt(penRaw2, 10) : null;

  if (!Number.isFinite(score1) || !Number.isFinite(score2) || score1 < 0 || score2 < 0) {
    return { error: "Enter both scores." };
  }

  const supabase = await createClient();

  if (score1 === score2 && penScore1 === penScore2) {
    const { data: fixture } = await supabase
      .from("fixtures")
      .select("bracket_match_id")
      .eq("id", fixtureId)
      .maybeSingle();
    if (fixture?.bracket_match_id != null) {
      return { error: "Scores are level — enter a penalty shootout result to decide a winner." };
    }
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { error } = await writeAdminScore(supabase,
    {
      fixture_id: fixtureId,
      score1,
      score2,
      scorers1: parseScorers(formData, "scorers1"),
      scorers2: parseScorers(formData, "scorers2"),
      pen_score1: penScore1,
      pen_score2: penScore2,
      status: "confirmed",
      submitted_by: user?.id ?? null,
      confirmed_by: user?.id ?? null,
      dispute_note: null,
    },
  );
  if (error) {
    return { error: error.message };
  }

  await advanceBracket(fixtureId);

  const { data: fixtureRow } = await supabase
    .from("fixtures")
    .select("tournament_id")
    .eq("id", fixtureId)
    .maybeSingle();
  if (fixtureRow?.tournament_id) {
    await maybeAutoGenerateGroupFedCompetitions(fixtureRow.tournament_id);
  }

  redirect(`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`);
}

// Assigns a pitch and/or kickoff time to a fixture — neither is set by
// fixture generation (it only decides who plays whom), so without this
// every fixture stayed pitch-less and unscheduled. A plain direct update;
// the "tournament admins manage fixtures" RLS policy already restricts
// this to an admin of the fixture's own tournament, this re-check is just
// the same early-exit convention every other admin action here follows.
export async function assignFixtureSchedule(
  fixtureId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: ScoreActionState,
  formData: FormData,
): Promise<ScoreActionState> {
  if (!(await isOrgAdmin(orgSlug))) {
    return { error: "Not authorised." };
  }

  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) return { error: "Tournament not found." };
  const [fixtures, pitches] = await Promise.all([getFixtures(tournament.id), listPitches(tournament.id)]);
  const fixture = fixtures.find((f) => f.id === fixtureId);
  if (!fixture) return { error: "Fixture not found in this tournament." };
  if (fixture.score?.status === "confirmed") return { error: "Completed matches keep their scheduled times." };
  const pitchId = String(formData.get("pitchId") ?? "").trim() || null;
  if (pitchId && !pitches.some((p) => p.id === pitchId)) return { error: "Choose a pitch from this tournament." };
  const scheduledAtRaw = String(formData.get("scheduledAt") ?? "").trim();
  const localStart = scheduledAtRaw ? parseUKDateTime(scheduledAtRaw, tournament.schedule.timeZone) : null;
  if (scheduledAtRaw && !localStart) return { error: "Choose a valid kickoff time in the tournament time zone, outside the clock-change hour." };
  const scheduledAt = localStart?.toISOString() ?? null;
  const durationRaw = String(formData.get("durationMinutes") ?? "").trim();
  const durationMinutes = durationRaw ? Number(durationRaw) : null;
  if (durationMinutes != null && (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 1440))
    return { error: "Match length must be whole minutes from 1 to 1440." };
  const plan = tournament.schedule;
  const conflict = scheduleConflict({ ...fixture, pitchId, scheduledAt, durationMinutes }, fixtures,
    fixture.isKnockout ? plan.knockoutGapMinutes : plan.groupGapMinutes,
    fixture.isKnockout ? plan.knockoutRestMinutes : plan.groupRestMinutes);
  if (conflict) return { error: conflict };
  if (scheduledAt && durationMinutes) {
    const windowError = scheduleWindowError([{ scheduledAt, durationMinutes }], plan, tournament.startsAt, tournament.endsAt);
    if (windowError) return { error: windowError };
    if (fixture.isKnockout) {
      const ordered = fixtures.filter((f) => f.competitionId === fixture.competitionId).sort((a, b) => (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0));
      const labels = [...new Set(ordered.map((f) => f.round))];
      const previous = [...fixtures.filter((f) => f.groupLabel != null), ...ordered.filter((f) => labels.indexOf(f.round) < labels.indexOf(fixture.round))];
      if (previous.some((f) => !f.scheduledAt || !f.durationMinutes)) return { error: "Schedule the group and earlier knockout rounds with match lengths first." };
      if (previous.some((f) => Date.parse(scheduledAt) < Date.parse(f.scheduledAt!) + (f.durationMinutes! + plan.knockoutRestMinutes) * 60_000))
        return { error: "Allow all feeder games to finish and teams to recover before this knockout kickoff." };
    }
  }
  const supabase = await createClient();
  const { error } = await supabase.from("fixtures")
    .update({ pitch_id: pitchId, scheduled_at: scheduledAt, duration_minutes: durationMinutes })
    .eq("id", fixtureId).eq("tournament_id", tournament.id).select("id").single();
  if (error) return { error: error.message };

  redirect(`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`);
}
