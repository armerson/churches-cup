import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { TeamForm } from "./team-form";
export default function NewTeamPage() {
    return (<main className="page-container narrow form-page">
      <PageHeading eyebrow={<Text>{"Your team journey"}</Text>} title={<Text>{"Create a team"}</Text>} description={<Text>{"Set up your team and you\u2019re ready to enter your next tournament."}</Text>}/>
      <Suspense fallback={<Skeleton cards={1}/>}>
        <Gate />
      </Suspense>
    </main>);
}
async function Gate() {
    return (await getCurrentUser()) ? (<div className="form-card">
      <TeamForm />
    </div>) : (<EmptyState icon="users" title={<Text>{"Let\u2019s get your team started"}</Text>} description={<Text>{"Sign in or create an account to save your team securely."}</Text>}>
      <div className="flex gap-3">
        <Link href="/sign-in" className="button"><Text>{"Sign in"}</Text></Link>
        <Link href="/sign-up" className="button secondary"><Text>{"Create account"}</Text></Link>
      </div>
    </EmptyState>);
}
