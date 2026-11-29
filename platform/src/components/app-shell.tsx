"use client";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
const publicNav: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/tournaments", label: "Tournaments", icon: "trophy" },
  { href: "/matchday", label: "Matchday", icon: "ball" },
  { href: "/community", label: "Community", icon: "bell" },
  { href: "/teams", label: "My teams", icon: "users" },
];
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<Shell path="">{children}</Shell>}>
      <RoutedShell>{children}</RoutedShell>
    </Suspense>
  );
}
function RoutedShell({ children }: { children: React.ReactNode }) {
  return <Shell path={usePathname()}>{children}</Shell>;
}
function Shell({
  children,
  path,
}: {
  children: React.ReactNode;
  path: string;
}) {
  const platformAdmin = path.startsWith("/platform-admin");
  const admin =
    platformAdmin || (path.startsWith("/orgs/") && path.includes("/admin"));
  const org = admin ? path.split("/")[2] : "";
  const auth = [
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
  ].some((p) => path.startsWith(p));
  const active = (href: string) =>
    href === "/"
      ? path === "/"
      : path.endsWith("/fixtures")
        ? href === "/matchday"
        : path.startsWith(href);
  return (
    <div
      className={`app-shell ${admin ? "organiser-shell" : ""} ${auth ? "auth-shell" : ""}`}
    >
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>
      <header className="app-header">
        <div className="header-inner">
          <Link
            href="/"
            className="brand"
            aria-label="Ambassadors Tournaments home"
          >
            <Image
              src="/brand/ambassadors-crest.png"
              alt=""
              width={36}
              height={46}
              priority
            />
            <span>
              AMBASSADORS<small>TOURNAMENTS</small>
            </span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {publicNav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                aria-current={active(n.href) ? "page" : undefined}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <Link
            href="/account"
            className="account-link"
            aria-label="Your account"
          >
            <Icon name="user" />
            <span>Account</span>
          </Link>
        </div>
      </header>
      {admin && (
        <aside className="admin-sidebar">
          <div>
            <span className="workspace-label">
              {platformAdmin ? "PLATFORM WORKSPACE" : "ORGANISER WORKSPACE"}
            </span>
            <strong>
              {platformAdmin ? "Ambassadors" : org.replaceAll("-", " ")}
            </strong>
          </div>
          {platformAdmin ? (
            <nav aria-label="Platform navigation">
              <Link href="/platform-admin/promotions" aria-current="page">
                <Icon name="grid" />
                Promotions
              </Link>
              <Link href="/account">
                <Icon name="user" />
                Your account
              </Link>
              <Link href="/">
                <Icon name="home" />
                Public app
              </Link>
            </nav>
          ) : (
            <nav aria-label="Organiser navigation">
              <Link
                href={`/orgs/${org}/admin`}
                aria-current={
                  path === `/orgs/${org}/admin` ? "page" : undefined
                }
              >
                <Icon name="grid" />
                Overview
              </Link>
              <Link href={`/orgs/${org}/admin#tournaments`}>
                <Icon name="trophy" />
                Tournaments
              </Link>
              <Link
                href={`/orgs/${org}/admin/tournaments/new`}
                aria-current={path.endsWith("/new") ? "page" : undefined}
              >
                <Icon name="plus" />
                Create tournament
              </Link>
              <Link href="/matchday">
                <Icon name="ball" />
                Match centre
              </Link>
              <Link
                href={`/orgs/${org}/admin/community`}
                aria-current={path.endsWith("/admin/community") ? "page" : undefined}
              >
                <Icon name="shield" />
                Community moderation
              </Link>
              <Link href="/account">
                <Icon name="settings" />
                Your account
              </Link>
            </nav>
          )}
          <p>
            Made for the people
            <br />
            behind the game.
          </p>
        </aside>
      )}
      <div id="main-content" tabIndex={-1} className="page-content">
        {children}
      </div>
      <footer className="app-footer">
        <span>Ambassadors Football</span>
        <span>Football. Faith. Community.</span>
      </footer>
      {!admin && !auth && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {publicNav.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
            >
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </Link>
          ))}
        </nav>
      )}
    </div>
  );
}
