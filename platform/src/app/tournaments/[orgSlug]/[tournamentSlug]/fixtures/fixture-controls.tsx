"use client";

import { useActionState, useState } from "react";
import {
  submitScore,
  confirmScore,
  disputeScore,
  adminSetScore,
  assignFixtureSchedule,
  type ScoreActionState,
} from "./actions";
import type { FixtureWithTeams } from "@/lib/fixtures";
import type { Pitch } from "@/lib/tournaments";

// Defined here, not re-exported from actions.ts — a "use server" file may
// only export async functions; exporting this plain object from there
// crashed the module at runtime ("A 'use server' file can only export
// async functions, found object"), the actual cause of the "server
// error" seen when submitting a group-stage score.
const initialScoreActionState: ScoreActionState = { error: null };

// `canAct` = the current user manages one of the two teams or administers
// the tournament — a UI convenience only. It deliberately doesn't try to
// guess which side actually submitted (team ownership isn't the same
// thing as "the user who clicked submit"); if the submitter's own account
// tries to confirm, resolve_score rejects it server-side with a clear
// message, which the confirm form already surfaces as state.error.
export function FixtureControls({
  fixture,
  canAct,
  isAdmin,
  pitches,
  orgSlug,
  tournamentSlug,
}: {
  fixture: FixtureWithTeams;
  canAct: boolean;
  isAdmin: boolean;
  pitches: Pitch[];
  orgSlug: string;
  tournamentSlug: string;
}) {
  // TBD fixture (a later knockout round whose feeder match isn't decided
  // yet) — the real guard is submit_score's own fixture lookup, this is
  // just to avoid showing a SCORE form for a match nobody can play yet.
  // Scheduling (pitch/time) is still useful even for a TBD match — e.g.
  // "Semi-final 1 is on Pitch 2 at 2pm" is known before the semi-finalists
  // are, so that control isn't gated on the teams being decided.
  const teamsDecided = fixture.team1RegistrationId != null && fixture.team2RegistrationId != null;

  let mainControls: React.ReactNode = null;
  if (teamsDecided && canAct) {
    if (!fixture.score) {
      mainControls = (
        <SubmitForm
          fixtureId={fixture.id}
          isKnockout={fixture.isKnockout}
          orgSlug={orgSlug}
          tournamentSlug={tournamentSlug}
        />
      );
    } else if (fixture.score.status === "pending") {
      mainControls = (
        <ResolveControls fixtureId={fixture.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} />
      );
    }
  }

  return (
    <div className="flex flex-col gap-1">
      {mainControls}
      {isAdmin && teamsDecided && (
        <AdminOverride
          fixtureId={fixture.id}
          isKnockout={fixture.isKnockout}
          orgSlug={orgSlug}
          tournamentSlug={tournamentSlug}
          // A disputed score (or one with no controls to act on it at all,
          // e.g. a confirmed result that turned out wrong) is exactly when
          // this gets used, so default it open in those cases rather than
          // making the admin find a toggle first.
          defaultOpen={fixture.score?.status === "disputed" || (!canAct && fixture.score != null)}
        />
      )}
      {isAdmin && (
        <ScheduleForm
          fixtureId={fixture.id}
          pitches={pitches}
          currentPitchId={fixture.pitchId}
          currentScheduledAt={fixture.scheduledAt}
          orgSlug={orgSlug}
          tournamentSlug={tournamentSlug}
        />
      )}
    </div>
  );
}

