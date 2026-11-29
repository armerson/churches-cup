"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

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
// "remove a reported post".
export async function moderatePostAction(postId: string, status: "published" | "removed") {
  const supabase = await createClient();
  await supabase.rpc("moderate_post", { p_post_id: postId, p_status: status });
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
