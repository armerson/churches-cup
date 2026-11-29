"use server";

import { setNotificationPreferences, type NotificationPreferences } from "@/lib/push";

export async function updateNotificationPreferencesAction(
  prefs: NotificationPreferences,
): Promise<{ error: string | null }> {
  return setNotificationPreferences(prefs);
}
