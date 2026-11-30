"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  getCompetitionSessionConfig,
  getOrgIdBySlug,
  getPlayingSessions,
  getSessionPitchIds,
  getTournamentAdminView,
  getTournamentBySlug,
  listPitches,
} from "@/lib/tournaments";
import { ALLOCATION_MODES, expandSessions, scheduleAcrossSessions, type SessionDefinition } from "@/lib/session-scheduler";
import {
  splitIntoGroups,
  generateRoundRobinFixtures,
  scheduleGroupFixtures,
  scheduleLeagueFixtures,
  scheduleKnockoutFixtures,
} from "@/lib/scheduling";
import { persistGeneratedBracket } from "@/lib/bracket";
import { getFixtures } from "@/lib/fixtures";
import { allGroupsComplete, getGroupPositionEntrants } from "@/lib/progression";
import { isOrgAdmin } from "@/lib/orgs";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTournamentAudienceUserIds, sendPushToUsers } from "@/lib/push";
import { COUNTRY_CODES, isCurrency } from "@/lib/regions";
import { assignLeagueTeams, parseLeagueSetup } from "@/lib/league-setup";
import { DEFAULT_SCHEDULE, formatUKDateTime, scheduleWindowError, validTimeZone, parseScheduleForm, parseUKDateTime } from "@/lib/tournament-schedule";
import {
  parsePlayingSessions,
  parseSessionRow,
  parseTournamentType,
} from "@/lib/playing-sessions";

export type FormState = { error: string | null };

export async function saveTournamentSchedule(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _previous: { error: string | null; saved: boolean },
  formData: FormData,
): Promise<{ error: string | null; saved: boolean }> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug)))
    return { error: "You do not have permission to edit this tournament.", saved: false };
  const supabase = await createClient();
  const { data, error: readError } = await supabase.from("tournaments")
    .select("settings,tournament_type").eq("id", tournamentId).single();
  if (readError || !data) return { error: "Could not load the tournament settings. Please try again.", saved: false };
  const weekly = data.tournament_type === "weekly";
  const parsed = parseScheduleForm(formData, { openEnded: weekly });
  if (parsed.error !== null) return { error: parsed.error, saved: false };
  const settings = data.settings && typeof data.settings === "object" && !Array.isArray(data.settings) ? data.settings : {};
  const { error } = await supabase.from("tournaments").update({
    starts_at: parsed.data.startsAt,
    ...(weekly ? {} : { ends_at: parsed.data.endsAt }),
    settings: { ...settings, schedule: parsed.data.schedule },
  }).eq("id", tournamentId).select("id").single();
  if (error) return { error: "Could not save the date and timings. Please try again.", saved: false };
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  revalidatePath(`/tournaments/${orgSlug}/${tournamentSlug}`, "layout");
  revalidatePath("/tournaments");
  revalidatePath("/matchday");
  revalidatePath("/");
  return { error: null, saved: true };
}

// Service-role writes must authorize the specific tournament, rather than
// trusting an admin role for an unrelated organisation supplied by the caller.
async function canManageTournament(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
) {
  if (!(await isOrgAdmin(orgSlug))) return false;
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  return tournament?.id === tournamentId;
}

// Raw (unparsed) field values from a failed createTournament submission,
// so the form can redisplay exactly what was typed instead of losing it —
// see CreateTournamentFormState below.
export type TournamentFormValues = {
  name: string;
  format: string;
  ageCategory: string;
  isPublic: boolean;
  maxTeams: string;
  startsAt: string;
  endsAt: string;
  venueName: string;
  venueAddress: string;
  entryFee: string;
  matchFee: string;
  country: string;
  currency: string;
  timeZone: string;
  registrationClosesAt: string;
  websiteRegistrationOpensAt: string;
  appRegistrationOpensAt: string;
};

export type CreateTournamentFormState = FormState & {
  values?: TournamentFormValues;
};

