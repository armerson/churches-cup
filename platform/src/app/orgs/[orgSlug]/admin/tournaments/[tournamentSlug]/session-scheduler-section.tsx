import { Text } from "@/components/language-provider";
import {
  getCompetitionSessionConfig,
  getPlayingSessions,
  type Competition,
  type TournamentDetail,
} from "@/lib/tournaments";
import type { FixtureWithTeams } from "@/lib/fixtures";
import { describeSession } from "@/lib/playing-sessions";
import { saveCompetitionScheduling } from "../../actions";
import { SessionScheduleForm } from "./session-schedule-form";

const MODE_LABEL: Record<string, string> = {
  flexible: "Flexible — any of its sessions, earliest free slot first",
  fixed: "Fixed group nights — each group always plays on the same session",
  rotating: "Rotating group nights — groups take turns across the sessions",
  manual: "Manual — I'll set each fixture's time myself",
};

export async function SessionSchedulerSection({
  tournament,
  competitions,
  fixtures,
  orgSlug,
  tournamentSlug,
}: {
  tournament: TournamentDetail;
  competitions: Competition[];
  fixtures: FixtureWithTeams[];
  orgSlug: string;
  tournamentSlug: string;
}) {
  const [sessions, configs] = await Promise.all([
    getPlayingSessions(tournament.id),
    getCompetitionSessionConfig(competitions.map((c) => c.id)),
  ]);
  const weekly = tournament.tournamentType === "weekly";

  return (
    <section id="session-scheduling" className="admin-section wide">
      <h2><Text>{"Schedule from playing sessions"}</Text></h2>
      <p className="text-sm muted">
        <Text>{"Choose which sessions each stage uses and how its games are spread across them, then preview the calendar before publishing it."}</Text>
      </p>
      {sessions.length === 0 ? (
        <p className="text-sm text-zinc-500"><Text>{"Add playing days or nights above first."}</Text></p>
      ) : competitions.length === 0 ? (
        <p className="text-sm text-zinc-500"><Text>{"Add a competition first."}</Text></p>
      ) : (
        competitions.map((c) => {
          const config = configs[c.id];
          const stageFixtures = fixtures.filter((f) => f.competitionId === c.id);
          const groups = [...new Set(stageFixtures.map((f) => f.groupLabel).filter((g): g is string => !!g))].sort();
          const scheduledCount = stageFixtures.filter((f) => f.scheduledAt).length;
          return (
            <div key={c.id} className="flex flex-col gap-3 border-t border-zinc-100 pt-3">
              <h3 className="font-medium">
                {c.name}{" "}
                <span className="text-xs muted">
                  · <Text values={[stageFixtures.length, scheduledCount]}>{"{0} fixtures, {1} scheduled"}</Text>
                </span>
              </h3>
              <form
                action={saveCompetitionScheduling.bind(null, c.id, tournament.id, orgSlug, tournamentSlug)}
                className="flex flex-col gap-2 text-sm"
              >
                <fieldset className="flex flex-wrap gap-3">
                  <legend className="text-xs muted"><Text>{"Sessions this stage can use (none ticked = all)"}</Text></legend>
                  {sessions.map((s) => (
                    <label key={s.id} className="flex items-center gap-1">
                      <input type="checkbox" name="sessionId" value={s.id} defaultChecked={config.sessionIds.includes(s.id)} />
                      {describeSession(s)}
                    </label>
                  ))}
                </fieldset>
                <label className="flex flex-col gap-1">
                  <Text>{"How games are spread"}</Text>
                  <select name="allocation" defaultValue={c.sessionAllocation} className="rounded border border-zinc-300 px-2 py-1">
                    {Object.entries(MODE_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        <Text>{label}</Text>
                      </option>
                    ))}
                  </select>
                </label>
                {groups.length > 0 && (
                  <details open={c.sessionAllocation === "fixed"}>
                    <summary className="text-xs underline"><Text>{"Fixed group nights"}</Text></summary>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {groups.map((g) => (
                        <label key={g} className="flex items-center gap-1">
                          <Text values={[g]}>{"Group {0}"}</Text>
                          <select name={`groupSession:${g}`} defaultValue={config.groupSessions[g] ?? ""} className="rounded border border-zinc-300 px-2 py-1">
                            <option value=""><Text>{"Any"}</Text></option>
                            {sessions.map((s) => (
                              <option key={s.id} value={s.id}>{describeSession(s)}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </details>
                )}
                <button type="submit" className="self-start rounded border border-zinc-300 px-3 py-1">
                  <Text>{"Save stage settings"}</Text>
                </button>
              </form>
              {c.sessionAllocation !== "manual" && stageFixtures.length > 0 && (
                <SessionScheduleForm
                  tournamentId={tournament.id}
                  orgSlug={orgSlug}
                  tournamentSlug={tournamentSlug}
                  competitionId={c.id}
                  defaults={{
                    matchMinutes: c.format === "knockout" ? tournament.schedule.knockoutMatchMinutes : tournament.schedule.groupMatchMinutes,
                    gapMinutes: c.format === "knockout" ? tournament.schedule.knockoutGapMinutes : tournament.schedule.groupGapMinutes,
                    maxPerTeam: weekly ? 1 : null,
                  }}
                />
              )}
              {stageFixtures.length === 0 && (
                <p className="text-xs muted"><Text>{"Generate this stage's fixtures first, then schedule them here."}</Text></p>
              )}
            </div>
          );
        })
      )}
    </section>
  );
}
