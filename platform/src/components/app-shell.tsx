"use client";
import { Text, useT, LanguageSelector } from "@/components/language-provider";
import Link from "next/link";
import Image from "next/image";
import { Suspense } from "react";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";
const publicNav: {
    href: string;
    label: string;
    icon: IconName;
}[] = [
    { href: "/", label: "Home", icon: "home" },
    { href: "/tournaments", label: "Tournaments", icon: "trophy" },
    { href: "/matchday", label: "Matchday", icon: "ball" },
    { href: "/community", label: "Community", icon: "bell" },
    { href: "/teams", label: "My teams", icon: "users" },
];
export function AppShell({ children }: {
    children: React.ReactNode;
}) {
    return (<Suspense fallback={<Shell path="">{children}</Shell>}>
      <RoutedShell>{children}</RoutedShell>
    </Suspense>);
}
function RoutedShell({ children }: {
    children: React.ReactNode;
}) {
    return <Shell path={usePathname()}>{children}</Shell>;
}
function Shell({ children, path, }: {
    children: React.ReactNode;
    path: string;
}) {
    const t = useT();
    const platformAdmin = path.startsWith("/platform-admin");
    const admin = platformAdmin || (path.startsWith("/orgs/") && path.includes("/admin"));
    const org = admin ? path.split("/")[2] : "";
    const auth = [
        "/sign-in",
        "/sign-up",
        "/forgot-password",
        "/reset-password",
    ].some((p) => path.startsWith(p));
    const active = (href: string) => href === "/"
        ? path === "/"
        : path.endsWith("/fixtures")
            ? href === "/matchday"
            : path.startsWith(href);
    return (<div className={`app-shell ${admin ? "organiser-shell" : ""} ${auth ? "auth-shell" : ""}`}>
      <a href="#main-content" className="skip-link"><Text>{"Skip to content"}</Text></a>
      <header className="app-header">
        <div className="header-inner">
          <Link href="/" className="brand" aria-label={t("Ambassadors Tournaments home")}>
            <Image src="/brand/ambassadors-crest.png" alt="" width={36} height={46} priority/>
            <span>
              AMBASSADORS<small>TOURNAMENTS</small>
            </span>
          </Link>
          <nav className="desktop-nav" aria-label={t("Main navigation")}>
            {publicNav.map((n) => (<Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}>
                {<Text>{n.label}</Text>}
              </Link>))}
          </nav>
          <LanguageSelector />
          <Link href="/account" className="account-link" aria-label={t("Your account")}>
            <Icon name="user"/>
            <span><Text>{"Account"}</Text></span>
          </Link>
        </div>
      </header>
      {admin && (<aside className="admin-sidebar">
          <div>
            <span className="workspace-label">
              {platformAdmin ? <Text>{"PLATFORM WORKSPACE"}</Text> : <Text>{"ORGANISER WORKSPACE"}</Text>}
            </span>
            <strong>
              {platformAdmin ? <Text>{"Ambassadors"}</Text> : org.replaceAll("-", " ")}
            </strong>
          </div>
          {platformAdmin ? (<nav aria-label={t("Platform navigation")}>
              <Link href="/platform-admin/promotions" aria-current="page">
                <Icon name="grid"/><Text>{"Promotions"}</Text></Link>
              <Link href="/account">
                <Icon name="user"/><Text>{"Your account"}</Text></Link>
              <Link href="/">
                <Icon name="home"/><Text>{"Public app"}</Text></Link>
            </nav>) : (<nav aria-label={t("Organiser navigation")}>
              <Link href={`/orgs/${org}/admin`} aria-current={path === `/orgs/${org}/admin` ? "page" : undefined}>
                <Icon name="grid"/><Text>{"Overview"}</Text></Link>
              <Link href={`/orgs/${org}/admin#tournaments`}>
                <Icon name="trophy"/><Text>{"Tournaments"}</Text></Link>
              <Link href={`/orgs/${org}/admin/tournaments/new`} aria-current={path.endsWith("/new") ? "page" : undefined}>
                <Icon name="plus"/><Text>{"Create tournament"}</Text></Link>
              <Link href="/matchday">
                <Icon name="ball"/><Text>{"Match centre"}</Text></Link>
              <Link href={`/orgs/${org}/admin/community`} aria-current={path.endsWith("/admin/community") ? "page" : undefined}>
                <Icon name="shield"/><Text>{"Community moderation"}</Text></Link>
              <Link href={`/orgs/${org}/admin/settings`}>
                <Icon name="settings"/><Text>{"Office & payments"}</Text></Link>
              <Link href="/account">
                <Icon name="user"/><Text>{"Your account"}</Text></Link>
            </nav>)}
          <p><Text>{"Made for the people"}</Text><br /><Text>{"behind the game."}</Text></p>
        </aside>)}
      <div id="main-content" tabIndex={-1} className="page-content">
        {children}
      </div>
      <footer className="app-footer">
        <span>Ambassadors Football</span>
        <span><Text>{"Football. Faith. Community."}</Text></span>
      </footer>
      {!admin && !auth && (<nav className="bottom-nav" aria-label={t("Mobile navigation")}>
          {publicNav.map((n) => (<Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined}>
              <Icon name={n.icon}/>
              <span>{<Text>{n.label}</Text>}</span>
            </Link>))}
        </nav>)}
    </div>);
}
