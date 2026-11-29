import { Text } from "@/components/language-provider";
import { DiscoveryUnavailable } from "@/components/discovery-unavailable";
import Link from "next/link";
import { Suspense } from "react";
import { MyRegistrations } from "@/components/registrations";
import { getCurrentUser } from "@/lib/auth";
import { listPublicTournaments } from "@/lib/tournaments";
import { TournamentCard } from "@/components/tournament-card";
import { PageHeading, Skeleton, SectionHeading, EmptyState, } from "@/components/ui";
export default function MatchdayPage() {
    return (<main className="page-container">
      <PageHeading eyebrow={<Text>{"Every game. Every moment."}</Text>} title={<Text>{"Matchday hub"}</Text>} description={<Text>{"Fixtures, results, standings and your team sheet, all within easy reach."}</Text>}/>
      <Suspense fallback={<Skeleton cards={2}/>}>
        <YourMatchday />
      </Suspense>
      <section>
        <SectionHeading title={<Text>{"Follow a tournament"}</Text>}>
          <Link href="/tournaments"><Text>{"All tournaments"}</Text></Link>
        </SectionHeading>
        <Suspense fallback={<Skeleton />}>
          <FollowTournaments />
        </Suspense>
      </section>
    </main>);
}
async function YourMatchday() {
    const user = await getCurrentUser();
    return user ? (<MyRegistrations />) : (<EmptyState icon="users" title={<Text>{"Your team. Your matchday."}</Text>} description={<Text>{"Sign in to jump straight to your registered tournaments and squad."}</Text>}>
      <Link href="/sign-in" className="button"><Text>{"Sign in"}</Text></Link>
    </EmptyState>);
}
async function FollowTournaments() {
    const result = await listPublicTournaments().then((data) => ({ data, error: null as unknown }), (error: unknown) => ({ data: [], error }));
    if (result.error)
        return <DiscoveryUnavailable error={result.error}/>;
    const ts = result.data.filter((t) => t.status !== "completed");
    return ts.length ? (<div className="card-grid">
      {ts.map((t) => (<TournamentCard key={t.id} tournament={t}/>))}
    </div>) : (<EmptyState icon="ball" title={<Text>{"Waiting for kick-off"}</Text>} description={<Text>{"Published tournaments will appear here, ready to follow."}</Text>}/>);
}
