import { DiscoveryUnavailable } from "@/components/discovery-unavailable";
import Link from "next/link";
import { Suspense } from "react";
import { MyRegistrations } from "@/components/registrations";
import { getCurrentUser } from "@/lib/auth";
import { listPublicTournaments } from "@/lib/tournaments";
import { TournamentCard } from "@/components/tournament-card";
import {
  PageHeading,
  Skeleton,
  SectionHeading,
  EmptyState,
} from "@/components/ui";
export default function MatchdayPage() {
  return (
    <main className="page-container">
      <PageHeading
        eyebrow="Every game. Every moment."
        title="Matchday hub"
        description="Fixtures, results, standings and your team sheet, all within easy reach."
      />
      <Suspense fallback={<Skeleton cards={2} />}>
        <YourMatchday />
      </Suspense>
      <section>
        <SectionHeading title="Follow a tournament">
          <Link href="/tournaments">All tournaments</Link>
        </SectionHeading>
        <Suspense fallback={<Skeleton />}>
          <FollowTournaments />
        </Suspense>
      </section>
    </main>
  );
}
async function YourMatchday() {
  const user = await getCurrentUser();
  return user ? (
    <MyRegistrations />
  ) : (
    <EmptyState
      icon="users"
      title="Your team. Your matchday."
      description="Sign in to jump straight to your registered tournaments and squad."
    >
      <Link href="/sign-in" className="button">
        Sign in
      </Link>
    </EmptyState>
  );
}
async function FollowTournaments() {
  const result = await listPublicTournaments().then(
    (data) => ({ data, error: null as unknown }),
    (error: unknown) => ({ data: [], error }),
  );
  if (result.error) return <DiscoveryUnavailable error={result.error} />;
  const ts = result.data.filter((t) => t.status !== "completed");
  return ts.length ? (
    <div className="card-grid">
      {ts.map((t) => (
        <TournamentCard key={t.id} tournament={t} />
      ))}
    </div>
  ) : (
    <EmptyState
      icon="ball"
      title="Waiting for kick-off"
      description="Published tournaments will appear here, ready to follow."
    />
  );
}
