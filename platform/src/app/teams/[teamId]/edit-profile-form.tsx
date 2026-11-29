"use client";

import { useActionState } from "react";
import { updateTeamProfileAction, type FormState } from "./actions";
import type { TeamProfile } from "@/lib/team-profile";

const initialState: FormState = { error: null };

export function EditProfileForm({ profile }: { profile: TeamProfile }) {
  const boundAction = updateTeamProfileAction.bind(null, profile.teamId);
  const [state, formAction, pending] = useActionState(boundAction, initialState);

  return (
    <details className="card">
      <summary className="font-medium">Edit team profile</summary>
      <form action={formAction} className="flex flex-col gap-3 pt-2">
        <label className="flex flex-col gap-1 text-sm">
          Bio
          <textarea name="bio" defaultValue={profile.bio ?? ""} rows={3} className="rounded border border-zinc-300 px-2 py-1" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Crest image URL
          <input
            name="crestUrl"
            type="url"
            defaultValue={profile.crestUrl ?? ""}
            placeholder="https://…"
            className="rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm">
            Founded
            <input
              name="foundedYear"
              type="number"
              defaultValue={profile.foundedYear ?? ""}
              className="rounded border border-zinc-300 px-2 py-1"
            />
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm">
            Home venue
            <input name="homeVenue" type="text" defaultValue={profile.homeVenue ?? ""} className="rounded border border-zinc-300 px-2 py-1" />
          </label>
        </div>
        <button type="submit" disabled={pending} className="w-fit rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
          {pending ? "Saving…" : "Save"}
        </button>
        {state.error && <p className="text-xs text-red-600">{state.error}</p>}
      </form>
    </details>
  );
}
