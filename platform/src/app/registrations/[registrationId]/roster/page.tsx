import { Text } from "@/components/language-provider";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { Suspense } from "react";
import { getRoster, getRegistrationContext } from "@/lib/rosters";
import { PageHeading, Skeleton } from "@/components/ui";
import { RosterForm } from "./roster-form";
type Props = {
    params: Promise<{
        registrationId: string;
    }>;
};
export default function RosterPage({ params }: Props) {
    return (<main className="page-container narrow">
      <Suspense fallback={<Skeleton cards={2}/>}>
        <RosterContent params={params}/>
      </Suspense>
    </main>);
}
async function RosterContent({ params }: Props) {
    if (!(await getCurrentUser()))
        redirect("/sign-in");
    const { registrationId } = await params;
    const context = await getRegistrationContext(registrationId);
    if (!context)
        notFound();
    const roster = await getRoster(registrationId);
    return (<>
      <div className="flex flex-col gap-1">
        <Link href={`/tournaments/${context.orgSlug}/${context.tournamentSlug}`} className="text-sm underline">
          {context.tournamentName}
        </Link>
        <PageHeading eyebrow={<Text>{"Matchday preparation"}</Text>} title={context.teamName} description={<Text>{"Your tournament squad"}</Text>}/>
        <p className="text-sm text-zinc-500"><Text>{"Add your squad before the tournament. Saving replaces the whole list, so include everyone each time."}</Text></p>
      </div>
      <section className="form-card">
        <div className="roster-header">
          <span><Text>{"PLAYER NAME"}</Text></span>
          <span><Text>{"SHIRT NUMBER"}</Text></span>
        </div>
        <RosterForm registrationId={registrationId} roster={roster}/>
      </section>
    </>);
}
