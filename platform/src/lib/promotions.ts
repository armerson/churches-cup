import "server-only";
import { createClient } from "./supabase/server";

export type Promotion = {
  id: string;
  title: string;
  body: string;
  linkUrl: string | null;
  imageUrl: string | null;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  sortOrder: number;
};

function mapRow(r: {
  id: string;
  title: string;
  body: string;
  link_url: string | null;
  image_url: string | null;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  sort_order: number;
}): Promotion {
  return {
    id: r.id,
    title: r.title,
    body: r.body,
    linkUrl: r.link_url,
    imageUrl: r.image_url,
    isActive: r.is_active,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    sortOrder: r.sort_order,
  };
}

// The home hub's public-facing read — RLS already restricts this to
// rows that are active AND currently within their start/end window (see
// the "active promotions are publicly readable" policy), so this is a
// plain select with no extra filtering needed here.
export async function getActivePromotions(): Promise<Promotion[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("promotions")
    .select("id, title, body, link_url, image_url, is_active, starts_at, ends_at, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  return (data ?? []).map(mapRow);
}

// The platform-admin management view — sees every row regardless of
// active/scheduled/expired state, via the same RLS policy's admin-only
// permissive branch (is_platform_admin()). Not cached, same reason as
// every other RLS-respecting read in this app (see AGENTS.md's Cache
// Components conventions) — must sit behind Suspense.
export async function getAllPromotions(): Promise<Promotion[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("promotions")
    .select("id, title, body, link_url, image_url, is_active, starts_at, ends_at, sort_order")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  return (data ?? []).map(mapRow);
}
