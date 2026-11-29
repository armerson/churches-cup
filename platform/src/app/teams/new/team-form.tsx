"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { createTeam, type TeamActionState } from "../actions";
const initialState: TeamActionState = { error: null };
export function TeamForm() {
    const [state, formAction, pending] = useActionState(createTeam, initialState);
    return (<form action={formAction} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 text-sm"><Text>{"Team name"}</Text><input name="name" type="text" required className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Contact name"}</Text><input name="contactName" type="text" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Contact email"}</Text><input name="contactEmail" type="email" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Contact phone"}</Text><input name="contactPhone" type="tel" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <p className="text-xs text-zinc-400"><Text>{"Contact details are only ever visible to you and to tournament organisers \u2014 never shown on a public page."}</Text></p>
      {state.error && (<p role="alert" className="text-sm text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? <Text>{"Creating\u2026"}</Text> : <Text>{"Create team"}</Text>}
      </button>
    </form>);
}
