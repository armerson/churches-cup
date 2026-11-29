import Link from "next/link";
import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { Icon, type IconName } from "./icons";
import { DEFAULT_BRANDING, type TournamentBranding } from "@/lib/branding";
export function PageHeading({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}
export function EmptyState({
  icon = "trophy",
  title,
  description,
  children,
}: {
  icon?: IconName;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
const labels: Record<string, string> = {
  registration_open: "Registration open",
  in_progress: "In progress",
  completed: "Completed",
  draft: "Draft",
  published: "Published",
  confirmed: "Confirmed",
  pending: "Awaiting confirmation",
  reserved: "Payment pending",
  waitlisted: "Waiting list",
  cancelled: "Cancelled",
  withdrawn: "Withdrawn",
  disputed: "Disputed",
};
export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`status-badge status-${status}`}>
      {labels[status] ?? status.replaceAll("_", " ")}
    </span>
  );
}
export function TeamCrest({
  name,
  small = false,
}: {
  name: string;
  small?: boolean;
}) {
  const initials =
    name === "TBD"
      ? "?"
      : name
          .split(/\s+/)
          .slice(0, 2)
          .map((s) => s[0])
          .join("")
          .toUpperCase();
  return (
    <span aria-hidden="true" className={`team-crest ${small ? "small" : ""}`}>
      {initials}
    </span>
  );
}
export function Skeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="skeleton-stack" role="status" aria-label="Loading content">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: cards }, (_, i) => (
        <div className="skeleton-card" aria-hidden="true" key={i}>
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
        </div>
      ))}
    </div>
  );
}
export function SectionHeading({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="section-heading">
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function formatDate(
  value: string | null | undefined,
  fallback = "Date to be announced",
  timeZone = "Europe/London",
) {
  return value
    ? new Date(value).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: /^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : timeZone,
      })
    : fallback;
}
export function TournamentHero({
  name,
  orgName,
  status,
  branding,
  compact = false,
  children,
}: {
  name: string;
  orgName: string;
  status: string;
  branding: TournamentBranding;
  compact?: boolean;
  children?: ReactNode;
}) {
  return (
    <section
      className={`tournament-hero ${compact ? "compact" : ""}`}
      style={{ "--tournament-color": branding.primaryColor } as CSSProperties}
    >
      <div
        className="hero-photo"
        style={{
          backgroundImage: `url("${branding.coverImageUrl}")`,
          backgroundPosition:
            branding.coverImageUrl === DEFAULT_BRANDING.coverImageUrl
              ? "center 18%"
              : undefined,
        }}
      />
      <div className="tournament-hero-content">
        <div className="hero-topline">
          <span className="eyebrow">{orgName}</span>
          <StatusBadge status={status} />
        </div>
        <div className="tournament-identity">
          {branding.logoUrl ? (
            <Image
              src={branding.logoUrl}
              alt=""
              width={68}
              height={68}
              unoptimized
              className="tournament-logo"
            />
          ) : (
            <span className="tournament-symbol">
              <Icon name="trophy" width={34} height={34} />
            </span>
          )}
          <h1>{name}</h1>
        </div>
        {children}
      </div>
    </section>
  );
}
export function TournamentTabs({
  base,
  active,
}: {
  base: string;
  active: "overview" | "fixtures";
}) {
  return (
    <nav className="tournament-tabs" aria-label="Tournament">
      <Link
        href={base}
        aria-current={active === "overview" ? "page" : undefined}
      >
        Overview
      </Link>
      <Link
        href={`${base}/fixtures`}
        aria-current={active === "fixtures" ? "page" : undefined}
      >
        Match centre
      </Link>
      <a href={`${base}/fixtures#standings`}>Standings</a>
      <a href={`${base}/fixtures#knockout`}>Knockout</a>
    </nav>
  );
}
