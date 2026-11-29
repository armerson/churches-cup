"use client";

import { useActionState, useState } from "react";
import { createPostAction, type FormState } from "./actions";
import type { PostableOrg, PostableTeam } from "@/lib/community";
import { createClient } from "@/lib/supabase/client";

const initialState: FormState = { error: null };

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

// tournament_update is deliberately NOT offered here — posting a
// tournament's own notice (the admin tournament page's "Post an
// announcement" form) now creates one of these automatically, so
// organisers have exactly one place to post an on-the-day tournament
// announcement rather than two unrelated ones. create_post() itself
// still accepts the type (that mirror call uses it directly), this
// only removes the UI's OWN option for creating a second, unrelated
// one here.
const ADMIN_ONLY_TYPES = new Set(["announcement"]);
const ALL_TYPES: { value: string; label: string }[] = [
  { value: "announcement", label: "Announcement (organisers only)" },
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
  const [imageUrl, setImageUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const moderatorOrgIds = new Set(orgs.filter((o) => o.isModerator).map((o) => o.orgId));
  const availableTypes = ALL_TYPES.filter((t) => !ADMIN_ONLY_TYPES.has(t.value) || moderatorOrgIds.size > 0);

  // Uploads straight from the browser to this user's own folder in the
  // community-photos bucket (storage.objects' own RLS enforces that —
  // see 20261129280000_community_photo_storage.sql), then fills the
  // same imageUrl field create_post() already accepted for a pasted
  // external URL. Nothing server-side needs to change: the post is
  // still created with whatever URL ends up in this field, pasted or
  // uploaded.
  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);
    if (file.size > MAX_PHOTO_BYTES) {
      setUploadError("That photo is too large — the limit is 5MB.");
      e.target.value = "";
      return;
    }
    setUploading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setUploadError("You need to be signed in to upload a photo.");
      setUploading(false);
      return;
    }
    const ext = file.name.split(".").pop() || "jpg";
    const path = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("community-photos").upload(path, file);
    setUploading(false);
    if (error) {
      setUploadError(error.message);
      return;
    }
    const { data } = supabase.storage.from("community-photos").getPublicUrl(path);
    setImageUrl(data.publicUrl);
  }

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
            Photo (optional)
            <input
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              disabled={uploading}
              onChange={handleFileChange}
              className="text-sm"
            />
          </label>
          {uploading && <p className="text-xs text-zinc-500">Uploading…</p>}
          {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
          {imageUrl && !uploading && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={imageUrl} alt="Upload preview" className="h-24 w-24 rounded object-cover" />
          )}
          <label className="flex flex-col gap-1 text-sm">
            Or paste an image URL
            <input
              name="imageUrl"
              type="url"
              placeholder="https://…"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              className="rounded border border-zinc-300 px-2 py-1"
            />
          </label>
        </>
      )}
      <button type="submit" disabled={pending || uploading} className="w-fit rounded bg-zinc-900 px-3 py-1.5 text-sm text-white">
        {pending ? "Posting…" : "Post"}
      </button>
      {state.error && <p className="text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