function tournamentFormValuesFrom(formData: FormData): TournamentFormValues {
  return {
    name: String(formData.get("name") ?? ""),
    format: String(formData.get("format") ?? ""),
    ageCategory: String(formData.get("ageCategory") ?? ""),
    isPublic: formData.get("isPublic") === "on",
    maxTeams: String(formData.get("maxTeams") ?? ""),
    startsAt: String(formData.get("startsAt") ?? ""),
    endsAt: String(formData.get("endsAt") ?? ""),
    venueName: String(formData.get("venueName") ?? ""),
    venueAddress: String(formData.get("venueAddress") ?? ""),
    entryFee: String(formData.get("entryFee") ?? ""),
    matchFee: String(formData.get("matchFee") ?? ""),
    country: String(formData.get("country") ?? "GB"),
    currency: String(formData.get("currency") ?? "GBP"),
    timeZone: String(formData.get("timeZone") ?? "Europe/London"),
    registrationClosesAt: String(formData.get("registrationClosesAt") ?? ""),
    websiteRegistrationOpensAt: String(
      formData.get("websiteRegistrationOpensAt") ?? "",
    ),
    appRegistrationOpensAt: String(
      formData.get("appRegistrationOpensAt") ?? "",
    ),
  };
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function toIntOrNull(raw: FormDataEntryValue | null): number | null {
  const str = String(raw ?? "").trim();
  if (!str) return null;
  const n = Number.parseInt(str, 10);
  return Number.isFinite(n) ? n : null;
}

function toDateOrNull(raw: FormDataEntryValue | null): string | null {
  const str = String(raw ?? "").trim();
  return str || null;
}

function toTimestampOrNull(raw: FormDataEntryValue | null, timeZone: string): string | null {
  // <input type="datetime-local"> gives "2026-05-10T09:00" with no
  // timezone — Postgres's timestamptz column treats a bare string like
  // this as the server's local time, which is wrong; store it explicit.
  const str = String(raw ?? "").trim();
  if (!str) return null;
  return parseUKDateTime(str, timeZone)?.toISOString() ?? null;
}

export async function createTournament(
  orgSlug: string,
  _prevState: CreateTournamentFormState,
  formData: FormData,
): Promise<CreateTournamentFormState> {
  const values = tournamentFormValuesFrom(formData);
  const { country, currency, timeZone } = values;
  if (!COUNTRY_CODES.includes(country) || !isCurrency(currency) || !validTimeZone(timeZone))
    return { error: "Choose a valid country, entry currency and time zone.", values };
  const name = String(formData.get("name") ?? "").trim();
  const format = String(formData.get("format") ?? "custom").trim();
  const ageCategory = String(formData.get("ageCategory") ?? "").trim() || null;
  const isPublic = formData.get("isPublic") === "on";
  const maxTeams = toIntOrNull(formData.get("maxTeams"));
  const startsAt = toDateOrNull(formData.get("startsAt"));
  const endsAt = toDateOrNull(formData.get("endsAt"));
  const venueName = String(formData.get("venueName") ?? "").trim();
  const venueAddress = String(formData.get("venueAddress") ?? "").trim();
  const entryFeeAmount = String(formData.get("entryFee") ?? "").trim();
  const entryFeeCents = entryFeeAmount
    ? Math.round(Number.parseFloat(entryFeeAmount) * 100)
    : 0;
  const registrationClosesAt = toTimestampOrNull(
    formData.get("registrationClosesAt"), timeZone,
  );
  const websiteRegistrationOpensAt = toTimestampOrNull(
    formData.get("websiteRegistrationOpensAt"), timeZone,
  );
  const appRegistrationOpensAt = toTimestampOrNull(
    formData.get("appRegistrationOpensAt"), timeZone,
  );

  for (const field of ["registrationClosesAt", "websiteRegistrationOpensAt", "appRegistrationOpensAt"] as const) {
    if (values[field] && !parseUKDateTime(values[field], timeZone)) return { error: "Choose valid registration times outside the clock-change hour.", values };
  }
  if (values.entryFee && !/^\d+(?:\.\d{1,2})?$/.test(values.entryFee.trim())) return { error: "Use an entry amount with at most two decimal places.", values };

  if (!name) {
    return { error: "Tournament name is required.", values };
  }
  if (!Number.isSafeInteger(entryFeeCents) || entryFeeCents < 0 || entryFeeCents > 99999999) {
    return { error: "Entry fee must be a valid amount.", values };
  }

  const tournamentType = parseTournamentType(formData.get("tournamentType") ?? "single_day");
  if (!tournamentType) {
    return { error: "Choose a tournament type.", values };
  }
  // Weekly only: a stated per-game fee, paid on the night (never charged
  // online — see 20261130110000_weekly_fees.sql).
  const matchFeeRaw = tournamentType === "weekly" ? values.matchFee.trim() : "";
  if (matchFeeRaw && !/^\d+(?:\.\d{1,2})?$/.test(matchFeeRaw))
    return { error: "Use a match fee with at most two decimal places.", values };
  const matchFeeCents = matchFeeRaw ? Math.round(Number.parseFloat(matchFeeRaw) * 100) : null;
  if (matchFeeCents != null && matchFeeCents > 99999999)
    return { error: "Match fee must be a valid amount.", values };
  const leagueSetup = parseLeagueSetup(formData);
  if (leagueSetup?.error) return {error:leagueSetup.error,values};
  const parsedSessions = parsePlayingSessions(tournamentType, formData, startsAt, endsAt);
  if (parsedSessions.error !== null) {
    return { error: parsedSessions.error, values };
  }

  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) {
    return { error: "Organisation not found.", values };
  }

  const slug = slugify(name);
  const venue =
    venueName || venueAddress ? { name: venueName, address: venueAddress } : {};

  // No permission check here — the tournaments INSERT policy already
  // requires org_admin/tournament_admin via has_org_role(); a non-admin's
  // insert is rejected by Postgres itself, not by this code.
  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("tournaments")
    .insert({
      org_id: orgId,
      name,
      slug,
      format,
      age_category: ageCategory,
      max_teams: maxTeams,
      is_public: isPublic,
      starts_at: parsedSessions.startsAt,
      ends_at: parsedSessions.endsAt,
      venue,
      entry_fee_cents: entryFeeCents,
      settings: { ...(leagueSetup?.data ? {leagueSetup:leagueSetup.data} : {}), region: { country, currency }, schedule: { ...DEFAULT_SCHEDULE, timeZone } },
      registration_closes_at: registrationClosesAt,
      website_registration_opens_at: websiteRegistrationOpensAt,
      app_registration_opens_at: appRegistrationOpensAt,
      tournament_type: tournamentType,
      match_fee_cents: matchFeeCents,
    })
    .select("id")
    .single();

  if (error || !created) {
    if (error?.code === "23505") {
      return {
        error: `A tournament named "${name}" already exists for this organisation — change the name below and resubmit, or go to its existing admin page instead.`,
        values,
      };
    }
    return { error: error?.message ?? "Could not create the tournament.", values };
  }

  if (parsedSessions.sessions.length > 0) {
    const { error: sessionsError } = await supabase.from("playing_sessions").insert(
      parsedSessions.sessions.map((s) => ({
        tournament_id: created.id,
        session_date: s.sessionDate,
        weekday: s.weekday,
        start_time: s.startTime,
        end_time: s.endTime,
      })),
    );
    if (sessionsError) {
      // Don't leave a multi-day/weekly tournament behind with no sessions —
      // undo the insert so a resubmit starts clean (and doesn't then hit
      // the duplicate-name check against this half-created row).
      await supabase.from("tournaments").delete().eq("id", created.id);
      return { error: `Could not save the playing sessions: ${sessionsError.message}`, values };
    }
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${slug}`);
}

export async function openRegistration(
  orgSlug: string,
  tournamentSlug: string,
) {
  const supabase = await createClient();
  await supabase
    .from("tournaments")
    .update({ status: "registration_open" })
    .eq("slug", tournamentSlug);
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function addCompetition(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const format = String(formData.get("format") ?? "knockout");
  const advanceFromPositionStart = toIntOrNull(
    formData.get("advanceFromPositionStart"),
  );
  const advanceFromPositionEnd = toIntOrNull(
    formData.get("advanceFromPositionEnd"),
  );
  const feederCompetitionId =
    String(formData.get("feederCompetitionId") ?? "").trim() || null;
  const ageCategory = String(formData.get("ageCategory") ?? "").trim() || null;
  // Tri-state: "inherit" (null — follow the tournament's own flag),
  // "true"/"false" (explicit override) — see
  // 20261129240000_competition_level_result_suppression.sql. This is
  // what lets one tournament run a junior competition alongside fully
  // public open-age ones.
  const suppressRaw = String(formData.get("suppressPublicResults") ?? "inherit");
  const suppressPublicResults = suppressRaw === "inherit" ? null : suppressRaw === "true";
  const isJunior = formData.get("isJunior") === "on";

  if (!name) {
    return { error: "Competition name is required." };
  }
  if ((advanceFromPositionStart == null) !== (advanceFromPositionEnd == null)) {
    return { error: "Give both a start and end group position, or neither." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("competitions").insert({
    tournament_id: tournamentId,
    name,
    format,
    advance_from_position_start: advanceFromPositionStart,
    advance_from_position_end: advanceFromPositionEnd,
    feeder_competition_id: feederCompetitionId,
    age_category: ageCategory,
    suppress_public_results: suppressPublicResults,
    is_junior: isJunior,
  });

  if (error) {
    return { error: error.message };
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function deleteCompetition(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  competitionId: string,
) {
  // Explicit re-check, same reasoning as generateKnockoutFixtures — this
  // also deletes fixtures directly rather than relying on the column's
  // on-delete-set-null behaviour (see the competitions FK comment in
  // 20261127180000_core_schema.sql), since a competition being deleted
  // here is being removed because it was misconfigured, not because an
  // admin wants its fixtures orphaned-but-kept.
  if (!(await isOrgAdmin(orgSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }

  const supabase = await createClient();
  await supabase
    .from("fixtures")
    .delete()
    .eq("competition_id", competitionId)
    .eq("tournament_id", tournamentId);
  await supabase.from("competitions").delete().eq("id", competitionId);

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Cycles a competition's suppress_public_results override through
// inherit -> hidden -> public -> inherit, so an admin can tighten (or
// loosen) junior/safeguarding visibility after fixtures already exist,
// not just at creation time — see
// 20261129240000_competition_level_result_suppression.sql.
export async function cycleCompetitionSuppression(
  competitionId: string,
  orgSlug: string,
  tournamentSlug: string,
  currentValue: boolean | null,
) {
  if (!(await isOrgAdmin(orgSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }

  const next = currentValue === null ? true : currentValue === true ? false : null;
  const supabase = await createClient();
  await supabase.from("competitions").update({ suppress_public_results: next }).eq("id", competitionId);

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Toggles a competition's is_junior flag, so an admin can mark one
// junior after fixtures already exist too, not just at creation time —
// same reasoning as cycleCompetitionSuppression above. Affects display
// only (first-name-only scorer rendering, lib/fixtures.ts/match-card.tsx);
// never touches the stored full names.
export async function toggleCompetitionJunior(
  competitionId: string,
  orgSlug: string,
  tournamentSlug: string,
  currentValue: boolean,
) {
  if (!(await isOrgAdmin(orgSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }

  const supabase = await createClient();
  await supabase.from("competitions").update({ is_junior: !currentValue }).eq("id", competitionId);

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Adds one playing session to an existing multi-day/weekly tournament.
// The tournaments_type comes from the server-loaded tournament, not the
// form, so a forged field can't add a weekday row to a multi-day event.
// RLS ("tournament admins manage playing sessions") is the real gate; the
// unique indexes stop a duplicate date/weekday.
export async function addPlayingSession(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament || tournament.id !== tournamentId || tournament.tournamentType === "single_day") {
    return { error: "This tournament doesn't use playing sessions." };
  }

  const type = tournament.tournamentType;
  const row = parseSessionRow(
    type,
    String(formData.get(type === "multi_day" ? "sessionDate" : "sessionWeekday") ?? "").trim(),
    String(formData.get("sessionStart") ?? "").trim(),
    String(formData.get("sessionEnd") ?? "").trim(),
  );
  if ("error" in row) return { error: row.error };

  const supabase = await createClient();
  const { error } = await supabase.from("playing_sessions").insert({
    tournament_id: tournamentId,
    session_date: row.sessionDate,
    weekday: row.weekday,
    start_time: row.startTime,
    end_time: row.endTime,
  });
  if (error) {
    return { error: error.code === "23505" ? "That day is already in the schedule." : error.message };
  }

  if (type === "multi_day") await syncMultiDayRange(tournamentId);
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function deletePlayingSession(
  sessionId: string,
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
) {
  const supabase = await createClient();
  await supabase.from("playing_sessions").delete().eq("id", sessionId).eq("tournament_id", tournamentId);
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (tournament?.tournamentType === "multi_day") await syncMultiDayRange(tournamentId);
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// A multi-day tournament's starts_at/ends_at are derived from its playing
// days (see parsePlayingSessions), so keep them in step after an edit —
// discovery listings and the public page read these columns.
async function syncMultiDayRange(tournamentId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("playing_sessions")
    .select("session_date")
    .eq("tournament_id", tournamentId)
    .not("session_date", "is", null)
    .order("session_date", { ascending: true });
  const dates = (data ?? []).map((d) => d.session_date as string);
  if (dates.length === 0) return;
  await supabase
    .from("tournaments")
    .update({ starts_at: dates[0], ends_at: dates[dates.length - 1] })
    .eq("id", tournamentId);
}

// A session's venue label and which pitches it has. No pitches ticked
// means "all the tournament's pitches" (no playing_session_pitches rows).
export async function updatePlayingSessionDetails(
  sessionId: string,
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  formData: FormData,
) {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }
  const venue = String(formData.get("venue") ?? "").trim() || null;
  const pitchIds = [...new Set(formData.getAll("pitchId").map(String).filter(Boolean))];
  const supabase = await createClient();
  await supabase.from("playing_sessions").update({ venue }).eq("id", sessionId).eq("tournament_id", tournamentId);
  await supabase.from("playing_session_pitches").delete().eq("session_id", sessionId);
  if (pitchIds.length > 0) {
    // RLS's WITH CHECK rejects a pitch from another tournament.
    await supabase.from("playing_session_pitches").insert(pitchIds.map((pitch_id) => ({ session_id: sessionId, pitch_id })));
  }
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}#playing-sessions`);
}

