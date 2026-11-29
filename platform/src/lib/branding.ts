export type TournamentBranding = {
  primaryColor: string;
  coverImageUrl: string;
  logoUrl: string;
};
export const DEFAULT_BRANDING: TournamentBranding = {
  primaryColor: "#274296",
  coverImageUrl: "/brand/tournament-action.webp",
  logoUrl: "",
};
export function safeImageUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  if (/^\/(?!\/)[a-zA-Z0-9/_.-]+$/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
export function readBranding(settings: unknown): TournamentBranding {
  const raw =
    settings && typeof settings === "object" && "branding" in settings
      ? settings.branding
      : null;
  const b = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  return {
    primaryColor:
      typeof b.primaryColor === "string" &&
      /^#[\da-fA-F]{6}$/.test(b.primaryColor)
        ? b.primaryColor
        : DEFAULT_BRANDING.primaryColor,
    coverImageUrl:
      b.coverImageUrl === "/brand/ambassadors-team.webp"
        ? DEFAULT_BRANDING.coverImageUrl
        : safeImageUrl(b.coverImageUrl) || DEFAULT_BRANDING.coverImageUrl,
    logoUrl: safeImageUrl(b.logoUrl),
  };
}
