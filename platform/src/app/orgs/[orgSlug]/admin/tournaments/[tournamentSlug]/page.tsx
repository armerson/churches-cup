import { Text, Localized } from "@/components/language-provider";
import { TournamentSchedule } from "@/components/tournament-schedule";
import { formatMoney } from "@/lib/regions";
import { ScheduleSettingsForm } from "./schedule-settings-form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BrandingForm } from "./branding-form";
import { Skeleton, StatusBadge, formatDate } from "@/components/ui";
import { Icon } from "@/components/icons";
import { isOrgAdmin } from "@/lib/orgs";
import { getTournamentAdminView, getConfirmedEntrants } from "@/lib/tournaments";
import { getFixtures } from "@/lib/fixtures";
import { getNotices } from "@/lib/notices";
import { NoticesSection } from "./notices-section";
import { AddCompetitionForm } from "./add-competition-form";
import { cycleCompetitionSuppression, toggleCompetitionJunior } from "../../actions";
import { DeleteCompetitionButton } from "./delete-competition-button";
import { AddPitchForm } from "./add-pitch-form";
import { PublishButton } from "./publish-button";
import { GenerateFixturesForm } from "./generate-fixtures-form";
import { GenerateKnockoutForm } from "./generate-knockout-form";
import { PreviewSetupForm } from "./preview-setup-form";
import { ScheduleGroupsForm } from "./schedule-groups-form";
import { ScheduleLeagueForm } from "./schedule-league-form";
import { ScheduleKnockoutsForm } from "./schedule-knockouts-form";
import { PlayingSessionsSection } from "./playing-sessions-section";
import { DeleteTournamentForm } from "./delete-tournament-form";
import { SessionSchedulerSection } from "./session-scheduler-section";
import { TOURNAMENT_TYPE_LABEL } from "@/lib/playing-sessions";
type Props = {
    params: Promise<{
        orgSlug: string;
        tournamentSlug: string;
    }>;
};
export default function TournamentAdminPage({ params }: Props) {
    return (<main className="page-container">
      <Suspense fallback={<Skeleton cards={4}/>}>
        <AdminContent params={params}/>
      </Suspense>
    </main>);
}
async function AdminContent({ params }: Props) {
    const { orgSlug, tournamentSlug } = await params;
    const allowed = await isOrgAdmin(orgSlug);
    if (!allowed) {
        notFound();
    }
    const tournament = await getTournamentAdminView(orgSlug, tournamentSlug);
    if (!tournament) {
        notFound();
    }
    const [fixtures, notices, entrants] = await Promise.all([
        getFixtures(tournament.id),
        getNotices(tournament.id),
        tournament.tournamentType === "weekly" ? getConfirmedEntrants(tournament.id) : Promise.resolve([]),
    ]);
    const groupLabels = [
        ...new Set(fixtures.map((f) => f.groupLabel).filter((g): g is string => g != null)),
    ];
    // "What time does this actually finish?" — the last kickoff among
    // already-scheduled fixtures, split by group stage vs. each knockout
    // competition (so scheduling Shield's later slot doesn't get read as
    // "the tournament now finishes later" when Championship/Plate already
    // finished earlier in the day). Appends an actual finish time when
    // that latest fixture has a known duration_minutes (set by whichever
    // scheduling tool last touched it); falls back to kickoff-only for a
    // fixture scheduled before match length started being persisted, or
    // hand-scheduled without entering one.
    const eventTimeZone = tournament.schedule.timeZone;
    function latestKickoff(fs: typeof fixtures): string | null {
        const scheduled = fs.filter((f) => f.scheduledAt != null);
        if (scheduled.length === 0)
            return null;
        const latest = scheduled.reduce((a, b) => (a.scheduledAt! > b.scheduledAt! ? a : b));
        const kickoff = new Date(latest.scheduledAt!).toLocaleString("en-GB", {
            timeZone: eventTimeZone,
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
        });
        if (latest.durationMinutes == null)
            return kickoff;
        const finish = new Date(new Date(latest.scheduledAt!).getTime() + latest.durationMinutes * 60000);
        const finishTime = finish.toLocaleString("en-GB", { timeZone: eventTimeZone, hour: "2-digit", minute: "2-digit" });
        return `${kickoff} (finishes ~${finishTime})`;
    }
    const lastGroupKickoff = latestKickoff(fixtures.filter((f) => !f.isKnockout));
    const lastKickoffByCompetition = tournament.competitions
        .map((c) => ({
        name: c.name,
        lastKickoff: latestKickoff(fixtures.filter((f) => f.isKnockout && f.competitionId === c.id)),
    }))
        .filter((c) => c.lastKickoff != null);
    return (<>
      <header className="admin-intro">
        <div>
          <p className="eyebrow"><Text>{"Tournament workspace"}</Text></p>
          <h1>{tournament.name}</h1>
          <p>
            {formatDate(tournament.startsAt)} ·{" "}
            {tournament.venue?.name || <Text>{"Venue to be confirmed"}</Text>}
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-3">
            <StatusBadge status={tournament.status}/>
            <span className="text-xs muted">
              <Text>{TOURNAMENT_TYPE_LABEL[tournament.tournamentType]}</Text> ·{" "}
              {tournament.isPublic ? <Text>{"Public tournament"}</Text> : <Text>{"Private tournament"}</Text>}
              {tournament.maxTeams
            ? <Text values={[tournament.maxTeams]}>{" \u00B7 {0} team capacity"}</Text> : ""}
              {tournament.ageCategory ? ` · ${tournament.ageCategory}` : ""} ·{" "}
              {tournament.entryFeeCents
            ? <Text values={[formatMoney(tournament.entryFeeCents, tournament.region.currency)]}>{"{0} entry"}</Text> : <Text>{"Free entry"}</Text>}
            </span>
          </div>
        </div>
        <Link href={`/tournaments/${orgSlug}/${tournamentSlug}`} className="button secondary"><Text>{"View public tournament"}</Text></Link>
      </header>
      <TournamentSchedule startsAt={tournament.startsAt} endsAt={tournament.endsAt} schedule={tournament.schedule}/>
      <div className="match-stats">
        <div className="stat">
          <strong>{tournament.competitions.length}</strong>
          <span><Text>{"Competitions"}</Text></span>
        </div>
        <div className="stat">
          <strong>{tournament.pitches.length}</strong>
          <span><Text>{"Pitches"}</Text></span>
        </div>
        <div className="stat">
          <strong>{fixtures.length}</strong>
          <span><Text>{"Fixtures"}</Text></span>
        </div>
      </div>
      <Localized as="nav" className="admin-setup-steps" aria-label="Tournament setup">
        <a href="#date-timings"><Icon name="clock"/><Text>{"Date & timings"}</Text></a>
        <a href="#competitions">
          <Icon name="trophy"/><Text>{"Competitions"}</Text></a>
        <a href="#scheduling">
          <Icon name="calendar"/><Text>{"Fixtures & scheduling"}</Text></a>
        <a href="#branding">
          <Icon name="settings"/><Text>{"Tournament branding"}</Text></a>
      </Localized>
      <div className="admin-workspace">
        {tournament.tournamentType !== "single_day" && (
          <>
            <PlayingSessionsSection
              tournamentId={tournament.id}
              tournamentType={tournament.tournamentType}
              orgSlug={orgSlug}
              tournamentSlug={tournamentSlug}
              pitches={tournament.pitches}
            />
            <SessionSchedulerSection
              tournament={tournament}
              competitions={tournament.competitions}
              fixtures={fixtures}
              orgSlug={orgSlug}
              tournamentSlug={tournamentSlug}
            />
          </>
        )}
        <section id="date-timings" className="admin-section wide">
          <h2><Text>{"Date & timings"}</Text></h2>
          <ScheduleSettingsForm tournamentType={tournament.tournamentType} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} startsAt={tournament.startsAt} endsAt={tournament.endsAt} schedule={tournament.schedule}/>
        </section>
        {tournament.status === "draft" && (<PublishButton orgSlug={orgSlug} tournamentSlug={tournamentSlug}/>)}

        <section id="competitions" className="admin-section">
          <h2><Text>{"Competitions"}</Text></h2>
          <ul className="flex flex-col gap-1 text-sm">
            {tournament.competitions.map((c) => {
            const feeder = tournament.competitions.find((other) => other.id === c.feederCompetitionId);
            return (<li key={c.id} className="flex items-center justify-between gap-2">
                  <span>
                    {c.name} ({c.format.replace(/_/g, " ")})
                    {c.advanceFromPositionStart != null && (<span className="text-zinc-500">
                        {" "}<Text>{"\u00B7 group pos."}</Text>{c.advanceFromPositionStart}
                        {c.advanceFromPositionEnd !== c.advanceFromPositionStart
                        ? `–${c.advanceFromPositionEnd}`
                        : ""}
                      </span>)}
                    {feeder && (<span className="text-zinc-500">
                        {" "}
                        · + {feeder.name}<Text>{" round-1 losers"}</Text></span>)}
                    {c.ageCategory && <span className="text-zinc-500"> · {c.ageCategory}</span>}
                  </span>
                  <span className="flex items-center gap-2">
                    <form action={cycleCompetitionSuppression.bind(null, c.id, orgSlug, tournamentSlug, c.suppressPublicResults)}>
                      <Localized as="button" type="submit" className={`rounded border px-2 py-0.5 text-xs ${c.suppressPublicResults === true
                    ? "border-red-600 text-red-700"
                    : c.suppressPublicResults === false
                        ? "border-green-600 text-green-700"
                        : "border-zinc-300 text-zinc-500"}`} title="Click to cycle: follow tournament default → always hidden → always public">
                        {c.suppressPublicResults === true
                    ? <Text>{"Results hidden"}</Text> : c.suppressPublicResults === false
                    ? <Text>{"Results public"}</Text> : <Text>{"Follows tournament"}</Text>}
                      </Localized>
                    </form>
                    <form action={toggleCompetitionJunior.bind(null, c.id, orgSlug, tournamentSlug, c.isJunior)}>
                      <Localized as="button" type="submit" className={`rounded border px-2 py-0.5 text-xs ${c.isJunior ? "border-blue-600 text-blue-700" : "border-zinc-300 text-zinc-500"}`} title="Click to toggle first-name-only scorer display for this competition">
                        {c.isJunior ? <Text>{"First names only"}</Text> : <Text>{"Full names"}</Text>}
                      </Localized>
                    </form>
                    <DeleteCompetitionButton tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} competitionId={c.id} competitionName={c.name}/>
                  </span>
                </li>);
        })}
            {tournament.competitions.length === 0 && (<li className="text-zinc-500"><Text>{"No competitions yet."}</Text></li>)}
          </ul>
          <details className="setup-disclosure">
            <summary><Text>{"Add a competition"}</Text></summary>
            <AddCompetitionForm weekly={tournament.tournamentType === "weekly"} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} competitions={tournament.competitions}/>
          </details>
        </section>

        <section className="admin-section">
          <h2><Text>{"Pitches"}</Text></h2>
          <ul className="flex flex-col gap-1 text-sm">
            {tournament.pitches.map((p) => (<li key={p.id}>
                {p.name}
                {p.colour ? ` (${p.colour})` : ""}
              </li>))}
            {tournament.pitches.length === 0 && (<li className="text-zinc-500"><Text>{"No pitches yet."}</Text></li>)}
          </ul>
          <AddPitchForm tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug}/>
        </section>

        <NoticesSection timeZone={tournament.schedule.timeZone} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} notices={notices}/>

        <section id="branding" className="admin-section">
          <h2><Text>{"Tournament branding"}</Text></h2>
          <BrandingForm tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} branding={tournament.branding}/>
        </section>

        <section id="scheduling" className="admin-section wide">
          <h2><Text>{"Fixtures & scheduling"}</Text></h2>
          <p className="text-sm muted"><Text>{"Generate fixtures first, then apply the saved stage starts, match lengths and gaps. Scheduling updates fixture kick-off and finish times; the overall event window is set above."}</Text></p>
          {(lastGroupKickoff || lastKickoffByCompetition.length > 0) && (<p className="text-xs text-zinc-500"><Text>{"Last scheduled kickoff \u2014"}</Text>{lastGroupKickoff && <Text values={[lastGroupKickoff]}>{" groups: {0}"}</Text>}
              {lastKickoffByCompetition
                .map((c) => ` · ${c.name}: ${c.lastKickoff}`)
                .join("")}
            </p>)}
          <div className="admin-fixture-forms">
            <GenerateFixturesForm weekly={tournament.tournamentType === "weekly"} leagueSetup={tournament.leagueSetup} entrants={entrants} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} competitions={tournament.competitions}/>
            <GenerateKnockoutForm tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} competitions={tournament.competitions}/>
            {tournament.tournamentType === "single_day" && <ScheduleGroupsForm schedule={tournament.schedule} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} groupLabels={groupLabels} pitches={tournament.pitches}/>}
            {tournament.tournamentType === "single_day" && <ScheduleLeagueForm schedule={tournament.schedule} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} hasLeagueFixtures={groupLabels.length > 0} pitches={tournament.pitches}/>}
            {tournament.tournamentType === "single_day" && <ScheduleKnockoutsForm schedule={tournament.schedule} tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} competitions={tournament.competitions} pitches={tournament.pitches}/>}
          </div>
          <Link href={`/tournaments/${orgSlug}/${tournamentSlug}/fixtures`} className="button self-start"><Text>{"View fixtures & standings"}</Text></Link>
        </section>
      </div>
      <details className="admin-section">
        <summary className="text-sm font-semibold cursor-pointer"><Text>{"Preview tools & test data"}</Text></summary>
        <PreviewSetupForm tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug}/>
      </details>
      {tournament.status === "draft" && (<details className="admin-section">
          <summary className="text-sm font-semibold cursor-pointer text-red-700"><Text>{"Delete this draft tournament"}</Text></summary>
          <DeleteTournamentForm tournamentId={tournament.id} orgSlug={orgSlug} tournamentSlug={tournamentSlug} tournamentName={tournament.name}/>
        </details>)}
    </>);
}
