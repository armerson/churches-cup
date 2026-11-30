import { type EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { AUTH_NEXT_COOKIE, safeNextPath } from "@/lib/safe-next";

// Support both custom token-hash email templates and standard PKCE links.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  // A sign-up started from an invite link returns there (same browser
  // only — the path is in a cookie set by signUp, re-validated here).
  const isRecovery = type === "recovery" || searchParams.get("next") === "/reset-password";
  const store = await cookies();
  const saved = isRecovery ? null : safeNextPath(store.get(AUTH_NEXT_COOKIE)?.value);
  if (saved) store.delete(AUTH_NEXT_COOKIE);
  const next = isRecovery ? "/reset-password" : saved ?? "/";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) redirect(next);
  }

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) {
      redirect(next);
    }
  }

  redirect(isRecovery
    ? "/reset-password?error=invalid-link"
    : "/sign-in?error=confirmation-failed");
}
