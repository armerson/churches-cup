import { TournamentSchedule } from "@/components/tournament-schedule";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  getTournamentBySlug,
  listPitches,
  type Pitch,
} from "@/lib/tournaments";
import {
  getFixtures,
  calculateStandings,
  type FixtureWithTeams,
  type StandingsRow,
} from "@/lib/fixtures";
import { getMyTeams } from "@/lib/teams";
import { getRostersByRegistrationIds, type RosterPlayer } from "@/lib/rosters";
import { getGroupProgress, getTopScorers } from "@/lib/progression";
import { getNotices } from "@/lib/notices";
import { isOrgAdmin } from "@/lib/orgs";
import { FixtureControls } from "./fixture-controls";
import { MatchBrowser } from "@/components/match-browser";
import { MatchCard } from "@/components/match-card";
import { MatchCentreViews, LiveRefresh } from "@/components/match-centre-views";
import {
  TournamentHero,
  Skeleton,
  EmptyState,
  TeamCrest,
  formatDate,
  SectionHeading,
} from "@/components/ui";
import { Icon } from "@/components/icons";
type Props = { params: Promise<{ orgSlug: string; tournamentSlug: string }> };
type FixtureListProps = {
  fixtures: FixtureWithTeams[];
  myTeamIds: Set<string>;
  isAdmin: boolean;
  pitches: Pitch[];
  rosters: Record<string, RosterPlayer[]>;
  timeZone: string;
  orgSlug: string;
  tournamentSlug: string;
};
export default function FixturesPage({ params }: Props) {
  return (
    <main className="page-container match-centre-page">
      <Suspense fallback={<Skeleton cards={4} />}>
        <FixturesContent params={params} />
      </Suspense>
    </main>
  );
}
function FixtureList({
  fixtures,
  myTeamIds,
  isAdmin,
  pitches,
  rosters,
  timeZone,
  orgSlug,
  tournamentSlug,
}: FixtureListProps) {
  return (
    <ul className="match-list">
      {fixtures.map((f) => {
        const canAct = !!(
          (f.team1TeamId && myTeamIds.has(f.team1TeamId)) ||
          (f.team2TeamId && myTeamIds.has(f.team2TeamId))
        );
        return (
          <li key={f.id}>
            <MatchCard
              fixture={f}
              timeZone={timeZone}
              mine={canAct}
              controls={
                canAct || isAdmin ? (
                  <details className="match-controls">
                    <summary>
                      {isAdmin
                        ? "Manage match"
                        : !f.score
                          ? "Submit result"
                          : f.score.status === "pending"
                            ? "Confirm or dispute result"
                            : "Match actions"}
                    </summary>
                    <FixtureControls
                      fixture={f}
                      timeZone={timeZone}
                      canAct={canAct}
                      isAdmin={isAdmin}
                      pitches={pitches}
                      team1Roster={
                        f.team1RegistrationId
                          ? (rosters[f.team1RegistrationId] ?? [])
                          : []
                      }
                      team2Roster={
                        f.team2RegistrationId
                          ? (rosters[f.team2RegistrationId] ?? [])
                          : []
                      }
                      orgSlug={orgSlug}
                      tournamentSlug={tournamentSlug}
                    />
                  </details>
                ) : null
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
// Keep display-only zero rows separate from the unchanged ranking/seeding engine.
function displayStandings(
  matches: FixtureWithTeams[],
  group: string,
): StandingsRow[] {
  const rows = calculateStandings(matches, group);
  const included = new Set(rows.map((r) => r.registrationId));
  for (const f of matches) {
    for (const [name, id] of [
      [f.team1Name, f.team1RegistrationId],
      [f.team2Name, f.team2RegistrationId],
    ]) {
      if (id && !included.has(id)) {
        included.add(id);
        rows.push({
          teamName: name!,
          registrationId: id,
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          goalsFor: 0,
          goalsAgainst: 0,
          goalDifference: 0,
          points: 0,
        });
      }
    }
  }
  return rows;
}
async function FixturesContent({ params }: Props) {
  const { orgSlug, tournamentSlug } = await params;
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) notFound();
  const [fixtures, myTeams, isAdmin, pitches, notices] = await Promise.all([
    getFixtures(tournament.id),
    getMyTeams(),
    isOrgAdmin(orgSlug),
    listPitches(tournament.id),
    getNotices(tournament.id),
  ]);
  const topScorers = getTopScorers(fixtures);
  const registrationIds = [
    ...new Set(
      fixtures
        .flatMap((f) => [f.team1RegistrationId, f.team2RegistrationId])
        .filter((id): id is string => id != null),
    ),
  ];
  const rosters = await getRostersByRegistrationIds(registrationIds);
  const myTeamIds = new Set(myTeams.map((t) => t.id));
  const listProps = {
    timeZone: tournament.schedule.timeZone,
    myTeamIds,
    isAdmin,
    pitches,
    rosters,
    orgSlug,
    tournamentSlug,
  };
  const groupProgress = getGroupProgress(fixtures);
  const groupFixtures = fixtures.filter((f) => !f.isKnockout && f.groupLabel);
  const groupLabels = [...new Set(groupFixtures.map((f) => f.groupLabel!))];
  const knockoutFixtures = fixtures
    .filter((f) => f.isKnockout)
    .sort((a, b) => (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0));
  const competitions = new Map<
    string,
    { name: string; rounds: Map<string, FixtureWithTeams[]> }
  >();
  for (const f of knockoutFixtures) {
    const key = f.competitionId ?? "knockout";
    if (!competitions.has(key))
      competitions.set(key, { name: f.competitionName, rounds: new Map() });
    const c = competitions.get(key)!;
    const round = f.round ?? "Fixtures";
    if (!c.rounds.has(round)) c.rounds.set(round, []);
    c.rounds.get(round)!.push(f);
  }
  const confirmed = fixtures.filter(
    (f) => f.score?.status === "confirmed",
  ).length;
  const scheduled = [...fixtures].sort((a, b) => {
    if (a.scheduledAt && b.scheduledAt)
      return a.scheduledAt.localeCompare(b.scheduledAt);
    if (a.scheduledAt) return -1;
    if (b.scheduledAt) return 1;
    return (
      (a.groupLabel ?? "zz").localeCompare(b.groupLabel ?? "zz") ||
      (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0)
    );
  });
  const base = `/tournaments/${orgSlug}/${tournamentSlug}`;
  return (
    <>
      <TournamentHero
        compact
        name={tournament.name}
        orgName={tournament.orgName}
        status={tournament.status}
        branding={tournament.branding}
      >
        <div className="inline-meta">
          <Link href={base} className="match-overview-link">
            Tournament overview
          </Link>
          <span>
            <Icon name="calendar" />
            {formatDate(tournament.startsAt)}
          </span>
          <span>
            <Icon name="pin" />
            {tournament.venue?.name || "Venue to be announced"}
          </span>
        </div>
      </TournamentHero>
      <TournamentSchedule startsAt={tournament.startsAt} endsAt={tournament.endsAt} schedule={tournament.schedule} />
      {notices.length > 0 && (
        <details className="notice announcement-notices">
          <summary className="flex gap-2 items-center">
            <Icon name="bell" width={17} height={17} />
            Tournament announcements ({notices.length})
          </summary>
          <ul className="notice-list">
            {notices.map((n) => (
              <li key={n.id}>
                {n.message}
                <time dateTime={n.createdAt}>
                  {new Date(n.createdAt).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                    timeZone: tournament.schedule.timeZone,
                  })}
                </time>
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="match-stats compact-stats">
        <div className="stat">
          <strong>{fixtures.length}</strong>
          <span>Total fixtures</span>
        </div>
        <div className="stat">
          <strong>{confirmed}</strong>
          <span>Confirmed</span>
        </div>
        <div className="stat">
          <strong>{groupLabels.length}</strong>
          <span>Groups</span>
        </div>
      </div>
      <LiveRefresh />
      {isAdmin && (
        <Link
          href={`/orgs/${orgSlug}/admin/tournaments/${tournamentSlug}`}
          className="text-sm font-semibold text-blue-800"
        >
          Open organiser workspace
        </Link>
      )}
      {!fixtures.length ? (
        <EmptyState
          icon="ball"
          title={
            tournament.suppressPublicResults
              ? "Results are private"
              : "Getting ready for kick-off"
          }
          description={
            tournament.suppressPublicResults
              ? "The organiser has chosen not to publish fixtures and results for this tournament."
              : "The organiser is preparing the fixtures. Once published, every match, result and table will appear here."
          }
        />
      ) : (
        <MatchCentreViews
          matches={
            <>
              <SectionHeading title="Fixtures & results" />
              <MatchBrowser
                entries={scheduled.map((f) => ({
                  id: f.id,
                  search: `${f.team1Name} ${f.team2Name} ${f.groupLabel ? `Group ${f.groupLabel}` : ""} ${f.round ?? ""}`,
                  competition: f.competitionName,
                  pitch: f.pitchName ?? "",
                  mine: !!(
                    (f.team1TeamId && myTeamIds.has(f.team1TeamId)) ||
                    (f.team2TeamId && myTeamIds.has(f.team2TeamId))
                  ),
                  content: <FixtureList fixtures={[f]} {...listProps} />,
                }))}
              />
            </>
          }
          standings={
            groupLabels.length ? (
              <>
                <SectionHeading title="Group standings" />
                <div className="group-grid">
                  {groupLabels.map((group) => {
                    const matches = groupFixtures.filter(
                      (f) => f.groupLabel === group,
                    );
                    const standings = displayStandings(matches, group);
                    return (
                      <section className="group-card" key={group}>
                        <h3>Group {group}</h3>
                        <div className="table-scroll">
                          <table className="standings">
                            <caption className="sr-only">
                              Group {group} standings
                            </caption>
                            <thead>
                              <tr>
                                {[
                                  "#",
                                  "Team",
                                  "P",
                                  "W",
                                  "D",
                                  "L",
                                  "GF",
                                  "GA",
                                  "GD",
                                  "Pts",
                                ].map((label) => (
                                  <th scope="col" key={label}>
                                    {label}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {standings.map((r, i) => (
                                <tr key={r.registrationId ?? r.teamName}>
                                  <td>{i + 1}</td>
                                  <td className="table-team">
                                    <span>
                                      <TeamCrest name={r.teamName} small />
                                      {r.teamName}
                                    </span>
                                  </td>
                                  {[
                                    r.played,
                                    r.won,
                                    r.drawn,
                                    r.lost,
                                    r.goalsFor,
                                    r.goalsAgainst,
                                  ].map((v, j) => (
                                    <td key={j}>{v}</td>
                                  ))}
                                  <td>
                                    {r.goalDifference > 0
                                      ? `+${r.goalDifference}`
                                      : r.goalDifference}
                                  </td>
                                  <td>{r.points}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        <p className="standings-note">
                          Confirmed results only · P played · GD goal difference
                        </p>
                      </section>
                    );
                  })}
                </div>
              </>
            ) : (
              <EmptyState
                icon="grid"
                title="No group standings"
                description="Group tables appear when group-stage fixtures are available. Knockout results are in the bracket view."
              />
            )
          }
          knockout={
            knockoutFixtures.length ? (
              <>
                {!groupProgress.complete && groupProgress.totalNeeded > 0 && (
                  <div className="notice warning">
                    <strong>Group stage in progress</strong>
                    <p>
                      {groupProgress.totalDone} of {groupProgress.totalNeeded}{" "}
                      games confirmed. Undecided knockout places fill
                      automatically when their groups finish.
                    </p>
                    {groupProgress.incompleteGroups.length > 0 && (
                      <p className="text-xs mt-2">
                        {groupProgress.incompleteGroups
                          .map(
                            (g) =>
                              `Group ${g.groupLabel}: ${g.done}/${g.needed}`,
                          )
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                )}
                <p className="matchday-hint">
                  Scroll across to follow each round through to the final.
                </p>
                {[...competitions].map(([id, c]) => (
                  <section key={id}>
                    <SectionHeading title={c.name} />
                    <div
                      className="bracket-scroller"
                      role="region"
                      aria-label={`${c.name} knockout bracket`}
                      tabIndex={0}
                    >
                      <div className="bracket-board">
                        {[...c.rounds].map(([round, matches]) => (
                          <section className="bracket-round" key={round}>
                            <h4>{round}</h4>
                            <FixtureList fixtures={matches} {...listProps} />
                          </section>
                        ))}
                      </div>
                    </div>
                  </section>
                ))}
              </>
            ) : (
              <EmptyState
                title="The road to the final"
                description="Knockout brackets will appear here when the organiser generates the draw."
              />
            )
          }
          scorers={
            topScorers.length ? (
              <section className="card">
                <SectionHeading title="Top scorers" />
                <ol>
                  {topScorers.map((scorer, i) => (
                    <li key={scorer.name} className="scorer-row">
                      <span>{i + 1}</span>
                      <span>{scorer.name}</span>
                      <strong>
                        {scorer.goals}{" "}
                        <small className="muted font-normal">goals</small>
                      </strong>
                    </li>
                  ))}
                </ol>
              </section>
            ) : (
              <EmptyState
                icon="ball"
                title="The scoring charts are ready"
                description="Goalscorers appear here when they are recorded with match results."
              />
            )
          }
        />
      )}
    </>
  );
}
