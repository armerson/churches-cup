import { Text, LocalDate, LocalCountry } from "@/components/language-provider";
import { formatMoney } from "@/lib/regions";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { DiscoverableTournament } from "@/lib/tournaments";
import { Icon } from "./icons";
import { StatusBadge } from "./ui";

export function TournamentCard({ tournament: t, }: {
    tournament: DiscoverableTournament;
}) {
    return (<article className="tournament-card" style={{ "--tournament-color": t.branding.primaryColor } as CSSProperties}>
      <div className="tournament-card-image" style={{ backgroundImage: `url("${t.branding.coverImageUrl}")` }}>
        <StatusBadge status={t.status}/>
        <span className="card-org">{t.orgName}</span>
      </div>
      <div className="tournament-card-body">
        <h3>
          <Link className="card-link" href={`/tournaments/${t.orgSlug}/${t.slug}`}>
            {t.name}
          </Link>
        </h3>
        <div className="inline-meta">
          <span>
            <Icon name="calendar"/>
            {t.startsAt ? <>{t.tournamentType === "weekly" && <Text>{"Weekly from "}</Text>}<LocalDate value={t.startsAt}/>{t.endsAt && t.endsAt !== t.startsAt ? <> – <LocalDate value={t.endsAt}/></> : null}</> : <Text>{"Date to be announced"}</Text>}
          </span>
          <span>
            <Icon name="pin"/>
            {t.venueName} · {<LocalCountry code={t.region.country}/>}
          </span>
        </div>
        <p className="tournament-card-time"><Icon name="clock"/>{t.schedule?.startTime || t.schedule?.endTime ? <>{t.schedule.startTime || "?"} – {t.schedule.endTime || "?"}</> : <Text>{"Times to be confirmed"}</Text>}<span>{t.schedule?.timeZone ?? "Europe/London"}</span></p>
        <div className="card-bottom">
          <span>
            {t.tournamentType === "weekly"
            ? <>{t.entryFeeCents ? <Text values={[formatMoney(t.entryFeeCents, t.region.currency)]}>{"{0} one-off deposit"}</Text> : <Text>{"No deposit"}</Text>}{t.matchFeeCents ? <> · <Text values={[formatMoney(t.matchFeeCents, t.region.currency)]}>{"{0} per game"}</Text></> : null}</>
            : t.entryFeeCents
            ? <Text values={[formatMoney(t.entryFeeCents, t.region.currency)]}>{"{0} per team"}</Text> : <Text>{"Free entry"}</Text>}
          </span>
          <strong>
            {t.status === "registration_open"
            ? <Text>{"Register your team"}</Text> : t.status === "in_progress"
            ? <Text>{"Open match centre"}</Text> : <Text>{"View tournament"}</Text>}
          </strong>
        </div>
      </div>
    </article>);
}
