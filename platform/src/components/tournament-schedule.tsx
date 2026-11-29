import { Icon } from "./icons";
import { DEFAULT_SCHEDULE, tournamentDateLabel, tournamentTimeLabel, type TournamentSchedule as Schedule } from "@/lib/tournament-schedule";

export function TournamentSchedule({ startsAt, endsAt, schedule = DEFAULT_SCHEDULE }: {
  startsAt: string | null; endsAt?: string | null; schedule?: Schedule;
}) {
  return (
    <section className="tournament-schedule" aria-label="Tournament date and timings">
      <div className="schedule-fact">
        <Icon name="calendar" />
        <div><small>Tournament date</small><strong>{tournamentDateLabel(startsAt, endsAt)}</strong></div>
      </div>
      <div className="schedule-fact">
        <Icon name="clock" />
        <div><small>Event times · {schedule.timeZone}</small><strong>{tournamentTimeLabel(schedule, !!endsAt && endsAt !== startsAt)}</strong></div>
      </div>
      {([ ["Groups", schedule.groupStartAt, schedule.groupMatchMinutes, schedule.groupGapMinutes, schedule.groupRestMinutes],
          ["Knockouts", schedule.knockoutStartAt, schedule.knockoutMatchMinutes, schedule.knockoutGapMinutes, schedule.knockoutRestMinutes] ] as const).map(([name, start, length, gap, rest]) => start ? (
        <div className="schedule-fact stage-timing" key={name}>
          <Icon name="ball" />
          <div><small>{name} · planned start</small><strong>{start.slice(11)}{start.slice(0, 10) !== startsAt ? ` · ${tournamentDateLabel(start.slice(0, 10))}` : ""}</strong><span>{length} min matches · {gap} min pitch turnaround · {rest} min team rest</span></div>
        </div>
      ) : null)}
    </section>
  );
}
