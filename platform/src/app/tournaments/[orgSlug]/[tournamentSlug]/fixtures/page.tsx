import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTournamentBySlug, listPitches, type Pitch } from "@/lib/tournaments";
import { getFixtures, calculateStandings, type FixtureWithTeams } from "@/lib/fixtures";
import { getMyTeams } from "@/lib/teams";
import { getRostersByRegistrationIds, type RosterPlayer } from "@/lib/rosters";
import { getGroupProgress, getTopScorers } from "@/lib/progression";
import { getNotices } from "@/lib/notices";
import { isOrgAdmin } from "@/lib/orgs";
import { FixtureControls } from "./fixture-controls";

type Props = { params: Promise<{ orgSlug: string; tournamentSlug: string }> };
type FixtureListProps = {
  fixtures: FixtureWithTeams[];
  myTeamIds: Set<string>;
  isAdmin: boolean;
  pitches: Pitch[];
  rosters: Record<string, RosterPlayer[]>;
  orgSlug: string;
  tournamentSlug: string;
};

function formatKickoff(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function FixturesPage({ params }: Props) {
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 p-6 sm:p-8">
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading fixtures…</p>}>
        <FixturesContent params={params} />
      </Suspense>
    </main>
  );
}

function scorerSummary(names: string[]): string | null {
  if (names.length === 0) return null;
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n, (counts.get(n) ?? 0) + 1);
  return [...counts.entries()].map(([name, n]) => (n > 1 ? `${name} (${n})` : name)).join(", ");
}

// 1 = team1 won, 2 = team2 won, null = no decided winner yet (not played,
// or a group-stage draw, which is a valid result with no "winner").
function winningSide(fixture: FixtureWithTeams): 1 | 2 | null {
  const score = fixture.score;
  if (!score || score.status !== "confirmed" || score.score1 == null || score.score2 == null) return null;
  if (score.score1 !== score.score2) return score.score1 > score.score2 ? 1 : 2;
  if (score.penScore1 != null && score.penScore2 != null && score.penScore1 !== score.penScore2) {
    return score.penScore1 > score.penScore2 ? 1 : 2;
  }
  return null;
}

function teamNameClass(side: 1 | 2, winner: 1 | 2 | null): string {
  if (winner == null) return "";
  return side === winner ? "font-semibold text-green-700" : "text-zinc-400 line-through";
}

function FixtureList({ fixtures, myTeamIds, isAdmin, pitches, rosters, orgSlug, tournamentSlug }: FixtureListProps) {
  return (
    <ul className="flex flex-col gap-2">
      {fixtures.map((fixture) => {
        const canAct =
          (fixture.team1TeamId != null && myTeamIds.has(fixture.team1TeamId)) ||
          (fixture.team2TeamId != null && myTeamIds.has(fixture.team2TeamId));
        const kickoff = formatKickoff(fixture.scheduledAt);
        const scorers1 = fixture.score ? scorerSummary(fixture.score.scorers1) : null;
        const scorers2 = fixture.score ? scorerSummary(fixture.score.scorers2) : null;
        const winner = winningSide(fixture);
        const scoreText =
          fixture.score?.score1 != null && fixture.score?.score2 != null
            ? `${fixture.score.score1}-${fixture.score.score2}` +
              (fixture.score.penScore1 != null && fixture.score.penScore2 != null
                ? ` (pens ${fixture.score.penScore1}-${fixture.score.penScore2})`
                : "") +
              ` (${fixture.score.status})`
            : "Not played";
        return (
          <li key={fixture.id} className="flex flex-col gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className={teamNameClass(1, winner)}>{fixture.team1Name}</span> vs{" "}
                <span className={teamNameClass(2, winner)}>{fixture.team2Name}</span>
              </span>
              <span className="text-xs text-zinc-500">{scoreText}</span>
            </div>
            {(fixture.pitchName || kickoff) && (
              <p className="flex items-center gap-1 text-xs text-zinc-500">
                {fixture.pitchName && (
                  <span
                    className="rounded-full border px-2 py-0.5 font-medium"
                    style={{ backgroundColor: fixture.pitchColour ?? undefined }}
                  >
                    {fixture.pitchName}
                  </span>
                )}
                {kickoff}
              </p>
            )}
            {(scorers1 || scorers2) && (
              <p className="text-xs text-zinc-500">
                {scorers1 && `${fixture.team1Name}: ${scorers1}`}
                {scorers1 && scorers2 ? " · " : ""}
                {scorers2 && `${fixture.team2Name}: ${scorers2}`}
              </p>
            )}
            {fixture.score?.status === "disputed" && fixture.score.disputeNote && (
              <p className="text-xs text-red-600">Dispute note: {fixture.score.disputeNote}</p>
            )}
            <FixtureControls
              fixture={fixture}
              canAct={canAct}
              isAdmin={isAdmin}
              pitches={pitches}
              team1Roster={fixture.team1RegistrationId ? (rosters[fixture.team1RegistrationId] ?? []) : []}
              team2Roster={fixture.team2RegistrationId ? (rosters[fixture.team2RegistrationId] ?? []) : []}
              orgSlug={orgSlug}
              tournamentSlug={tournamentSlug}
            />
          </li>
        );
      })}
    </ul>
  );
}

