"use client";
import { Text } from "@/components/language-provider";
import { useEffect, useState } from "react";
import { subscribeToPushAction, unsubscribeFromPushAction, } from "./push-actions";
// Base64url (the format applicationServerKey needs) -> Uint8Array.
// pushManager.subscribe() requires the VAPID public key as raw bytes,
// not the base64url string it's distributed as.
function urlBase64ToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
    const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
    const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++)
        bytes[i] = raw.charCodeAt(i);
    return bytes;
}
type Status = "checking" | "unsupported" | "subscribed" | "unsubscribed" | "denied";
export function PushNotificationsButton() {
    const [status, setStatus] = useState<Status>("checking");
    const [pending, setPending] = useState(false);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
                if (!cancelled)
                    setStatus("unsupported");
                return;
            }
            if (Notification.permission === "denied") {
                if (!cancelled)
                    setStatus("denied");
                return;
            }
            const registration = await navigator.serviceWorker.ready;
            const existing = await registration.pushManager.getSubscription();
            if (!cancelled)
                setStatus(existing ? "subscribed" : "unsubscribed");
        })();
        return () => {
            cancelled = true;
        };
    }, []);
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    async function enable() {
        if (!vapidPublicKey)
            return;
        setPending(true);
        try {
            const permission = await Notification.requestPermission();
            if (permission !== "granted") {
                setStatus(permission === "denied" ? "denied" : "unsubscribed");
                return;
            }
            const registration = await navigator.serviceWorker.ready;
            const subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
            });
            await subscribeToPushAction(subscription.toJSON() as {
                endpoint: string;
                keys: {
                    p256dh: string;
                    auth: string;
                };
            });
            setStatus("subscribed");
        }
        finally {
            setPending(false);
        }
    }
    async function disable() {
        setPending(true);
        try {
            const registration = await navigator.serviceWorker.ready;
            const subscription = await registration.pushManager.getSubscription();
            if (subscription) {
                await unsubscribeFromPushAction(subscription.endpoint);
                await subscription.unsubscribe();
            }
            setStatus("unsubscribed");
        }
        finally {
            setPending(false);
        }
    }
    if (status === "checking" || status === "unsupported" || !vapidPublicKey)
        return null;
    if (status === "denied") {
        return (<p className="text-xs text-zinc-500"><Text>{"Notifications are blocked for this site \u2014 enable them in your browser settings to get fixture and announcement alerts."}</Text></p>);
    }
    if (status === "subscribed") {
        return (<button type="button" onClick={disable} disabled={pending} className="text-sm text-zinc-500 underline">
        {pending ? "…" : <Text>{"Turn off notifications"}</Text>}
      </button>);
    }
    return (<button type="button" onClick={enable} disabled={pending} className="rounded border border-zinc-300 px-3 py-1.5 text-sm">
      {pending ? "…" : <Text>{"Get notified of announcements & results"}</Text>}
    </button>);
}
