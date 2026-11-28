"use client";

import { useEffect } from "react";

// Registers the installability/offline-shell worker (public/sw.js). A
// plain effect, not a data fetch — nothing here reads the session, so it
// doesn't need to sit behind Suspense like the rest of this app's
// request-time reads do.
export function RegisterServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  return null;
}
