"use client";
import { useActionState, useState } from "react";
import { saveTournamentBranding } from "../../actions";
import type { TournamentBranding } from "@/lib/branding";
export function BrandingForm({
  tournamentId,
  orgSlug,
  tournamentSlug,
  branding,
}: {
  tournamentId: string;
  orgSlug: string;
  tournamentSlug: string;
  branding: TournamentBranding;
}) {
  const [color, setColor] = useState(branding.primaryColor);
  const [state, action, pending] = useActionState(
    saveTournamentBranding.bind(null, tournamentId, orgSlug, tournamentSlug),
    { error: null, saved: false },
  );
  return (
    <form action={action} className="stack">
      <p className="text-sm muted">
        Give this tournament its own identity across discovery, overview, and
        the match centre.
      </p>
      <div className="admin-form-grid">
        <label>
          Tournament colour
          <input
            name="primaryColor"
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
        </label>
        <div className="branding-preview">
          <span className="branding-swatch" style={{ background: color }} />
          <span className="text-sm">{color.toUpperCase()}</span>
        </div>
        <label className="full">
          Cover image URL
          <input
            name="coverImageUrl"
            type="url"
            placeholder="https://…"
            defaultValue={
              branding.coverImageUrl.startsWith("/")
                ? ""
                : branding.coverImageUrl
            }
          />
          <span className="text-xs muted">
            Use a landscape image. Leave blank for the Ambassadors team photo.
          </span>
        </label>
        <label className="full">
          Tournament logo URL
          <input
            name="logoUrl"
            type="url"
            placeholder="https://…"
            defaultValue={branding.logoUrl}
          />
          <span className="text-xs muted">
            Optional. Use a square or transparent image.
          </span>
        </label>
      </div>
      {state.error && (
        <p className="text-sm text-red-600" role="alert">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="text-sm text-green-700">
          Tournament branding saved.
        </p>
      )}
      <button disabled={pending} className="button self-start" type="submit">
        {pending ? "Saving…" : "Save branding"}
      </button>
    </form>
  );
}
