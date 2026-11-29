import { formatMoney, countryName } from "@/lib/regions";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { DiscoverableTournament } from "@/lib/tournaments";
import { Icon } from "./icons";
import { StatusBadge } from "./ui";
import { DEFAULT_SCHEDULE, tournamentDateLabel, tournamentTimeLabel } from "@/lib/tournament-schedule";
export function TournamentCard({
  tournament: t,
}: {
  tournament: DiscoverableTournament;
}) {
  return (
    <article
      className="tournament-card"
      style={{ "--tournament-color": t.branding.primaryColor } as CSSProperties}
    >
      <div
        className="tournament-card-image"
        style={{ backgroundImage: `url("${t.branding.coverImageUrl}")` }}
      >
        <StatusBadge status={t.status} />
        <span className="card-org">{t.orgName}</span>
      </div>
      <div className="tournament-card-body">
        <h3>
          <Link
            className="card-link"
            href={`/tournaments/${t.orgSlug}/${t.slug}`}
          >
            {t.name}
          </Link>
        </h3>
        <div className="inline-meta">
          <span>
            <Icon name="calendar" />
            {tournamentDateLabel(t.startsAt, t.endsAt)}
          </span>
          <span>
            <Icon name="pin" />
            {t.venueName} · {countryName(t.region.country)}
          </span>
        </div>
        <p className="tournament-card-time"><Icon name="clock" />{tournamentTimeLabel(t.schedule ?? DEFAULT_SCHEDULE, !!t.endsAt && t.endsAt !== t.startsAt)}<span>{t.schedule?.timeZone ?? "Europe/London"}</span></p>
        <div className="card-bottom">
          <span>
            {t.entryFeeCents
              ? `${formatMoney(t.entryFeeCents, t.region.currency)} per team`
              : "Free entry"}
          </span>
          <strong>
            {t.status === "registration_open"
              ? "Register your team"
              : t.status === "in_progress"
                ? "Open match centre"
                : "View tournament"}
          </strong>
        </div>
      </div>
    </article>
  );
}
