"use server";
import { redirect } from "next/navigation";
import { getStripeOnboardingUrl } from "@/lib/stripe-onboarding";
export async function startStripeOnboarding(orgSlug: string, _previous: { error: string | null } = { error: null }): Promise<{ error: string | null }> {
  const result = await getStripeOnboardingUrl(orgSlug);
  if (result.error || !result.url) return { error: result.error ?? "Could not start payment onboarding." };
  redirect(result.url);
}
