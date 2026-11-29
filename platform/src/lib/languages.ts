export const LANGUAGES = { en: "English", es: "Español", sq: "Shqip", cs: "Čeština", fr: "Français" } as const;
export type Language = keyof typeof LANGUAGES;
export type Messages = Record<string, string>;
export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(LANGUAGES, value);
}
export function languageFromHeader(header: string): Language {
  const choices = header.split(",").map((item, index) => {
    const [tag, quality] = item.trim().split(";");
    const raw = quality?.match(/^q=([0-9.]+)$/)?.[1];
    return { language: tag.toLowerCase().split("-")[0], quality: raw ? Number(raw) : 1, index };
  }).filter((choice) => choice.quality > 0).sort((a, b) => b.quality - a.quality || a.index - b.index);
  return choices.find((choice) => isLanguage(choice.language))?.language as Language ?? "en";
}
export function translate(messages: Messages, source: string, values: (string | number | null | undefined)[] = []): string {
  const key = source.replace(/\s+/g, " ").trim();
  const result = messages[key] ?? key;
  return (source.startsWith(" ") ? " " : "") + result.replace(/\{(\d+)\}/g, (_, index) => String(values[Number(index)] ?? "")) + (source.endsWith(" ") ? " " : "");
}
