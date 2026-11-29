import { TournamentSchedule } from "@/components/tournament-schedule";
import { formatMoney } from "@/lib/regions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  getTournamentBySlug,
  getRegistrationCount,
  getMyRegisteredTeamIds,
} from "@/lib/tournaments";
import { getCurrentUser } from "@/lib/auth";
import { getMyTeams } from "@/lib/teams";
import { getMyRegistrationsForTournament } from "@/lib/rosters";
import {
  TournamentHero,
  TournamentTabs,
  Skeleton,
  StatusBadge,
  formatDate,
  TeamCrest,
} from "@/components/ui";
import { Icon } from "@/components/icons";
import { RegisterForm } from "./register-form";
type Props = { params: Promise<{ orgSlug: string; tournamentSlug: string }> };
export default function TournamentPage({ params }: Props) {
  return (
    <main className="page-container">
      <Suspense fallback={<Skeleton cards={3} />}>
        <TournamentContent params={params} />
      </Suspense>
    </main>
  );
}
async function TournamentContent({ params }: Props) {
  const { orgSlug, tournamentSlug } = await params;
  const t = await getTournamentBySlug(orgSlug, tournamentSlug);
  if (!t) notFound();
  const base = `/tournaments/${orgSlug}/${tournamentSlug}`;
  return (
    <>
      <TournamentHero
        name={t.name}
        orgName={t.orgName}
        status={t.status}
        branding={t.branding}
      >
        <div className="inline-meta">
          <span>
            <Icon name="calendar" />
            {formatDate(t.startsAt)}
          </span>
          <span>
            <Icon name="pin" />
            {t.venue?.name || "Venue to be announced"}
          </span>
          {t.ageCategory && (
            <span>
              <Icon name="users" />
              {t.ageCategory}
            </span>
          )}
        </div>
      </TournamentHero>
      <TournamentSchedule startsAt={t.startsAt} endsAt={t.endsAt} schedule={t.schedule} />
      <TournamentTabs base={base} active="overview" />
      <div className="two-column">
        <div className="stack">
          <section className="card stack">
            <div>
              <p className="eyebrow">The tournament</p>
              <h2>Everything you need for kick-off</h2>
            </div>
            <div className="tournament-info">
              <div className="info-item">
                <Icon name="calendar" />
                <div>
                  <small>When</small>
                  <strong>
                    {formatDate(t.startsAt)}
                    {t.endsAt && t.endsAt !== t.startsAt
                      ? ` – ${formatDate(t.endsAt)}`
                      : ""}
                  </strong>
                </div>
              </div>
              <div className="info-item">
                <Icon name="pin" />
                <div>
                  <small>Where</small>
                  <strong>{t.venue?.name || "To be announced"}</strong>
                  {t.venue?.address && (
                    <p className="text-xs muted mt-1">{t.venue.address}</p>
                  )}
                </div>
              </div>
              <div className="info-item">
                <Icon name="trophy" />
                <div>
                  <small>Format</small>
                  <strong className="capitalize">
                    {t.format.replaceAll("_", " ")}
                  </strong>
                </div>
              </div>
              <div className="info-item">
                <Icon name="users" />
                <div>
                  <small>Teams</small>
                  <strong>
                    {t.maxTeams ? `Up to ${t.maxTeams} teams` : "Open entry"}
                    {t.ageCategory ? ` · ${t.ageCategory}` : ""}
                  </strong>
                </div>
              </div>
            </div>
          </section>
          <section className="card stack">
            <div className="flex items-center gap-3">
              <span className="empty-icon !mb-0">
                <Icon name="ball" />
              </span>
              <div>
                <h2>Follow every moment</h2>
                <p className="text-sm muted mt-1">
                  Fixtures, scores, tables and the road to the final.
                </p>
              </div>
            </div>
            <Link href={`${base}/fixtures`} className="button">
              Open match centre
            </Link>
          </section>
        </div>
        <section id="register" className="card registration-panel">
          <p className="eyebrow">Be part of it</p>
          <h2>
            {t.status === "registration_open"
              ? "Register your team"
              : "Your tournament"}
          </h2>
          <div className="flex items-baseline gap-2 my-4">
            <strong className="text-3xl font-bold tracking-tight">
              {t.entryFeeCents
                ? formatMoney(t.entryFeeCents, t.region.currency)
                : "Free"}
            </strong>
            <span className="muted text-sm">
              {t.entryFeeCents ? "per team" : "team entry"}
            </span>
          </div>
          {t.registrationClosesAt && (
            <p className="text-xs muted">
              Registration closes {formatDate(t.registrationClosesAt, "Date to be announced", t.schedule.timeZone)}
            </p>
          )}
          <Suspense fallback={<Skeleton cards={1} />}>
            <RegistrationPanel
              tournamentId={t.id}
              status={t.status}
              maxTeams={t.maxTeams}
            />
          </Suspense>
        </section>
      </div>
    </>
  );
}
async function RegistrationPanel({
  tournamentId,
  status,
  maxTeams,
}: {
  tournamentId: string;
  status: string;
  maxTeams: number | null;
}) {
  const [count, myTeams, registeredTeamIds, myRegistrations, user] =
    await Promise.all([
      getRegistrationCount(tournamentId),
      getMyTeams(),
      getMyRegisteredTeamIds(tournamentId),
      getMyRegistrationsForTournament(tournamentId),
      getCurrentUser(),
    ]);
  const available = myTeams.filter((t) => !registeredTeamIds.has(t.id));
  return (
    <div className="stack">
      <p className="muted">
        {count} {count === 1 ? "team" : "teams"} registered
        {maxTeams ? ` · ${Math.max(0, maxTeams - count)} spaces remaining` : ""}
      </p>
      {myRegistrations.map((r) => (
        <div key={r.id} className="stack">
          <div className="flex gap-3 items-center">
            <TeamCrest name={r.teamName} small />
            <span className="text-sm font-semibold">{r.teamName}</span>
          </div>
          <StatusBadge status={r.status} />
          <Link
            href={`/registrations/${r.id}/roster`}
            className="button secondary"
          >
            Manage squad
          </Link>
        </div>
      ))}
      {status !== "registration_open" ? (
        <p className="notice">
          Registration is not currently open. Check the match centre for the
          latest fixtures and results.
        </p>
      ) : !user ? (
        <>
          <Link href="/sign-up" className="button">
            Create an account to register
          </Link>
          <Link
            href="/sign-in"
            className="text-sm text-center font-semibold text-blue-800"
          >
            Already have an account? Sign in
          </Link>
        </>
      ) : !myTeams.length ? (
        <>
          <p className="muted">
            Create your team first, then come back to complete your entry.
          </p>
          <Link href="/teams/new" className="button">
            Create a team
          </Link>
        </>
      ) : !available.length ? (
        <p className="notice">All your teams are already registered.</p>
      ) : (
        <RegisterForm tournamentId={tournamentId} teams={available} />
      )}
    </div>
  );
}
