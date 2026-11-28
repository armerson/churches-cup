import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser, getCurrentMemberships } from "@/lib/auth";
import { getMyTeams } from "@/lib/teams";
import { getMyRegistrations } from "@/lib/rosters";
import { listPublicTournaments } from "@/lib/tournaments";
import { signOut } from "./(auth)/actions";
import { RecoveryRedirect } from "./recovery-redirect";
import { PushNotificationsButton } from "./push-notifications-button";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-md flex-col gap-6 p-4 sm:p-8">
      <RecoveryRedirect />
      <header className="flex flex-col items-center gap-1 text-center">
        <h1 className="text-2xl font-semibold">Ambassadors Tournaments</h1>
        <p className="max-w-md text-sm text-zinc-500">
          Registration, fixtures and results — for every Ambassadors tournament, year-round.
        </p>
      </header>

      {/* Session read — streams in behind this boundary, never blocks the shell. */}
      <Suspense fallback={<p className="text-sm text-zinc-400">Checking session…</p>}>
        <SessionPanel />
      </Suspense>

      <PromoSection />
    </main>
  );
}

async function SessionPanel() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex justify-center gap-3">
          <Link href="/sign-in" className="rounded border border-zinc-300 px-4 py-2 text-sm">
            Sign in
          </Link>
          <Link href="/sign-up" className="rounded bg-zinc-900 px-4 py-2 text-sm text-white">
            Sign up
          </Link>
        </div>
        <UpcomingTournaments />
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6">
      <p className="text-sm text-zinc-500">Signed in as {user.email}</p>

      <PushNotificationsButton />

      <Suspense fallback={<HubSkeleton title="My tournaments" />}>
        <MyTournaments />
      </Suspense>

      <Suspense fallback={<HubSkeleton title="My teams" />}>
        <MyTeams />
      </Suspense>

      <Suspense fallback={<HubSkeleton title="Upcoming tournaments" />}>
        <UpcomingTournaments />
      </Suspense>

      <Suspense fallback={<p className="text-sm text-zinc-400">Loading your organisations…</p>}>
        <MembershipsList />
      </Suspense>

      <form action={signOut}>
        <button type="submit" className="text-sm text-zinc-500 underline">
          Sign out
        </button>
      </form>
    </div>
  );
}

function HubSkeleton({ title }: { title: string }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">{title}</h2>
      <p className="text-sm text-zinc-400">Loading…</p>
    </section>
  );
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pending",
  reserved: "Payment pending",
  confirmed: "Confirmed",
  waitlisted: "Waitlisted",
  cancelled: "Cancelled",
  withdrawn: "Withdrawn",
};

// The mobile-first "home base" for a signed-in team manager — every
// tournament their team(s) have registered for, each a direct link to
// that tournament's live fixtures/results, so this is the one screen a
// manager needs on matchday rather than hunting through org/tournament
// URLs. Reuses getMyRegistrations() (lib/rosters.ts) rather than
// building a new query — same data the roster/registration pages
// already rely on.
async function MyTournaments() {
  const registrations = await getMyRegistrations();
  if (registrations.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">My tournaments</h2>
      <ul className="flex flex-col gap-2">
        {registrations.map((r) => (
          <li key={r.registrationId} className="rounded border border-zinc-200 px-3 py-2 text-sm">
            <Link href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`} className="block">
              <span className="font-medium">{r.tournamentName}</span>
              <span className="block text-xs text-zinc-500">
                {r.teamName} · {STATUS_LABEL[r.status] ?? r.status}
              </span>
            </Link>
            {(r.status === "pending" || r.status === "confirmed") && (
              <Link
                href={`/registrations/${r.registrationId}/roster`}
                className="mt-1 inline-block text-xs underline"
              >
                Manage squad
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

async function MyTeams() {
  const teams = await getMyTeams();
  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">My teams</h2>
      {teams.length === 0 ? (
        <p className="text-sm text-zinc-500">No teams yet.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {teams.map((t) => (
            <li key={t.id}>{t.name}</li>
          ))}
        </ul>
      )}
      <Link href="/teams" className="text-sm underline">
        Manage teams
      </Link>
    </section>
  );
}

// Tournament discovery — reuses the existing /tournaments listing data
// (listPublicTournaments) rather than a new query, just surfaced here
// too so discovery + registration is reachable straight from the home
// hub instead of only from a separate "Tournaments" link. Shown to
// signed-out visitors too, so discovery doesn't require an account.
async function UpcomingTournaments() {
  const tournaments = await listPublicTournaments();
  const upcoming = tournaments.filter((t) => t.status !== "completed").slice(0, 5);

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">Upcoming tournaments</h2>
      {upcoming.length === 0 ? (
        <p className="text-sm text-zinc-500">No public tournaments yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {upcoming.map((t) => (
            <li key={t.id}>
              <Link
                href={`/tournaments/${t.orgSlug}/${t.slug}`}
                className="block rounded border border-zinc-200 px-3 py-2 text-sm hover:bg-zinc-50"
              >
                <span className="font-medium">{t.name}</span>
                <span className="block text-xs text-zinc-500">
                  {t.orgName} · {t.status.replace("_", " ")}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/tournaments" className="text-sm underline">
        See all tournaments
      </Link>
    </section>
  );
}

const ADMIN_ROLES = new Set(["org_admin", "tournament_admin"]);

async function MembershipsList() {
  const memberships = await getCurrentMemberships();
  const adminMemberships = memberships.filter((m) => ADMIN_ROLES.has(m.role));
  if (adminMemberships.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-medium">Admin</h2>
      <ul className="flex flex-col gap-1 text-sm">
        {adminMemberships.map((m) => (
          <li key={`${m.orgId}-${m.role}`}>
            <Link href={`/orgs/${m.orgSlug}/admin`} className="underline">
              {m.orgName} admin dashboard
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

// Static placeholder for "promote other Ambassadors events, apps and
// services" — deliberately NOT wired to a database table yet. A real
// admin-configurable version (so this can change without a code
// deploy) is scoped as a follow-up slice; this hard-coded block exists
// so the hub's layout and position for it are settled now, and so the
// section reads as genuinely coming next rather than invented out of
// nothing. See AGENTS.md.
function PromoSection() {
  return (
    <section className="flex flex-col gap-2 rounded border border-zinc-200 bg-zinc-50 px-3 py-3">
      <h2 className="text-sm font-medium text-zinc-600">More from Ambassadors</h2>
      <p className="text-sm text-zinc-500">
        News, other Ambassadors programmes and ways to get involved will appear here.
      </p>
    </section>
  );
}
