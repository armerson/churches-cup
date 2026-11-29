"use client";
import { EmptyState } from "@/components/ui";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="page-container narrow">
      <EmptyState
        icon="ball"
        title="A pause in play"
        description="We couldn’t load this page. Please try again in a moment."
      >
        <button onClick={reset} className="button">
          Try again
        </button>
      </EmptyState>
    </main>
  );
}
