# Ambassadors Tournaments interface

The shared web interface uses the existing Next.js, Supabase/RLS, server actions, Stripe and PWA architecture. The legacy app at the repository root is unchanged.

## Foundations

`src/app/globals.css` defines the palette, typography, spacing, responsive layouts, focus states, reduced motion, forms and component styles. Ambassadors blue is `#274296`, navy is `#0d1c36`, body text is `#14213b`, and secondary text is `#5c687d`. Forms use 16px inputs and visible keyboard focus. Mobile navigation respects the device safe area.

`src/components` holds the shared shell, icons, headings, skeletons, empty states, tournament identity/cards, match cards, filtering, and account/registration summaries. Organisers get a desktop sidebar and responsive dashboard rather than the public mobile navigation.

The crest and team photo in `public/brand` are optimised copies of the existing Ambassadors FC assets from the club website. They are the defaults, not representations of a particular tournament edition.

## Tournament identity

Organisers can edit branding in their tournament workspace. The existing `tournaments.settings` JSON object stores:

```json
{"branding":{"primaryColor":"#274296","coverImageUrl":"https://example.org/cover.webp","logoUrl":"https://example.org/logo.png"}}
```

Blank images use the platform defaults. Image URLs are restricted to HTTPS (trusted local asset paths are supported when reading). Colours must be six-digit hex values. Other settings keys are preserved. Writes use the existing organisation gate and the normal RLS-respecting client, with explicit tournament identity checks; no new service-role path or permission grant is introduced. Colour accents sit below a fixed dark overlay so custom branding does not reduce text contrast.

## Matchday

The match centre provides Matches, Standings, Knockout and Scorers views, including direct `#standings`, `#groups` (legacy alias), `#knockout` and `#scorers` links. Match filters cover team/group search, competition, pitch and the manager's own teams. The bracket keeps library round order, with horizontal scrolling on small screens. Existing result submission, confirmation, dispute, penalty, goalscorer and scheduling actions are retained.

Score refresh runs every 30 seconds while visible and online; it pauses while a match control has focus, and users can disable it or refresh manually. No match is labelled live without a corresponding data state. Unplayed teams are included at zero in the *display* of the standings; ranking and progression logic is unchanged.

Loading, authentication, registration, roster, payment, unavailable, missing-page and offline states share the same visual system. Failed discovery reads are distinguished from a genuinely empty tournament list. Public browsing uses column-level anonymous SELECT grants and restrictive RLS policies from `20261129075449_public_tournament_browsing.sql`. Only public, published tournaments and their confirmed entrant names/results are exposed. Draft/private/archived events, suppressed results, contacts, squads, payments and internal score notes stay protected. The interface retains a clear unavailable state for environments where the migration has not yet been applied.
