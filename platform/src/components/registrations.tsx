import { Text } from "@/components/language-provider";
import Link from "next/link";
import { getMyRegistrations } from "@/lib/rosters";
import { StatusBadge, TeamCrest, EmptyState, formatDate, SectionHeading, } from "./ui";
export async function MyRegistrations({ empty = true }: {
    empty?: boolean;
}) {
    const registrations = await getMyRegistrations();
    if (!registrations.length)
        return empty ? (<EmptyState icon="ball" title={<Text>{"Your next matchday starts here"}</Text>} description={<Text>{"Register a team for a tournament to see your fixtures and manage your squad in one place."}</Text>}>
        <Link href="/tournaments" className="button"><Text>{"Explore tournaments"}</Text></Link>
      </EmptyState>) : null;
    return (<section>
      <SectionHeading title={<Text>{"Your tournaments"}</Text>}>
        <Link href="/matchday"><Text>{"Matchday hub"}</Text></Link>
      </SectionHeading>
      <div className="card-grid">
        {registrations.map((r) => (<article key={r.registrationId} className="card registered-card">
            <div className="registered-card-top">
              <span className="text-xs muted">{formatDate(r.startsAt)}</span>
              <StatusBadge status={r.status}/>
            </div>
            <Link className="registered-name" href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}>
              {r.tournamentName}
            </Link>
            <div className="registered-team">
              <TeamCrest name={r.teamName}/>
              <span className="text-sm">{r.teamName}</span>
            </div>
            <div className="registered-card-actions">
              <Link href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}><Text>{"Fixtures & results"}</Text></Link>
              {["pending", "confirmed"].includes(r.status) && (<Link href={`/registrations/${r.registrationId}/roster`}><Text>{"Manage squad"}</Text></Link>)}
            </div>
          </article>))}
      </div>
    </section>);
}
