import { Text } from "@/components/language-provider";
import { getPlayingSessions } from "@/lib/tournaments";
import { describeSession, type TournamentType } from "@/lib/playing-sessions";
import { deletePlayingSession } from "../../actions";
import { AddPlayingSessionForm } from "./add-playing-session-form";

export async function PlayingSessionsSection({
  tournamentId,
  tournamentType,
  orgSlug,
  tournamentSlug,
}: {
  tournamentId: string;
  tournamentType: Exclude<TournamentType, "single_day">;
  orgSlug: string;
  tournamentSlug: string;
}) {
  const sessions = await getPlayingSessions(tournamentId);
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
        <ul className="flex flex-col gap-1 text-sm">
          {sessions.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-2">
              <span>{describeSession(s)}</span>
              <form action={deletePlayingSession.bind(null, s.id, tournamentId, orgSlug, tournamentSlug)}>
                <button type="submit" className="text-xs text-red-600 underline">
                  <Text>{"Remove"}</Text>
                </button>
              </form>
            </li>
          ))}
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
