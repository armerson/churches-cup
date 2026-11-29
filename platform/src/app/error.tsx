"use client";
import { Text } from "@/components/language-provider";
import { EmptyState } from "@/components/ui";
export default function ErrorPage({ reset, }: {
    error: Error & {
        digest?: string;
    };
    reset: () => void;
}) {
    return (<main className="page-container narrow">
      <EmptyState icon="ball" title={<Text>{"A pause in play"}</Text>} description={<Text>{"We couldn\u2019t load this page. Please try again in a moment."}</Text>}>
        <button onClick={reset} className="button"><Text>{"Try again"}</Text></button>
      </EmptyState>
    </main>);
}
