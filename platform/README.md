This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Tournament date and timings

Organisers can edit **Date & timings** at the top of a tournament workspace:
start/end dates, overall event start/finish, group and knockout start dates/times,
and separate match lengths and turnaround gaps for each stage. The plan is saved
in the existing `tournaments.settings.schedule` JSON; it preserves branding and
other settings and uses the existing authenticated/RLS update path. No migration
is required. Saving a plan never moves already-generated fixtures. Generate
fixtures, choose pitches, then apply each stage's scheduling tool, which uses
the saved plan as its defaults. Values can be overridden for an individual pass.

The tournament overview and match centre show a prominent date/timing summary;
discovery cards show the event window, and each match shows its actual kickoff
and known finish time even when no pitch has been assigned. Missing values are
explicitly marked as unconfirmed. All displayed and entered times are UK time;
schedulers convert those wall times to UTC using Europe/London, including BST.

## Tournament photography

The app uses supplied tournament photos, exported as 1920px-wide WebP images
with camera metadata removed: `DSC_0226.JPG` for the home hero,
`DSC_0295.JPG` for default tournament covers, and `DSC_0351.JPG` for the
sign-in/account screens. Assets live in `public/brand/tournament-*.webp`.
Tournament-specific custom covers still take precedence. The former default
`ambassadors-team.webp` path remains a compatibility alias to the new action
photo; saved branding that used it resolves to the new default URL.

## Production authentication

For the Churches Cup deployment, set `NEXT_PUBLIC_SITE_URL` in Vercel to
`https://events.ambassadorsfc.org`.

In the same Supabase project's Authentication → URL Configuration, set:

- Site URL: `https://events.ambassadorsfc.org`
- Redirect URLs: `https://events.ambassadorsfc.org/reset-password` and
  `https://events.ambassadorsfc.org/auth/confirm`

Keep any development redirect URLs needed for local work. New reset requests
can be made at `/forgot-password`. Open app-requested reset emails in the
browser that requested them (PKCE). Dashboard-generated recovery emails return
to the Site URL and are forwarded to the reset page with their session tokens
kept in the URL fragment until they are exchanged into cookies. The app removes
the fragment before rendering the password form.

After changing Supabase's Site URL, request a fresh reset email: links already
sent still contain their original redirect address.

### Google sign-in

The sign-in and sign-up screens share a Google OAuth button. It uses the
existing Supabase SSR session and PKCE cookies, with `/auth/callback` exchanging
the code. Email/password and password recovery remain available.

To activate it for production:

1. In Google Auth Platform, configure an external audience (production access,
   not just test users), app branding, and only `openid`, email and profile scopes.
2. Create a Web application OAuth client with origin
   `https://events.ambassadorsfc.org` and redirect URI
   `https://kkigurysecyxnatjebxg.supabase.co/auth/v1/callback`.
3. Enter the client ID and secret in Supabase → Authentication → Sign In /
   Providers → Google, then enable the provider. Keep nonce and email checks on.
   The secret belongs in Supabase, never in source or `NEXT_PUBLIC_` variables.
4. Add `https://events.ambassadorsfc.org/auth/callback` to Supabase's allowed
   redirect URLs, alongside the existing confirmation and recovery URLs.
5. Test a fresh Google sign-in and an existing account with the same verified
   email, then verify logout and email/password sign-in still work.

Until the provider is enabled, the button explains that Google sign-in is
unavailable and leaves the email form usable. No database permissions change.

## Push notifications

