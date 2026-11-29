"use client";

import { useState, useTransition } from "react";
import { updateNotificationPreferencesAction } from "@/app/account/actions";
import type { NotificationPreferences } from "@/lib/push";

export function NotificationPreferencesForm({ initial }: { initial: NotificationPreferences }) {
  const [prefs, setPrefs] = useState(initial);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  function toggle(key: keyof NotificationPreferences) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    setSaved(false);
    startTransition(async () => {
      await updateNotificationPreferencesAction(next);
      setSaved(true);
    });
  }

  return (
    <div className="stack">
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>Tournament announcements</span>
        <input
          type="checkbox"
          checked={prefs.tournamentUpdates}
          disabled={pending}
          onChange={() => toggle("tournamentUpdates")}
        />
      </label>
      <label className="flex items-center justify-between gap-2 text-sm">
        <span>Community announcements</span>
        <input
          type="checkbox"
          checked={prefs.communityAnnouncements}
          disabled={pending}
          onChange={() => toggle("communityAnnouncements")}
        />
      </label>
      {saved && <p className="text-xs text-zinc-500">Saved.</p>}
    </div>
  );
}
