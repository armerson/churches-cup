"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import { addPitch, type FormState } from "../../actions";
const initialState: FormState = { error: null };
export function AddPitchForm({ tournamentId, orgSlug, tournamentSlug, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
}) {
    const t = useT();
    const boundAction = addPitch.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    return (<form action={formAction} className="flex items-end gap-2">
      <label className="flex flex-col gap-1 text-sm"><Text>{"Pitch name"}</Text><input name="name" type="text" placeholder={t("e.g. Orange Pitch")} required className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Colour"}</Text><input name="colour" type="text" placeholder={t("e.g. orange")} className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-1 text-sm">
        {pending ? <Text>{"Adding\u2026"}</Text> : <Text>{"Add"}</Text>}
      </button>
      {state.error && (<p role="alert" className="text-xs text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
    </form>);
}
