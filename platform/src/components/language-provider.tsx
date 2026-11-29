"use client";
import { createContext, useContext, useEffect, useTransition, useState, createElement, type ComponentProps, type ReactNode, type JSX } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LANGUAGES, translate, type Language, type Messages } from "@/lib/languages";
import countryNames from "@/lib/messages/countries.json";
import { setLanguage } from "@/app/language-actions";
const LanguageContext = createContext<{ locale: Language; messages: Messages }>({ locale: "en", messages: {} });
export function LanguageProvider({ locale, messages, children }: { locale: Language; messages: Messages; children: ReactNode }) {
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  return <LanguageContext value={{ locale, messages }}><div lang={locale} className="language-root">{children}</div></LanguageContext>;
}
export function LocalDate({ value, timeZone = "Europe/London", withTime = false }: { value: string | null | undefined; timeZone?: string; withTime?: boolean }) {
  const { locale } = useContext(LanguageContext);
  const t = useT();
  if (!value) return t("Date to be announced");
  return <time dateTime={value}>{new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale, {day:"numeric",month:"short",year:withTime ? undefined : "numeric", ...(withTime ? {hour:"2-digit",minute:"2-digit"} : {}),timeZone:/^\d{4}-\d{2}-\d{2}$/.test(value) ? "UTC" : timeZone}).format(new Date(value))}</time>;
}
export function LocalCountry({ code }: { code: string }) {
  const { locale } = useContext(LanguageContext);
  return (countryNames[locale] as Record<string,string>)[code] ?? code;
}
export function RoundName({ value }: { value: string }) {
  const t = useT();
  const round = value.match(/^Round (\d+)$/);
  const of = value.match(/^Round of (\d+)$/);
  return round ? t("Round {0}",[round[1]]) : of ? t("Round of {0}",[of[1]]) : t(value);
}
export function useT() {
  const { messages } = useContext(LanguageContext);
  return (source: string, values?: (string | number | null | undefined)[]) => translate(messages, source, values);
}
export function Text({ children, values }: { children: string; values?: (string | number | null | undefined)[] }) {
  return useT()(children, values);
}
export function Localized({ as, ...props }: { as: keyof JSX.IntrinsicElements; [key: string]: unknown }) {
  const t = useT();
  const translated = { ...props };
  for (const key of ["placeholder", "aria-label", "title", "alt"]) if (typeof props[key] === "string") translated[key] = t(props[key]);
  return createElement(as, translated);
}
export function LocalizedLink(props: ComponentProps<typeof Link>) {
  const t = useT();
  return <Link {...props} aria-label={props["aria-label"] ? t(props["aria-label"]) : undefined} title={props.title ? t(props.title) : undefined} />;
}
export function LanguageSelector() {
  const { locale } = useContext(LanguageContext);
  const t = useT();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);
  return <label className="language-selector">{error && <span role="alert" className="sr-only">{t("Could not change language. Please try again.")}</span>}<span className="sr-only">{t("Language")}</span><select aria-label={t("Language")} value={locale} disabled={pending} onChange={(event) => {
    const value = event.target.value;
    startTransition(async () => { try { await setLanguage(value); setError(false); router.refresh(); } catch { setError(true); } });
  }}>{Object.entries(LANGUAGES).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}</select></label>;
}
