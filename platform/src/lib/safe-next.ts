// Where to send someone after they sign in or sign up (e.g. back to the
// team invite link they followed). Only a path on this site is ever
// accepted — never another origin, a protocol-relative "//host", or a
// backslash trick some browsers normalise to one — so ?next= can't be
// used as an open redirect. Pure, so tests can load it directly.

export const AUTH_NEXT_COOKIE = "auth_next";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/auth/", "/forgot-password", "/reset-password"];

export function safeNextPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim();
  if (!value.startsWith("/") || value.length > 512) return null;
  if (value.startsWith("//") || /[\\\u0000-\u001f]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value, "https://same-origin.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "https://same-origin.invalid") return null;
  const path = url.pathname + url.search + url.hash;
  // Coming back to a sign-in page after signing in would just loop.
  if (AUTH_PAGES.some((p) => url.pathname === p.replace(/\/$/, "") || url.pathname.startsWith(p))) return null;
  return path;
}

// "/sign-in?next=..." for a link, or the bare page when there's nowhere
// to return to.
export function withNext(page: "/sign-in" | "/sign-up", next: string | null): string {
  return next ? `${page}?next=${encodeURIComponent(next)}` : page;
}
