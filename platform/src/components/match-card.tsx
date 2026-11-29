import { Text, LocalDate, RoundName } from "@/components/language-provider";
import type { ReactNode } from "react";
import type { FixtureWithTeams } from "@/lib/fixtures";
import { TeamCrest, StatusBadge } from "./ui";
import { Icon } from "./icons";
export function kickoffLabel(iso: string | null, timeZone = "Europe/London") {
    return iso
        ? new Date(iso).toLocaleString("en-GB", {
            day: "numeric",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            timeZone,
        })
        : "Kick-off TBC";
}
// Only shown once a fixture has BOTH a kickoff time and a known match
// length — durationMinutes is null for anything scheduled before this
// was added, or a fixture an admin hand-scheduled without entering one,
// so this stays silent rather than guessing a length.
export function finishLabel(iso: string | null, durationMinutes: number | null, timeZone = "Europe/London"): string | null {
    if (!iso || durationMinutes == null)
        return null;
    const finish = new Date(new Date(iso).getTime() + durationMinutes * 60000);
    return finish.toLocaleString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone,
    });
}
// Read-only display truncation only — the full name stays stored and
// is still what pre-fills the score-edit form (fixture-controls.tsx
// reads fixture.score.scorers1/2 directly, not through this function),
// so editing a junior competition's score never re-saves a truncated
// name over the real one. See 20261129290000_junior_safeguarding.sql.
function scorerSummary(names: string[], isJunior: boolean) {
    const display = isJunior ? names.map((n) => n.trim().split(/\s+/)[0] || n) : names;
    const counts = new Map<string, number>();
    for (const n of display)
        counts.set(n, (counts.get(n) ?? 0) + 1);
    return [...counts]
        .map(([n, count]) => (count > 1 ? `${n} (${count})` : n))
        .join(", ");
}
export function MatchCard({ fixture: f, mine = false, controls, timeZone = "Europe/London", }: {
    fixture: FixtureWithTeams;
    mine?: boolean;
    controls?: ReactNode;
    timeZone?: string;
}) {
    const s = f.score;
    const hasScore = s?.score1 != null && s?.score2 != null;
    const decided = s?.status === "confirmed";
    let winner = 0;
    if (decided && hasScore) {
        if (s.score1 !== s.score2)
            winner = s.score1! > s.score2! ? 1 : 2;
        else if (s.penScore1 != null &&
            s.penScore2 != null &&
            s.penScore1 !== s.penScore2)
            winner = s.penScore1 > s.penScore2 ? 1 : 2;
    }
    const pens = s?.penScore1 != null && s?.penScore2 != null;
    return (<article className={`match-card ${mine ? "mine" : ""}`} aria-label={`${f.team1Name} versus ${f.team2Name}`}>
      <div className="match-meta">
        <span>
          {f.groupLabel
            ? <Text values={[f.groupLabel]}>{"Group {0}"}</Text> : <RoundName value={f.round || f.competitionName}/>}
          {mine ? <Text>{" \u00B7 Your team"}</Text> : ""}
        </span>
        <span>{f.pitchName || <Text>{"Pitch TBC"}</Text>}</span>
      </div>
      <div className="match-kickoff">
        <Icon name="clock"/>
        <span>{f.scheduledAt ? <LocalDate value={f.scheduledAt} timeZone={timeZone} withTime/> : <Text>{"Kick-off TBC"}</Text>}
          {finishLabel(f.scheduledAt, f.durationMinutes, timeZone) && <> – {finishLabel(f.scheduledAt, f.durationMinutes, timeZone)}</>}
          <small>{timeZone}</small>
        </span>
      </div>
      <div className="match-scoreboard">
        <div className={`match-team ${winner === 1 ? "winner" : ""}`}>
          <TeamCrest name={f.team1Name}/>
          <span className="match-team-name">{f.team1Name}</span>
          <strong className="bracket-team-score">
            {hasScore ? s!.score1 : "–"}
          </strong>
        </div>
        <div className="match-score">
          <strong className={hasScore ? "" : "score-awaiting"}>
            {hasScore ? `${s!.score1} – ${s!.score2}` : "VS"}
          </strong>
          <small>
            {decided
            ? <Text>{"Full time"}</Text> : s?.status === "pending"
            ? <Text>{"Provisional"}</Text> : s?.status === "disputed"
            ? <Text>{"Disputed"}</Text> : f.team1RegistrationId && f.team2RegistrationId
            ? f.scheduledAt
                ? <Text>{"Scheduled"}</Text> : <Text>{"Kick-off TBC"}</Text>
            : <Text>{"Awaiting teams"}</Text>}
          </small>
          {pens && (<small>
              {s!.penScore1}–{s!.penScore2}<Text>{"pens"}</Text></small>)}
        </div>
        <div className={`match-team ${winner === 2 ? "winner" : ""}`}>
          <TeamCrest name={f.team2Name}/>
          <span className="match-team-name">{f.team2Name}</span>
          <strong className="bracket-team-score">
            {hasScore ? s!.score2 : "–"}
          </strong>
        </div>
      </div>
      {(pens ||
            s?.scorers1.length ||
            s?.scorers2.length ||
            s?.status === "disputed") && (<div className="match-details stack !gap-2">
          {pens && (<span><Text>{"Penalties:"}</Text>{s!.penScore1}–{s!.penScore2}
            </span>)}
          {!!s?.scorers1.length && (<p>
              {f.team1Name}: {scorerSummary(s.scorers1, f.isJunior)}
            </p>)}
          {!!s?.scorers2.length && (<p>
              {f.team2Name}: {scorerSummary(s.scorers2, f.isJunior)}
            </p>)}
          {s?.status === "disputed" && (<>
              <StatusBadge status="disputed"/>
              {s.disputeNote && <p>{s.disputeNote}</p>}
            </>)}
        </div>)}
      {controls}
    </article>);
}
