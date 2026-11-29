import { Text } from "@/components/language-provider";
import { DiscoveryUnavailable } from "@/components/discovery-unavailable";
import { Suspense } from "react";
import { listPublicTournaments } from "@/lib/tournaments";
import { PageHeading, Skeleton } from "@/components/ui";
import { TournamentBrowser } from "@/components/tournament-browser";
export default function TournamentsPage() {
    return (<main className="page-container">
      <PageHeading eyebrow={<Text>{"Find your next game"}</Text>} title={<Text>{"Tournaments"}</Text>} description={<Text>{"Great football. Shared moments. Discover your next Ambassadors tournament."}</Text>}/>
      <Suspense fallback={<Skeleton />}>
        <Tournaments />
      </Suspense>
    </main>);
}
async function Tournaments() {
    const result = await listPublicTournaments().then((data) => ({ data, error: null as unknown }), (error: unknown) => ({ data: [], error }));
    if (result.error)
        return <DiscoveryUnavailable error={result.error}/>;
    return <TournamentBrowser tournaments={result.data}/>;
}
