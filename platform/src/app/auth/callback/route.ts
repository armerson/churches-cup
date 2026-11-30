import { redirect } from "next/navigation";
import { type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { AUTH_NEXT_COOKIE, safeNextPath } from "@/lib/safe-next";

// The SSR client verifies the PKCE code using the initiating browser's cookie.
// Return to the path saved by signInWithGoogle (re-validated here, so a
// tampered cookie can't send anyone off-site), else the home page.
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  if (code && !searchParams.has("error")) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const store = await cookies();
      const next = safeNextPath(store.get(AUTH_NEXT_COOKIE)?.value);
      store.delete(AUTH_NEXT_COOKIE);
      redirect(next ?? "/");
    }
  }

  redirect("/sign-in?error=google-sign-in-failed");
}