// Which sessions a stage may use and how its fixtures are spread over
// them. Group nights ("groupSession:<label>") only matter in fixed mode.
export async function saveCompetitionScheduling(
  competitionId: string,
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  formData: FormData,
) {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }
  const mode = String(formData.get("allocation") ?? "flexible");
  if (!(ALLOCATION_MODES as string[]).includes(mode)) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}#session-scheduling`);
  }
  const sessionIds = [...new Set(formData.getAll("sessionId").map(String).filter(Boolean))];
  const groupRows: { competition_id: string; group_label: string; session_id: string }[] = [];
  for (const [key, value] of formData.entries()) {
    if (key.startsWith("groupSession:") && value) {
      groupRows.push({ competition_id: competitionId, group_label: key.slice("groupSession:".length), session_id: String(value) });
    }
  }
  const supabase = await createClient();
  await supabase.from("competitions").update({ session_allocation: mode }).eq("id", competitionId).eq("tournament_id", tournamentId);
  await supabase.from("competition_sessions").delete().eq("competition_id", competitionId);
  if (sessionIds.length > 0) {
    await supabase.from("competition_sessions").insert(sessionIds.map((session_id) => ({ competition_id: competitionId, session_id })));
  }
  await supabase.from("competition_group_sessions").delete().eq("competition_id", competitionId);
  if (groupRows.length > 0) await supabase.from("competition_group_sessions").insert(groupRows);
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}#session-scheduling`);
}

export type SessionPreviewRow = {
  fixtureId: string;
  when: string;
  pitch: string;
  match: string;
  stage: string;
};
export type SessionScheduleState = {
  error: string | null;
  preview?: SessionPreviewRow[];
  unscheduled?: { match: string; stage: string; reason: string }[];
};

