"use client";

import { useActionState } from "react";
import {
  reactToPost,
  removeReaction,
  addComment,
  deleteComment,
  moderatePostAction,
  fileReport,
  type FormState,
} from "./actions";
import type { CommunityComment } from "@/lib/community";

const initialState: FormState = { error: null };

const REACTIONS: { type: string; emoji: string; label: string }[] = [
  { type: "like", emoji: "👍", label: "Like" },
  { type: "pray", emoji: "🙏", label: "Pray" },
  { type: "celebrate", emoji: "🎉", label: "Celebrate" },
];

export function ReactionBar({
  postId,
  counts,
  myReaction,
}: {
  postId: string;
  counts: Record<string, number>;
  myReaction: string | null;
}) {
  return (
    <div className="flex gap-2 text-sm">
      {REACTIONS.map((r) => {
        const mine = myReaction === r.type;
        const boundAction = mine ? removeReaction.bind(null, postId) : reactToPost.bind(null, postId, r.type);
        return (
          <form key={r.type} action={boundAction}>
            <button
              type="submit"
              className={`rounded border px-2 py-0.5 ${mine ? "border-zinc-900 bg-zinc-100" : "border-zinc-300"}`}
              aria-pressed={mine}
            >
              {r.emoji} {counts[r.type] ?? 0}
            </button>
          </form>
        );
      })}
    </div>
  );
}

export function CommentSection({
  postId,
  comments,
  myUserId,
  isModerator,
}: {
  postId: string;
  comments: CommunityComment[];
  myUserId: string | null;
  isModerator: boolean;
}) {
  const boundAddComment = addComment.bind(null, postId);
  const [state, formAction, pending] = useActionState(boundAddComment, initialState);

  return (
    <details className="community-comments">
      <summary>{comments.length > 0 ? `Comments (${comments.length})` : "Comment"}</summary>
      <ul className="flex flex-col gap-1 text-sm">
        {comments.map((c) => {
          const boundDelete = deleteComment.bind(null, c.id);
          const canDelete = myUserId === c.authorUserId || isModerator;
          return (
            <li key={c.id} className="flex items-start justify-between gap-2">
              <span>{c.body}</span>
              {canDelete && (
                <form action={boundDelete}>
                  <button type="submit" className="text-xs text-red-600 underline">
                    Delete
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <form action={formAction} className="flex items-end gap-2 text-sm">
        <input name="body" type="text" placeholder="Write a comment…" className="flex-1 rounded border border-zinc-300 px-2 py-1" />
        <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-1">
          {pending ? "…" : "Send"}
        </button>
      </form>
      {state.error && <p className="text-xs text-red-600">{state.error}</p>}
    </details>
  );
}

export function ModerationControls({ postId, status }: { postId: string; status: string }) {
  if (status === "pending_review") {
    const approve = moderatePostAction.bind(null, postId, "published");
    const remove = moderatePostAction.bind(null, postId, "removed");
    return (
      <div className="flex gap-2 text-xs">
        <form action={approve}>
          <button type="submit" className="rounded border border-green-600 px-2 py-0.5 text-green-700">
            Approve
          </button>
        </form>
        <form action={remove}>
          <button type="submit" className="rounded border border-red-600 px-2 py-0.5 text-red-700">
            Remove
          </button>
        </form>
      </div>
    );
  }

  if (status === "removed") {
    const restore = moderatePostAction.bind(null, postId, "published");
    return (
      <form action={restore}>
        <button type="submit" className="text-xs text-green-700 underline">
          Restore post
        </button>
      </form>
    );
  }

  const remove = moderatePostAction.bind(null, postId, "removed");
  return (
    <form action={remove}>
      <button type="submit" className="text-xs text-red-600 underline">
        Remove post
      </button>
    </form>
  );
}

export function ReportButton({ postId }: { postId: string }) {
  const boundReport = fileReport.bind(null, postId);
  const [state, formAction, pending] = useActionState(boundReport, initialState);

  return (
    <details className="community-report">
      <summary className="text-xs text-zinc-400">Report</summary>
      <form action={formAction} className="flex items-end gap-2 text-xs">
        <input name="reason" type="text" placeholder="Why are you reporting this?" className="flex-1 rounded border border-zinc-300 px-2 py-1" />
        <button type="submit" disabled={pending} className="rounded border border-zinc-300 px-2 py-1">
          {pending ? "…" : "Send"}
        </button>
      </form>
      {state.error && <p className="text-red-600">{state.error}</p>}
    </details>
  );
}
