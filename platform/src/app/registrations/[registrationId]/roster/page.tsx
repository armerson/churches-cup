import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getRoster, getRegistrationContext } from "@/lib/rosters";
import { RosterForm } from "./roster-form";

type Props = { params: Promise<{ registrationId: string }> };

export default function RosterPage({ params }: Props) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 p-8">
      <Suspense fallback={<p className="text-sm text-zinc-400">Loading…</p>}>
        <RosterContent params={params} />
      </Suspense>
    </main>
  );
}

async function RosterContent({ params }: Props) {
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
          &larr; {context.tournamentName}
        </Link>
        <h1 className="text-xl font-semibold">Team sheet — {context.teamName}</h1>
        <p className="text-sm text-zinc-500">
          Add your squad before the tournament. Saving replaces the whole list, so include
          everyone each time.
        </p>
      </div>
      <RosterForm registrationId={registrationId} roster={roster} />
    </>
  );
}
