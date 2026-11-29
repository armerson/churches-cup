"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import { updateTeamProfileAction, type FormState } from "./actions";
import type { TeamProfile } from "@/lib/team-profile";
const initialState: FormState = { error: null };
export function EditProfileForm({ profile }: {
    profile: TeamProfile;
}) {
    const t = useT();
    const boundAction = updateTeamProfileAction.bind(null, profile.teamId);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    return (<details className="card">
      <summary className="font-medium"><Text>{"Edit team profile"}</Text></summary>
      <form action={formAction} className="flex flex-col gap-3 pt-2">
        <label className="flex flex-col gap-1 text-sm"><Text>{"Bio"}</Text><textarea name="bio" defaultValue={profile.bio ?? ""} rows={3} className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Crest image URL"}</Text><input name="crestUrl" type="url" defaultValue={profile.crestUrl ?? ""} placeholder={t("https://\u2026")} className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"Founded"}</Text><input name="foundedYear" type="number" defaultValue={profile.foundedYear ?? ""} className="rounded border border-zinc-300 px-2 py-1"/>
          </label>
          <label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"Home venue"}</Text><input name="homeVenue" type="text" defaultValue={profile.homeVenue ?? ""} className="rounded border border-zinc-300 px-2 py-1"/>
          </label>
        </div>
        <button type="submit" disabled={pending} className="w-fit rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
          {pending ? <Text>{"Saving\u2026"}</Text> : <Text>{"Save"}</Text>}
        </button>
        {state.error && <p className="text-xs text-red-600">{<Text>{state.error}</Text>}</p>}
      </form>
    </details>);
}
