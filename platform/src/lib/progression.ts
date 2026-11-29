import "server-only";
import { calculateStandings, type FixtureWithTeams } from "./fixtures";

export type GroupStandings = {
  groupLabel: string;
  rows: ReturnType<typeof calculateStandings>;
};

export function calculateStandingsByGroup(
  fixtures: FixtureWithTeams[],
): GroupStandings[] {
  const groupLabels = [
    ...new Set(
      fixtures.map((f) => f.groupLabel).filter((g): g is string => g != null),
    ),
  ];
  return groupLabels.map((groupLabel) => ({
    groupLabel,
    rows: calculateStandings(fixtures, groupLabel),
  }));
}

// Count every generated participant and fixture, including unplayed games.
// Supports single-leg groups and home-and-away leagues. Standings alone can
// temporarily mistake a four-team group for a finished two-team group.
export function allGroupsComplete(fixtures: FixtureWithTeams[]): boolean {
  const groups = new Map<string, FixtureWithTeams[]>();
  for (const fixture of fixtures) {
    if (fixture.isKnockout || !fixture.groupLabel) continue;
    if (!groups.has(fixture.groupLabel)) groups.set(fixture.groupLabel, []);
    groups.get(fixture.groupLabel)!.push(fixture);
  }
  if (groups.size === 0) return false;
  return [...groups.values()].every((matches) => {
    const teams = new Set(
      matches
        .flatMap((f) => [f.team1RegistrationId, f.team2RegistrationId])
        .filter((id) => id != null),
    );
    if (teams.size < 2) return false;
    const expectedPairs = (teams.size * (teams.size - 1)) / 2;
    const legs = matches.length / expectedPairs;
    if (legs !== 1 && legs !== 2) return false;
    const pairs = new Map<string, number>();
    const homeAwayPairs = new Set<string>();
    for (const fixture of matches) {
      const {
        team1RegistrationId: home,
        team2RegistrationId: away,
        score,
      } = fixture;
      if (
        !home ||
        !away ||
        home === away ||
        score?.status !== "confirmed" ||
        score.score1 == null ||
        score.score2 == null
      )
        return false;
      const pair = [home, away].sort().join(":");
      const homeAway = `${home}:${away}`;
      if (legs === 2 && homeAwayPairs.has(homeAway)) return false;
      homeAwayPairs.add(homeAway);
      pairs.set(pair, (pairs.get(pair) ?? 0) + 1);
    }
    return (
      pairs.size === expectedPairs &&
      [...pairs.values()].every((count) => count === legs)
    );
  });
}

export type GroupProgress = {
  totalDone: number;
  totalNeeded: number;
  complete: boolean;
  incompleteGroups: { groupLabel: string; done: number; needed: number }[];
};

// "X of Y group games confirmed", plus which groups aren't finished yet —
// the player-facing equivalent of allGroupsComplete() above, for a banner
// rather than a gate. A group of N teams needs N*(N-1)/2 round-robin
// games; "done" counts confirmed fixtures in that group directly (not
// derived from `played` counts) so a group that's still mid-round-robin
// shows a sensible partial count instead of needing every game finished
// before contributing anything.
export function getGroupProgress(fixtures: FixtureWithTeams[]): GroupProgress {
  const groupLabels = [
    ...new Set(
      fixtures.map((f) => f.groupLabel).filter((g): g is string => g != null),
    ),
  ];

  let totalDone = 0;
  let totalNeeded = 0;
  const incompleteGroups: GroupProgress["incompleteGroups"] = [];

  for (const groupLabel of groupLabels) {
    const groupFixtures = fixtures.filter((f) => f.groupLabel === groupLabel);
    const needed = groupFixtures.length; // every round-robin fixture generated for this group
    const done = groupFixtures.filter(
      (f) => f.score?.status === "confirmed",
    ).length;
    totalDone += done;
    totalNeeded += needed;
    if (done < needed) incompleteGroups.push({ groupLabel, done, needed });
  }

  return {
    totalDone,
    totalNeeded,
    complete: totalNeeded > 0 && totalDone >= totalNeeded,
    incompleteGroups,
  };
}

export type TopScorer = { name: string; goals: number };

