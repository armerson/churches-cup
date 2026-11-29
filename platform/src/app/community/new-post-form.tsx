"use client";

import { useActionState, useState } from "react";
import { createPostAction, type FormState } from "./actions";
import type { PostableOrg, PostableTeam } from "@/lib/community";

const initialState: FormState = { error: null };

const ADMIN_ONLY_TYPES = new Set(["announcement", "tournament_update"]);
const ALL_TYPES: { value: string; label: string }[] = [
  { value: "announcement", label: "Announcement (organisers only)" },
  { value: "tournament_update", label: "Tournament update (organisers only)" },
  { value: "photo", label: "Photo" },
  { value: "team_update", label: "Team update" },
  { value: "testimony", label: "Testimony (reviewed before it's public)" },
  { value: "ministry", label: "Ministry story (reviewed before it's public)" },
  { value: "poll", label: "Poll" },
];

export function NewPostForm({
  orgs,
  teams,
}: {
  orgs: PostableOrg[];
  teams: PostableTeam[];
}) {
  const [state, formAction, pending] = useActionState(createPostAction, initialState);
  const [postType, setPostType] = useState("photo");
  const moderatorOrgIds = new Set(orgs.filter((o) => o.isModerator).map((o) => o.orgId));
  const availableTypes = ALL_TYPES.filter((t) => !ADMIN_ONLY_TYPES.has(t.value) || moderatorOrgIds.size > 0);

  if (orgs.length === 0) return null;

  return (
    <form action={formAction} className="card flex flex-col gap-3">
      <h2 className="font-medium">New post</h2>
      <label className="flex flex-col gap-1 text-sm">
        Organisation
        <select name="orgId" required className="rounded border border-zinc-300 px-2 py-1">
          {orgs.map((o) => (
            <option key={o.orgId} value={o.orgId}>
              {o.orgName}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Type
        <select
          name="postType"
          required
          value={postType}
          onChange={(e) => setPostType(e.target.value)}
          className="rounded border border-zinc-300 px-2 py-1"
        >
          {availableTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {teams.length > 0 && postType !== "poll" && (
        <label className="flex flex-col gap-1 text-sm">
          Post as (optional)
          <select name="authorTeamId" defaultValue="" className="rounded border border-zinc-300 px-2 py-1">
            <option value="">Myself</option>
            {teams.map((t) => (
              <option key={t.teamId} value={t.teamId}>
                {t.teamName}
              </option>
            ))}
          </select>
        </label>
      )}
      {postType === "poll" ? (
        <>
          <label className="flex flex-col gap-1 text-sm">
            Question
            <input name="pollQuestion" type="text" required className="rounded border border-zinc-300 px-2 py-1" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Options (one per line, at least two)
            <textarea name="pollOptions" required rows={4} className="rounded border border-zinc-300 px-2 py-1" />
          </label>
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-sm">
            Title (optional)
            <input name="title" type="text" className="rounded border border-zinc-300 px-2 py-1" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Body
            <textarea name="body" rows={3} className="rounded border border-zinc-300 px-2 py-1" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Image URL (optional)
            <input name="imageUrl" type="url" placeholder="https://…" className="rounded border border-zinc-300 px-2 py-1" />
          </label>
        </>
      )}
      <button type="submit" disabled={pending} className="w-fit rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
        {pending ? "Posting…" : "Post"}
      </button>
      {state.error && <p className="text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
