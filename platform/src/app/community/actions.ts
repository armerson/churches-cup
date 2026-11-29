"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getOrgAudienceUserIds, sendPushToUsers } from "@/lib/push";

export type FormState = { error: string | null };

const POST_TYPES = ["announcement", "tournament_update", "photo", "team_update", "testimony", "ministry", "poll"];

// All authorization and business-rule nuance (who may post an
// announcement, testimonies always needing review, poll shape) lives
// in create_post() itself — see 20261129210000_community_foundation.sql
// — this action is just the form-to-RPC plumbing, same "trust the
// SECURITY DEFINER function, don't duplicate its checks here" pattern
// as every other RPC-backed action in this app.
export async function createPostAction(_prevState: FormState, formData: FormData): Promise<FormState> {
  const orgId = String(formData.get("orgId") ?? "").trim();
  const postType = String(formData.get("postType") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim() || null;
  const body = String(formData.get("body") ?? "").trim() || null;
  const imageUrl = String(formData.get("imageUrl") ?? "").trim() || null;
  const authorTeamId = String(formData.get("authorTeamId") ?? "").trim() || null;
  const pollQuestion = String(formData.get("pollQuestion") ?? "").trim() || null;
  const pollOptionsRaw = String(formData.get("pollOptions") ?? "");
  const pollOptions = pollOptionsRaw
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  if (!orgId || !POST_TYPES.includes(postType)) {
    return { error: "Choose a valid post type." };
  }
  if (postType === "poll") {
    if (!pollQuestion || pollOptions.length < 2) {
      return { error: "A poll needs a question and at least two options (one per line)." };
    }
  } else if (!title && !body) {
    return { error: "Write something before posting." };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("create_post", {
    p_org_id: orgId,
    p_post_type: postType,
    p_title: title,
    p_body: body,
    p_image_url: imageUrl,
    p_tournament_id: null,
    p_author_team_id: authorTeamId,
    p_poll_question: postType === "poll" ? pollQuestion : null,
    p_poll_options: postType === "poll" ? pollOptions : null,
  });
  if (error) {
    return { error: error.message };
  }

  // Best-effort push to the whole org, as the trusted consequence of
  // create_post() having already confirmed this is published (it never
  // is for testimony/ministry — see the function — so this never fires
  // for a post nobody can see yet). Mirrors postNotice()'s existing
  // push trigger for the tournament-scoped `notices` table; this is
  // the community-post equivalent for announcement/tournament_update,
  // which previously posted silently with no notification at all.
  if (postType === "announcement" || postType === "tournament_update") {
    const audience = await getOrgAudienceUserIds(orgId);
    await sendPushToUsers(
      audience,
      {
        title: postType === "announcement" ? "New announcement" : "Tournament update",
        body: title || body || "Open the app to see what's new.",
        url: "/community",
      },
      "community_announcements",
    );
  }

  redirect("/community");
}

// Upserts rather than insert-or-error: clicking a different reaction
// just changes the existing row (same one-reaction-per-user-per-post
// shape the "unique (post_id, user_id)" constraint enforces).
export async function reactToPost(postId: string, reactionType: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  await supabase
    .from("reactions")
    .upsert({ post_id: postId, user_id: user.id, reaction_type: reactionType }, { onConflict: "post_id,user_id" });

  redirect("/community");
}

export async function removeReaction(postId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  await supabase.from("reactions").delete().eq("post_id", postId).eq("user_id", user.id);
  redirect("/community");
}

export async function addComment(postId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const body = String(formData.get("body") ?? "").trim();
  if (!body) {
    return { error: "Write a comment first." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Sign in to comment." };
  }

  const { error } = await supabase.from("comments").insert({ post_id: postId, author_user_id: user.id, body });
  if (error) {
    return { error: error.message };
  }

  redirect("/community");
}

export async function deleteComment(commentId: string) {
  const supabase = await createClient();
  await supabase.from("comments").delete().eq("id", commentId);
  redirect("/community");
}

// Admin-only in practice (moderate_post re-checks has_org_role itself —
// see the migration), used for both "approve a pending testimony" and
// "remove a reported post". This is a soft removal (status = 'removed',
// restorable by a moderator later) — never deletes the row or any
// uploaded photo. deletePostAction below is the real, permanent delete.
export async function moderatePostAction(postId: string, status: "published" | "removed") {
  const supabase = await createClient();
  await supabase.rpc("moderate_post", { p_post_id: postId, p_status: status });
  redirect("/community");
}

// The storage API's public URL shape for this bucket is
// ".../storage/v1/object/public/community-photos/<path>" — anything
// else (a pasted external URL, or a photo in some other bucket) isn't
// ours to delete. Matches lib/community.ts's own upload path shape
// (<user_id>/<uuid>.<ext>) from new-post-form.tsx, but this doesn't
// re-check the folder itself — storage.objects' own DELETE policy
// (20261129280000_community_photo_storage.sql) already requires the
// path's top-level folder to equal the CALLER's own auth.uid(), so a
// forged image_url pointing at someone else's upload is rejected by
// RLS, not by this string match.
function communityPhotoPathFromUrl(imageUrl: string | null): string | null {
  if (!imageUrl) return null;
  const marker = "/storage/v1/object/public/community-photos/";
  const i = imageUrl.indexOf(marker);
  return i === -1 ? null : imageUrl.slice(i + marker.length);
}

// A real, permanent delete — unlike moderatePostAction's soft removal,
// this is the author's own "authors delete their own posts" RLS policy
// (20261129210000_community_foundation.sql), not an admin action. Also
// cleans up any photo this post uploaded to storage, closing the
// "uploaded files are never deleted" gap flagged in AGENTS.md — a
// pasted external URL, or one that isn't actually in our own bucket,
// is left alone since there's nothing of ours to clean up.
export async function deletePostAction(postId: string, imageUrl: string | null) {
  const supabase = await createClient();
  // .select("id") so a 0-row result (RLS silently rejected it — Postgres
  // DELETE never errors just because it matched nothing) is
  // distinguishable from an actual delete, since only a REAL delete
  // should ever clean up the photo.
  const { data, error } = await supabase.from("posts").delete().eq("id", postId).select("id");
  if (!error && data && data.length > 0) {
    const path = communityPhotoPathFromUrl(imageUrl);
    if (path) {
      await supabase.storage.from("community-photos").remove([path]);
    }
  }
  redirect("/community");
}

export async function fileReport(postId: string, _prevState: FormState, formData: FormData): Promise<FormState> {
  const reason = String(formData.get("reason") ?? "").trim();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Sign in to report a post." };
  }

  const { data: post } = await supabase.from("posts").select("org_id").eq("id", postId).maybeSingle();
  if (!post) {
    return { error: "Post not found." };
  }

  const { error } = await supabase
    .from("reports")
    .insert({ org_id: post.org_id, reporter_user_id: user.id, target_type: "post", target_id: postId, reason: reason || null });
  if (error) {
    return { error: error.message };
  }

  redirect("/community");
}

// A preference, not moderation — blocking someone just stops THEIR
// content from showing in YOUR feed (getCommunityFeed() filters on
// it); it never removes anything for anyone else. blocks' own RLS
// ("users manage their own blocks") already restricts this to the
// caller's own blocker_user_id rows.
export async function blockUser(blockedUserId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || user.id === blockedUserId) redirect("/community");

  await supabase.from("blocks").upsert({ blocker_user_id: user.id, blocked_user_id: blockedUserId });
  redirect("/community");
}

export async function unblockUser(blockedUserId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/account");

  await supabase.from("blocks").delete().eq("blocker_user_id", user.id).eq("blocked_user_id", blockedUserId);
  redirect("/account");
}

// One vote per user per poll — cast_poll_vote() itself upserts (see
// step 1), so voting again just changes the existing vote rather than
// erroring or duplicating.
export async function castPollVoteAction(pollId: string, optionId: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  await supabase.rpc("cast_poll_vote", { p_poll_id: pollId, p_option_id: optionId });
  redirect("/community");
}