// Goal tally across every fixture (group stage and knockout alike),
// ranked descending — mirrors the old app's renderTopScorers, including
// counting pending (not just confirmed) scores, since a scorer should
// show up as soon as a result is submitted rather than waiting on admin
// confirmation.
export function getTopScorers(
  fixtures: FixtureWithTeams[],
  limit = 10,
): TopScorer[] {
  const tally = new Map<string, TopScorer>();
  for (const fixture of fixtures) {
    const score = fixture.score;
    if (!score || (score.status !== "confirmed" && score.status !== "pending"))
      continue;
    for (const [names, ids] of [[score.scorers1, score.scorerIds1], [score.scorers2, score.scorerIds2]] as const) for (const [index, name] of names.entries()) {
      if (!name) continue;
      // Aggregate real identities before shortening the display name. Two
      // different juniors called Alex must not become one leading scorer,
      // nor inherit an adult's public full-name label.
      const identity = ids?.[index] ?? name;
      const key = `${fixture.isJunior ? "junior" : "open"}:${identity}`;
      const displayName = fixture.isJunior ? name.trim().split(/\s+/)[0] || name : name;
      const current = tally.get(key);
      tally.set(key, { name: displayName, goals: (current?.goals ?? 0) + 1 });
    }
  }
  return [...tally.values()]
    .sort((a, b) => b.goals - a.goals)
    .slice(0, limit);
}

export type GroupedEntrant = { registrationId: string; groupLabel: string };

function entrantsAtPosition(
  fixtures: FixtureWithTeams[],
  position: number,
): GroupedEntrant[] {
  const entrants: GroupedEntrant[] = [];
  for (const { groupLabel, rows } of calculateStandingsByGroup(fixtures)) {
    const row = rows[position - 1];
    if (row?.registrationId)
      entrants.push({ registrationId: row.registrationId, groupLabel });
  }
  return entrants;
}

// Registrations finishing at group positions [positionStart, positionEnd]
// (1-indexed, inclusive) across every group — e.g. (1, 2) for "top 2 per
// group" feeds Championship, (4, 4) for "bottom team" feeds Plate.
// Ordered POSITION-major (every group's 1st-place finisher, then every
// group's 2nd-place finisher, ...), not group-major — natural bracket
// seeding pairs adjacent seeding-array entries in round 1 (verified when
// the bracket generator was built), so group-major order
// ([groupA pos1, groupA pos2, groupB pos1, ...]) would pair a group's OWN
// two qualifiers against each other immediately in round 1, which no real
// tournament wants. Position-major order instead puts all 1st-place
// finishers in one half of the bracket and all 2nd-place finishers in the
// other, so a group's own pair can only meet in the final. Caller should
// check allGroupsComplete() first; a group whose table hasn't reached
// `positionEnd` rows yet simply contributes nothing here.
export function getGroupPositionEntrants(
  fixtures: FixtureWithTeams[],
  positionStart: number,
  positionEnd: number,
): string[] {
  return getGroupPositionEntrantsWithGroup(
    fixtures,
    positionStart,
    positionEnd,
  ).map((e) => e.registrationId);
}

// Same as getGroupPositionEntrants, but keeps each entrant's originating
// group label — needed by Shield's feeder-pairing (lib/bracket.ts), which
// has to know which group a 3rd-place team came from to avoid re-pairing
// it with its own group's 2nd-place team, should that team lose
// Championship's first round and drop into Shield too.
export function getGroupPositionEntrantsWithGroup(
  fixtures: FixtureWithTeams[],
  positionStart: number,
  positionEnd: number,
): GroupedEntrant[] {
  const entrants: GroupedEntrant[] = [];
  for (let pos = positionStart; pos <= positionEnd; pos++) {
    entrants.push(...entrantsAtPosition(fixtures, pos));
  }
  return entrants;
}

// registrationId -> the group label it played in during the group stage.
// Used to look up which group a Championship round-1 loser originally
// came from (the loser itself only knows it lost a Championship match,
// not which group it finished in), for the same same-group-avoidance
// reason as above.
export function buildGroupMembership(
  fixtures: FixtureWithTeams[],
): Map<string, string> {
  const membership = new Map<string, string>();
  for (const f of fixtures) {
    if (!f.groupLabel) continue;
    if (f.team1RegistrationId)
      membership.set(f.team1RegistrationId, f.groupLabel);
    if (f.team2RegistrationId)
      membership.set(f.team2RegistrationId, f.groupLabel);
  }
  return membership;
}
