"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { signIn, type AuthActionState } from "../actions";
const initialState: AuthActionState = { error: null };
export function SignInForm({ next }: { next?: string | null }) {
    const [state, formAction, pending] = useActionState(signIn, initialState);
    return (<form action={formAction} className="flex flex-col gap-3">
      {next && <input type="hidden" name="next" value={next}/>}
      <label className="flex flex-col gap-1 text-sm"><Text>{"Email"}</Text><input name="email" type="email" required autoComplete="email" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Password"}</Text><input name="password" type="password" required autoComplete="current-password" className="rounded border border-zinc-300 px-3 py-2"/>
      </label>
      {state.error && (<p role="alert" className="text-sm text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
        {pending ? <Text>{"Signing in\u2026"}</Text> : <Text>{"Sign in"}</Text>}
      </button>
    </form>);
}
