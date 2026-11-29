import Link from "next/link";
import { EmptyState } from "@/components/ui";
export default function NotFound() {
  return (
    <main className="page-container narrow">
      <EmptyState
        icon="search"
        title="This page is off the pitch"
        description="The page may have moved, or you may need to sign in with an account that has access."
      >
        <div className="flex gap-3">
          <Link href="/tournaments" className="button">
            Explore tournaments
          </Link>
          <Link href="/account" className="button secondary">
            Your account
          </Link>
        </div>
      </EmptyState>
    </main>
  );
}