// Builds a calendar for one stage from its playing sessions. intent
// "preview" only returns what it would do; "publish" recomputes the same
// schedule from the database (never trusting a client-sent preview) and
// saves it. Fixtures with a recorded score never move.
export async function scheduleFromSessions(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  competitionId: string,
  _prev: SessionScheduleState,
  formData: FormData,
): Promise<SessionScheduleState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug)))
    return { error: "You do not have permission to schedule this tournament." };
  const tournament = await getTournamentAdminView(orgSlug, tournamentSlug);
  const competition = tournament?.competitions.find((c) => c.id === competitionId);
  if (!tournament || !competition) return { error: "Competition not found." };
  if (competition.sessionAllocation === "manual")
    return { error: "This stage is set to manual — set each fixture's time from the fixtures page." };

  const int = (name: string, fallback: number | null) => {
    const raw = String(formData.get(name) ?? "").trim();
    if (!raw) return fallback;
    const n = Number(raw);
    return Number.isInteger(n) ? n : Number.NaN;
  };
  const knockout = competition.format === "knockout";
  const matchMinutes = int("matchMinutes", knockout ? tournament.schedule.knockoutMatchMinutes : tournament.schedule.groupMatchMinutes)!;
  const gapMinutes = int("gapMinutes", knockout ? tournament.schedule.knockoutGapMinutes : tournament.schedule.groupGapMinutes)!;
  const restMinutes = int("restMinutes", 20)!;
  const maxPerTeam = int("maxPerTeam", null);
  const reschedule = formData.get("reschedule") === "on";

  const [sessions, fixtures, configs] = await Promise.all([
    getPlayingSessions(tournamentId),
    getFixtures(tournamentId),
    getCompetitionSessionConfig([competitionId]),
  ]);
  const pitchMap = await getSessionPitchIds(sessions.map((s) => s.id));
  const allPitchIds = tournament.pitches.map((p) => p.id);
  if (allPitchIds.length === 0) return { error: "Add at least one pitch before scheduling." };

  // A 1-day tournament without session rows is one window: its date and
  // the start/finish times from "Date & timings".
  const definitions: SessionDefinition[] = sessions.map((s) => ({
    id: s.id, sessionDate: s.sessionDate, weekday: s.weekday, startTime: s.startTime, endTime: s.endTime,
    pitchIds: pitchMap[s.id]?.length ? pitchMap[s.id] : allPitchIds,
  }));
  if (definitions.length === 0 && tournament.startsAt && tournament.schedule.startTime && tournament.schedule.endTime) {
    definitions.push({
      id: "day", sessionDate: tournament.startsAt, weekday: null,
      startTime: tournament.schedule.startTime, endTime: tournament.schedule.endTime, pitchIds: allPitchIds,
    });
  }
  if (definitions.length === 0) return { error: "Add playing days or nights before scheduling." };
  // A weekly season is open-ended until its fixtures are published, so
  // look up to a year ahead from the season start for free nights.
  let seasonEnd = tournament.endsAt;
  if (tournament.tournamentType === "weekly" && tournament.startsAt) {
    const horizon = new Date(`${tournament.startsAt}T12:00:00Z`);
    horizon.setUTCDate(horizon.getUTCDate() + 365);
    seasonEnd = horizon.toISOString().slice(0, 10);
  }
  const windows = expandSessions(definitions, tournament.startsAt, seasonEnd, tournament.schedule.timeZone);

  const stageFixtures = fixtures.filter((f) =>
    f.competitionId === competitionId && !f.score && (reschedule || !f.scheduledAt));
  if (stageFixtures.length === 0)
    return { error: reschedule ? "This stage has no unplayed fixtures." : "Every fixture in this stage already has a time. Tick “reschedule” to move them." };

  // Knockout stages fed by a group stage, or by another knockout's
  // losers, start after those matches have all been scheduled and played.
  let notBefore = Date.now();
  const feeders = competition.advanceFromPositionStart != null
    ? fixtures.filter((f) => !f.isKnockout)
    : competition.feederCompetitionId ? fixtures.filter((f) => f.competitionId === competition.feederCompetitionId) : [];
  if (feeders.length > 0) {
    if (feeders.some((f) => !f.scheduledAt)) return { error: "Schedule the stage that feeds this one first." };
    for (const f of feeders) {
      notBefore = Math.max(notBefore, Date.parse(f.scheduledAt!) + ((f.durationMinutes ?? matchMinutes) + restMinutes) * 60_000);
    }
  }

  const config = configs[competitionId];
  let result: ReturnType<typeof scheduleAcrossSessions>;
  try {
    result = scheduleAcrossSessions(
      stageFixtures.map((f) => ({ ...f, isKnockout: f.isKnockout })),
      windows,
      {
        matchMinutes, gapMinutes, restMinutes, maxMatchesPerTeamPerWindow: maxPerTeam,
        mode: competition.sessionAllocation, allowedSessionIds: config.sessionIds, groupSessions: config.groupSessions,
        existingFixtures: fixtures.filter((f) => !stageFixtures.includes(f)), notBefore,
      },
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not build a schedule." };
  }

  if (formData.get("intent") === "publish") {
    if (result.scheduled.length === 0) return { error: "Nothing could be scheduled with these settings." };
    const supabase = await createClient();
    const failure = await applySchedule(supabase, result.scheduled);
    if (failure) return { error: failure };
    if (tournament.tournamentType === "weekly") {
      // The season ends on the day of its last scheduled game, in the
      // event's own time zone. Recomputed on every publish, so later
      // stages (a playoff) or rescheduling move it on.
      const last = [...fixtures.filter((f) => !stageFixtures.includes(f)), ...result.scheduled]
        .map((f) => f.scheduledAt)
        .filter((at): at is string => !!at)
        .sort()
        .at(-1);
      if (last) {
        await supabase
          .from("tournaments")
          .update({ ends_at: formatUKDateTime(last, tournament.schedule.timeZone).slice(0, 10) })
          .eq("id", tournamentId);
      }
    }
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}#session-scheduling`);
  }

  const byId = new Map(fixtures.map((f) => [f.id, f]));
  const pitchName = new Map(tournament.pitches.map((p) => [p.id, p.name]));
  const label = (id: string) => {
    const f = byId.get(id)!;
    return {
      match: `${f.team1Name || "TBD"} v ${f.team2Name || "TBD"}`,
      stage: f.groupLabel ? `Group ${f.groupLabel} · ${f.round ?? ""}` : (f.round ?? ""),
    };
  };
  const when = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", {
      timeZone: tournament.schedule.timeZone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
    });
  return {
    error: null,
    preview: [...result.scheduled]
      .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
      .map((s) => ({ fixtureId: s.id, when: when(s.scheduledAt), pitch: pitchName.get(s.pitchId) ?? "", ...label(s.id) })),
    unscheduled: result.unscheduled.map((u) => ({ ...label(u.id), reason: u.reason })),
  };
}

const MAX_TEST_TEAMS = 128;

