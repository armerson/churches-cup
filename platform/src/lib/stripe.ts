import "server-only";
import Stripe from "stripe";

let client: Stripe | null = null;

// Lazily constructed so a missing key only breaks the one request that
// actually needs Stripe, not every page (consistent with how the
// Supabase placeholder URL is handled elsewhere in this scaffold).
export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    // Without this Stripe's own error ("Neither apiKey nor
    // config.authenticator provided") doesn't say which setting is missing.
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set in this deployment.");
    client = new Stripe(key);
  }
  return client;
}