// datetime-local wants "YYYY-MM-DDTHH:mm" in LOCAL time, not the ISO
// string (UTC) scheduledAt is stored as — converting with the viewer's
// own timezone via the Date object's local getters, same as the browser
// would show it.
function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function ScheduleForm({
  fixtureId,
  pitches,
  currentPitchId,
  currentScheduledAt,
  orgSlug,
  tournamentSlug,
}: {
  fixtureId: string;
  pitches: Pitch[];
  currentPitchId: string | null;
  currentScheduledAt: string | null;
  orgSlug: string;
  tournamentSlug: string;
}) {
  const boundAction = assignFixtureSchedule.bind(null, fixtureId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(boundAction, initialScoreActionState);

  if (pitches.length === 0) {
    return <p className="text-xs text-zinc-400">Add a pitch to schedule this fixture.</p>;
  }

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-1 text-xs">
      <span className="text-zinc-400">Pitch/time:</span>
      <select
        name="pitchId"
        defaultValue={currentPitchId ?? ""}
        className="rounded border border-zinc-300 px-1 py-0.5"
      >
        <option value="">— no pitch —</option>
        {pitches.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <input
        name="scheduledAt"
        type="datetime-local"
        defaultValue={toDatetimeLocalValue(currentScheduledAt)}
        className="rounded border border-zinc-300 px-1 py-0.5"
      />
      <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-0.5">
        {pending ? "…" : "Save"}
      </button>
      {state.error && <span className="text-red-600">{state.error}</span>}
    </form>
  );
}

function SubmitForm({
  fixtureId,
  isKnockout,
  orgSlug,
  tournamentSlug,
}: {
  fixtureId: string;
  isKnockout: boolean;
  orgSlug: string;
  tournamentSlug: string;
}) {
  const boundAction = submitScore.bind(null, fixtureId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(boundAction, initialScoreActionState);

  return (
    <form action={formAction} className="flex items-center gap-1 text-xs">
      <input name="score1" type="number" min={0} required className="w-12 rounded border border-zinc-300 px-1 py-0.5" />
      <span>-</span>
      <input name="score2" type="number" min={0} required className="w-12 rounded border border-zinc-300 px-1 py-0.5" />
      {/* Only a knockout match needs a shootout to settle a level score —
          a group fixture just records the draw, see submit_score. */}
      {isKnockout && (
        <>
          <span className="text-zinc-400">pens (if level):</span>
          <input name="penScore1" type="number" min={0} className="w-10 rounded border border-zinc-300 px-1 py-0.5" />
          <span>-</span>
          <input name="penScore2" type="number" min={0} className="w-10 rounded border border-zinc-300 px-1 py-0.5" />
        </>
      )}
      <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-0.5">
        {pending ? "…" : "Submit"}
      </button>
      {state.error && <span className="text-red-600">{state.error}</span>}
    </form>
  );
}

function ResolveControls({
  fixtureId,
  orgSlug,
  tournamentSlug,
}: {
  fixtureId: string;
  orgSlug: string;
  tournamentSlug: string;
}) {
  const [showDispute, setShowDispute] = useState(false);
  const boundConfirm = confirmScore.bind(null, fixtureId, orgSlug, tournamentSlug);
  const boundDispute = disputeScore.bind(null, fixtureId, orgSlug, tournamentSlug);
  const [confirmState, confirmAction, confirmPending] = useActionState(
    boundConfirm,
    initialScoreActionState,
  );
  const [disputeState, disputeAction, disputePending] = useActionState(
    boundDispute,
    initialScoreActionState,
  );

  if (showDispute) {
    return (
      <form action={disputeAction} className="flex items-center gap-1 text-xs">
        <input name="note" type="text" placeholder="Reason" className="rounded border border-zinc-300 px-1 py-0.5" />
        <button type="submit" disabled={disputePending} className="rounded border border-red-300 px-2 py-0.5 text-red-700">
          {disputePending ? "…" : "Submit dispute"}
        </button>
        <button type="button" onClick={() => setShowDispute(false)} className="underline">
          Cancel
        </button>
        {disputeState.error && <span className="text-red-600">{disputeState.error}</span>}
      </form>
    );
  }

  return (
    <form action={confirmAction} className="flex items-center gap-2 text-xs">
      <button type="submit" disabled={confirmPending} className="rounded border border-green-300 px-2 py-0.5 text-green-700">
        {confirmPending ? "…" : "Confirm"}
      </button>
      <button type="button" onClick={() => setShowDispute(true)} className="underline">
        Dispute
      </button>
      {confirmState.error && <span className="text-red-600">{confirmState.error}</span>}
    </form>
  );
}

// Lets an admin directly set/correct a fixture's score regardless of its
// current status — the one way to get a fixture unstuck from "disputed"
// (there's no other UI or server-side path back from that status), and
// generally useful for fixing a wrong confirmed result.
function AdminOverride({
  fixtureId,
  isKnockout,
  orgSlug,
  tournamentSlug,
  defaultOpen,
}: {
  fixtureId: string;
  isKnockout: boolean;
  orgSlug: string;
  tournamentSlug: string;
  defaultOpen: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const boundAction = adminSetScore.bind(null, fixtureId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(boundAction, initialScoreActionState);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-fit text-xs text-zinc-400 underline"
      >
        Admin: set/correct score
      </button>
    );
  }

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-1 text-xs">
      <span className="text-zinc-400">Admin:</span>
      <input name="score1" type="number" min={0} required className="w-12 rounded border border-zinc-300 px-1 py-0.5" />
      <span>-</span>
      <input name="score2" type="number" min={0} required className="w-12 rounded border border-zinc-300 px-1 py-0.5" />
      {isKnockout && (
        <>
          <span className="text-zinc-400">pens (if level):</span>
          <input name="penScore1" type="number" min={0} className="w-10 rounded border border-zinc-300 px-1 py-0.5" />
          <span>-</span>
          <input name="penScore2" type="number" min={0} className="w-10 rounded border border-zinc-300 px-1 py-0.5" />
        </>
      )}
      <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-0.5">
        {pending ? "…" : "Save as confirmed"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="underline">
        Cancel
      </button>
      {state.error && <span className="text-red-600">{state.error}</span>}
    </form>
  );
}