Apply `supabase/migrations/20261129100000_push_subscriptions.sql` in the
hosted project's SQL Editor, then generate a VAPID keypair for this
environment with `npx web-push generate-vapid-keys` and set
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` in
Vercel (see `.env.local.example`). Never reuse a keypair across
environments — the public key is what every subscribed browser's push
registration is tied to, so rotating it invalidates existing
subscriptions.

## Promotions (configurable promo section)

Apply `supabase/migrations/20261129150000_promotions.sql` in the hosted
project's SQL Editor. There's no UI to create the first platform admin —
insert it by hand:

```sql
insert into platform_admins (user_id)
values ('<the user's id from auth.users>');
```

Once that row exists, that user can manage promotions at
`/platform-admin/promotions`.

## Team creation permissions

If the existing hosted schema reports `permission denied for table teams`,
apply `supabase/migrations/20261128091741_team_creation_api_grants.sql` in that
project's SQL Editor. It grants the operations used by team creation/listing
while retaining RLS and rejecting a forged team owner. Do not rerun the full
combined installer on an existing database.

Knockout generation and progression also require the backend service-role
grants in `supabase/migrations/20261128202507_knockout_server_grants.sql`.
This migration leaves browser roles unable to write `bracket_stages`; only
the existing server-side generation, progression and cleanup paths use it.

## Public tournament browsing

Apply `supabase/migrations/20261129075449_public_tournament_browsing.sql` to enable signed-out discovery and match-centre reads. This grants SELECT on the named public columns only, with RLS still enabled. Anonymous visitors see public tournaments in registration-open, in-progress or completed status, confirmed entrant team names and confirmed scores. Existing suppression rules hide protected fixtures/results. Private events, drafts, archived events, contacts, rosters, payments, user identifiers and internal dispute notes are not exposed. Signed-in manager and organiser access is unchanged.

A tournament must be published from its organiser workspace before it appears in public discovery. The permission migration does not publish or alter tournament records. Verified against a fresh local database with explicit anonymous and authenticated roles, including successful public joins/counts, rejected private-column reads and writes, and retained organiser/manager access.

## Tournament rehearsal and regression checks

Run `npm test` for the group-completion and fixture-read regression checks. Knockout calculations read only the data they use, so their backend role does not need access to display-only pitch labels. Group completion counts all generated entrants and round-robin pairs, including unplayed matches, before allowing qualification.

A disposable local Postgres rehearsal exercised 32 real free registrations and squads, 48 group score submissions/confirmations through the server actions, automatic Cup/Plate generation after the last group result, Shield generation after the Cup first round, and all 85 fixtures through three penalty-decided finals. Public/private role checks were verified separately; no live tournament results were changed by the rehearsal.


## Fixture spacing and international events

In **Date & timings**, choose the event time zone and set a minimum team rest
for groups and knockouts. The default is 20 minutes from the final whistle to
the next kickoff. Pitch turnaround is a separate setting. Save the plan, then
apply it with the fixture scheduling tools. Teams get recovery breaks even
when pitches are available; other games fill those slots where possible.
Completed matches and unselected competitions keep their times. Knockout
rounds wait for feeder games and recovery, including undecided teams.

Manual pitch/time changes reject conflicts. If the safe schedule overruns the
chosen event finish, add pitches or revise the plan. Existing bookings without
a match length need that length entered before availability can be checked.
Bulk scheduling still persists individual rows: a database failure partway
through reports that some times may have saved and asks for a refresh/reapply.

New tournaments also offer host country, entry currency and time zone. Public
discovery can filter by country. Currency is fixed on creation, displayed on
entry fees, and used consistently by Checkout/payment records. Existing events
keep GBP and UK time. Country is the event location, not a change to the
organising organisation's legal entity or connected Stripe account. Payment
availability remains dependent on that account and Stripe's supported markets.
No new database migration is required. Interface translations and national-office
onboarding are separate forthcoming work.

## Review notes — 29 November 2026

The scheduling/regional-settings release passed tests, typecheck, lint, the
production build and responsive rendering checks. Live public page reads
(home, tournaments, matchday, sign-in/up, community, teams and account) all
returned 200 without the application error boundary. Signed-out database
checks verified the match-length, competition suppression and junior columns.

Review fixes in this release: public team profiles no longer request the
private `teams.created_by` column anonymously; failed notification-preference
updates restore their previous values and report an error; junior scorer
leaderboards shorten display names without merging different full names.

Resolved in the security/internationalisation release:

- Live `team_profiles`, `team_follows` and `notification_preferences` are
  installed. Public follower counts are separate from private individual
  follows/preferences; only team managers can edit profiles.
- Browser fixture readers use `get_fixture_scorers`, which enforces visibility
  and junior first-name redaction in Postgres. Opaque scorer IDs preserve
  separate totals for juniors sharing a first name. Only authorised managers
  and organisers receive full names for editing. Browser roles cannot select
  the raw scorer columns; stored names and results are retained. Organiser
  saves use separate RLS-protected INSERT/UPDATE operations, because Postgres
  upsert would also require read access to the excluded scorer columns.
- English, Spanish, Albanian and Czech cover navigation, public discovery,
  authentication, team management, matchday and organiser forms. The header
  selector persists a validated cookie, with browser-language negotiation and
  national-office defaults for office admins. URLs and OAuth callbacks stay
  unchanged. User content is not machine-translated.
- Office admins configure their legal entity/country, default currency, time
  zone and language under **Office & payments**. New events inherit regional
  defaults. Stripe onboarding validates country availability, reuses existing
  accounts and keeps verification/bank details on Stripe. Checkout verifies
  live transfer/payout readiness before reserving a place. Unsupported offices
  can still organise free events.

Validation: 55 application tests; real Postgres anonymous, unrelated-user,
manager and office-admin role tests (`tests/sql/privacy-and-office.sql`);
TypeScript, lint, production build; populated screen rendering and browser
language-switch/mobile-layout checks. Run the SQL test only against a disposable
Postgres database whose name contains `test`; it rolls back its fixtures.
Live post-deploy checks confirmed raw scorer-column denial, the protected RPC,
all four language pages, and notification-preference saving after a reload
(original user choices restored).
Real cross-border charges, new bank onboarding and live fixture writes were
not performed. Office defaults do not replace Stripe’s country-specific
verification or guarantee payout eligibility.


## Weekly league setup follow-up

Weekly creation now explicitly supports one league, multiple groups or named
divisions (1–26, with at least two teams per group). The structure is stored
in the existing `settings.leagueSetup` JSON; no new database permissions or
schema changes are required. Confirmed teams are assigned to their group or
division before round-robin fixtures are generated. Recorded/previously
generated fixtures are never silently replaced.

The organiser timing form hides the weekly end date and daily/stage starts
owned by playing sessions. Timing edits do not write the computed `ends_at`;
publishing a session schedule remains responsible for the season end. Weekly
and multi-day dashboards use the playing-session scheduler rather than showing
conflicting legacy scheduling forms. Country display names are shared static
translations so browser/Node internationalisation differences cannot remount
and reset these forms during hydration.

Verified with 80 tests, typecheck, lint and production build, plus a local
browser preview using synthetic teams: 390px layout without overflow, three
groups, custom division names, team assignments, a single league, draft
restoration and no editable end-date fields. No live fixtures were changed.


## Registration-first structure planning

All new event types default to **Decide after registration**. An organiser can
choose a provisional league, groups or named divisions at creation, but team
counts are not required to open registration. Public pages explain that the
format is provisional until fixtures exist; legacy events are unchanged.

The fixture planner uses confirmed registrations to suggest balanced group sizes
and shows round-robin match totals and games per team, including uneven groups
and home-and-away legs. Suggestions do not promise calendar capacity: pitches,
playing sessions, rest and knockout rounds are handled by the existing scheduler.
Groups can be balanced by count or assigned manually; ability-based divisions
require manual assignment. Generation re-reads confirmed registrations, validates
every group, preserves existing fixtures, and confirms the saved structure only
after the fixture insert succeeds. Settings remain in the existing JSON column.

Verified with 84 automated tests, typecheck, lint and a production build. A local
browser preview with synthetic teams checked the deferred default, 12-team
suggestions, 18/36-match previews, manual division safeguards and a 390px layout
without overflow or console errors. No live teams, fixtures or results were
created or changed for these checks.
