"use client";
import { LocalCountry, Text, useT } from "@/components/language-provider";
import { useEffect, useRef } from "react";
import { useActionState } from "react";
import { createTournament, type CreateTournamentFormState, } from "../../actions";
import { COUNTRY_CODES, CURRENCIES, TIME_ZONES } from "@/lib/regions";
import { DEFAULT_OFFICE, type OfficeSettings } from "@/lib/office-defaults";
import type { TournamentTemplate } from "@/lib/tournaments";
import type { TournamentType } from "@/lib/playing-sessions";
import { SessionsFieldset } from "./sessions-fieldset";
const initialState: CreateTournamentFormState = { error: null };
// Everything except isPublic (a checkbox, handled separately below).
const FIELD_NAMES = [
    "name",
    "format",
    "ageCategory",
    "maxTeams",
    "startsAt",
    "endsAt",
    "venueName",
    "venueAddress",
    "entryFee",
    "matchFee",
    "country",
    "currency",
    "timeZone",
    "registrationClosesAt",
    "websiteRegistrationOpensAt",
    "appRegistrationOpensAt",
] as const;
function draftKey(orgSlug: string) {
    return `new-tournament-draft:${orgSlug}`;
}
// sessionStorage, not React state — deliberately. This app's Cache
// Components setup can remount this form after a failed submission (the
// router refresh that follows a server action can re-suspend the
// Suspense boundary this form lives in), which resets any in-component
// state, including useActionState's own. Reading/writing the browser
// itself is the one thing that survives that remount.
function readDraft(orgSlug: string): Record<string, string> | null {
    try {
        const raw = sessionStorage.getItem(draftKey(orgSlug));
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
function writeDraft(orgSlug: string, form: HTMLFormElement) {
    try {
        const data = new FormData(form);
        const draft: Record<string, string> = {};
        for (const name of FIELD_NAMES)
            draft[name] = String(data.get(name) ?? "");
        draft.isPublic = data.get("isPublic") === "on" ? "on" : "";
        sessionStorage.setItem(draftKey(orgSlug), JSON.stringify(draft));
    }
    catch {
        // Private browsing / storage disabled — the form still works, it just
        // can't protect against a lost submission.
    }
}
function clearDraft(orgSlug: string) {
    try {
        sessionStorage.removeItem(draftKey(orgSlug));
    }
    catch {
        // ignore
    }
}
function applyDraft(form: HTMLFormElement, draft: Record<string, string>) {
    for (const name of FIELD_NAMES) {
        const el = form.elements.namedItem(name) as HTMLInputElement | null;
        if (el && draft[name])
            el.value = draft[name];
    }
    const isPublicEl = form.elements.namedItem("isPublic") as HTMLInputElement | null;
    if (isPublicEl && draft.isPublic !== undefined)
        isPublicEl.checked = draft.isPublic === "on";
}
export function NewTournamentForm({ orgSlug, templates, defaults = DEFAULT_OFFICE, tournamentType = "single_day", }: {
    orgSlug: string;
    templates: TournamentTemplate[];
    defaults?: OfficeSettings;
    tournamentType?: TournamentType;
}) {
    const t = useT();
    const boundAction = createTournament.bind(null, orgSlug);
    const [state, formAction, pending] = useActionState(boundAction, initialState);
    const formRef = useRef<HTMLFormElement>(null);
    // Restore on every mount — covers a genuine fresh page load (nothing to
    // restore, no-op) and a remount caused by the error round-trip alike.
    useEffect(() => {
        const form = formRef.current;
        if (!form)
            return;
        const draft = readDraft(orgSlug);
        if (draft)
            applyDraft(form, draft);
    }, [orgSlug]);
    // The most recent server-confirmed snapshot of what was submitted —
    // re-apply and re-persist it too, in case this render is itself about
    // to be torn down by another refresh.
    useEffect(() => {
        const form = formRef.current;
        if (!form || !state.values)
            return;
        const v = state.values;
        applyDraft(form, {
            name: v.name,
            format: v.format,
            ageCategory: v.ageCategory,
            maxTeams: v.maxTeams,
            startsAt: v.startsAt,
            endsAt: v.endsAt,
            venueName: v.venueName,
            venueAddress: v.venueAddress,
            entryFee: v.entryFee,
            matchFee: v.matchFee,
            country: v.country, currency: v.currency, timeZone: v.timeZone,
            registrationClosesAt: v.registrationClosesAt,
            websiteRegistrationOpensAt: v.websiteRegistrationOpensAt,
            appRegistrationOpensAt: v.appRegistrationOpensAt,
            isPublic: v.isPublic ? "on" : "",
        });
        writeDraft(orgSlug, form);
    }, [state.values, orgSlug]);
    return (<form ref={formRef} action={formAction} onChange={(e) => writeDraft(orgSlug, e.currentTarget)} className="flex flex-col gap-5">
      <input type="hidden" name="tournamentType" value={tournamentType}/>
      {templates.length > 0 && (<label className="flex flex-col gap-1 text-sm"><Text>{"Copy settings from an existing tournament"}</Text><select defaultValue="" className="rounded border border-zinc-300 px-2 py-1" onChange={(e) => {
                const template = templates.find((t) => t.id === e.target.value);
                const form = formRef.current;
                if (!template || !form)
                    return;
                applyDraft(form, {
                    format: template.format,
                    ageCategory: template.ageCategory,
                    maxTeams: template.maxTeams,
                    venueName: template.venueName,
                    venueAddress: template.venueAddress,
                    entryFee: template.entryFee,
                    country: template.country, currency: template.currency, timeZone: template.timeZone,
                    isPublic: template.isPublic ? "on" : "",
                });
                writeDraft(orgSlug, form);
                (form.elements.namedItem("name") as HTMLInputElement | null)?.focus();
            }}>
            <option value=""><Text>{"\u2014 start from scratch \u2014"}</Text></option>
            {templates.map((t) => (<option key={t.id} value={t.id}>
                {t.name}
              </option>))}
          </select>
          <span className="text-xs text-zinc-400"><Text>{"Copies format, age category, venue, max teams, entry fee and public/private \u2014 not dates or registration windows, which you'll want to set fresh. Give the new tournament its own name below, e.g. \"Churches Cup 2027\"."}</Text></span>
        </label>)}

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400"><Text>{"Basics"}</Text></legend>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Name"}</Text><input name="name" type="text" required className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Format"}</Text><input name="format" type="text" placeholder={t("e.g. churches_cup, five_a_side, adult_11_a_side")} className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Age category"}</Text><input name="ageCategory" type="text" placeholder={t("e.g. Adult, U16, Open")} className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Max teams"}</Text><input name="maxTeams" type="number" min={1} className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input name="isPublic" type="checkbox" defaultChecked/><Text>{"Public (visible on the tournament discovery page)"}</Text></label>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400"><Text>{"Dates & venue"}</Text></legend>
        {/* Multi-day tournaments take their start/end from the playing
            days listed below, so there's nothing to enter here. */}
        {tournamentType !== "multi_day" && (<div className="flex gap-3">
          <label className="flex flex-1 flex-col gap-1 text-sm">{tournamentType === "weekly" ? <Text>{"Season starts"}</Text> : <Text>{"Starts"}</Text>}<input name="startsAt" type="date" required={tournamentType === "weekly"} className="rounded border border-zinc-300 px-3 py-2"/>
          </label>
          {/* A weekly season has no end date up front — it's set from the
              last scheduled game when a schedule is published. */}
          {tournamentType !== "weekly" && (<label className="flex flex-1 flex-col gap-1 text-sm"><Text>{"Ends"}</Text><input name="endsAt" type="date" className="rounded border border-zinc-300 px-3 py-2"/>
          </label>)}
        </div>)}
        {tournamentType === "weekly" && (<p className="text-xs muted"><Text>{"The season's end date is set automatically from the last game once you publish the fixtures."}</Text></p>)}
        <label className="flex flex-col gap-1 text-sm"><Text>{"Venue name"}</Text><input name="venueName" type="text" className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Venue address"}</Text><input name="venueAddress" type="text" className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
      </fieldset>

      {tournamentType !== "single_day" && (<SessionsFieldset orgSlug={orgSlug} tournamentType={tournamentType}/>)}

      <fieldset className="stack">
        <legend className="font-semibold"><Text>{"Country & local settings"}</Text></legend>
        <div className="admin-form-grid">
          <label><Text>{"Host country"}</Text><select aria-label={t("Host country")} name="country" defaultValue={defaults.country || "GB"}>{COUNTRY_CODES.map((code) => <option key={code} value={code}>{<LocalCountry code={code}/>}</option>)}</select></label>
          <label><Text>{"Time zone"}</Text><select aria-label={t("Time zone")} name="timeZone" defaultValue={defaults.timeZone}>{TIME_ZONES.map((zone) => <option key={zone} value={zone}>{zone.replaceAll("_", " ")}</option>)}</select></label>
          <label><Text>{"Entry currency"}</Text><select aria-label={t("Entry currency")} name="currency" defaultValue={defaults.currency}>{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</select></label>
        </div>
        <p className="text-sm muted"><Text>{"All registration and fixture times use this event\u2019s time zone. Entry currency is fixed when you create the tournament. Payment availability depends on your organisation\u2019s connected Stripe account; free events do not need Stripe."}</Text></p>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-400"><Text>{"Entry & registration"}</Text></legend>
        <label className="flex flex-col gap-1 text-sm">{tournamentType === "weekly" ? <Text>{"Entry deposit to hold a place (non-refundable; paid online when registering; blank or 0 for none)"}</Text> : <Text>{"Entry fee (in the selected currency; leave blank or 0 for free)"}</Text>}<input name="entryFee" type="number" min={0} step="0.01" className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        {tournamentType === "weekly" && (<label className="flex flex-col gap-1 text-sm"><Text>{"Match fee per team, per game (paid on the night; leave blank if none)"}</Text><input name="matchFee" type="number" min={0} step="0.01" className="rounded border border-zinc-300 px-3 py-2"/>
          </label>)}
        <label className="flex flex-col gap-1 text-sm"><Text>{"Registration closes"}</Text><input name="registrationClosesAt" type="datetime-local" className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"Website registration opens"}</Text><input name="websiteRegistrationOpensAt" type="datetime-local" className="rounded border border-zinc-300 px-3 py-2"/>
        </label>
        <label className="flex flex-col gap-1 text-sm"><Text>{"App-exclusive registration opens"}</Text><input name="appRegistrationOpensAt" type="datetime-local" className="rounded border border-zinc-300 px-3 py-2"/>
          <span className="text-xs text-zinc-400"><Text>{"Leave both blank for registration to open immediately once you publish."}</Text></span>
        </label>
      </fieldset>

      {state.error && (<p role="alert" className="text-sm text-red-600">
          {<Text>{state.error}</Text>}
        </p>)}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="rounded bg-zinc-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
          {pending ? <Text>{"Creating\u2026"}</Text> : <Text>{"Create tournament"}</Text>}
        </button>
        <button type="button" onClick={() => {
            clearDraft(orgSlug);
            formRef.current?.reset();
        }} className="text-xs text-zinc-400 underline"><Text>{"Clear form"}</Text></button>
      </div>
    </form>);
}
