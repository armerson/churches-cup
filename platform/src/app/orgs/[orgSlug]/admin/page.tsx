import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { createClient } from "@/lib/supabase/server";
import { getOrgIdBySlug, listOrgTournaments } from "@/lib/tournaments";
import { ConnectStripeButton } from "./stripe/connect-stripe-button";
import {
  PageHeading,
  Skeleton,
  EmptyState,
  StatusBadge,
} from "@/components/ui";
import { Icon } from "@/components/icons";
type Props = { params: Promise<{ orgSlug: string }> };
export default function OrgAdminPage({ params }: Props) {
  return (
    <main className="page-container">
      <Suspense fallback={<Skeleton cards={4} />}>
        <OrgAdminContent params={params} />
      </Suspense>
    </main>
  );
}
async function OrgAdminContent({ params }: Props) {
  const { orgSlug } = await params;
  if (!(await isOrgAdmin(orgSlug))) notFound();
  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) notFound();
  const supabase = await createClient();
  const [{ data: org }, tournaments] = await Promise.all([
    supabase
      .from("organisations")
      .select("name, stripe_account_id, stripe_onboarding_complete")
      .eq("id", orgId)
      .maybeSingle(),
    listOrgTournaments(orgId),
  ]);
  return (
    <>
      <PageHeading
        eyebrow="Organiser overview"
        title={org?.name || "Your workspace"}
        description="Plan the competition. Run the day. Bring your community together."
        action={
          <Link
            className="button"
            href={`/orgs/${orgSlug}/admin/tournaments/new`}
          >
            <Icon name="plus" />
            New tournament
          </Link>
        }
      />
      <div className="match-stats">
        <div className="stat">
          <strong>{tournaments.length}</strong>
          <span>Tournaments</span>
        </div>
        <div className="stat">
          <strong>
            {tournaments.filter((t) => t.status === "registration_open").length}
          </strong>
          <span>Open for registration</span>
        </div>
        <div className="stat">
          <strong>
            {tournaments.filter((t) => t.status === "in_progress").length}
          </strong>
          <span>In progress</span>
        </div>
      </div>
      <div className="two-column">
        <section id="tournaments" className="admin-section">
          <h2>Your tournaments</h2>
          {tournaments.length ? (
            <div>
              {tournaments.map((t) => (
                <div key={t.id} className="admin-tournament-row">
                  <div>
                    <Link href={`/orgs/${orgSlug}/admin/tournaments/${t.slug}`}>
                      <strong>{t.name}</strong>
                    </Link>
                    <div>
                      <StatusBadge status={t.status} />
                    </div>
                  </div>
                  <Link
                    className="button secondary"
                    href={`/orgs/${orgSlug}/admin/tournaments/${t.slug}`}
                  >
                    Manage
                  </Link>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              title="Your first tournament starts here"
              description="Create a tournament, set up your competitions, and welcome your teams."
            >
              <Link
                className="button"
                href={`/orgs/${orgSlug}/admin/tournaments/new`}
              >
                Create tournament
              </Link>
            </EmptyState>
          )}
        </section>
        <div className="stack">
          <section className="admin-section">
            <div className="flex items-center gap-3">
              <Icon name="shield" />
              <h2>Entry payments</h2>
            </div>
            {org?.stripe_onboarding_complete ? (
              <div className="notice">
                <strong>Stripe connected</strong>
                <p>
                  Your organisation is ready to accept tournament entry fees.
                </p>
              </div>
            ) : (
              <>
                <p className="text-sm muted">
                  {org?.stripe_account_id
                    ? "Finish your Stripe setup to start collecting entry fees."
                    : "Connect Stripe to accept entry fees securely. Free tournaments are ready to go."}
                </p>
                <ConnectStripeButton orgSlug={orgSlug} />
              </>
            )}
          </section>
          <section className="admin-section">
            <p className="eyebrow !mb-0">Matchday ready</p>
            <h2>Keep the day moving</h2>
            <p className="text-sm muted">
              Manage competitions, assign pitches, schedule kick-offs, and
              publish announcements from each tournament workspace.
            </p>
            <Link href="/matchday" className="button secondary">
              View the matchday hub
            </Link>
          </section>
        </div>
      </div>
    </>
  );
}
