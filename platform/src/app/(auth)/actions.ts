"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AUTH_NEXT_COOKIE, safeNextPath } from "@/lib/safe-next";

export type AuthActionState = { error: string | null };

// Google sign-in and email confirmation leave the site and come back
// through /auth/callback or /auth/confirm, so the return path travels in
// a short-lived cookie rather than the provider's redirect URL (which
// Supabase checks against its allow-list). Same browser only: a
// confirmation link opened elsewhere just lands on the home page.
async function rememberNext(formData: FormData | undefined) {
  const next = safeNextPath(formData?.get("next"));
  const store = await cookies();
  if (next) {
    store.set(AUTH_NEXT_COOKIE, next, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 });
  } else {
    store.delete(AUTH_NEXT_COOKIE);
  }
}

export async function signInWithGoogle(
  _prevState?: AuthActionState,
  formData?: FormData,
): Promise<AuthActionState> {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!siteUrl) {
    return { error: "Google sign-in is temporarily unavailable. Please use email and password." };
  }

  // Avoid sending visitors to a raw Supabase error while a provider is offline
  // or still being configured. This endpoint exposes only public auth settings.
  try {
    const settings = await fetch(new URL("/auth/v1/settings", process.env.NEXT_PUBLIC_SUPABASE_URL!), {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
      cache: "no-store",
    });
    if (!settings.ok || !(await settings.json()).external?.google) {
      return { error: "Google sign-in isn’t available yet. Please use email and password." };
    }
  } catch {
    return { error: "Google sign-in is temporarily unavailable. Please try again or use email and password." };
  }

  await rememberNext(formData);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", siteUrl).toString(),
      skipBrowserRedirect: true,
    },
  });

  if (error || !data.url) {
    console.error("Google sign-in service error", { code: error?.code, status: error?.status });
    return { error: "Google sign-in is currently unavailable. Please use email and password or try again later." };
  }

  redirect(data.url);
}

export async function signUp(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("fullName") ?? "").trim();

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { full_name: fullName || null },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/auth/confirm`,
    },
  });

  if (error) {
    return { error: error.message };
  }

  await rememberNext(formData);
  redirect("/sign-up/check-email");
}

export async function signIn(
  _prevState: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email and password are required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    if (error.code === "email_not_confirmed") {
      return { error: "Confirm your email using the link in your inbox, then sign in." };
    }
    if (error.code === "invalid_credentials") {
      // Don't reveal whether the email is registered.
      return { error: "Incorrect email or password." };
    }
    if (error.status === 429) {
      return { error: "Too many sign-in attempts. Please wait a moment and try again." };
    }

    // Record diagnostic fields without logging credentials or session tokens.
    console.error("Sign-in service error", {
      code: error.code,
      status: error.status,
      name: error.name,
    });
    return { error: "Sign-in is temporarily unavailable. Please try again shortly." };
  }

  redirect(safeNextPath(formData.get("next")) ?? "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
