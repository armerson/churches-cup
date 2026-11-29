import Link from "next/link";
import { Suspense } from "react";
import { getMyTeams } from "@/lib/teams";
import { getMyRegistrations } from "@/lib/rosters";
import { getCurrentUser } from "@/lib/auth";
import {
  PageHeading,
  Skeleton,
  EmptyState,
  TeamCrest,
  SectionHeading,
  StatusBadge,
} from "@/components/ui";
import { Icon } from "@/components/icons";
export default function TeamsPage() {
  return (
    <main className="page-container narrow">
      <PageHeading
        eyebrow="Ready for the next game"
        title="My teams"
        description="Your teams and squads, together in one place."
        action={
          <Link href="/teams/new" className="button">
            <Icon name="plus" />
            New team
          </Link>
        }
      />
      <Suspense fallback={<Skeleton cards={2} />}>
        <Teams />
      </Suspense>
    </main>
  );
}
async function Teams() {
  const user = await getCurrentUser();
  if (!user)
    return (
      <EmptyState
        icon="users"
        title="Bring your team together"
        description="Sign in to create a team, register for tournaments, and manage your players."
      >
        <Link href="/sign-in" className="button">
          Sign in
        </Link>
      </EmptyState>
    );
  const [teams, regs] = await Promise.all([getMyTeams(), getMyRegistrations()]);
  if (!teams.length)
    return (
      <EmptyState
        icon="users"
        title="Every team starts somewhere"
        description="Create your team once, then enter tournaments and build your squad."
      >
        <Link href="/teams/new" className="button">
          Create your first team
        </Link>
      </EmptyState>
    );
  return (
    <div className="stack">
      {teams.map((t) => (
        <section key={t.id} className="stack">
          <div className="team-row">
            <TeamCrest name={t.name} />
            <div>
              <Link href={`/teams/${t.id}`}>
                <h3>{t.name}</h3>
              </Link>
              <p>Team manager</p>
            </div>
            <Link href="/tournaments" className="button secondary">
              Find a tournament
            </Link>
          </div>
          {regs.filter((r) => r.teamId === t.id).length > 0 && (
            <div className="card">
              <SectionHeading title="Tournament entries" />
              {regs
                .filter((r) => r.teamId === t.id)
                .map((r) => (
                  <div key={r.registrationId} className="admin-tournament-row">
                    <div>
                      <Link
                        href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}
                      >
                        <strong>{r.tournamentName}</strong>
                      </Link>
                      <div>
                        <StatusBadge status={r.status} />
                      </div>
                    </div>
                    {["pending", "confirmed"].includes(r.status) && (
                      <Link
                        href={`/registrations/${r.registrationId}/roster`}
                        className="button secondary"
                      >
                        Manage squad
                      </Link>
                    )}
                  </div>
                ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
