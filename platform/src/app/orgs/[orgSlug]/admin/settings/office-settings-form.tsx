"use client";
import { LocalCountry, Text, useT } from "@/components/language-provider";
import { useActionState } from "react";
import type { OfficeSettings } from "@/lib/office-defaults";
import { COUNTRY_CODES, CURRENCIES, TIME_ZONES } from "@/lib/regions";
import { saveOfficeSettings } from "./actions";
export function OfficeSettingsForm({ orgSlug, settings }: {
    orgSlug: string;
    settings: OfficeSettings;
}) {
    const t = useT();
    const [state, action, pending] = useActionState(saveOfficeSettings.bind(null, orgSlug), { error: null, saved: false });
    return <form action={action} className="stack">
    <label><Text>{"Legal organisation name"}</Text><input name="legalName" required maxLength={200} defaultValue={settings.legalName} autoComplete="organization"/></label>
    <div className="admin-form-grid">
      <label><Text>{"Legal country"}</Text><select name="country" aria-label={t("Legal country")} required defaultValue={settings.country}><option value=""><Text>{"Choose a country"}</Text></option>{COUNTRY_CODES.map((code) => <option key={code} value={code}>{<LocalCountry code={code}/>}</option>)}</select></label>
      <label><Text>{"Default entry currency"}</Text><select name="currency" aria-label={t("Default entry currency")} defaultValue={settings.currency}>{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
      <label><Text>{"Default time zone"}</Text><select name="timeZone" aria-label={t("Default time zone")} defaultValue={settings.timeZone}>{TIME_ZONES.map((zone) => <option key={zone}>{zone}</option>)}</select></label>
      <label><Text>{"Default language"}</Text><select name="defaultLanguage" defaultValue={settings.defaultLanguage}><option value="en"><Text>{"English"}</Text></option><option value="es"><Text>{"Espa\u00F1ol"}</Text></option><option value="sq"><Text>{"Shqip"}</Text></option><option value="cs"><Text>{"\u010Ce\u0161tina"}</Text></option><option value="fr"><Text>{"Fran\u00E7ais"}</Text></option></select></label>
    </div>
    <p className="notice text-sm"><Text>{"Use the country where your national office\u2019s legal organisation is registered. Tournament host countries can be different. These defaults apply to new tournaments; existing tournament settings and payments stay unchanged."}</Text></p>
    {state.error && <p role="alert" className="text-sm text-red-600">{<Text>{state.error}</Text>}</p>}
    {state.saved && <p role="status" className="text-sm text-green-700"><Text>{"National-office settings saved."}</Text></p>}
    <button className="button self-start" disabled={pending}>{pending ? <Text>{"Saving\u2026"}</Text> : <Text>{"Save office settings"}</Text>}</button>
  </form>;
}
