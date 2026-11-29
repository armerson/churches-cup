"use client";
import { Text, useT } from "@/components/language-provider";
import { useActionState, useState } from "react";
import { saveTournamentBranding } from "../../actions";
import type { TournamentBranding } from "@/lib/branding";
export function BrandingForm({ tournamentId, orgSlug, tournamentSlug, branding, }: {
    tournamentId: string;
    orgSlug: string;
    tournamentSlug: string;
    branding: TournamentBranding;
}) {
    const t = useT();
    const [color, setColor] = useState(branding.primaryColor);
    const [state, action, pending] = useActionState(saveTournamentBranding.bind(null, tournamentId, orgSlug, tournamentSlug), { error: null, saved: false });
    return (<form action={action} className="stack">
      <p className="text-sm muted"><Text>{"Give this tournament its own identity across discovery, overview, and the match centre."}</Text></p>
      <div className="admin-form-grid">
        <label><Text>{"Tournament colour"}</Text><input name="primaryColor" type="color" value={color} onChange={(e) => setColor(e.target.value)}/>
        </label>
        <div className="branding-preview">
          <span className="branding-swatch" style={{ background: color }}/>
          <span className="text-sm">{color.toUpperCase()}</span>
        </div>
        <label className="full"><Text>{"Cover image URL"}</Text><input name="coverImageUrl" type="url" placeholder={t("https://\u2026")} defaultValue={branding.coverImageUrl.startsWith("/")
            ? ""
            : branding.coverImageUrl}/>
          <span className="text-xs muted"><Text>{"Use a landscape image. Leave blank for the Ambassadors team photo."}</Text></span>
        </label>
        <label className="full"><Text>{"Tournament logo URL"}</Text><input name="logoUrl" type="url" placeholder={t("https://\u2026")} defaultValue={branding.logoUrl}/>
          <span className="text-xs muted"><Text>{"Optional. Use a square or transparent image."}</Text></span>
        </label>
      </div>
      {state.error && (<p className="text-sm text-red-600" role="alert">
          {<Text>{state.error}</Text>}
        </p>)}
      {state.saved && (<p role="status" className="text-sm text-green-700"><Text>{"Tournament branding saved."}</Text></p>)}
      <button disabled={pending} className="button self-start" type="submit">
        {pending ? <Text>{"Saving\u2026"}</Text> : <Text>{"Save branding"}</Text>}
      </button>
    </form>);
}
