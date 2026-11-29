import { Text, Localized, LocalDate } from "@/components/language-provider";
import { Icon } from "./icons";
import { DEFAULT_SCHEDULE, type TournamentSchedule as Schedule } from "@/lib/tournament-schedule";
export function TournamentSchedule({ startsAt, endsAt, schedule = DEFAULT_SCHEDULE }: {
    startsAt: string | null;
    endsAt?: string | null;
    schedule?: Schedule;
}) {
    return (<Localized as="section" className="tournament-schedule" aria-label="Tournament date and timings">
      <div className="schedule-fact">
        <Icon name="calendar"/>
        <div><small><Text>{"Tournament date"}</Text></small><strong>{startsAt ? <><LocalDate value={startsAt}/>{endsAt && endsAt !== startsAt ? <> – <LocalDate value={endsAt}/></> : null}</> : <Text>{"Date to be announced"}</Text>}</strong></div>
      </div>
      <div className="schedule-fact">
        <Icon name="clock"/>
        <div><small><Text>{"Event times \u00B7 "}</Text>{schedule.timeZone}</small><strong>{schedule.startTime || schedule.endTime ? <>{schedule.startTime || "?"} – {schedule.endTime || "?"}</> : <Text>{"Times to be confirmed"}</Text>}</strong></div>
      </div>
      {([["Groups", schedule.groupStartAt, schedule.groupMatchMinutes, schedule.groupGapMinutes, schedule.groupRestMinutes],
            ["Knockouts", schedule.knockoutStartAt, schedule.knockoutMatchMinutes, schedule.knockoutGapMinutes, schedule.knockoutRestMinutes]] as const).map(([name, start, length, gap, rest]) => start ? (<div className="schedule-fact stage-timing" key={name}>
          <Icon name="ball"/>
          <div><small><Text>{name}</Text><Text>{" \u00B7 planned start"}</Text></small><strong>{start.slice(11)}{start.slice(0, 10) !== startsAt ? <> · <LocalDate value={start.slice(0, 10)}/></> : ""}</strong><span>{length}<Text>{" min matches \u00B7 "}</Text>{gap}<Text>{" min pitch turnaround \u00B7 "}</Text>{rest}<Text>{" min team rest"}</Text></span></div>
        </div>) : null)}
    </Localized>);
}
