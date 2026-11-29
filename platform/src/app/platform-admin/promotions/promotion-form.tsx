"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import { createPromotion, type FormState } from "./actions";
const initialState: FormState = { error: null };
export function PromotionForm() {
    const t = useT();
    const [state, formAction, pending] = useActionState(createPromotion, initialState);
    return (<form action={formAction} className="flex flex-col gap-3 promotion-form">
      <h2 className="font-medium"><Text>{"New promotion"}</Text></h2>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Title"}</Text><input name="title" type="text" required className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Body"}</Text><textarea name="body" required rows={2} className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Link URL (optional)"}</Text><input name="linkUrl" type="url" placeholder={t("https://\u2026")} className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Image URL (optional)"}</Text><input name="imageUrl" type="url" placeholder={t("https://\u2026")} className="rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <div className="flex gap-3">
        <label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"Starts (optional)"}</Text><input name="startsAt" type="datetime-local" className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"Ends (optional)"}</Text><input name="endsAt" type="datetime-local" className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
      </div>
      <label className="flex flex-col gap-1 text-sm"><Text>{"Sort order (lower shows first)"}</Text><input name="sortOrder" type="number" defaultValue={0} className="w-24 rounded border border-zinc-300 px-2 py-1"/>
      </label>
      <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
        {pending ? <Text>{"Saving\u2026"}</Text> : <Text>{"Add promotion"}</Text>}
      </button>
      {state.error && (<p role="alert" className="text-xs text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
    </form>);
}