// Creates N dummy confirmed registrations so an admin can generate real
// fixtures/brackets and check the competition setup (group counts,
// Championship/Plate/Shield position ranges, Shield's auto-feed) before
// any real team has entered — "preview tournament setup". Teams are
// flagged is_test so clearTestData() below can find and remove exactly
// what this created, and nothing else.
export async function createTestRegistrations(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isOrgAdmin(orgSlug))) {
    return { error: "Not authorised." };
  }

  const count = Math.min(
    MAX_TEST_TEAMS,
    Math.max(2, toIntOrNull(formData.get("count")) ?? 0),
  );
  if (count < 2) {
    return { error: "Need at least 2 test teams." };
  }

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) {
    return { error: "Not signed in." };
  }

  // Refuse a second generate for the same tournament rather than silently
  // adding more teams on top — a double-click or a retried request after
  // an apparent error (e.g. a stale schema cache) would otherwise produce
  // 2x the teams requested, each batch seeded from the same "next free
  // number" snapshot before either had inserted anything.
  const { count: existingTestCount } = await supabase
    .from("registrations")
    .select("team_id, teams!inner(is_test)", { count: "exact", head: true })
    .eq("tournament_id", tournamentId)
    .eq("teams.is_test", true);
  if (existingTestCount && existingTestCount > 0) {
    return {
      error: `This tournament already has ${existingTestCount} test team(s) registered — use "Clear test data" first if you want a different number.`,
    };
  }

  // Find a free "Test Team N" range so repeated previews don't collide
  // with whatever the last preview's clear step may have missed.
  const { data: existing } = await supabase
    .from("teams")
    .select("name")
    .eq("is_test", true)
    .like("name", "Test Team %");
  const usedNumbers = new Set(
    (existing ?? [])
      .map((t) => Number.parseInt(t.name.replace("Test Team ", ""), 10))
      .filter((n) => Number.isFinite(n)),
  );
  let nextNumber = 1;
  const names: string[] = [];
  while (names.length < count) {
    if (!usedNumbers.has(nextNumber)) names.push(`Test Team ${nextNumber}`);
    nextNumber += 1;
  }

  const { data: teams, error: teamsError } = await supabase
    .from("teams")
    .insert(names.map((name) => ({ name, created_by: userId, is_test: true })))
    .select("id");
  if (teamsError) {
    return { error: teamsError.message };
  }

  const { error: regError } = await supabase.from("registrations").insert(
    (teams ?? []).map((t) => ({
      tournament_id: tournamentId,
      team_id: t.id,
      status: "confirmed",
    })),
  );
  if (regError) {
    return { error: regError.message };
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Removes everything the preview above created (and any fixtures/
// bracket progress generated from it), so the setup can be tweaked and
// re-previewed from a clean slate. Assumes a tournament being previewed
// has no real registrations yet — it wipes ALL of this tournament's
// fixtures and bracket progress, not only fixtures involving test teams.
export async function clearTestData(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
) {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  }

  const supabase = await createClient();

  const { data: competitions } = await supabase
    .from("competitions")
    .select("id")
    .eq("tournament_id", tournamentId);
  const competitionIds = (competitions ?? []).map((c) => c.id);
  if (competitionIds.length > 0) {
    // bracket_stages has no authenticated-role write policy at all (see
    // AGENTS.md) — the service-role client is the only path in, used here
    // as the trusted consequence of the isOrgAdmin check just above.
    const admin = createAdminClient();
    await admin
      .from("bracket_stages")
      .delete()
      .in("competition_id", competitionIds);
  }

  await supabase.from("fixtures").delete().eq("tournament_id", tournamentId);

  const { data: testRegistrations } = await supabase
    .from("registrations")
    .select("team_id, teams!inner(is_test)")
    .eq("tournament_id", tournamentId)
    .eq("teams.is_test", true);
  const testTeamIds = [
    ...new Set((testRegistrations ?? []).map((r) => r.team_id as string)),
  ];
  if (testTeamIds.length > 0) {
    // Deleting the team cascades its registration (and roster/contact
    // rows) away — no separate registrations delete needed.
    await supabase.from("teams").delete().in("id", testTeamIds);
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Permanently deletes a tournament that was started but never published.
// Deliberately narrow: only a draft, only with no real (non-test) team
// registrations, and only when the organiser types the tournament's name.
// A published tournament or one with real entries has teams and possibly
// payments attached and needs cancelling, not deleting. Competitions,
// pitches, sessions, registrations, fixtures, scores, notices and brackets
// all go with it via ON DELETE CASCADE; preview test teams are removed too
// since they'd otherwise be left orphaned.
export async function deleteDraftTournament(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug)))
    return { error: "You do not have permission to delete this tournament." };
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament || tournament.id !== tournamentId) return { error: "Tournament not found." };
  if (tournament.status !== "draft")
    return { error: "Only a draft tournament can be deleted. A published tournament needs cancelling instead." };
  if (String(formData.get("confirmName") ?? "").trim() !== tournament.name.trim())
    return { error: "Type the tournament's name exactly to confirm." };

  const supabase = await createClient();
  const { data: registrations, error: regError } = await supabase
    .from("registrations")
    .select("team_id, teams!inner(is_test)")
    .eq("tournament_id", tournamentId);
  if (regError) return { error: "Could not check the tournament's registrations. Please try again." };
  const rows = (registrations ?? []) as { team_id: string; teams: { is_test: boolean } | { is_test: boolean }[] }[];
  const isTest = (r: (typeof rows)[number]) => (Array.isArray(r.teams) ? r.teams[0]?.is_test : r.teams?.is_test) === true;
  if (rows.some((r) => !isTest(r)))
    return { error: "Real teams have registered for this tournament, so it can't be deleted." };
  const testTeamIds = [...new Set(rows.map((r) => r.team_id))];

  // .select() so a delete RLS silently refused (0 rows) is reported, not
  // treated as success.
  const { data: deleted, error } = await supabase.from("tournaments").delete().eq("id", tournamentId).select("id");
  if (error || !deleted?.length) return { error: "Could not delete the tournament. Please try again." };
  if (testTeamIds.length > 0) await supabase.from("teams").delete().in("id", testTeamIds).eq("is_test", true);

  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/orgs/${orgSlug}/admin`);
  revalidatePath("/tournaments");
  redirect(`/orgs/${orgSlug}/admin`);
}

const GROUP_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export async function generateGroupFixtures(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) return {error:"Not authorised."};
  const tournament = await getTournamentBySlug(orgSlug,tournamentSlug);
  const competitionId = String(formData.get("competitionId") ?? "");
  const groupCountRaw = String(formData.get("groupCount") ?? "1");
  const groupCount = Math.max(1, Number.parseInt(groupCountRaw, 10) || 1);
  const legs = formData.get("legs") === "2" ? 2 : 1;

  if (!competitionId) {
    return { error: "Choose a competition first." };
  }

  const supabase = await createClient();

  const {data:competition,error:competitionError}=await supabase.from("competitions").select("id,format").eq("id",competitionId).eq("tournament_id",tournamentId).maybeSingle();
  if(competitionError||!competition||competition.format === "knockout")return {error:"Choose a league or round-robin competition in this tournament."};
  const {data:existing,error:existingError}=await supabase.from("fixtures").select("id").eq("tournament_id",tournamentId).eq("competition_id",competitionId).limit(1).maybeSingle();
  if(existingError)return {error:"Could not check existing fixtures."};
  if(existing)return {error:"This competition already has fixtures. Choose its structure before generating fixtures, or clear preview test fixtures first. Existing results will not be replaced automatically."};

  // Exact tournament/competition ownership was checked above. The caller’s
  // RLS client independently authorises each registration read and write.
  const { data: registrations, error: regError } = await supabase
    .from("registrations")
    .select("id")
    .eq("tournament_id", tournamentId)
    .eq("status", "confirmed");

  if (regError) {
    return { error: regError.message };
  }
  if (!registrations || registrations.length < 2) {
    return {
      error: "Need at least 2 confirmed registrations to generate fixtures.",
    };
  }

  let groups: string[][];
  let confirmedSettings: Record<string,unknown> | null = null;
  let labels: string[];
  if (tournament?.tournamentType === "weekly" || formData.has("leagueKind")) {
    const parsed=parseLeagueSetup(formData);
    if(parsed.error !== null)return {error:parsed.error};
    const assigned=assignLeagueTeams(registrations.map(r=>r.id as string),parsed.data,formData);
    if(assigned.error !== null)return {error:assigned.error};
    groups=assigned.groups;labels=parsed.data.names;
    const {data:row,error:settingsError}=await supabase.from("tournaments").select("settings").eq("id",tournamentId).single();
    if(settingsError||!row)return {error:"Could not load the tournament settings. Please try again."};
    const settings=row.settings&&typeof row.settings==="object"&&!Array.isArray(row.settings)?row.settings:{};
    confirmedSettings={...settings,leagueSetup:{...parsed.data,status:"confirmed"}};
  } else {
    if(!Number.isInteger(Number(groupCountRaw))||groupCount<1||groupCount>26)return {error:"Choose between 1 and 26 groups."};
    if(registrations.length<groupCount*2)return {error:"Every group or division needs at least two confirmed teams."};
    groups=splitIntoGroups(registrations.map(r=>r.id as string),groupCount);
    labels=groups.map((_,i)=>GROUP_LETTERS[i]??String(i+1));
  }

  const allFixtures = (
    await Promise.all(
      groups.map((group, i) =>
        generateRoundRobinFixtures(labels[i], group, legs),
      ),
    )
  ).flat();

  if (allFixtures.length === 0) {
    return {
      error: "No fixtures were generated (not enough teams per group).",
    };
  }

  const { error: insertError } = await supabase.from("fixtures").insert(
    allFixtures.map((f) => ({
      tournament_id: tournamentId,
      competition_id: competitionId,
      round: f.round,
      group_label: f.groupLabel,
      team1_registration_id: f.team1RegistrationId,
      team2_registration_id: f.team2RegistrationId,
    })),
  );

  if (insertError) {
    return { error: insertError.message };
  }

  if (confirmedSettings) {
    const {error:saveError}=await supabase.from("tournaments").update({settings:confirmedSettings}).eq("id",tournamentId).select("id").single();
    if(saveError)return {error:"Fixtures were generated, but the structure could not be confirmed. Refresh the organiser page before continuing."};
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function generateKnockoutFixtures(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const competitionId = String(formData.get("competitionId") ?? "");
  if (!competitionId) {
    return { error: "Choose a competition first." };
  }

  // Explicit re-check here, not just a UI gate: this action writes to
  // bracket_stages via the service-role client below, which bypasses RLS
  // entirely, so it must verify authorisation itself rather than relying
  // on a policy to reject an unauthorised caller.
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    return { error: "Not authorised." };
  }

  const supabase = await createClient();
  const { data: competition, error: compError } = await supabase
    .from("competitions")
    .select(
      "name, advance_from_position_start, advance_from_position_end, feeder_competition_id",
    )
    .eq("id", competitionId)
    .eq("tournament_id", tournamentId)
    .maybeSingle();
  if (compError || !competition) {
    return { error: "Competition not found." };
  }

  // A feeder-fed competition (Shield taking Championship's round-1
  // losers) generates itself automatically — see
  // lib/bracket.ts's maybeAutoGenerateFeederCompetitions(), triggered from
  // advanceBracket() once the feeder's round 1 is fully confirmed. There's
  // nothing for a manual click to do here.
  if (competition.feeder_competition_id) {
    return {
      error:
        "This competition fills automatically once its feeder competition's first round is confirmed — it can't be generated manually.",
    };
  }

  let registrationIds: string[];
  if (
    competition.advance_from_position_start != null &&
    competition.advance_from_position_end != null
  ) {
    const fixtures = await getFixtures(tournamentId);
    if (!allGroupsComplete(fixtures)) {
      return { error: "Not every group has finished its round-robin yet." };
    }
    registrationIds = getGroupPositionEntrants(
      fixtures,
      competition.advance_from_position_start,
      competition.advance_from_position_end,
    );
  } else {
    const { data: registrations, error: regError } = await supabase
      .from("registrations")
      .select("id")
      .eq("tournament_id", tournamentId)
      .eq("status", "confirmed");
    if (regError) {
      return { error: regError.message };
    }
    registrationIds = (registrations ?? []).map((r) => r.id as string);
  }

  if (registrationIds.length < 2) {
    return { error: "Need at least 2 teams to generate a bracket." };
  }

  const { error } = await persistGeneratedBracket(
    tournamentId,
    competitionId,
    competition.name,
    registrationIds,
  );
  if (error) {
    return { error };
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function addPitch(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = String(formData.get("name") ?? "").trim();
  const colour = String(formData.get("colour") ?? "").trim();

  if (!name) {
    return { error: "Pitch name is required." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("pitches")
    .insert({ tournament_id: tournamentId, name, colour: colour || null });

  if (error) {
    return { error: error.message };
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Writes a batch of { id, pitchId, scheduledAt } computed by
// lib/scheduling.ts's scheduleGroupFixtures/scheduleKnockoutFixtures as
// individual updates — fine at the scale a single tournament's fixture
// list runs to (tens of rows, not thousands), and keeps each row's write
// independent rather than needing a single multi-row upsert statement.
async function applySchedule(
  supabase: Awaited<ReturnType<typeof createClient>>,
  schedule: { id: string; pitchId: string; scheduledAt: string; durationMinutes: number }[],
): Promise<string | null> {
  for (const s of schedule) {
    const { error } = await supabase
      .from("fixtures")
      .update({ pitch_id: s.pitchId, scheduled_at: s.scheduledAt, duration_minutes: s.durationMinutes })
      .eq("id", s.id).select("id").single();
    if (error) return "Could not save the entire schedule. Some times may have been saved; refresh and reapply the schedule.";
  }
  return null;
}

export async function bulkScheduleGroups(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    return { error: "Not authorised." };
  }

  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) return { error: "Tournament not found." };
  const matchMinutes = Number(formData.get("matchMinutes"));
  const gapMinutes = Number(formData.get("gapMinutes"));
  const restRaw = String(formData.get("restMinutes") ?? "20");
  const restMinutes = Number(restRaw);
  if (!restRaw || !Number.isInteger(restMinutes) || restMinutes < 0 || restMinutes > 1440)
    return { error: "Minimum team rest must be whole minutes from 0 to 1440." };
  const startAtRaw = String(formData.get("startAt") ?? "").trim();
  if (matchMinutes <= 0)
    return { error: "Match length must be a positive number of minutes." };
  if (gapMinutes < 0)
    return { error: "Gap between matches can't be negative." };
  if (!startAtRaw) return { error: "Choose a start time for group games." };
  const startAt = parseUKDateTime(startAtRaw, tournament.schedule.timeZone);
  if (!startAt) return { error: "Choose a valid start time in the tournament time zone, outside the clock-change hour." };

  const fixtures = await getFixtures(tournamentId);
  const groupLabels = [
    ...new Set(
      fixtures.map((f) => f.groupLabel).filter((g): g is string => g != null),
    ),
  ];
  if (groupLabels.length === 0) {
    return {
      error: "No group fixtures to schedule yet — generate them first.",
    };
  }

  const groupPitchIds: Record<string, string> = {};
  for (const label of groupLabels) {
    const pitchId = String(formData.get(`pitch_${label}`) ?? "").trim();
    if (pitchId) groupPitchIds[label] = pitchId;
  }
  if (Object.keys(groupPitchIds).length === 0) {
    return { error: "Assign at least one group to a pitch." };
  }

  const availablePitches = await listPitches(tournamentId);
  if (Object.values(groupPitchIds).some((id) => !availablePitches.some((p) => p.id === id)))
    return { error: "Choose pitches from this tournament." };
  let schedule;
  try {
    schedule = scheduleGroupFixtures(
      fixtures.filter((f) => f.score?.status !== "confirmed"),
      groupPitchIds,
      startAt,
      matchMinutes,
      gapMinutes,
      { restMinutes, existingFixtures: fixtures, timeZone: tournament.schedule.timeZone },
    );
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not build a safe schedule." };
  }

  const revised = new Map(schedule.map((row) => [row.id, row]));
  const scheduledGroups = fixtures.filter((f) => f.groupLabel != null).map((f) => revised.get(f.id) ?? f).filter((f) => f.scheduledAt);
  const lastGroupFinish = Math.max(0, ...scheduledGroups.map((f) => Date.parse(f.scheduledAt!) + ((f.durationMinutes ?? matchMinutes) + tournament.schedule.knockoutRestMinutes) * 60_000));
  if (fixtures.some((f) => f.isKnockout && f.scheduledAt && Date.parse(f.scheduledAt) < lastGroupFinish))
    return { error: "These group times would finish too close to an existing knockout kickoff. Clear or move the knockout times before applying this group schedule." };
  const supabase = await createClient();
  const windowError = scheduleWindowError(schedule, tournament.schedule, tournament.startsAt, tournament.endsAt);
  if (windowError) return { error: windowError };
  const error = await applySchedule(supabase, schedule);
  if (error) return { error };

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// A league's own bulk scheduler: unlike bulkScheduleGroups above (which
// packs every group fixture into one tournament day), this spreads a
// round-robin competition's rounds one per calendar matchday — a league
// runs over weeks or months, not a single day. Operates on every group
// fixture in the tournament, same scope as bulkScheduleGroups, since a
// league tournament typically has exactly one such competition.
export async function bulkScheduleLeague(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    return { error: "Not authorised." };
  }

  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) return { error: "Tournament not found." };
  const matchMinutes = Number(formData.get("matchMinutes"));
  const gapMinutes = Number(formData.get("gapMinutes"));
  const restRaw = String(formData.get("restMinutes") ?? "20");
  const restMinutes = Number(restRaw);
  if (!restRaw || !Number.isInteger(restMinutes) || restMinutes < 0 || restMinutes > 1440)
    return { error: "Minimum team rest must be whole minutes from 0 to 1440." };
  const matchdayIntervalDays = Number(formData.get("matchdayIntervalDays") ?? 7);
  const startAtRaw = String(formData.get("startAt") ?? "").trim();
  if (matchMinutes <= 0) return { error: "Match length must be a positive number of minutes." };
  if (gapMinutes < 0) return { error: "Gap between matches can't be negative." };
  if (matchdayIntervalDays <= 0) return { error: "Days between matchdays must be positive." };
  if (!startAtRaw) return { error: "Choose the first matchday's kickoff time." };
  const startAt = parseUKDateTime(startAtRaw, tournament.schedule.timeZone);
  if (!startAt) return { error: "Choose a valid start time in the tournament time zone, outside the clock-change hour." };

  const pitchIds = formData.getAll("pitchIds").map(String).filter(Boolean);
  if (pitchIds.length === 0) return { error: "Choose at least one pitch." };

  const availablePitches = await listPitches(tournamentId);
  if (pitchIds.some((id) => !availablePitches.some((p) => p.id === id))) return { error: "Choose pitches from this tournament." };
  const fixtures = await getFixtures(tournamentId);
  const groupFixtures = fixtures.filter((f) => f.groupLabel != null);
  if (groupFixtures.length === 0) {
    return { error: "No league fixtures to schedule yet — generate them first." };
  }

  let schedule;
  try {
    schedule = scheduleLeagueFixtures(
      groupFixtures.filter((f) => f.score?.status !== "confirmed"),
      pitchIds,
      startAt,
      matchdayIntervalDays,
      matchMinutes,
      gapMinutes,
      { restMinutes, existingFixtures: fixtures, timeZone: tournament.schedule.timeZone },
    );
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not build a safe schedule." };
  }

  const revised = new Map(schedule.map((row) => [row.id, row]));
  const scheduledGroups = fixtures.filter((f) => f.groupLabel != null).map((f) => revised.get(f.id) ?? f).filter((f) => f.scheduledAt);
  const lastGroupFinish = Math.max(0, ...scheduledGroups.map((f) => Date.parse(f.scheduledAt!) + ((f.durationMinutes ?? matchMinutes) + tournament.schedule.knockoutRestMinutes) * 60_000));
  if (fixtures.some((f) => f.isKnockout && f.scheduledAt && Date.parse(f.scheduledAt) < lastGroupFinish))
    return { error: "These group times would finish too close to an existing knockout kickoff. Clear or move the knockout times before applying this group schedule." };
  const supabase = await createClient();
  const windowError = scheduleWindowError(schedule, tournament.schedule, tournament.startsAt, tournament.endsAt);
  if (windowError) return { error: windowError };
  const error = await applySchedule(supabase, schedule);
  if (error) return { error };

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function bulkScheduleKnockouts(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    return { error: "Not authorised." };
  }

  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) return { error: "Tournament not found." };
  const matchMinutes = Number(formData.get("matchMinutes"));
  const gapMinutes = Number(formData.get("gapMinutes"));
  const restRaw = String(formData.get("restMinutes") ?? "20");
  const restMinutes = Number(restRaw);
  if (!restRaw || !Number.isInteger(restMinutes) || restMinutes < 0 || restMinutes > 1440)
    return { error: "Minimum team rest must be whole minutes from 0 to 1440." };
  const startAtRaw = String(formData.get("startAt") ?? "").trim();
  if (matchMinutes <= 0)
    return { error: "Match length must be a positive number of minutes." };
  if (gapMinutes < 0)
    return { error: "Gap between matches can't be negative." };
  if (!startAtRaw) return { error: "Choose a start time for knockout games." };
  const startAt = parseUKDateTime(startAtRaw, tournament.schedule.timeZone);
  if (!startAt) return { error: "Choose a valid start time in the tournament time zone, outside the clock-change hour." };

  const pitchIds = formData.getAll("pitchIds").map(String).filter(Boolean);
  if (pitchIds.length === 0) {
    return { error: "Select at least one pitch for knockout games." };
  }

  // Which competitions this particular scheduling pass applies to —
  // deliberately NOT "every knockout fixture in the tournament" by
  // default. Re-running this once Shield exists needs to slot Shield in
  // on its own, without recomputing times for Championship/Plate matches
  // that may already have been played.
  const selectedCompetitionIds = new Set(
    formData.getAll("competitionIds").map(String).filter(Boolean),
  );
  if (selectedCompetitionIds.size === 0) {
    return { error: "Select at least one competition to schedule." };
  }

  const fixtures = await getFixtures(tournamentId);
  const knockoutFixtures = fixtures.filter(
    (f) =>
      f.isKnockout &&
      f.competitionId != null &&
      selectedCompetitionIds.has(f.competitionId),
  );
  if (knockoutFixtures.length === 0) {
    return {
      error:
        "No knockout fixtures to schedule yet for the selected competition(s).",
    };
  }

  // Order competitions by the "order" field each was submitted with —
  // competitions with no explicit order (or a feeder-fed one like Shield
  // that hasn't generated yet, so has no fixtures at all here) just sort
  // after everything else, by competitionId for a stable tie-break.
  const competitionIds = [
    ...new Set(
      knockoutFixtures
        .map((f) => f.competitionId)
        .filter((id): id is string => id != null),
    ),
  ];
  const competitionOrder = [...competitionIds].sort((a, b) => {
    const orderA =
      toIntOrNull(formData.get(`order_${a}`)) ?? Number.MAX_SAFE_INTEGER;
    const orderB =
      toIntOrNull(formData.get(`order_${b}`)) ?? Number.MAX_SAFE_INTEGER;
    if (orderA !== orderB) return orderA - orderB;
    return a.localeCompare(b);
  });

  const availablePitches = await listPitches(tournamentId);
  if (pitchIds.some((id) => !availablePitches.some((p) => p.id === id))) return { error: "Choose pitches from this tournament." };
  const groups = fixtures.filter((f) => f.groupLabel != null);
  if (groups.some((f) => !f.scheduledAt || !f.durationMinutes))
    return { error: "Schedule all group games with match lengths before scheduling knockouts." };
  const notBefore = new Date(Math.max(startAt.getTime(), ...groups.map((f) =>
    Date.parse(f.scheduledAt!) + (f.durationMinutes! + restMinutes) * 60_000)));
  let schedule;
  try {
    schedule = scheduleKnockoutFixtures(
      knockoutFixtures.filter((f) => f.score?.status !== "confirmed"),
      competitionOrder,
      pitchIds,
      startAt,
      matchMinutes,
      gapMinutes,
      { restMinutes, existingFixtures: fixtures, notBefore, timeZone: tournament.schedule.timeZone },
    );
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Could not build a safe schedule." };
  }

  const supabase = await createClient();
  const windowError = scheduleWindowError(schedule, tournament.schedule, tournament.startsAt, tournament.endsAt);
  if (windowError) return { error: windowError };
  const error = await applySchedule(supabase, schedule);
  if (error) return { error };

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

export async function postNotice(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const message = String(formData.get("message") ?? "").trim();
  if (!message) {
    return { error: "Write something before posting." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: notice, error } = await supabase
    .from("notices")
    .insert({
      tournament_id: tournamentId,
      message,
      created_by: user?.id ?? null,
    })
    .select("id")
    .single();
  if (error || !notice) {
    return { error: error?.message ?? "The announcement couldn't be posted." };
  }

  // Best-effort push to everyone with a stake in this tournament (team
  // owners/managers who've registered) — the trusted consequence of the
  // insert above having already succeeded under this admin's own RLS
  // checks, same pattern as advanceBracket()'s use of the service-role
  // client. Never blocks or fails the notice itself (see sendPushToUsers).
  const audience = await getTournamentAudienceUserIds(tournamentId);
  await sendPushToUsers(
    audience,
    {
      title: "New announcement",
      body: message,
      url: `/tournaments/${orgSlug}/${tournamentSlug}/fixtures`,
    },
    "tournament_updates",
  );

  // Mirror into the community feed too, as a published tournament_update
  // post, so organisers have ONE place to post an on-the-day announcement
  // rather than needing to remember notices AND the community composer
  // separately (notices/posts used to be two unrelated "announcement"
  // systems — see AGENTS.md's Community platform section). The notices
  // table stays the thing that actually drives the public, signed-out-
  // visible tournament page and the push above; this is purely about
  // also showing up in /community for participants. create_post()'s own
  // authorization check for tournament_update (has_org_role, org_admin/
  // tournament_admin) is exactly the same set administers_tournament()
  // already required to get this far, so this can't fail for a reason
  // the notice insert above wouldn't already have failed for — best-
  // effort regardless, same as the push call, so a hiccup here never
  // blocks the notice itself. Deliberately no SECOND push: the one above
  // already reached this tournament's audience, and sending another via
  // getOrgAudienceUserIds would just double-notify the same people for
  // one admin action.
  //
  // The post's id is stored on the notice (notices.post_id,
  // 20261130130000) so the two are deleted together: deleting the
  // notice removes the post (trigger), deleting the post from Community
  // removes the notice (FK cascade).
  const orgId = await getOrgIdBySlug(orgSlug);
  if (orgId) {
    const { data: postId } = await supabase.rpc("create_post", {
      p_org_id: orgId,
      p_post_type: "tournament_update",
      p_title: null,
      p_body: message,
      p_image_url: null,
      p_tournament_id: tournamentId,
      p_author_team_id: null,
      p_poll_question: null,
      p_poll_options: null,
    });
    if (postId) await supabase.from("notices").update({ post_id: postId }).eq("id", notice.id);
  }

  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Also removes the notice's mirrored Community post — done in the
// database by notices_delete_mirrored_post (20261130130000), so it
// holds however the notice is deleted, including with its tournament.
export async function deleteNotice(
  noticeId: string,
  orgSlug: string,
  tournamentSlug: string,
) {
  const supabase = await createClient();
  await supabase.from("notices").delete().eq("id", noticeId);
  redirect(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
}

// Presentation settings stay in the existing tournament settings object.
// Both the organisation gate and the RLS-scoped update must authorize the write.
export async function saveTournamentBranding(
  tournamentId: string,
  orgSlug: string,
  tournamentSlug: string,
  _previous: { error: string | null; saved: boolean },
  formData: FormData,
): Promise<{ error: string | null; saved: boolean }> {
  if (!(await canManageTournament(tournamentId, orgSlug, tournamentSlug))) {
    return {
      error: "You do not have permission to edit this tournament.",
      saved: false,
    };
  }
  const { safeImageUrl } = await import("@/lib/branding");
  const primaryColor = String(formData.get("primaryColor") ?? "");
  const cover = String(formData.get("coverImageUrl") ?? "").trim();
  const logo = String(formData.get("logoUrl") ?? "").trim();
  if (
    !/^#[\da-fA-F]{6}$/.test(primaryColor) ||
    (cover && !safeImageUrl(cover)) ||
    (logo && !safeImageUrl(logo))
  ) {
    return {
      error: "Choose a valid colour and use HTTPS image URLs.",
      saved: false,
    };
  }
  const supabase = await createClient();
  const { data, error: readError } = await supabase
    .from("tournaments")
    .select("settings")
    .eq("id", tournamentId)
    .single();
  if (readError || !data)
    return {
      error: "Could not load this tournament’s settings. Please try again.",
      saved: false,
    };
  const settings =
    data.settings &&
    typeof data.settings === "object" &&
    !Array.isArray(data.settings)
      ? data.settings
      : {};
  const { error } = await supabase
    .from("tournaments")
    .update({
      settings: {
        ...settings,
        branding: { primaryColor, coverImageUrl: cover, logoUrl: logo },
      },
    })
    .eq("id", tournamentId)
    .select("id")
    .single();
  if (error)
    return {
      error: "Could not save tournament branding. Please try again.",
      saved: false,
    };
  const { revalidatePath } = await import("next/cache");
  revalidatePath(`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`);
  revalidatePath(`/tournaments/${orgSlug}/${tournamentSlug}`, "layout");
  revalidatePath("/tournaments");
  revalidatePath("/");
  return { error: null, saved: true };
}
