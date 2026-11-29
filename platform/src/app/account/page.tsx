import Link from "next/link";
import { isPlatformAdmin } from "@/lib/orgs";
import { Suspense } from "react";
import { getCurrentUser, getCurrentMemberships } from "@/lib/auth";
import { getMyBlocks } from "@/lib/community";
import { unblockUser } from "@/app/community/actions";
import { signOut } from "@/app/(auth)/actions";
import { PushNotificationsButton } from "@/app/push-notifications-button";
import { NotificationPreferencesForm } from "@/app/notification-preferences-form";
import { getNotificationPreferences } from "@/lib/push";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { Icon } from "@/components/icons";
export default function AccountPage() {
  return (
    <main className="page-container narrow">
      <PageHeading
        eyebrow="Your Ambassadors"
        title="Your account"
        description="Your teams, tournaments, and organiser workspace."
      />
      <Suspense fallback={<Skeleton cards={2} />}>
        <Account />
      </Suspense>
    </main>
  );
}
async function Account() {
  const user = await getCurrentUser();
  if (!user)
    return (
      <EmptyState
        icon="user"
        title="Welcome to Ambassadors"
        description="Sign in to register your team, manage your squad, and follow your tournaments."
      >
        <div className="flex gap-3">
          <Link href="/sign-in" className="button">
            Sign in
          </Link>
          <Link href="/sign-up" className="button secondary">
            Create account
          </Link>
        </div>
      </EmptyState>
    );
  const [memberships, platformAdmin, blocks, notificationPreferences] = await Promise.all([
    getCurrentMemberships(),
    isPlatformAdmin(),
    getMyBlocks(),
    getNotificationPreferences(),
  ]);
  const admins = memberships.filter((m) =>
    ["org_admin", "tournament_admin"].includes(m.role),
  );
  return (
    <>
      <section className="card">
        <div className="account-identity">
          <span>
            <Icon name="user" />
          </span>
          <div>
            <h2>Good to have you here</h2>
            <p>{user.email}</p>
          </div>
        </div>
        <div className="stack">
          <Link href="/teams" className="quick-action">
            <Icon name="users" />
            <span>
              <strong>My teams</strong>
              <small>Create teams and manage squads</small>
            </span>
          </Link>
          <Link href="/matchday" className="quick-action">
            <Icon name="ball" />
            <span>
              <strong>My matchday</strong>
              <small>Your tournament fixtures and results</small>
            </span>
          </Link>
          <PushNotificationsButton />
        </div>
      </section>
      <section className="card stack">
        <p className="eyebrow">Notifications</p>
        <h2>What you get push notifications for</h2>
        <NotificationPreferencesForm initial={notificationPreferences} />
      </section>
      {admins.length > 0 && (
        <section className="card stack">
          <div>
            <p className="eyebrow">For organisers</p>
            <h2>Your workspaces</h2>
          </div>
          {admins.map((m) => (
            <Link
              key={`${m.orgId}-${m.role}`}
              href={`/orgs/${m.orgSlug}/admin`}
              className="quick-action"
            >
              <Icon name="grid" />
              <span>
                <strong>{m.orgName}</strong>
                <small>Open organiser dashboard</small>
              </span>
            </Link>
          ))}
        </section>
      )}
      {platformAdmin && (
        <section className="card stack">
          <p className="eyebrow">Platform administration</p>
          <h2>Ambassadors promotions</h2>
          <p className="text-sm muted">
            Manage the events, programmes and opportunities featured across the
            platform.
          </p>
          <Link href="/platform-admin/promotions" className="button self-start">
            Manage promotions
          </Link>
        </section>
      )}
      {blocks.length > 0 && (
        <section className="card stack">
          <p className="eyebrow">Community</p>
          <h2>Blocked users</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {blocks.map((b) => {
              const boundUnblock = unblockUser.bind(null, b.userId);
              return (
                <li key={b.userId} className="flex items-center justify-between gap-2">
                  <span>{b.name}</span>
                  <form action={boundUnblock}>
                    <button type="submit" className="text-xs underline">
                      Unblock
                    </button>
                  </form>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <form action={signOut}>
        <button className="button secondary" type="submit">
          Sign out
        </button>
      </form>
    </>
  );
}