async function FixturesContent({ params }: Props) {
  const { orgSlug, tournamentSlug } = await params;
  const tournament = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!tournament) notFound();

  const [fixtures, myTeams, isAdmin, pitches, notices] = await Promise.all([
    getFixtures(tournament.id), getMyTeams(), isOrgAdmin(orgSlug), listPitches(tournament.id),
    getNotices(tournament.id),
  ]);
  const topScorers = getTopScorers(fixtures);
  const registrationIds = [
    ...new Set(
      fixtures.flatMap((f) => [f.team1RegistrationId, f.team2RegistrationId]).filter((id): id is string => id != null),
    ),
  ];
  const rosters = await getRostersByRegistrationIds(registrationIds);
  const myTeamIds = new Set(myTeams.map(team => team.id));
  const listProps = { myTeamIds, isAdmin, pitches, rosters, orgSlug, tournamentSlug };
  const groupProgress = getGroupProgress(fixtures);
  const groupFixtures = fixtures.filter(fixture => !fixture.isKnockout && fixture.groupLabel);
  const groupLabels = [...new Set(groupFixtures.map(fixture => fixture.groupLabel!))];
  const otherFixtures = fixtures.filter(fixture => !fixture.isKnockout && !fixture.groupLabel);
  const knockoutFixtures = fixtures.filter(fixture => fixture.isKnockout)
    .sort((a, b) => (a.bracketMatchId ?? 0) - (b.bracketMatchId ?? 0));
  const competitions = new Map<string, { name: string; rounds: Map<string, FixtureWithTeams[]> }>();
  for (const fixture of knockoutFixtures) {
    const key = fixture.competitionId ?? "knockout";
    if (!competitions.has(key)) competitions.set(key, { name: fixture.competitionName, rounds: new Map() });
    const competition = competitions.get(key)!;
    const round = fixture.round ?? "Fixtures";
    if (!competition.rounds.has(round)) competition.rounds.set(round, []);
    competition.rounds.get(round)!.push(fixture);
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">{tournament.name} — Fixtures</h1>

      {notices.length > 0 && (
        <section className="flex flex-col gap-2 rounded border border-blue-200 bg-blue-50 px-3 py-2">
          <h2 className="text-sm font-semibold text-blue-900">Announcements</h2>
          <ul className="flex flex-col gap-1 text-sm text-blue-900">
            {notices.map((n) => (
              <li key={n.id}>
                {n.message}
                <span className="ml-2 text-xs text-blue-600">
                  {new Date(n.createdAt).toLocaleString(undefined, {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {topScorers.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold">Top scorers</h2>
          <ol className="flex flex-col gap-1 text-sm">
            {topScorers.map((scorer, index) => (
              <li key={scorer.name} className="flex items-center justify-between rounded border border-zinc-200 px-2 py-1">
                <span>{index + 1}. {scorer.name}</span>
                <span className="font-medium">{scorer.goals}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {fixtures.length === 0 && <p className="text-sm text-zinc-500">No fixtures generated yet.</p>}
      {groupLabels.length > 0 && knockoutFixtures.length > 0 && (
        <nav aria-label="Fixture sections" className="flex gap-4 text-sm">
          <a href="#knockout" className="underline">Knockout fixtures ({knockoutFixtures.length})</a>
          <a href="#groups" className="underline">Group stage</a>
        </nav>
      )}

      {knockoutFixtures.length > 0 && !groupProgress.complete && groupProgress.totalNeeded > 0 && (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <strong>Group stage in progress</strong> — {groupProgress.totalDone} of {groupProgress.totalNeeded}{" "}
          games confirmed. Knockout fixtures still to be decided will fill in once their groups finish.
          {groupProgress.incompleteGroups.length > 0 && (
            <span className="mt-1 block text-xs text-amber-700">
              {groupProgress.incompleteGroups
                .map((g) => `Group ${g.groupLabel}: ${g.done}/${g.needed}`)
                .join(" · ")}
            </span>
          )}
        </p>
      )}

      {knockoutFixtures.length > 0 && (
        <section id="knockout" className="flex scroll-mt-4 flex-col gap-6">
          <h2 className="text-xl font-semibold">Knockout fixtures</h2>
          {[...competitions].map(([id, competition]) => (
            <section key={id} className="flex flex-col gap-4">
              <h3 className="text-lg font-medium">{competition.name}</h3>
              {[...competition.rounds].map(([round, matches]) => (
                <section key={round} className="flex flex-col gap-2">
                  <h4 className="font-medium">{round}</h4>
                  <FixtureList fixtures={matches} {...listProps} />
                </section>
              ))}
            </section>
          ))}
        </section>
      )}

      {groupLabels.length > 0 && (
        <section id="groups" className="flex scroll-mt-4 flex-col gap-6">
          <h2 className="text-xl font-semibold">Group stage</h2>
          {groupLabels.map(group => {
            const matches = groupFixtures.filter(fixture => fixture.groupLabel === group);
            const standings = calculateStandings(matches, group);
            return (
              <section key={group} className="flex flex-col gap-3">
                <h3 className="font-medium">Group {group}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <caption className="sr-only">Group {group} standings</caption>
                    <thead>
                      <tr className="text-zinc-500">
                        <th scope="col" className="pr-2">Team</th>
                        {["P", "W", "D", "L", "GF", "GA", "GD", "Pts"].map(label => (
                          <th scope="col" key={label} className="px-1 text-center">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {standings.map(row => (
                        <tr key={row.registrationId ?? row.teamName}>
                          <td className="pr-2">{row.teamName}</td>
                          {[row.played, row.won, row.drawn, row.lost, row.goalsFor, row.goalsAgainst].map((value, index) => (
                            <td key={index} className="px-1 text-center">{value}</td>
                          ))}
                          <td className="px-1 text-center">
                            {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
                          </td>
                          <td className="px-1 text-center font-medium">{row.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <FixtureList fixtures={matches} {...listProps} />
              </section>
            );
          })}
        </section>
      )}
      {otherFixtures.length > 0 && <FixtureList fixtures={otherFixtures} {...listProps} />}
    </>
  );
}
