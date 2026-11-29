import { DEFAULT_REGION, type Currency } from "./regions";
export type OfficeSettings = {
  legalName: string; country: string; currency: Currency; timeZone: string;
  defaultLanguage: "en" | "es" | "sq" | "cs" | "fr";
};
export const DEFAULT_OFFICE: OfficeSettings = {
  legalName: "", country: "", currency: DEFAULT_REGION.currency,
  timeZone: "Europe/London", defaultLanguage: "en",
};
