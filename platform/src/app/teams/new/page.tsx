import Link from "next/link";
import { Suspense } from "react";
import { getCurrentUser } from "@/lib/auth";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { TeamForm } from "./team-form";
export default function NewTeamPage() {
  return (
    <main className="page-container narrow form-page">
      <PageHeading
        eyebrow="Your team journey"
        title="Create a team"
        description="Set up your team and you’re ready to enter your next tournament."
      />
      <Suspense fallback={<Skeleton cards={1} />}>
        <Gate />
      </Suspense>
    </main>
  );
}
async function Gate() {
  return (await getCurrentUser()) ? (
    <div className="form-card">
      <TeamForm />
    </div>
  ) : (
    <EmptyState
      icon="users"
      title="Let’s get your team started"
      description="Sign in or create an account to save your team securely."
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
}
