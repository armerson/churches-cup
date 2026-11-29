import { Text } from "@/components/language-provider";
import { getPlayingSessions, getSessionPitchIds, type Pitch } from "@/lib/tournaments";
import { describeSession, type TournamentType } from "@/lib/playing-sessions";
import { deletePlayingSession, updatePlayingSessionDetails } from "../../actions";
import { AddPlayingSessionForm } from "./add-playing-session-form";

export async function PlayingSessionsSection({
  tournamentId,
  tournamentType,
  orgSlug,
  tournamentSlug,
  pitches,
}: {
  tournamentId: string;
  tournamentType: Exclude<TournamentType, "single_day">;
  orgSlug: string;
  tournamentSlug: string;
  pitches: Pitch[];
}) {
  const sessions = await getPlayingSessions(tournamentId);
  const pitchMap = await getSessionPitchIds(sessions.map((s) => s.id));
  const isWeekly = tournamentType === "weekly";

  return (
    <section id="playing-sessions" className="admin-section wide">
      <h2>{isWeekly ? <Text>{"Playing nights"}</Text> : <Text>{"Playing days"}</Text>}</h2>
      <p className="text-sm muted">
        {isWeekly ? (
          <Text>{"The days each week this tournament plays, with the hours available on each."}</Text>
        ) : (
          <Text>{"Each day of the tournament and the hours available on it."}</Text>
        )}
      </p>
      {sessions.length === 0 ? (
        <p className="text-sm text-zinc-500"><Text>{"None yet."}</Text></p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {sessions.map((s) => {
            const restricted = pitchMap[s.id] ?? [];
            const pitchSummary =
              restricted.length === 0
                ? null
                : pitches.filter((p) => restricted.includes(p.id)).map((p) => p.name).join(", ");
            return (
              <li key={s.id} className="flex flex-col gap-1 rounded border border-zinc-200 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    <strong>{describeSession(s)}</strong>
                    {s.venue && <span className="muted"> · {s.venue}</span>}
                    <span className="muted"> · {pitchSummary ?? <Text>{"All pitches"}</Text>}</span>
                  </span>
                  <form action={deletePlayingSession.bind(null, s.id, tournamentId, orgSlug, tournamentSlug)}>
                    <button type="submit" className="text-xs text-red-600 underline">
                      <Text>{"Remove"}</Text>
                    </button>
                  </form>
                </div>
                <details>
                  <summary className="text-xs underline"><Text>{"Venue & pitches"}</Text></summary>
                  <form
                    action={updatePlayingSessionDetails.bind(null, s.id, tournamentId, orgSlug, tournamentSlug)}
                    className="mt-2 flex flex-col gap-2"
                  >
                    <label className="flex flex-col gap-1 text-sm">
                      <Text>{"Venue (optional)"}</Text>
                      <input name="venue" type="text" defaultValue={s.venue ?? ""} className="rounded border border-zinc-300 px-2 py-1" />
                    </label>
                    {pitches.length > 0 ? (
                      <fieldset className="flex flex-wrap gap-3 text-sm">
                        <legend className="text-xs muted"><Text>{"Pitches available (none ticked = all)"}</Text></legend>
                        {pitches.map((p) => (
                          <label key={p.id} className="flex items-center gap-1">
                            <input type="checkbox" name="pitchId" value={p.id} defaultChecked={restricted.includes(p.id)} />
                            {p.name}
                          </label>
                        ))}
                      </fieldset>
                    ) : (
                      <p className="text-xs muted"><Text>{"Add pitches to choose which ones this session uses."}</Text></p>
                    )}
                    <button type="submit" className="self-start rounded border border-zinc-300 px-3 py-1 text-sm">
                      <Text>{"Save"}</Text>
                    </button>
                  </form>
                </details>
              </li>
            );
          })}
        </ul>
      )}
      <AddPlayingSessionForm
        tournamentId={tournamentId}
        tournamentType={tournamentType}
        orgSlug={orgSlug}
        tournamentSlug={tournamentSlug}
      />
    </section>
  );
}
