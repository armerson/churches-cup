"use client";

import { useActionState, useState } from "react";
import { Text } from "@/components/language-provider";
import { deleteDraftTournament, type FormState } from "../../actions";

const initialState: FormState = { error: null };

export function DeleteTournamentForm({
  tournamentId,
  orgSlug,
  tournamentSlug,
  tournamentName,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  tournamentName: string;
}) {
  const bound = deleteDraftTournament.bind(null, tournamentId, orgSlug, tournamentSlug);
  const [state, formAction, pending] = useActionState(bound, initialState);
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === tournamentName.trim();

  return (
    <form action={formAction} className="flex flex-col gap-2 text-sm">
      <p className="muted">
        <Text>{"This permanently deletes the tournament and everything set up in it: competitions, pitches, playing sessions, fixtures, notices and any preview test teams. It can't be undone."}</Text>
      </p>
      <label className="flex flex-col gap-1">
        <Text values={[tournamentName]}>{"Type {0} to confirm"}</Text>
        <input
          name="confirmName"
          type="text"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          className="rounded border border-zinc-300 px-2 py-1"
        />
      </label>
      <button
        type="submit"
        disabled={!matches || pending}
        className="self-start rounded border border-red-600 px-3 py-1 text-red-700 disabled:opacity-40"
      >
        {pending ? <Text>{"Deleting…"}</Text> : <Text>{"Delete tournament"}</Text>}
      </button>
      {state.error && <p role="alert" className="text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
