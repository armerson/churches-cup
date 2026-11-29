"use client";
import { Text } from "@/components/language-provider";
import { useState, useTransition } from "react";
import { updateNotificationPreferencesAction } from "@/app/account/actions";
import type { NotificationPreferences } from "@/lib/push";
export function NotificationPreferencesForm({ initial }: {
    initial: NotificationPreferences;
}) {
    const [prefs, setPrefs] = useState(initial);
    const [pending, startTransition] = useTransition();
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState<string | null>(null);
    function toggle(key: keyof NotificationPreferences) {
        const previous = prefs;
        const next = { ...prefs, [key]: !prefs[key] };
        setPrefs(next);
        setSaved(false);
        setError(null);
        startTransition(async () => {
            try {
                const result = await updateNotificationPreferencesAction(next);
                if (result.error) {
                    setPrefs(previous);
                    setError("Could not save notification preferences. Please try again later.");
                    return;
                }
                setSaved(true);
            }
            catch {
                setPrefs(previous);
                setError("Could not save notification preferences. Please try again later.");
            }
        });
    }
    return (<div className="stack">
      <label className="flex items-center justify-between gap-2 text-sm">
        <span><Text>{"Tournament announcements"}</Text></span>
        <input type="checkbox" checked={prefs.tournamentUpdates} disabled={pending} onChange={() => toggle("tournamentUpdates")}/>
      </label>
      <label className="flex items-center justify-between gap-2 text-sm">
        <span><Text>{"Community announcements"}</Text></span>
        <input type="checkbox" checked={prefs.communityAnnouncements} disabled={pending} onChange={() => toggle("communityAnnouncements")}/>
      </label>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      {saved && <p role="status" className="text-xs text-zinc-500"><Text>{"Saved."}</Text></p>}
    </div>);
}
