import { Text } from "@/components/language-provider";
import Link from "next/link";
import { EmptyState } from "./ui";
export function DiscoveryUnavailable({ error }: {
    error: unknown;
}) {
    const needsSignIn = !!error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "42501";
    return (<EmptyState icon={needsSignIn ? "user" : "trophy"} title={needsSignIn
            ? "Sign in to discover tournaments"
            : "Tournaments are taking a moment"} description={needsSignIn
            ? "Sign in to browse tournaments and access your team’s fixtures and results."
            : "We couldn’t load tournaments right now. Please try again shortly."}>
      <Link href={needsSignIn ? "/sign-in" : "/tournaments"} className="button">
        {needsSignIn ? <Text>{"Sign in"}</Text> : <Text>{"Try again"}</Text>}
      </Link>
    </EmptyState>);
}
