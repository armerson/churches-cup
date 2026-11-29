"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// Authorization lives entirely in resolve_report()/moderate_post()
// themselves (both re-check has_org_role() — see
// 20261129210000_community_foundation.sql); these are thin
// form-to-RPC wrappers that just redirect back to this queue
// afterwards, same pattern as every other RPC-backed action in this
// app.
export async function resolveReportAction(
  reportId: string,
  orgSlug: string,
  status: "actioned" | "dismissed",
) {
  const supabase = await createClient();
  await supabase.rpc("resolve_report", { p_report_id: reportId, p_status: status });
  redirect(`/orgs/${orgSlug}/admin/community`);
}

export async function moderatePendingPostAction(
  postId: string,
  orgSlug: string,
  status: "published" | "removed",
) {
  const supabase = await createClient();
  await supabase.rpc("moderate_post", { p_post_id: postId, p_status: status });
  redirect(`/orgs/${orgSlug}/admin/community`);
}
