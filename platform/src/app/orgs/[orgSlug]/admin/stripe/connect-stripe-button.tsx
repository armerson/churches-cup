"use client";
import { Text } from "@/components/language-provider";
import { useActionState } from "react";
import { startStripeOnboarding } from "./actions";
export function ConnectStripeButton({ orgSlug }: {
    orgSlug: string;
}) {
    const [state, action, pending] = useActionState(startStripeOnboarding.bind(null, orgSlug), { error: null });
    return <form action={action} className="stack">
    <button type="submit" disabled={pending} className="button self-start">{pending ? <Text>{"Opening Stripe\u2026"}</Text> : <Text>{"Connect or continue with Stripe"}</Text>}</button>
    {state.error && <p role="alert" className="text-sm text-red-600">{<Text>{state.error}</Text>}</p>}
  </form>;
}
