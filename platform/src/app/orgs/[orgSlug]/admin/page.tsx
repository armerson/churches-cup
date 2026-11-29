import { Text } from "@/components/language-provider";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { createClient } from "@/lib/supabase/server";
import { getOrgIdBySlug, listOrgTournaments } from "@/lib/tournaments";
import { ConnectStripeButton } from "./stripe/connect-stripe-button";
import { PageHeading, Skeleton, EmptyState, StatusBadge, } from "@/components/ui";
import { Icon } from "@/components/icons";
type Props = {
    params: Promise<{
        orgSlug: string;
    }>;
};
export default function OrgAdminPage({ params }: Props) {
    return (<main className="page-container">
      <Suspense fallback={<Skeleton cards={4}/>}>
        <OrgAdminContent params={params}/>
      </Suspense>
    </main>);
}
async function OrgAdminContent({ params }: Props) {
    const { orgSlug } = await params;
    if (!(await isOrgAdmin(orgSlug)))
        notFound();
    const orgId = await getOrgIdBySlug(orgSlug);
    if (!orgId)
        notFound();
    const supabase = await createClient();
    const [{ data: org }, tournaments] = await Promise.all([
        supabase
            .from("organisations")
            .select("name, stripe_account_id, stripe_onboarding_complete")
            .eq("id", orgId)
            .maybeSingle(),
        listOrgTournaments(orgId),
    ]);
    return (<>
      <PageHeading eyebrow={<Text>{"Organiser overview"}</Text>} title={org?.name || <Text>{"Your workspace"}</Text>} description={<Text>{"Plan the competition. Run the day. Bring your community together."}</Text>} action={<Link className="button" href={`/orgs/${orgSlug}/admin/tournaments/new`}>
            <Icon name="plus"/><Text>{"New tournament"}</Text></Link>}/>
      <div className="match-stats">
        <div className="stat">
          <strong>{tournaments.length}</strong>
          <span><Text>{"Tournaments"}</Text></span>
        </div>
        <div className="stat">
          <strong>
            {tournaments.filter((t) => t.status === "registration_open").length}
          </strong>
          <span><Text>{"Open for registration"}</Text></span>
        </div>
        <div className="stat">
          <strong>
            {tournaments.filter((t) => t.status === "in_progress").length}
          </strong>
          <span><Text>{"In progress"}</Text></span>
        </div>
      </div>
      <div className="two-column">
        <section id="tournaments" className="admin-section">
          <h2><Text>{"Your tournaments"}</Text></h2>
          {tournaments.length ? (<div>
              {tournaments.map((t) => (<div key={t.id} className="admin-tournament-row">
                  <div>
                    <Link href={`/orgs/${orgSlug}/admin/tournaments/${t.slug}`}>
                      <strong>{t.name}</strong>
                    </Link>
                    <div>
                      <StatusBadge status={t.status}/>
                    </div>
                  </div>
                  <Link className="button secondary" href={`/orgs/${orgSlug}/admin/tournaments/${t.slug}`}><Text>{"Manage"}</Text></Link>
                </div>))}
            </div>) : (<EmptyState title={<Text>{"Your first tournament starts here"}</Text>} description={<Text>{"Create a tournament, set up your competitions, and welcome your teams."}</Text>}>
              <Link className="button" href={`/orgs/${orgSlug}/admin/tournaments/new`}><Text>{"Create tournament"}</Text></Link>
            </EmptyState>)}
        </section>
        <div className="stack">
          <section className="admin-section">
            <Link href={`/orgs/${orgSlug}/admin/settings`} className="button secondary"><Text>{"Office & payments"}</Text></Link>
            <div className="flex items-center gap-3">
              <Icon name="shield"/>
              <h2><Text>{"Entry payments"}</Text></h2>
            </div>
            {org?.stripe_onboarding_complete ? (<div className="notice">
                <strong><Text>{"Stripe connected"}</Text></strong>
                <p><Text>{"Your organisation is ready to accept tournament entry fees."}</Text></p>
              </div>) : (<>
                <p className="text-sm muted">
                  {org?.stripe_account_id
                ? <Text>{"Finish your Stripe setup to start collecting entry fees."}</Text> : <Text>{"Connect Stripe to accept entry fees securely. Free tournaments are ready to go."}</Text>}
                </p>
                <ConnectStripeButton orgSlug={orgSlug}/>
              </>)}
          </section>
          <section className="admin-section">
            <p className="eyebrow !mb-0"><Text>{"Matchday ready"}</Text></p>
            <h2><Text>{"Keep the day moving"}</Text></h2>
            <p className="text-sm muted"><Text>{"Manage competitions, assign pitches, schedule kick-offs, and publish announcements from each tournament workspace."}</Text></p>
            <Link href="/matchday" className="button secondary"><Text>{"View the matchday hub"}</Text></Link>
          </section>
        </div>
      </div>
    </>);
}
