import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Suspense } from "react";
import { getMyTeams } from "@/lib/teams";
import { getMyRegistrations } from "@/lib/rosters";
import { getCurrentUser } from "@/lib/auth";
import { PageHeading, Skeleton, EmptyState, TeamCrest, SectionHeading, StatusBadge, } from "@/components/ui";
import { Icon } from "@/components/icons";
export default function TeamsPage() {
    return (<main className="page-container narrow">
      <PageHeading eyebrow={<Text>{"Ready for the next game"}</Text>} title={<Text>{"My teams"}</Text>} description={<Text>{"Your teams and squads, together in one place."}</Text>} action={<Link href="/teams/new" className="button">
            <Icon name="plus"/><Text>{"New team"}</Text></Link>}/>
      <Suspense fallback={<Skeleton cards={2}/>}>
        <Teams />
      </Suspense>
    </main>);
}
async function Teams() {
    const user = await getCurrentUser();
    if (!user)
        return (<EmptyState icon="users" title={<Text>{"Bring your team together"}</Text>} description={<Text>{"Sign in to create a team, register for tournaments, and manage your players."}</Text>}>
        <Link href="/sign-in" className="button"><Text>{"Sign in"}</Text></Link>
      </EmptyState>);
    const [teams, regs] = await Promise.all([getMyTeams(), getMyRegistrations()]);
    if (!teams.length)
        return (<EmptyState icon="users" title={<Text>{"Every team starts somewhere"}</Text>} description={<Text>{"Create your team once, then enter tournaments and build your squad."}</Text>}>
        <Link href="/teams/new" className="button"><Text>{"Create your first team"}</Text></Link>
      </EmptyState>);
    return (<div className="stack">
      {teams.map((t) => (<section key={t.id} className="stack">
          <div className="team-row">
            <TeamCrest name={t.name}/>
            <div>
              <Link href={`/teams/${t.id}`}>
                <h3>{t.name}</h3>
              </Link>
              <p><Text>{"Team manager"}</Text></p>
            </div>
            <Link href="/tournaments" className="button secondary"><Text>{"Find a tournament"}</Text></Link>
          </div>
          {regs.filter((r) => r.teamId === t.id).length > 0 && (<div className="card">
              <SectionHeading title={<Text>{"Tournament entries"}</Text>}/>
              {regs
                    .filter((r) => r.teamId === t.id)
                    .map((r) => (<div key={r.registrationId} className="admin-tournament-row">
                    <div>
                      <Link href={`/tournaments/${r.orgSlug}/${r.tournamentSlug}/fixtures`}>
                        <strong>{r.tournamentName}</strong>
                      </Link>
                      <div>
                        <StatusBadge status={r.status}/>
                      </div>
                    </div>
                    {["pending", "confirmed"].includes(r.status) && (<Link href={`/registrations/${r.registrationId}/roster`} className="button secondary"><Text>{"Manage squad"}</Text></Link>)}
                  </div>))}
            </div>)}
        </section>))}
    </div>);
}
