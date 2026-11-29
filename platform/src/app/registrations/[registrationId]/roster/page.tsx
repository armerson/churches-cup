import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Suspense } from "react";
import { getRoster, getRegistrationContext } from "@/lib/rosters";
import { PageHeading, Skeleton } from "@/components/ui";
import { RosterForm } from "./roster-form";

type Props = { params: Promise<{ registrationId: string }> };

export default function RosterPage({ params }: Props) {
  return (
    <main className="page-container narrow">
      <Suspense fallback={<Skeleton cards={2} />}>
        <RosterContent params={params} />
      </Suspense>
    </main>
  );
}

async function RosterContent({ params }: Props) {
  if (!(await getCurrentUser())) redirect("/sign-in");
  const { registrationId } = await params;
  const context = await getRegistrationContext(registrationId);
  if (!context) notFound();

  const roster = await getRoster(registrationId);

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link
          href={`/tournaments/${context.orgSlug}/${context.tournamentSlug}`}
          className="text-sm underline"
        >
          {context.tournamentName}
        </Link>
        <PageHeading
          eyebrow="Matchday preparation"
          title={context.teamName}
          description="Your tournament squad"
        />
        <p className="text-sm text-zinc-500">
          Add your squad before the tournament. Saving replaces the whole list,
          so include everyone each time.
        </p>
      </div>
      <section className="form-card">
        <div className="roster-header">
          <span>PLAYER NAME</span>
          <span>SHIRT NUMBER</span>
        </div>
        <RosterForm registrationId={registrationId} roster={roster} />
      </section>
    </>
  );
}
