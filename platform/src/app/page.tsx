import { Text } from "@/components/language-provider";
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
    return (<main className="page-container">
      <RecoveryRedirect />
      <section className="home-hero">
        <div className="home-hero-photo"/>
        <div className="hero-copy">
          <p className="eyebrow"><Text>{"One community. Every competition."}</Text></p>
          <h1><Text>{"More than"}</Text><br /><Text>{"a match."}</Text></h1>
          <p><Text>{"Your home for Ambassadors tournaments. Find your competition, bring your team, and follow every moment."}</Text></p>
          <Link href="/tournaments" className="button light"><Text>{"Explore tournaments"}</Text></Link>
          <Link href="/matchday" className="button secondary"><Text>{"Matchday hub"}</Text></Link>
        </div>
        <span className="hero-caption">Ambassadors Football</span>
      </section>
      <div className="quick-actions">
        <Link href="/tournaments" className="quick-action">
          <Icon name="trophy"/>
          <span>
            <strong><Text>{"Find a tournament"}</Text></strong>
            <small><Text>{"Your next competition"}</Text></small>
          </span>
        </Link>
        <Link href="/teams" className="quick-action">
          <Icon name="users"/>
          <span>
            <strong><Text>{"Manage your team"}</Text></strong>
            <small><Text>{"Ready for matchday"}</Text></small>
          </span>
        </Link>
        <Link href="/matchday" className="quick-action">
          <Icon name="ball"/>
          <span>
            <strong><Text>{"Fixtures & results"}</Text></strong>
            <small><Text>{"Every game, one place"}</Text></small>
          </span>
        </Link>
      </div>
      <Suspense fallback={<Skeleton cards={1}/>}>
        <PersonalHub />
      </Suspense>
      <section>
        <SectionHeading title={<Text>{"Featured tournaments"}</Text>}>
          <Link href="/tournaments"><Text>{"View all"}</Text></Link>
        </SectionHeading>
        <Suspense fallback={<Skeleton />}>
          <FeaturedTournaments />
        </Suspense>
      </section>
      <Suspense fallback={null}>
        <Promotions />
      </Suspense>
      <section className="community-banner card">
        <div className="eyebrow"><Text>{"Football. Faith. Community."}</Text></div>
        <h2><Text>{"A place for every team."}</Text></h2>
        <p className="muted text-sm mt-2"><Text>{"From the first group game to the final whistle, we bring people together through football."}</Text></p>
      </section>
    </main>);
}
async function PersonalHub() {
    const user = await getCurrentUser();
    if (!user)
        return (<div className="notice flex flex-wrap justify-between items-center gap-4">
        <div>
          <strong><Text>{"Make matchday yours."}</Text></strong>
          <p className="text-sm"><Text>{"Create an account to register teams and manage your squad."}</Text></p>
        </div>
        <Link href="/sign-up" className="button"><Text>{"Get started"}</Text></Link>
      </div>);
    return (<>
      <PushNotificationsButton />
      <Suspense fallback={<Skeleton cards={1}/>}>
        <MyRegistrations empty={false}/>
      </Suspense>
    </>);
}
async function FeaturedTournaments() {
    const result = await listPublicTournaments().then((data) => ({ data, error: null as unknown }), (error: unknown) => ({ data: [], error }));
    if (result.error)
        return <DiscoveryUnavailable error={result.error}/>;
    const ts = result.data;
    const featured = [...ts]
        .sort((a, b) => Number(b.status === "registration_open") -
        Number(a.status === "registration_open"))
        .filter((t) => t.status !== "completed")
        .slice(0, 3);
    return featured.length ? (<div className="card-grid">
      {featured.map((t) => (<TournamentCard key={t.id} tournament={t}/>))}
    </div>) : (<EmptyState title={<Text>{"The next competition is on its way"}</Text>} description={<Text>{"New tournaments will appear here when they are announced."}</Text>}/>);
}
