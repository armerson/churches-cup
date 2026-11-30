"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import { postNotice, deleteNotice, type FormState } from "../../actions";
import type { Notice } from "@/lib/notices";
const initialState: FormState = { error: null };
export function NoticesSection({ tournamentId, orgSlug, tournamentSlug, notices, timeZone, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    notices: Notice[];
    timeZone: string;
}) {
    const t = useT();
    const boundPost = postNotice.bind(null, tournamentId, orgSlug, tournamentSlug);
    const [state, formAction, pending] = useActionState(boundPost, initialState);
    return (<section className="admin-section">
      <h2 className="font-medium"><Text>{"Announcements"}</Text></h2>
      <p className="text-xs text-zinc-500"><Text>{"Shown on the public tournament page and in Community, with a notification to registered teams. Deleting one removes it from both."}</Text></p>
      <ul className="flex flex-col gap-1 text-sm">
        {notices.map((n) => {
            const boundDelete = deleteNotice.bind(null, n.id, orgSlug, tournamentSlug);
            return (<li key={n.id} className="flex items-start justify-between gap-2 rounded border border-zinc-200 px-2 py-1">
              <div>
                <p>{n.message}</p>
                <p className="text-xs text-zinc-400">
                  {new Date(n.createdAt).toLocaleString("en-GB", {
                    timeZone,
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                })}
                </p>
              </div>
              <form action={boundDelete}>
                <button type="submit" className="text-xs text-red-600 underline"><Text>{"Delete"}</Text></button>
              </form>
            </li>);
        })}
        {notices.length === 0 && (<li className="text-zinc-500"><Text>{"No announcements yet."}</Text></li>)}
      </ul>
      <form action={formAction} className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"New announcement"}</Text><input name="message" type="text" placeholder={t("e.g. Kick-off delayed by 15 minutes")} required className="rounded border border-zinc-300 px-2 py-1"/>
        </label>
        <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-1 text-sm">
          {pending ? <Text>{"Posting\u2026"}</Text> : <Text>{"Post"}</Text>}
        </button>
      </form>
      {state.error && (<p role="alert" className="text-xs text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
    </section>);
}
