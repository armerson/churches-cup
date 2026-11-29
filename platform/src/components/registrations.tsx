import Link from "next/link";
import { getMyRegistrations } from "@/lib/rosters";
import {
  StatusBadge,
  TeamCrest,
  EmptyState,
  formatDate,
  SectionHeading,
} from "./ui";
export async function MyRegistrations({ empty = true }: { empty?: boolean }) {
  const registrations = await getMyRegistrations();
  if (!registrations.length)
    return empty ? (
      <EmptyState
        icon="ball"
        title="Your next matchday starts here"
        description="Register a team for a tournament to see your fixtures and manage your squad in one place."
      >
        <Link href="/tournaments" className="button">
          Explore tournaments
        </Link>
      </EmptyState>
    ) : null;
  return (
    <section>
      <SectionHeading title="Your tournaments">
        <Link href="/matchday">Matchday hub</Link>
      </SectionHeading>
      <div className="card-grid">
        {registrations.map((r) => (
          <article key={r.registrationId} className="card registered-card">
            <div className="registered-card-top">
              <span className="text-xs muted">{formatDate(r.startsAt)}</span>
              <StatusBadge status={r.status} />
            </div>
            <Link
              className="registered-name"
              href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}
            >
              {r.tournamentName}
            </Link>
            <div className="registered-team">
              <TeamCrest name={r.teamName} />
              <span className="text-sm">{r.teamName}</span>
            </div>
            <div className="registered-card-actions">
              <Link
                href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}
              >
                Fixtures &amp; results
              </Link>
              {["pending", "confirmed"].includes(r.status) && (
                <Link href={`/registrations/${r.registrationId}/roster`}>
                  Manage squad
                </Link>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
