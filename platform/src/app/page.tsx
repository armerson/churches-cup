import { DiscoveryUnavailable } from "@/components/discovery-unavailable";
import Link from "next/link";
import { Promotions } from "@/components/promotions";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { listPublicTournaments } from "@/lib/tournaments";
import { RecoveryRedirect } from "./recovery-redirect";
import { PushNotificationsButton } from "./push-notifications-button";
import { TournamentCard } from "@/components/tournament-card";
import { MyRegistrations } from "@/components/registrations";
import { Icon } from "@/components/icons";
import { Skeleton, SectionHeading, EmptyState } from "@/components/ui";
export default function Home() {
  return (
    <main className="page-container">
      <RecoveryRedirect />
      <section className="home-hero">
        <div className="home-hero-photo" />
        <div className="hero-copy">
          <p className="eyebrow">One community. Every competition.</p>
          <h1>
            More than
            <br />a match.
          </h1>
          <p>
            Your home for Ambassadors tournaments. Find your competition, bring
            your team, and follow every moment.
          </p>
          <Link href="/tournaments" className="button light">
            Explore tournaments
          </Link>
          <Link href="/matchday" className="button secondary">
            Matchday hub
          </Link>
        </div>
        <span className="hero-caption">Ambassadors Football</span>
      </section>
      <div className="quick-actions">
        <Link href="/tournaments" className="quick-action">
          <Icon name="trophy" />
          <span>
            <strong>Find a tournament</strong>
            <small>Your next competition</small>
          </span>
        </Link>
        <Link href="/teams" className="quick-action">
          <Icon name="users" />
          <span>
            <strong>Manage your team</strong>
            <small>Ready for matchday</small>
          </span>
        </Link>
        <Link href="/matchday" className="quick-action">
          <Icon name="ball" />
          <span>
            <strong>Fixtures &amp; results</strong>
            <small>Every game, one place</small>
          </span>
        </Link>
      </div>
      <Suspense fallback={<Skeleton cards={1} />}>
        <PersonalHub />
      </Suspense>
      <section>
        <SectionHeading title="Featured tournaments">
          <Link href="/tournaments">View all</Link>
        </SectionHeading>
        <Suspense fallback={<Skeleton />}>
          <FeaturedTournaments />
        </Suspense>
      </section>
      <Suspense fallback={null}>
        <Promotions />
      </Suspense>
      <section className="community-banner card">
        <div className="eyebrow">Football. Faith. Community.</div>
        <h2>A place for every team.</h2>
        <p className="muted text-sm mt-2">
          From the first group game to the final whistle, we bring people
          together through football.
        </p>
      </section>
    </main>
  );
}
async function PersonalHub() {
  const user = await getCurrentUser();
  if (!user)
    return (
      <div className="notice flex flex-wrap justify-between items-center gap-4">
        <div>
          <strong>Make matchday yours.</strong>
          <p className="text-sm">
            Create an account to register teams and manage your squad.
          </p>
        </div>
        <Link href="/sign-up" className="button">
          Get started
        </Link>
      </div>
    );
  return (
    <>
      <PushNotificationsButton />
      <Suspense fallback={<Skeleton cards={1} />}>
        <MyRegistrations empty={false} />
      </Suspense>
    </>
  );
}
async function FeaturedTournaments() {
  const result = await listPublicTournaments().then(
    (data) => ({ data, error: null as unknown }),
    (error: unknown) => ({ data: [], error }),
  );
  if (result.error) return <DiscoveryUnavailable error={result.error} />;
  const ts = result.data;
  const featured = [...ts]
    .sort(
      (a, b) =>
        Number(b.status === "registration_open") -
        Number(a.status === "registration_open"),
    )
    .filter((t) => t.status !== "completed")
    .slice(0, 3);
  return featured.length ? (
    <div className="card-grid">
      {featured.map((t) => (
        <TournamentCard key={t.id} tournament={t} />
      ))}
    </div>
  ) : (
    <EmptyState
      title="The next competition is on its way"
      description="New tournaments will appear here when they are announced."
    />
  );
}
