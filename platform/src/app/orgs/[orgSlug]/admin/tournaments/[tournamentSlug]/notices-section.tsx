"use client";

import { useActionState } from "react";
import { postNotice, deleteNotice, type FormState } from "../../actions";
import type { Notice } from "@/lib/notices";

const initialState: FormState = { error: null };

export function NoticesSection({
  tournamentId,
  orgSlug,
  tournamentSlug,
  notices,
  timeZone,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  notices: Notice[];
  timeZone: string;
}) {
  const boundPost = postNotice.bind(
    null,
    tournamentId,
    orgSlug,
    tournamentSlug,
  );
  const [state, formAction, pending] = useActionState(boundPost, initialState);

  return (
    <section className="admin-section">
      <h2 className="font-medium">Announcements</h2>
      <ul className="flex flex-col gap-1 text-sm">
        {notices.map((n) => {
          const boundDelete = deleteNotice.bind(
            null,
            n.id,
            orgSlug,
            tournamentSlug,
          );
          return (
            <li
              key={n.id}
              className="flex items-start justify-between gap-2 rounded border border-zinc-200 px-2 py-1"
            >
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
                <button
                  type="submit"
                  className="text-xs text-red-600 underline"
                >
                  Delete
                </button>
              </form>
            </li>
          );
        })}
        {notices.length === 0 && (
          <li className="text-zinc-500">No announcements yet.</li>
        )}
      </ul>
      <form action={formAction} className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          New announcement
          <input
            name="message"
            type="text"
            placeholder="e.g. Kick-off delayed by 15 minutes"
            required
            className="rounded border border-zinc-300 px-2 py-1"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-zinc-300 px-2 py-1 text-sm"
        >
          {pending ? "Posting…" : "Post"}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="text-xs text-red-600">
          {state.error}
        </p>
      )}
    </section>
  );
}
