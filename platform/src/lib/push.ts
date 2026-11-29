import "server-only";
import * as webpush from "web-push";
import { createClient } from "./supabase/server";
import { createAdminClient } from "./supabase/admin";

export type NotificationPreferences = {
  tournamentUpdates: boolean;
  communityAnnouncements: boolean;
};

// A missing row means "everything on" (the table's own column
// defaults, and filter_push_opt_outs()'s own treatment of an absent
// row) — this reads it the same way for the settings form itself, so
// a user who's never visited this page sees both toggles already on.
export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { tournamentUpdates: true, communityAnnouncements: true };

  const { data } = await supabase
    .from("notification_preferences")
    .select("tournament_updates, community_announcements")
    .eq("user_id", user.id)
    .maybeSingle();
  return {
    tournamentUpdates: data?.tournament_updates ?? true,
    communityAnnouncements: data?.community_announcements ?? true,
  };
}

export async function setNotificationPreferences(
  prefs: NotificationPreferences,
): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const { error } = await supabase.from("notification_preferences").upsert({
    user_id: user.id,
    tournament_updates: prefs.tournamentUpdates,
    community_announcements: prefs.communityAnnouncements,
    updated_at: new Date().toISOString(),
  });
  return { error: error?.message ?? null };
}

const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY;
const vapidSubject = process.env.VAPID_SUBJECT;

// Configured once at module load, not per-call — web-push's own global
// setVapidDetails(). All three env vars are optional (a dev/preview
// deploy may not have Web Push set up yet); sendPushToUsers() below
// no-ops rather than throwing when they're missing, so the rest of the
// app (announcements etc.) keeps working without push configured.
const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey && vapidSubject);
if (vapidConfigured) {
  webpush.setVapidDetails(vapidSubject!, vapidPublicKey!, vapidPrivateKey!);
}

export type PushSubscriptionJSON = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

// Called from a client component right after
// pushManager.subscribe(...).toJSON() succeeds — stores/refreshes this
// device's subscription under the current user. Upserted on endpoint
// (globally unique per browser subscription, not per user) rather than
// inserted, since re-subscribing the same device/browser is the normal
// case (permission re-granted, service worker updated), not an error.
export async function subscribeToPush(subscription: PushSubscriptionJSON): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Not signed in." };

  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth_key: subscription.keys.auth,
    },
    { onConflict: "endpoint" },
  );
  return { error: error?.message ?? null };
}

export async function unsubscribeFromPush(endpoint: string): Promise<{ error: string | null }> {
  const supabase = await createClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  return { error: error?.message ?? null };
}

// Every user with a stake in a tournament, for "notify everyone affected
// by this tournament" triggers (currently: a new announcement — see
// postNotice in orgs/[orgSlug]/admin/actions.ts). Uses the service-role
// client because the answer spans every team's owner/managers, which no
// single caller's RLS view includes — this is the trusted consequence of
// an action an admin of THIS tournament has already been authorized to
// take, not a standalone attacker-reachable query.
export async function getTournamentAudienceUserIds(tournamentId: string): Promise<string[]> {
  const admin = createAdminClient();
  const { data: registrations } = await admin
    .from("registrations")
    .select("team_id")
    .eq("tournament_id", tournamentId);
  const teamIds = [...new Set((registrations ?? []).map((r) => r.team_id as string))];
  if (teamIds.length === 0) return [];

  const [owners, managers] = await Promise.all([
    admin.from("teams").select("created_by").in("id", teamIds),
    admin.from("team_managers").select("user_id").in("team_id", teamIds),
  ]);

  return [
    ...new Set([
      ...(owners.data ?? []).map((t) => t.created_by as string).filter(Boolean),
      ...(managers.data ?? []).map((m) => m.user_id as string),
    ]),
  ];
}

// Every user with a stake in an ORG as a whole (every one of that org's
// tournaments' registered teams' owner/managers), for a community
// announcement/tournament-update post — those aren't scoped to one
// tournament the way getTournamentAudienceUserIds above is, so this
// widens the same "registered team's owner + managers" shape across
// every tournament the org runs instead of just one.
export async function getOrgAudienceUserIds(orgId: string): Promise<string[]> {
  const admin = createAdminClient();
  const { data: tournaments } = await admin.from("tournaments").select("id").eq("org_id", orgId);
  const tournamentIds = (tournaments ?? []).map((t) => t.id as string);
  if (tournamentIds.length === 0) return [];

  const { data: registrations } = await admin
    .from("registrations")
    .select("team_id")
    .in("tournament_id", tournamentIds);
  const teamIds = [...new Set((registrations ?? []).map((r) => r.team_id as string))];
  if (teamIds.length === 0) return [];

  const [owners, managers] = await Promise.all([
    admin.from("teams").select("created_by").in("id", teamIds),
    admin.from("team_managers").select("user_id").in("team_id", teamIds),
  ]);

  return [
    ...new Set([
      ...(owners.data ?? []).map((t) => t.created_by as string).filter(Boolean),
      ...(managers.data ?? []).map((m) => m.user_id as string),
    ]),
  ];
}

export type PushPayload = { title: string; body: string; url?: string };

export type NotificationCategory = "tournament_updates" | "community_announcements";

// Best-effort fan-out to every subscription belonging to the given
// users — used as the trusted consequence of an already-authorized
// action (e.g. an admin posting an announcement, same pattern as
// advanceBracket()'s use of the service-role client in lib/bracket.ts),
// never a standalone attacker-reachable entry point. Deliberately never
// throws: a push provider being briefly unreachable, or one stale
// subscription among many, shouldn't fail the action that triggered it
// (posting the announcement itself has already succeeded by the time
// this runs). A subscription the push service reports as gone
// (404/410 — permission revoked, browser data cleared) is deleted so it
// stops being retried forever.
//
// `category` narrows the audience through
// filter_push_opt_outs() (20261129270000_notification_preferences.sql)
// first — a user with no preference row is still included (opted-in
// by default), only an explicit opt-out for THIS category removes them.
export async function sendPushToUsers(
  userIds: string[],
  payload: PushPayload,
  category: NotificationCategory,
): Promise<void> {
  if (!vapidConfigured || userIds.length === 0) return;

  const admin = createAdminClient();
  const { data: eligibleIds } = await admin.rpc("filter_push_opt_outs", {
    p_user_ids: [...new Set(userIds)],
    p_category: category,
  });
  if (!eligibleIds || eligibleIds.length === 0) return;

  const { data: subscriptions } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth_key")
    .in("user_id", eligibleIds);

  if (!subscriptions || subscriptions.length === 0) return;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth_key },
          },
          JSON.stringify(payload),
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number }).statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
        // Any other failure (provider hiccup, network blip) is swallowed
        // here — best-effort delivery, not worth surfacing to the admin
        // who just posted an announcement.
      }
    }),
  );
}
