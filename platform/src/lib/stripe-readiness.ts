import type Stripe from "stripe";
// This live integration uses v1 connected accounts. Destination-charge
// recipients need active transfers and payouts, not card acceptance.
export function isStripeRecipientReady(account: Pick<Stripe.Account, "capabilities" | "payouts_enabled" | "requirements">): boolean {
  return account.capabilities?.transfers === "active" && account.payouts_enabled === true && !account.requirements?.disabled_reason;
}
