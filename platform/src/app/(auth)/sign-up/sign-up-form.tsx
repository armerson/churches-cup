"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { signUp, type AuthActionState } from "../actions";
const initialState: AuthActionState = { error: null };
export function SignUpForm({ next }: { next?: string | null }) {
    const [state, formAction, pending] = useActionState(signUp, initialState);
    return (<form action={formAction} className="flex flex-col gap-3">
      {next && <input type="hidden" name="next" value={next}/>}
      <label className="flex flex-col gap-1 text-sm"><Text>{"Full name"}</Text><input name="fullName" type="text" autoComplete="name" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Email"}</Text><input name="email" type="email" required autoComplete="email" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Password"}</Text><input name="password" type="password" required minLength={8} autoComplete="new-password" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      {state.error && (<p role="alert" className="text-sm text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? <Text>{"Creating account\u2026"}</Text> : <Text>{"Sign up"}</Text>}
      </button>
    </form>);
}
