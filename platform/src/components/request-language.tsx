import { getCurrentMemberships } from "@/lib/auth";
import { getOfficeSettings } from "@/lib/office-settings";
import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { isLanguage, languageFromHeader, type Messages } from "@/lib/languages";
import { LanguageProvider } from "./language-provider";
const dictionaries = {
  en: async () => ({} as Messages),
  es: async () => (await import("@/lib/messages/es.json")).default,
  sq: async () => (await import("@/lib/messages/sq.json")).default,
  cs: async () => (await import("@/lib/messages/cs.json")).default,
  fr: async () => (await import("@/lib/messages/fr.json")).default,
};
export async function RequestLanguage({ children }: { children: ReactNode }) {
  const preference = (await cookies()).get("tournaments-language")?.value;
  let officeLanguage;
  try { if (!isLanguage(preference)) {
    const office = (await getCurrentMemberships()).find((membership) => membership.role === "org_admin");
    if (office) officeLanguage = (await getOfficeSettings(office.orgSlug)).defaultLanguage;
  } } catch { /* Discovery remains usable if office defaults are unavailable. */ }
  const locale = isLanguage(preference) ? preference : officeLanguage ?? languageFromHeader((await headers()).get("accept-language") ?? "");
  return <LanguageProvider locale={locale} messages={await dictionaries[locale]()}>{children}</LanguageProvider>;
}
