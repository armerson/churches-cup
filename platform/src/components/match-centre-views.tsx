"use client";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
const subscribe = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const snapshot = () => window.location.hash;
const serverSnapshot = () => "";
export function MatchCentreViews({
  matches,
  standings,
  knockout,
  scorers,
}: {
  matches: ReactNode;
  standings: ReactNode;
  knockout: ReactNode;
  scorers: ReactNode;
}) {
  const hash = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const active =
    hash === "#groups" || hash === "#standings"
      ? "standings"
      : hash === "#knockout"
        ? "knockout"
        : hash === "#scorers"
          ? "scorers"
          : "matches";
  const panels = {
    matches,
    standings,
    knockout,
    scorers,
  };
  return (
    <>
      <nav className="view-tabs" aria-label="Match centre views">
        {[
          ["matches", "Matches"],
          ["standings", "Standings"],
          ["knockout", "Knockout"],
          ["scorers", "Scorers"],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "page" : undefined}
            className={`view-tab ${active === id ? "active" : ""}`}
          >
            {label}
          </a>
        ))}
      </nav>
      {Object.entries(panels).map(([id, content]) => (
        <section
          key={id}
          id={id}
          aria-label={id}
          hidden={active !== id}
          className="view-panel"
        >
          {content}
        </section>
      ))}
    </>
  );
}
export function LiveRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [auto, setAuto] = useState(true);
  useEffect(() => {
    if (!auto) return;
    const timer = setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine &&
        !document.querySelector(".match-controls:focus-within")
      ) {
        startTransition(() => router.refresh());
      }
    }, 30000);
    return () => clearInterval(timer);
  }, [auto, router]);
  return (
    <div className="matchday-filter">
      <label className="matchday-hint flex items-center gap-2">
        <input
          type="checkbox"
          checked={auto}
          onChange={(e) => setAuto(e.target.checked)}
        />
        Update scores every 30 seconds
      </label>
      <button
        className="refresh-button"
        type="button"
        onClick={() => startTransition(() => router.refresh())}
        disabled={pending}
      >
        {pending ? "Updating…" : "Refresh scores"}
      </button>
    </div>
  );
}
