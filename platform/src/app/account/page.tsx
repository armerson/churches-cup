import { Text } from "@/components/language-provider";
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
    return (<main className="page-container narrow">
      <PageHeading eyebrow={<Text>{"Your Ambassadors"}</Text>} title={<Text>{"Your account"}</Text>} description={<Text>{"Your teams, tournaments, and organiser workspace."}</Text>}/>
      <Suspense fallback={<Skeleton cards={2}/>}>
        <Account />
      </Suspense>
    </main>);
}
async function Account() {
    const user = await getCurrentUser();
    if (!user)
        return (<EmptyState icon="user" title={<Text>{"Welcome to Ambassadors"}</Text>} description={<Text>{"Sign in to register your team, manage your squad, and follow your tournaments."}</Text>}>
        <div className="flex gap-3">
          <Link href="/sign-in" className="button"><Text>{"Sign in"}</Text></Link>
          <Link href="/sign-up" className="button secondary"><Text>{"Create account"}</Text></Link>
        </div>
      </EmptyState>);
    const [memberships, platformAdmin, blocks, notificationPreferences] = await Promise.all([
        getCurrentMemberships(),
        isPlatformAdmin(),
        getMyBlocks(),
        getNotificationPreferences(),
    ]);
    const admins = memberships.filter((m) => ["org_admin", "tournament_admin"].includes(m.role));
    return (<>
      <section className="card">
        <div className="account-identity">
          <span>
            <Icon name="user"/>
          </span>
          <div>
            <h2><Text>{"Good to have you here"}</Text></h2>
            <p>{user.email}</p>
          </div>
        </div>
        <div className="stack">
          <Link href="/teams" className="quick-action">
            <Icon name="users"/>
            <span>
              <strong><Text>{"My teams"}</Text></strong>
              <small><Text>{"Create teams and manage squads"}</Text></small>
            </span>
          </Link>
          <Link href="/matchday" className="quick-action">
            <Icon name="ball"/>
            <span>
              <strong><Text>{"My matchday"}</Text></strong>
              <small><Text>{"Your tournament fixtures and results"}</Text></small>
            </span>
          </Link>
          <PushNotificationsButton />
        </div>
      </section>
      <section className="card stack">
        <p className="eyebrow"><Text>{"Notifications"}</Text></p>
        <h2><Text>{"What you get push notifications for"}</Text></h2>
        <NotificationPreferencesForm initial={notificationPreferences}/>
      </section>
      {admins.length > 0 && (<section className="card stack">
          <div>
            <p className="eyebrow"><Text>{"For organisers"}</Text></p>
            <h2><Text>{"Your workspaces"}</Text></h2>
          </div>
          {admins.map((m) => (<Link key={`${m.orgId}-${m.role}`} href={`/orgs/${m.orgSlug}/admin`} className="quick-action">
              <Icon name="grid"/>
              <span>
                <strong>{m.orgName}</strong>
                <small><Text>{"Open organiser dashboard"}</Text></small>
              </span>
            </Link>))}
        </section>)}
      {platformAdmin && (<section className="card stack">
          <p className="eyebrow"><Text>{"Platform administration"}</Text></p>
          <h2><Text>{"Ambassadors promotions"}</Text></h2>
          <p className="text-sm muted"><Text>{"Manage the events, programmes and opportunities featured across the platform."}</Text></p>
          <Link href="/platform-admin/promotions" className="button self-start"><Text>{"Manage promotions"}</Text></Link>
        </section>)}
      {blocks.length > 0 && (<section className="card stack">
          <p className="eyebrow"><Text>{"Community"}</Text></p>
          <h2><Text>{"Blocked users"}</Text></h2>
          <ul className="flex flex-col gap-1 text-sm">
            {blocks.map((b) => {
                const boundUnblock = unblockUser.bind(null, b.userId);
                return (<li key={b.userId} className="flex items-center justify-between gap-2">
                  <span>{b.name}</span>
                  <form action={boundUnblock}>
                    <button type="submit" className="text-xs underline"><Text>{"Unblock"}</Text></button>
                  </form>
                </li>);
            })}
          </ul>
        </section>)}
      <form action={signOut}>
        <button className="button secondary" type="submit"><Text>{"Sign out"}</Text></button>
      </form>
    </>);
}
