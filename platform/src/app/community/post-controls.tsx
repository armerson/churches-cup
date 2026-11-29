"use client";

import { useActionState } from "react";
import {
  reactToPost,
  removeReaction,
  addComment,
  deleteComment,
  moderatePostAction,
  deletePostAction,
  fileReport,
  blockUser,
  castPollVoteAction,
  type FormState,
} from "./actions";
import type { CommunityComment, CommunityPoll } from "@/lib/community";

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

// Voting (no option picked yet) vs. results (already voted) — both
// read from the same tally, since get_poll_tally() returns aggregated
// counts regardless of whether the viewer has voted. Switching your
// vote is just casting again (cast_poll_vote() upserts).
export function PollCard({ poll, canVote }: { poll: CommunityPoll; canVote: boolean }) {
  const totalVotes = poll.options.reduce((sum, o) => sum + o.votes, 0);

  return (
    <div className="flex flex-col gap-2 rounded border border-zinc-200 p-3">
      <p className="font-medium">{poll.question}</p>
      <ul className="flex flex-col gap-1 text-sm">
        {poll.options.map((option) => {
          const pct = totalVotes > 0 ? Math.round((option.votes / totalVotes) * 100) : 0;
          const mine = poll.myOptionId === option.optionId;
          const boundVote = castPollVoteAction.bind(null, poll.pollId, option.optionId);
          return (
            <li key={option.optionId}>
              {canVote ? (
                <form action={boundVote}>
                  <button
                    type="submit"
                    className={`w-full rounded border px-2 py-1 text-left ${mine ? "border-zinc-900 bg-zinc-100" : "border-zinc-300"}`}
                  >
                    {option.label} — {option.votes} ({pct}%){mine ? " ✓" : ""}
                  </button>
                </form>
              ) : (
                <span className="block rounded border border-zinc-200 px-2 py-1">
                  {option.label} — {option.votes} ({pct}%)
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-zinc-400">{totalVotes} vote{totalVotes === 1 ? "" : "s"}</p>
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
          const canBlock = myUserId != null && myUserId !== c.authorUserId;
          return (
            <li key={c.id} className="flex items-start justify-between gap-2">
              <span>
                <strong className="text-xs text-zinc-500">{c.authorName}: </strong>
                {c.body}
              </span>
              <span className="flex gap-2 text-xs">
                {canBlock && <BlockButton userId={c.authorUserId} />}
                {canDelete && (
                  <form action={boundDelete}>
                    <button type="submit" className="text-red-600 underline">
                      Delete
                    </button>
                  </form>
                )}
              </span>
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

export function ModerationControls({
  postId,
  status,
  imageUrl,
}: {
  postId: string;
  status: string;
  imageUrl: string | null;
}) {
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
      <div className="flex gap-2 text-xs">
        <form action={restore}>
          <button type="submit" className="text-green-700 underline">
            Restore post
          </button>
        </form>
        {/* Permanent delete — unlike the soft "removed" status above,
            this can't be undone, and also removes any uploaded photo
            from storage (deletePostAction). Offered here, after a
            moderator has already removed it, rather than on the first
            "Remove" button, so the common case (hide, maybe restore
            later) stays one click and this is a deliberate second step. */}
        <DeletePostButton postId={postId} imageUrl={imageUrl} label="Delete permanently" />
      </div>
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

// Shared by the author's own delete (any status) and the moderator's
// permanent delete (above, "removed" status only) — deletePostAction
// itself re-checks via RLS ("authors delete their own posts" OR "org
// moderators delete any post in their org") regardless of which of
// those offered this button, same "the button isn't the security
// boundary" convention as everywhere else in this app.
export function DeletePostButton({
  postId,
  imageUrl,
  label = "Delete",
}: {
  postId: string;
  imageUrl: string | null;
  label?: string;
}) {
  const boundDelete = deletePostAction.bind(null, postId, imageUrl);
  return (
    <form action={boundDelete}>
      <button type="submit" className="text-xs text-red-600 underline">
        {label}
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

// A preference, not moderation (see lib/community.ts's own comment) —
// stops this user's content from showing in YOUR feed from here on,
// nothing more. Manage/undo from /account.
export function BlockButton({ userId }: { userId: string }) {
  const boundBlock = blockUser.bind(null, userId);
  return (
    <form action={boundBlock}>
      <button type="submit" className="text-xs text-zinc-400 underline">
        Block
      </button>
    </form>
  );
}
