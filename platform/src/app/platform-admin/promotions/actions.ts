"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isPlatformAdmin } from "@/lib/orgs";

export type FormState = { error: string | null };

function toTimestampOrNull(raw: FormDataEntryValue | null): string | null {
  const value = String(raw ?? "").trim();
  // <input type="datetime-local"> gives a bare local string with no
  // timezone — same fix as every other datetime-local form in this app.
  return value ? new Date(value).toISOString() : null;
}

export async function createPromotion(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  if (!(await isPlatformAdmin())) {
    return { error: "Not authorised." };
  }

  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  if (!title || !body) {
    return { error: "Title and body are required." };
  }

  const linkUrl = String(formData.get("linkUrl") ?? "").trim() || null;
  const imageUrl = String(formData.get("imageUrl") ?? "").trim() || null;
  const sortOrderRaw = String(formData.get("sortOrder") ?? "").trim();
  const sortOrder = sortOrderRaw ? Number.parseInt(sortOrderRaw, 10) : 0;
  const startsAt = toTimestampOrNull(formData.get("startsAt"));
  const endsAt = toTimestampOrNull(formData.get("endsAt"));

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase.from("promotions").insert({
    title,
    body,
    link_url: linkUrl,
    image_url: imageUrl,
    sort_order: Number.isFinite(sortOrder) ? sortOrder : 0,
    starts_at: startsAt,
    ends_at: endsAt,
    created_by: user?.id ?? null,
  });
  if (error) {
    return { error: error.message };
  }

  redirect("/platform-admin/promotions");
}

export async function togglePromotionActive(promotionId: string, isActive: boolean) {
  if (!(await isPlatformAdmin())) return;

  const supabase = await createClient();
  await supabase.from("promotions").update({ is_active: isActive }).eq("id", promotionId);
  redirect("/platform-admin/promotions");
}

export async function deletePromotion(promotionId: string) {
  if (!(await isPlatformAdmin())) return;

  const supabase = await createClient();
  await supabase.from("promotions").delete().eq("id", promotionId);
  redirect("/platform-admin/promotions");
}
