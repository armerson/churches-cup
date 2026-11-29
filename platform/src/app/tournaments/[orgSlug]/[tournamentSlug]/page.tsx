import { Text } from "@/components/language-provider";
import { TournamentSchedule } from "@/components/tournament-schedule";
import { formatMoney } from "@/lib/regions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getTournamentBySlug, getRegistrationCount, getMyRegisteredTeamIds, hasTournamentFixtures, } from "@/lib/tournaments";
import { getCurrentUser } from "@/lib/auth";
import { getMyTeams } from "@/lib/teams";
import { getMyRegistrationsForTournament } from "@/lib/rosters";
import { TournamentHero, TournamentTabs, Skeleton, StatusBadge, formatDate, TeamCrest, } from "@/components/ui";
import { Icon } from "@/components/icons";
import { RegisterForm } from "./register-form";
type Props = {
    params: Promise<{
        orgSlug: string;
        tournamentSlug: string;
    }>;
};
export default function TournamentPage({ params }: Props) {
    return (<main className="page-container">
      <Suspense fallback={<Skeleton cards={3}/>}>
        <TournamentContent params={params}/>
      </Suspense>
    </main>);
}
async function TournamentContent({ params }: Props) {
    const { orgSlug, tournamentSlug } = await params;
    const t = await getTournamentBySlug(orgSlug, tournamentSlug);
    if (!t)
        notFound();
    const provisional = t.leagueSetup?.kind === "undecided" || t.leagueSetup?.status === "provisional";
    const showStructureNotice = provisional && !(await hasTournamentFixtures(t.id));
    const base = `/tournaments/${orgSlug}/${tournamentSlug}`;
    return (<>
      <TournamentHero name={t.name} orgName={t.orgName} status={t.status} branding={t.branding}>
        <div className="inline-meta">
          <span>
            <Icon name="calendar"/>
            {formatDate(t.startsAt)}
          </span>
          <span>
            <Icon name="pin"/>
            {t.venue?.name || <Text>{"Venue to be announced"}</Text>}
          </span>
          {t.ageCategory && (<span>
              <Icon name="users"/>
              {t.ageCategory}
            </span>)}
        </div>
      </TournamentHero>
      <TournamentSchedule startsAt={t.startsAt} endsAt={t.endsAt} schedule={t.schedule}/>
      {showStructureNotice && <p className="notice"><Text>{"Competition structure to be confirmed. The organiser will finalise the format after registration."}</Text></p>}
      <TournamentTabs base={base} active="overview"/>
      <div className="two-column">
        <div className="stack">
          <section className="card stack">
            <div>
              <p className="eyebrow"><Text>{"The tournament"}</Text></p>
              <h2><Text>{"Everything you need for kick-off"}</Text></h2>
            </div>
            <div className="tournament-info">
              <div className="info-item">
                <Icon name="calendar"/>
                <div>
                  <small><Text>{"When"}</Text></small>
                  <strong>
                    {t.tournamentType === "weekly" && <Text>{"Weekly from "}</Text>}
                    {formatDate(t.startsAt)}
                    {t.endsAt && t.endsAt !== t.startsAt
            ? <> – {formatDate(t.endsAt)}</>
            : ""}
                  </strong>
                  {t.tournamentType === "weekly" && !t.endsAt && (<p className="text-xs muted mt-1"><Text>{"End date confirmed once the fixtures are published."}</Text></p>)}
                </div>
              </div>
              <div className="info-item">
                <Icon name="pin"/>
                <div>
                  <small><Text>{"Where"}</Text></small>
                  <strong>{t.venue?.name || <Text>{"To be announced"}</Text>}</strong>
                  {t.venue?.address && (<p className="text-xs muted mt-1">{t.venue.address}</p>)}
                </div>
              </div>
              <div className="info-item">
                <Icon name="trophy"/>
                <div>
                  <small><Text>{"Format"}</Text></small>
                  <strong className="capitalize">
                    {t.format.replaceAll("_", " ")}
                  </strong>
                </div>
              </div>
              <div className="info-item">
                <Icon name="users"/>
                <div>
                  <small><Text>{"Teams"}</Text></small>
                  <strong>
                    {t.maxTeams ? <Text values={[t.maxTeams]}>{"Up to {0} teams"}</Text> : <Text>{"Open entry"}</Text>}
                    {t.ageCategory ? ` · ${t.ageCategory}` : ""}
                  </strong>
                </div>
              </div>
            </div>
          </section>
          <section className="card stack">
            <div className="flex items-center gap-3">
              <span className="empty-icon !mb-0">
                <Icon name="ball"/>
              </span>
              <div>
                <h2><Text>{"Follow every moment"}</Text></h2>
                <p className="text-sm muted mt-1"><Text>{"Fixtures, scores, tables and the road to the final."}</Text></p>
              </div>
            </div>
            <Link href={`${base}/fixtures`} className="button"><Text>{"Open match centre"}</Text></Link>
          </section>
        </div>
        <section id="register" className="card registration-panel">
          <p className="eyebrow"><Text>{"Be part of it"}</Text></p>
          <h2>
            {t.status === "registration_open"
            ? <Text>{"Register your team"}</Text> : <Text>{"Your tournament"}</Text>}
          </h2>
          <div className="flex items-baseline gap-2 my-4">
            <strong className="text-3xl font-bold tracking-tight">
              {t.entryFeeCents
            ? formatMoney(t.entryFeeCents, t.region.currency)
            : <Text>{"Free"}</Text>}
            </strong>
            <span className="muted text-sm">
              {t.tournamentType === "weekly" && t.entryFeeCents
            ? <Text>{"one-off deposit to secure your place"}</Text>
            : t.entryFeeCents ? <Text>{"per team"}</Text> : <Text>{"team entry"}</Text>}
            </span>
          </div>
          {t.tournamentType === "weekly" && (<div className="flex flex-col gap-1 text-sm mb-3">
              {t.entryFeeCents > 0 && (<p className="text-xs muted"><Text>{"Each team pays this non-refundable deposit once when registering to secure its tournament place."}</Text></p>)}
              {t.matchFeeCents != null && t.matchFeeCents > 0 && (<p><strong>{formatMoney(t.matchFeeCents, t.region.currency)}</strong> <Text>{"per team, per game — paid on the night"}</Text></p>)}
            </div>)}
          {t.registrationClosesAt && (<p className="text-xs muted"><Text>{"Registration closes "}</Text>{formatDate(t.registrationClosesAt, "Date to be announced", t.schedule.timeZone)}
            </p>)}
          <Suspense fallback={<Skeleton cards={1}/>}>
            <RegistrationPanel tournamentId={t.id} status={t.status} maxTeams={t.maxTeams}/>
          </Suspense>
        </section>
      </div>
    </>);
}
async function RegistrationPanel({ tournamentId, status, maxTeams, }: {
    tournamentId: string;
    status: string;
    maxTeams: number | null;
}) {
    const [count, myTeams, registeredTeamIds, myRegistrations, user] = await Promise.all([
        getRegistrationCount(tournamentId),
        getMyTeams(),
        getMyRegisteredTeamIds(tournamentId),
        getMyRegistrationsForTournament(tournamentId),
        getCurrentUser(),
    ]);
    const available = myTeams.filter((t) => !registeredTeamIds.has(t.id));
    return (<div className="stack">
      <p className="muted">
        {count} {count === 1 ? <Text>{"team"}</Text> : <Text>{"teams"}</Text>}<Text>{"registered"}</Text>{maxTeams ? <Text values={[Math.max(0, maxTeams - count)]}>{" \u00B7 {0} spaces remaining"}</Text> : ""}
      </p>
      {myRegistrations.map((r) => (<div key={r.id} className="stack">
          <div className="flex gap-3 items-center">
            <TeamCrest name={r.teamName} small/>
            <span className="text-sm font-semibold">{r.teamName}</span>
          </div>
          <StatusBadge status={r.status}/>
          <Link href={`/registrations/${r.id}/roster`} className="button secondary"><Text>{"Manage squad"}</Text></Link>
        </div>))}
      {status !== "registration_open" ? (<p className="notice"><Text>{"Registration is not currently open. Check the match centre for the latest fixtures and results."}</Text></p>) : !user ? (<>
          <Link href="/sign-up" className="button"><Text>{"Create an account to register"}</Text></Link>
          <Link href="/sign-in" className="text-sm text-center font-semibold text-blue-800"><Text>{"Already have an account? Sign in"}</Text></Link>
        </>) : !myTeams.length ? (<>
          <p className="muted"><Text>{"Create your team first, then come back to complete your entry."}</Text></p>
          <Link href="/teams/new" className="button"><Text>{"Create a team"}</Text></Link>
        </>) : !available.length ? (<p className="notice"><Text>{"All your teams are already registered."}</Text></p>) : (<RegisterForm tournamentId={tournamentId} teams={available}/>)}
    </div>);
}
