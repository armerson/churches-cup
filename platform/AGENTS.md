<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Platform vision

This is a multi-organisation football tournament platform. Ambassadors FC
is the first and flagship organisation, but the data model and every
permission check is built so that any club, church, or school can run
their own tournaments here without ever seeing another organisation's
data. Churches Cup is a tournament *type* Ambassadors runs, not a
separate organisation.

This repo also still contains the original, live Churches Cup app
(`index.html`, `Code.gs`, Google Sheets as its datastore, PIN-based shared
login) at the repo root. It keeps serving real tournaments unchanged.
`platform/` is the new system being built alongside it, not a rewrite of
it in place — functionality migrates over deliberately, one vertical
slice at a time, not as a big-bang cutover. Do not touch the root-level
files while working on `platform/` unless a task explicitly calls for it.

Payments are out of scope until explicitly asked for — the brief that
shaped this platform asked for payments to be built last, after the
registration/scheduling core, which is why the Stripe Connect integration
landed after everything else despite being listed earlier in that brief.

# Architecture

- **Framework**: Next.js 16, App Router, Cache Components + Partial
  Prerendering enabled (`next.config.ts`). This is a materially different
  caching model from pre-16 Next.js — read
  `node_modules/next/dist/docs/01-app/02-guides/authentication-with-cache-components.md`
  before writing anything that reads a session or does per-request data
  access, and see "Cache Components conventions" below before assuming you
  already know how this works.
- **Database**: Supabase (Postgres + Auth + Row Level Security). No
  Supabase project has been created yet — `NEXT_PUBLIC_SUPABASE_URL` etc.
  are placeholders until one exists (see `.env.local.example`). Every
  migration in `supabase/migrations/` has been applied against a
  throwaway local Postgres 16 instance and exercised with real
  authenticated-role queries before being trusted (see "How migrations
  get verified" below) — but none of it has run against an actual
  Supabase/PostgREST deployment yet, so Supabase-specific behaviour
  (connection pooling, Realtime, Storage, Edge Functions) is unverified.
- **Payments**: Stripe Connect, destination-charge pattern. Each
  organisation gets its own Express account
  (`/orgs/[orgSlug]/admin/stripe`); a paid registration's Checkout Session
  transfers the organiser's share directly to their connected account via
  `payment_intent_data.transfer_data`, with a flat platform fee taken via
  `application_fee_amount` (`PLATFORM_FEE_BPS` in `lib/payments.ts` — a
  placeholder rate, not a real pricing decision). The platform never
  holds organiser tournament revenue itself.
- **Scheduling engine**: `brackets-manager` + `brackets-memory-db`,
  used as a pure computation library — an in-memory instance is created,
  asked to generate or advance a bracket, read back, and then discarded.
  It is not our data layer. See "Fixtures and brackets" below.
- **Mobile**: no native app yet. Expo (React Native) is still the
  planned approach when one is built — it shares the Supabase client
  and TypeScript types with this Next.js app, so auth/registration/
  scoring logic doesn't get reimplemented a second time. In the
  meantime, the web app itself is an installable PWA (see "PWA /
  mobile-first hub" below) — that's the interim "download the app"
  story the product vision asked for, not a substitute for deciding to
  build Expo later.

# PWA / mobile-first hub

The web app is installable ("Add to Home Screen" on iOS/Android,
install prompt on desktop Chrome) and branded as **Ambassadors
Tournaments**, not after any one tournament — the OS-level app identity
is platform-wide (`src/app/manifest.ts`), while individual tournament
pages keep their own name/colours within it. Pieces:

- `src/app/manifest.ts` — the Web App Manifest (Next's file-based
  `manifest.ts` convention, auto-served at `/manifest.webmanifest` with
  the `<link rel="manifest">` tag injected automatically). Icons
  (`public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`) were
  generated from the club's existing `logo-app.png` at the repo root via
  ImageMagick (`convert -resize ...`), since no dedicated high-resolution
  app-icon asset exists yet — **known limitation**: that source image is
  only 299×299, so the 512px icon is upscaled, not native resolution.
  Replace these three files (same names, same `public/` location) with a
  real design asset when one exists; nothing else needs to change.
  `src/app/icon.png` / `src/app/apple-icon.png` are separate copies used
  by Next's file-based favicon/apple-touch-icon convention (auto-adds the
  `<link>` tags) — these are about the browser tab/home-screen icon,
  the manifest icons above are what the OS install prompt reads; keep
  both in sync if the source image changes.
- `src/app/layout.tsx` — a static `viewport` export (not
  `generateViewport()`, since it doesn't depend on the request) sets
  `theme-color` to `#274296`, matching the manifest and the original
  app's branding; `metadata.appleWebApp` sets iOS's standalone-mode
  title/status-bar style.
- `public/sw.js` + `src/app/register-service-worker.tsx` — a service
  worker registered from a small client-only effect in the root layout.
  **Deliberately thin**: it never caches a navigation response or any
  cross-origin request (Supabase, Stripe), only the fixed, non-personalised
  shell (icons, manifest, the static `public/offline.html` fallback) and
  Next's own hashed `/_next/static/*` build assets. This isn't an
  oversight — this app's pages are per-user and RLS-gated, and the whole
  reason `lib/auth.ts`/`lib/teams.ts`/etc. are deliberately *not*
  `"use cache"`-cached server-side (see "Cache Components conventions"
  above) is that caching a tenant-isolated, frequently-changing read is a
  worse failure mode than an uncached one — the service worker follows
  that same rule at the network layer instead of quietly reintroducing
  the risk it was avoided for. It also absorbs the pre-existing
  cutover kill-switch's job (clearing any lingering `churches-cup-`
  prefixed caches from the original static app's service worker) on
  every activation, not just once, in case a client never ran that
  one-off version. Bump `CACHE_NAME` in `sw.js` to roll out a changed
  precached shell; `activate()` deletes anything not matching the
  current name.
- `src/app/page.tsx` — the signed-in home screen is now a mobile-first
  hub: **My tournaments** (every tournament a team the user owns/manages
  has registered for, each linking straight to that tournament's live
  fixtures/results — `getMyRegistrations()` in `lib/rosters.ts`, new this
  slice), **My teams**, and **Upcoming tournaments** (reuses the existing
  `listPublicTournaments()`/`/tournaments` discovery data, also shown to
  signed-out visitors so discovery needs no account). All three sit
  behind their own `<Suspense>` boundary so one slow query doesn't block
  the others — same pattern as every other dynamic read in this app.

**Push notifications** — built, with one real trigger wired up:

- `supabase/migrations/20261129100000_push_subscriptions.sql` —
  `push_subscriptions` (user_id, endpoint, p256dh, auth_key), RLS'd so a
  user can only read/insert/delete their own rows (`for all using/with
  check (user_id = auth.uid())`), plus the explicit `grant ... to
  authenticated` this project's Data API needs on top of that (see the
  "blind spot" note above). Verified locally the same way as every other
  migration: Alice can insert/see only her own row, Bob can see only his,
  Bob's insert forged as Alice is rejected by RLS, and Bob's delete of
  Alice's row affects zero rows — all four checked with real
  `set role authenticated` queries, not just read as SQL text.
- `lib/push.ts` — `subscribeToPush`/`unsubscribeFromPush` (RLS-respecting,
  called from the client via `app/push-actions.ts`'s server actions) and
  `sendPushToUsers(userIds, payload)`, which uses the service-role client
  (same "trusted consequence of an already-authorized action" pattern as
  `advanceBracket()`) to fan a notification out to every subscription for
  those users via the `web-push` package, deleting any subscription the
  push service reports as gone (404/410) and swallowing any other
  delivery failure rather than letting it fail the action that triggered
  it. `getTournamentAudienceUserIds(tournamentId)` resolves "everyone
  with a stake in this tournament" (every registered team's
  owner + managers) for tournament-wide sends. The full
  VAPID-sign → encrypt → HTTPS-POST path was exercised against a real
  (if fake) push endpoint with a genuine P-256 keypair, confirming a
  410 response is both received and would be handled correctly — real
  delivery to a real browser subscription hasn't been exercised (there's
  no headless browser push receiver in this environment), only the
  server-side half of the protocol.
- `app/push-notifications-button.tsx` — the client-side "enable
  notifications" control on the home hub: requests permission, calls
  `pushManager.subscribe()` with the VAPID public key, stores the result.
  Degrades to rendering nothing if push isn't supported or
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY` isn't configured, rather than showing a
  broken control.
- `public/sw.js` gained `push` (shows a notification from the JSON
  payload) and `notificationclick` (focuses an existing tab on the
  target URL, or opens one) handlers.
- **The one wired-up trigger**: posting an announcement
  (`postNotice` in `orgs/[orgSlug]/admin/actions.ts`) now also pushes to
  that tournament's whole audience, best-effort, after the notice insert
  has already succeeded. Other plausible triggers (a score being
  confirmed, a kickoff reminder) are NOT wired up yet — deliberately
  only one trigger this slice, to verify the whole pipeline on a real
  case rather than wiring several at once untested.
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT`
  need generating per-environment (`npx web-push generate-vapid-keys`)
  — see `.env.local.example`. Never reuse a keypair across environments.

**Deliberately deferred, not forgotten** (next slices, not built this
time — see "Never attempt the whole brief in one slice" below):

- **More push triggers.** Score confirmations, kickoff reminders, and a
  per-user notification-preferences UI (which triggers someone actually
  wants) are all natural next steps now the infrastructure exists —
  deliberately not all added in the same slice as the infrastructure
  itself.
**Configurable promotional section** — built:

- `supabase/migrations/20261129150000_promotions.sql` — a `promotions`
  table (title/body/link_url/image_url/is_active/starts_at/ends_at/
  sort_order), deliberately **platform-scoped, not org-scoped** (unlike
  `notices`) — this is Ambassadors' own cross-tournament real estate, so
  it's gated by `is_platform_admin()` rather than any org's own admin
  roles. Two permissive SELECT policies, same pattern as `notices`: the
  public only sees rows that are active AND within their start/end
  window (so scheduling one for later, or letting one expire, needs no
  second write at the right moment); a platform admin's own
  `for all using (is_platform_admin())` policy sees and manages
  everything regardless of window. Verified locally with real
  authenticated-role queries: the admin sees all 4 test rows (active,
  future-scheduled, expired, disabled) while a plain user sees only the
  1 genuinely active one, a forged insert as a non-admin is rejected,
  and a non-admin's delete attempt affects zero rows.
- `lib/orgs.ts`'s new `isPlatformAdmin()` — the first thing in this app
  gated by `is_platform_admin()`. Calls it via RPC rather than selecting
  from `platform_admins` directly (a non-admin has no read grant on that
  table at all) — the function is SECURITY DEFINER specifically so this
  check works without one.
- `/platform-admin/promotions` — a new, platform-wide admin area
  (distinct from `/orgs/[orgSlug]/admin`, since this isn't any one
  org's content) to create/enable/disable/delete promotions.
  **Bootstrapping note**: there's no UI to make the first platform
  admin — insert that first row into `platform_admins` by hand in the
  Supabase SQL editor, the same chicken-and-egg every other
  platform-admin-gated action (creating an organisation) already has.
- The home hub's `PromoSection` is now real: `getActivePromotions()`,
  rendered as a card list (image optional, whole card a link when
  `linkUrl` is set), rendering nothing at all when there's nothing
  active rather than an empty shell.
- **App-exclusive early access UI.** The backend half of this already
  existed before this slice — `register_team_for_tournament()` takes a
  `p_channel` (`'website'` | `'app'`) parameter precisely for this — but
  nothing in the UI distinguishes an app-exclusive early-access window
  yet, and won't meaningfully until there's a real installed-app
  audience (a PWA install doesn't change which URL someone's hitting,
  so "app-exclusive" needs its own thought-through definition before
  wiring a UI to it).

# League tournaments (multi-matchday, with an optional end-of-season playoff)

A "league" — teams playing each other over many weeks rather than one
tournament day, ending with an optional top-N knockout playoff — turned
out to need remarkably little new machinery, because it's the same
group-stage-feeds-a-knockout shape Championship/Plate already use; a
league is just a tournament with ONE round-robin group (`groupCount: 1`
in `generateGroupFixtures`) and no knockout feeder of its own. What's
genuinely new:

- **Home & away (double round-robin)**: `generateRoundRobinFixtures` in
  `lib/scheduling.ts` takes a `legs` parameter (1 or 2). Leg 2 is the
  same pairings with sides reversed, numbered to continue straight on
  from leg 1's rounds (`totalRoundsLeg1 + roundNumber`) rather than
  restarting at 1, so `trailingRoundNumber()`-based ordering (used by
  the scheduler and `allGroupsComplete()`) keeps leg 2 strictly after
  every leg-1 round rather than interleaving them. Exposed in
  `GenerateFixturesForm` as a "Legs" selector.
- **Fixed a real bug this surfaced**: `allGroupsComplete()` used to
  assume a single round-robin leg by comparing `played` directly to
  `rows.length - 1`. For a two-leg league this would have falsely
  reported the league "complete" (and auto-generated the end-of-season
  playoff bracket) the moment leg 1 alone finished. Completion now checks
  every generated participant, round-robin pairing and confirmed result,
  supporting one-leg groups and two-leg home-and-away leagues. It also
  avoids treating a four-team group as complete after its first scored
  match, when only two teams have appeared in the computed standings.
  `npm test` covers partial groups, unresolved/disputed results, complete
  single-leg groups, and actual two-leg brackets-manager output.
- **Weekly scheduling**: `scheduleLeagueFixtures` in `lib/scheduling.ts`
  spreads a round-robin competition's rounds one per calendar matchday
  (not packed into one day like `scheduleGroupFixtures`), packing each
  round's own fixtures across a pitch pool the same way
  `scheduleKnockoutFixtures` rotates pitches. Exposed as
  `bulkScheduleLeague` / `ScheduleLeagueForm` — pick pitches, a first
  matchday kickoff, and days between matchdays. Verified with the same
  standalone script: round-by-round matchdays land exactly N days apart,
  and no round gets split across two different days.
- **The end-of-league playoff needed NO new code at all** — add a second
  competition with `advance_from_position_start`/`advance_from_position_end`
  set (e.g. 1–4 for "top 4 make the playoffs") and
  `maybeAutoGenerateGroupFedCompetitions` (already built for
  Championship/Plate) generates it automatically the moment
  `allGroupsComplete()` — now legs-aware — says the league's done. This
  is the same reuse this project has leaned on throughout: the group→
  knockout auto-generation doesn't know or care whether the group stage
  it's feeding from is "a Churches Cup group" or "a whole season's
  league table."

## Match length and finish times

Tournament workspaces also expose **Date & timings** before fixture generation.
The event window and independent group/knockout scheduling defaults live in
`tournaments.settings.schedule`; saving that plan does not reschedule fixtures.
Use `lib/tournament-schedule.ts` for validating the plan and converting event
wall times in `schedule.timeZone` to/from UTC, rather than the server/browser
local timezone. Existing events default to Europe/London.
Public overview/match-centre summaries distinguish planned starts from each
fixture's actual kickoff. `tests/tournament-schedule.test.mjs` covers the plan,
stage slot lengths/gaps, UK clock changes, and exact-tournament authorization.

`fixtures.duration_minutes` (`20261129200000_fixture_duration.sql`)
persists the match length each scheduling tool actually used — before
this, every bulk scheduler (groups/league/knockouts) asked for a match
length purely to CALCULATE kickoff times, then threw that number away,
so nothing could ever show a finish time, only a kickoff. Now:

- All three `ScheduledFixture`-producing functions in `lib/scheduling.ts`
  carry the match length through into the persisted row (via
  `applySchedule` in `admin/actions.ts`), and the manual per-fixture
  scheduler (`assignFixtureSchedule`, `ScheduleForm` in
  `fixture-controls.tsx`) gained its own duration field too.
- `MatchCard`'s `finishLabel()` shows "kickoff – finish" once BOTH are
  known; it stays silent (kickoff-only) for anything scheduled before
  this existed, or hand-scheduled without a length entered — no
  guessing a length that was never given.
- The admin tournament page's "last scheduled kickoff" summary now
  appends an actual finish time the same way, and its old "add your
  match length to get the actual finish time" caveat is gone since it's
  no longer true.
- Signed-out visitors can see finish times too: `duration_minutes` was
  added to the `anon` role's existing column-level SELECT grant on
  `fixtures` from `public_tournament_browsing.sql` (Postgres column
  grants accumulate per role/table, so this didn't need to repeat that
  migration's whole column list) — otherwise the public match centre
  would have stayed kickoff-only forever despite everyone else getting
  finish times.
- Verified locally: the new column + the `anon` grant addition were
  applied against the full combined migration set on a throwaway
  database, and the resulting `information_schema.column_privileges`
  for `anon` on `fixtures` was checked directly rather than assumed —
  confirming Postgres really does accumulate column grants rather than
  needing the full list restated.

# Community platform (year-round engagement, not just tournament days)

A new pillar alongside tournaments: announcements, photos, team-
generated updates, polls, reactions, comments, testimonies/ministry
content, with moderation/reporting/blocking from day one — deliberately
**no unrestricted private messaging** (not built, not planned here).
Being built in explicit stages, each independently verified before the
next starts:

1. **Schema + moderation foundation (done, `20261129210000_community_
   foundation.sql`)** — no UI/lib code yet, on purpose. This is the
   first content in the app any non-admin can freely publish, and
   `testimony`/`ministry` posts carry real safeguarding weight, so the
   authorization rules needed to exist and be proven before anyone
   could see a "post" button.
2. **Community tab, read-only (done)** — see below.
3. **Posting + reactions + comments (done)** — see below.
4. **Team profiles — badges, bio, tournament history, follow (done)** — see below.
5. Polls UI, then testimonies/ministry as their own moderated flow
   (not started; schema already supports both).
6. Deliberately NOT building yet: adult player recruitment, friendly-
   match discovery, tournament-specific sub-communities — flagged as
   future scope in the brief, not stubbed here.

## What step 1 actually built

- **`is_org_participant(org_id)`** (SECURITY DEFINER) — the community's
  access gate: any existing membership role, OR a user who manages a
  team registered in one of that org's tournaments. Broader than
  `has_org_role()` on purpose — ordinary team managers/players are
  exactly who should be able to post here, not just organisers.
- **`posts`** — `post_type` one of `announcement`, `tournament_update`,
  `photo`, `team_update`, `testimony`, `ministry`, `poll`; `status` one
  of `published`, `pending_review`, `removed`. **No authenticated-role
  INSERT or UPDATE grant on this table at all** — every write with a
  business rule to enforce goes through a SECURITY DEFINER function
  instead, same reasoning as `register_team_for_tournament()`/
  `submit_score()`:
  - `create_post(...)` — re-checks `is_org_participant()`; restricts
    `announcement`/`tournament_update` to an org/tournament admin;
    **forces `testimony`/`ministry` to `pending_review` unconditionally,
    even for a moderator's own post** — the one content type sensitive
    enough that nobody self-publishes it outright. Also creates a
    `polls`/`poll_options` row atomically when `post_type = 'poll'`.
  - `moderate_post(post_id, status)` / `moderate_comment(comment_id,
    status)` — admin-only (`has_org_role` on the post's own `org_id`),
    the only path to `removed` or approving a `pending_review` post.
  - `resolve_report(report_id, status)` — admin-only, the only path to
    closing a report; `reports` itself has no authenticated UPDATE
    grant either.
  - `cast_poll_vote(poll_id, option_id)` — one vote per user per poll
    (upserts rather than erroring on a changed vote); refuses a vote on
    a poll whose post isn't `published`.
  - `get_poll_tally(poll_id)` — aggregated counts only; `poll_votes`
    itself is RLS'd so an ordinary participant can only ever SELECT
    their own vote row, never see who voted for what.
- **`comments`**, **`reactions`** — plain RLS-gated INSERT/DELETE (no
  business-rule nuance beyond "is this your own row, on a post you can
  see"), so unlike posts these DO have ordinary authenticated grants.
  A post's own visibility rules (published + `is_org_participant`, or
  moderator) gate whether you can comment/react on it at all.
- **`reports`** — any participant can file one (`org_id`,
  `reporter_user_id = auth.uid()`); only an org/tournament admin can see
  or resolve one, and resolving is function-only (see above).
- **`blocks`** — a *preference*, not a security boundary (blocked
  content isn't secret — see the comment in the migration). Fully
  private to the blocker; filtering a blocked user's content out of a
  feed is the app layer's job once that UI exists, the same
  convenience-layer convention as `lib/orgs.ts`'s `isOrgAdmin()`.
- **Verified locally**, same discipline as every migration here, with a
  three-user scenario (an org admin, a team manager with a real
  registration, and a total outsider) covering: who can post what type,
  testimonies always landing in review even for the admin, who can see
  a `pending_review` post, cross-org/outsider rejection on posting,
  commenting, reacting, voting and reporting, a changed poll vote not
  duplicating, `poll_votes` staying hidden from other participants
  despite the tally function working, a non-moderator's raw SQL
  `UPDATE` on `reports` failing on the missing GRANT (not just RLS),
  and a blocked relationship staying invisible and undeletable by the
  blocked party.

## What step 2 actually built

- `lib/community.ts`'s `getCommunityFeed()` — a plain `select * from
  posts order by created_at desc limit 50` with no "which orgs is this
  user in" logic at all: `posts`' own RLS already restricts each row to
  orgs the caller actually participates in (or their own post, or a
  moderator's org), so the query just asks for everything and lets
  Postgres filter it, the same pattern every other RLS-respecting read
  in this app uses. A signed-out visitor has no `anon` grant on `posts`
  at all, so the query errors — caught and treated as "no posts", same
  convention as `lib/notices.ts`.
- `/community` — read-only feed, added to `AppShell`'s nav (desktop +
  mobile bottom bar). No posting/reacting/commenting UI yet (step 3).
- **Open design question, not yet decided**: visibility is still
  org-wide (see step 1's note) — a post tagged to one tournament is
  still visible to anyone participating in ANY tournament at that org,
  `tournament_id` only labels it for display. Revisited below now
  posting exists, and still left open deliberately.

## What step 3 actually built

Posting, reacting and commenting, plus the minimal moderation controls
a `pending_review`/reported post actually needs to not be a dead end.
All business-rule authorization still lives in the SQL functions from
step 1 — every action in `app/community/actions.ts` is thin
form-to-RPC/RLS-respecting-query plumbing, nothing re-implements a rule
the database already enforces.

- `lib/community.ts` — `getCommunityFeed()` now also fetches
  reactions + comments for the fetched post ids in two more queries
  (not per-post — `reactions`/`comments` are small enough that this
  stays cheap) and assembles per-post reaction counts, the viewer's own
  reaction, and a `comments` array. Added `getPostableOrgs()` (every
  org a "New post" form should offer — membership OR a registered
  team, mirroring `is_org_participant()`) and `getMyPostableTeams()`
  (for "post as this team").
- `app/community/actions.ts` — `createPostAction` (thin wrapper around
  `create_post()`), `reactToPost`/`removeReaction` (upsert/delete on
  `reactions`), `addComment`/`deleteComment`, `moderatePostAction`
  (wraps `moderate_post()` — approve a pending post or remove/restore
  a published one), `fileReport` (looks up the post's `org_id`, then a
  plain RLS-gated insert into `reports`).
- `app/community/new-post-form.tsx` — the type dropdown only shows
  `announcement`/`tournament_update` at all if the viewer moderates
  *some* org (a UI convenience, not the real gate — `create_post()`
  re-checks per the actually-selected org regardless, same as every
  other "what the form offers isn't the security boundary" case in
  this app). Switches between a title/body/image form and a
  question/options form when `postType === 'poll'`.
- `app/community/post-controls.tsx` — `ReactionBar` (👍/🙏/🎉, each a
  tiny bound-action form, not client-side state — consistent with this
  app's established "redirect after mutation" convention rather than
  optimistic UI), `CommentSection` (a `<details>` disclosure, delete
  visible to the comment's author or an org moderator),
  `ModerationControls` (approve/remove a pending post; remove/restore a
  published one — only rendered when `post.isModerator` is true for
  that post's own org), `ReportButton` (a reason field behind a
  disclosure).
- **Deliberately NOT built this slice**: a dedicated reports-review
  queue page (`resolve_report()` exists and works — verified in step
  1 — but nothing in the UI calls it yet; a moderator currently has to
  go straight to removing a reported post via `ModerationControls`
  rather than triaging a reports list first). Polls have no voting UI
  yet either (`cast_poll_vote()`/`get_poll_tally()` exist, unused) —
  that's step 5. Team profiles (step 4) are next.

## Gaps closed after a self-review

After step 3 shipped, a deliberate "what's actually missing" pass found
several real gaps, closed in this order (each independently verified):

1. **Community announcements were silent.** Posting
   `announcement`/`tournament_update` through `create_post()` never
   notified anyone — the existing push pipeline only fired from the
   older, tournament-scoped `notices` table (`postNotice()`). Fixed by
   adding `getOrgAudienceUserIds(orgId)` to `lib/push.ts` (the same
   "registered team's owner + managers" shape as
   `getTournamentAudienceUserIds`, widened across every tournament the
   org runs) and calling it from `createPostAction` for those two post
   types. **Resolved later** — see "Closing the notices/posts
   convergence question" below: `postNotice()` now mirrors into
   `posts` itself, so organisers have one place to post an on-the-day
   announcement instead of two unrelated ones.
2. **A withdrawn/cancelled registration never stopped counting as
   community participation.** `is_org_participant()` checked for ANY
   registration row for a team you manage, any status — so someone who
   withdrew a season ago could still post indefinitely.
   `20261129220000_org_participant_excludes_withdrawn.sql` excludes
   `withdrawn`/`cancelled` specifically (every other status —
   `pending`/`reserved`/`confirmed`/`waitlisted` — still counts).
   Verified locally: a confirmed registration grants participation, the
   same registration withdrawn or cancelled revokes it, re-marking it
   waitlisted restores it.
3. **Reports went nowhere.** `resolve_report()` worked from step 1 but
   had no UI. New `/orgs/[orgSlug]/admin/community` — open reports
   (with a short preview of the reported post/comment, resolved
   separately from the report row itself since `target_id` has no FK —
   see the migration) and testimonies/ministry posts awaiting review,
   each with their own resolve/approve/remove actions. Linked from the
   organiser sidebar nav.
4. **Polls had no voting UI.** `PollCard` in `post-controls.tsx` — vote
   or (once voted) see live results, built on `get_poll_tally()`'s
   aggregated counts, never a raw `poll_votes` read, so no viewer ever
   sees who voted for what.
5. **Blocking had no UI at all.** `blockUser`/`unblockUser` actions,
   a "Block" control on posts and comments, and a "Blocked users"
   section on `/account` to undo one. `getCommunityFeed()` now also
   resolves display names (`profiles.full_name`, publicly readable —
   comments previously showed no author at all) and filters out a
   blocked user's posts/comments from the CURRENT viewer's own feed —
   still a preference, not RLS, exactly as designed in step 1.

**Still open, deliberately not fixed this pass** (lower priority, or
genuinely need a product decision first): no post editing
(delete-and-repost only); and none of this has been exercised against
a real browser session yet — only the local RLS harness, `npm test`,
typecheck, build, and curl-level render checks against the real
Supabase project. (Reports-queue pagination, real photo upload, and
the notices/posts convergence question were closed later — see
below.)

## Closing the notices/posts convergence question — one button for on-the-day announcements

The decision (made with the person running this platform, not assumed):
keep `notices` and `posts` as two separate tables — they genuinely
serve different audiences (`notices` is public, visible even to a
signed-out spectator on the tournament's own fixtures page; `posts`
requires `is_org_participant()`) — but give organisers exactly ONE
place to post an important, on-the-day tournament announcement rather
than two unrelated ones.

- `postNotice()` (`orgs/[orgSlug]/admin/actions.ts`) now does three
  things on one submit: inserts the `notices` row (unchanged — still
  what drives the public page and the existing `tournament_updates`
  push), then additionally calls `create_post()` directly with
  `post_type = 'tournament_update'`, the same message, and the same
  `tournament_id` — so it also shows up in `/community` for
  participants. **Deliberately only ONE push fires**, the existing
  `tournament_updates` one — the mirror call does not also trigger
  `getOrgAudienceUserIds()`'s community push, which would otherwise
  double-notify the same people (a registered team's manager is
  reachable through both audiences) for a single admin action.
- `create_post()`'s own authorization for `tournament_update`
  (`has_org_role`, `org_admin`/`tournament_admin`) is exactly the same
  role set `administers_tournament()` already required to reach this
  point — the mirror call can't fail for a reason posting the notice
  itself wouldn't already have failed for, and best-effort regardless
  (same convention as the push call above it): a hiccup creating the
  mirrored post never blocks or rolls back the notice.
- `NewPostForm`'s own type dropdown no longer offers
  `tournament_update` directly — that type is now solely created by
  the mirror above. `create_post()` itself is unchanged and still
  accepts the type (the mirror call uses it), so nothing in the
  database was narrowed, only the UI's second, redundant way of
  creating one.
- **Verified locally**: the mirror produces exactly one `published`
  `tournament_update` post, visible to a genuinely registered
  participant and invisible to a total outsider (the same RLS that
  already gated the feed); a non-admin attempting the mirror call
  directly is rejected with the same "Only an organiser..." error
  `create_post()` always raised, confirming the UI change narrowed
  nothing about who's actually allowed to do this.
- `announcement` (org-wide, not tied to one tournament) is untouched —
  it has no equivalent in `notices` at all (which requires a
  `tournament_id`), so it stays exactly as it was, a genuinely
  different use case from the on-the-day tournament announcement this
  closes.

## Real photo upload for community posts (closed the "pasted URL only" gap)

`create_post()` has always accepted an `image_url`, stored as-is with
no validation it's even an image — the only way to attach a photo was
pasting a URL to somewhere you'd already hosted it yourself.
`20261129280000_community_photo_storage.sql` adds a Supabase Storage
bucket (`community-photos`, public, 5MB limit, image mime types only)
and `NewPostForm` now uploads a selected file straight from the
browser into the signed-in user's own folder, then fills the same
`imageUrl` field `create_post()` already took — nothing server-side
changed, a pasted external URL still works exactly as before, it's an
alternative to uploading, not a replacement for it.

- **Storage RLS, not application code, is what actually stops one
  user filling another user's folder with junk**: `storage.objects`'
  INSERT/DELETE policies require `(storage.foldername(name))[1] =
  auth.uid()::text` — the object path's top-level folder must be the
  uploader's own user id. A forged `image_url` pointing at someone
  else's already-uploaded file would still work either way (same as a
  forged external URL already could) — this policy is about who can
  WRITE into the bucket, not about who can reference a URL in a post.
- **A genuinely different kind of unverified, worth being honest
  about**: every other migration in this repo has been proven against
  the local Postgres 16 + auth-stub harness (see "How migrations get
  verified"). That harness has no `storage` schema at all — Storage is
  a separate API service in front of its own Postgres tables, not
  something `pg_ctlcluster` or the auth stub reproduces. Rather than
  skip verification, built a second stub this one time
  (`storage.buckets`/`storage.objects` tables + a reproduction of
  Supabase's own `storage.foldername()` function, copied from its
  real definition, not approximated) specifically to run this exact
  migration file unmodified and prove the RLS policies: Alice can
  upload/delete only inside her own folder, Bob's forged insert into
  Alice's folder and forged delete of her file are both rejected,
  `anon` can still read, and a path with no folder prefix at all is
  rejected (an empty `foldername()` array's `[1]` is `null`, which
  never equals a real `auth.uid()`). What this does NOT verify: the
  real Storage API's own upload signing, public-URL serving, or
  request-size enforcement — that's genuinely only checkable against
  a real Supabase project, the same already-documented gap Realtime
  and Edge Functions have (see "Database" under Architecture).
- **Closed later (consolidation phase)**: see "Post deletion + photo
  storage cleanup" below — uploaded files ARE now deleted when their
  post is deleted.

## Reports-queue pagination (and a real bug it surfaced)

Closed the "no reports-queue pagination" gap on `/orgs/[orgSlug]/admin/
community` — open reports, pending posts, and the activity log all now
page 20 at a time (`MODERATION_PAGE_SIZE` in `lib/community.ts`), via
`?reportsPage=`/`?pendingPage=`/`?logPage=` query params each with
independent Previous/Next links that preserve the other two lists'
current page. Each list function now returns `{ items, hasMore }`
(`Page<T>`) by fetching one row beyond the page size via `.range(from,
from + PAGE_SIZE)` (Postgrest's range is inclusive, so this fetches
exactly `PAGE_SIZE + 1` rows — confirmed from the installed
`postgrest-js` source, not assumed) rather than a separate count query.

**Found a real bug while doing this, not just adding pagination to
something that already worked**: `getOrgPendingPosts()` used to derive
its answer by calling `getCommunityFeed()` (the public feed, capped at
the 50 most recently created posts **platform-wide**, across every
org) and filtering that down to the requested org's `pending_review`
posts. A pending testimony could silently vanish from an org's own
moderation queue the moment 50 newer posts existed anywhere else on
the platform — nothing to do with how many pages existed, a correctness
bug regardless of pagination. Fixed by querying `posts` directly,
scoped to `org_id` + `status = 'pending_review'`, with its own
`order`/`range` — the same org-scoped shape `getOrgReports()` already
had. **Verified locally**: inserted 60 unrelated published posts into a
different org (newer than three pending testimonies in the org being
tested) and confirmed the org-scoped query still finds all three —
exactly the scenario the old global-feed-filtering approach would have
missed.

## Notification preferences (closed the "all-or-nothing push" gap)

Until now, enabling push on a device meant receiving every category
this app sends — there was no way to turn one off without
unsubscribing from push entirely. `20261129270000_notification_
preferences.sql` adds a `notification_preferences` table (one row per
user, `tournament_updates`/`community_announcements` booleans,
defaulting to `true`), RLS'd to the owning user only, plus
`filter_push_opt_outs(user_ids, category)` (SECURITY DEFINER — the
caller is `sendPushToUsers()` running as the service-role client
fanning out to many users at once, not any one user's own RLS view).

- A **missing row is never itself a reason to exclude someone** — only
  an explicit opt-out for that specific category removes them from
  `filter_push_opt_outs()`'s result, so a user who's never visited the
  settings page keeps receiving everything, matching the table's own
  column defaults.
- `sendPushToUsers()` in `lib/push.ts` now takes a required
  `NotificationCategory` (`"tournament_updates"` | `"community_
  announcements"`) and filters through that function before looking up
  subscriptions. Both existing triggers were updated to pass their
  category: `postNotice()`'s tournament-wide push is
  `"tournament_updates"`; `createPostAction()`'s community
  announcement/tournament_update push is `"community_announcements"`.
  Adding a genuinely new push trigger later needs either a matching
  new category (migration + UI) or a deliberate decision to reuse one
  of these two — don't default it to one without thinking about which
  toggle a user would expect to control it.
- `/account` gained a "Notifications" card
  (`NotificationPreferencesForm`) — two checkboxes, each saved
  immediately on toggle via `updateNotificationPreferencesAction`
  (`app/account/actions.ts` → `setNotificationPreferences()`), no
  separate "Save" step.
- **Verified locally**: a user with no preference row is still
  included in both categories' audiences; an explicit opt-out from one
  category excludes only that category, not the other; a forged
  direct insert into another user's row is rejected by RLS, not just
  by the app never offering the UI for it; a user's own upsert (same
  as the settings form will call) correctly changes which categories'
  `filter_push_opt_outs()` includes them in afterwards.
- **Not fully exercised against the real Supabase project yet**: the
  account page's query path only runs for a signed-in user, and the
  live smoke test here is unauthenticated — this needs a real sign-in
  session to confirm end-to-end once the migration below is applied
  there.

## Moderation audit trail (closed the gap above)

`20261129260000_moderation_audit_log.sql` — `moderation_audit_log`
(org_id, actor_user_id, action, target_type/id, created_at), written
from inside `moderate_post()`/`moderate_comment()`/`resolve_report()`
themselves — each already-trusted SECURITY DEFINER function just does
one more thing on the way out, the same `audit_log` pattern used
elsewhere in this schema for other admin actions. **No INSERT grant
for `authenticated` at all** — only those three functions write it; a
direct insert would let anyone forge an entry claiming an action they
never took (or aren't even authorised to take). Surfaced as an
"Activity log" section on `/orgs/[orgSlug]/admin/community`
(`getModerationLog()` in `lib/community.ts`, resolving actor names via
`profiles` the same way the rest of the community feed does).
Verified locally: approving a pending post, removing a post, removing
a comment, and resolving a report each produce exactly one correctly-
labelled row; a non-moderator sees none of it and a direct forged
insert is rejected outright by the missing GRANT, not just by RLS.

## What step 4 actually built — team profiles

A permanent, public page per team (`/teams/[teamId]`) — bio, crest,
founded year, home venue, a follow relationship, and "tournament
history"/"achievements" **entirely derived from existing data**, no
new table needed for that part: `getTeamHistory()` in
`lib/team-profile.ts` walks a team's confirmed registrations, pulls
that tournament's fixtures (`getFixtures()`, already built), and for
each one finds the deepest knockout round reached and whether the
`round === "Final"` fixture was actually won (mirrors `MatchCard`'s own
tie/penalty winner logic, kept as a separate server-side copy since
that one's a client component). A league's own end-of-season table
isn't summarised yet — only the knockout stage is examined.

- `20261129230000_team_profiles.sql` — `team_profiles` (publicly
  readable, same as `teams` itself; writable only by
  `manages_team()`), `team_follows` (deliberately **not** publicly
  readable row-by-row — a follow is a private signal about what a user
  is interested in, same reasoning as `blocks`' own comment — but a
  public follower *count* is still useful, so `get_follower_count()`
  provides that via SECURITY DEFINER aggregation, the same
  "aggregate function, never a raw row read" pattern `get_poll_tally()`
  established). **Caught a real bug while verifying this one**: the
  first draft granted `team_profiles` SELECT to `authenticated` only,
  which left `anon` genuinely unable to read a "publicly readable" team
  profile — exactly the kind of RLS-policy-vs-GRANT blind spot
  AGENTS.md already warns about, caught here by actually running the
  query as `anon` rather than trusting the policy text. Fixed by adding
  `grant select on public.team_profiles to anon` alongside it, then
  re-verified from a clean database.
- `lib/team-profile.ts` — `getTeamProfile()` (profile fields +
  follower count + `isFollowing`/`canEdit` for the current viewer) and
  `getTeamHistory()` (above).
- `app/teams/[teamId]/actions.ts` — `updateTeamProfileAction` (a plain
  RLS-gated upsert — `manages_team()` is the real gate, no SECURITY
  DEFINER function needed since there's no business rule beyond "is
  this your team"), `followTeamAction`/`unfollowTeamAction`.
- `/teams` now links each of the signed-in user's own teams to its
  public profile page.
- **Not built this slice**: a team's `authorTeamName` on a community
  post isn't yet a link to its profile (the post type doesn't carry
  `authorTeamId` through to the client) — small, deliberately left for
  whenever that cross-link is actually wanted. League/round-robin
  finishing position isn't summarised in "achievements" yet, only
  knockout results.

## Team invite links — community access for non-managers

Closed a real gap in the community platform's access model:
`is_org_participant()` only ever recognised an org role or a **team
manager** — an ordinary player or supporter had no route into that
org's community at all, no matter how involved they were with a real
team. `20261129250000_team_invite_links.sql` adds a team-manager-driven
invite instead of open signup — "controlled community membership", not
anyone-can-join:

- `team_invite_links` — one durable link per team (`team_id` is the
  primary key), not a one-time code. Regenerating is just upserting a
  new token onto the same row, which immediately invalidates the old
  link (verified: the pre-regeneration token stops resolving, a new
  signup attempting to use it gets a clear "no longer valid" error, not
  a confusing failure). **No SELECT policy or grant at all** — if there
  were one, `select *` would hand out every team's token to anyone;
  resolving a token only ever happens through
  `get_team_by_invite_token()` (SECURITY DEFINER, looks up the EXACT
  token a caller already has from the URL, never lists them), public
  enough to grant to `anon` since it can't enumerate anything.
- `team_supporters` — the actual membership this grants: no
  roster/schedule/profile-editing rights, just `is_org_participant()`
  eligibility for a team's own org. **Deliberately no INSERT grant for
  `authenticated` at all** — a plain `user_id = auth.uid()` WITH CHECK
  would let anyone add themselves as a supporter of ANY team with no
  invite involved whatsoever, defeating the entire point of this being
  invite-controlled. The only INSERT path is `join_team_via_invite()`'s
  own SECURITY DEFINER insert. A supporter CAN leave on their own
  (direct DELETE, RLS-gated to their own row) — leaving doesn't need
  the same protection joining does.
- `is_org_participant()` (step 1) now also recognises a supporter of a
  team with an active (non-withdrawn/cancelled, same bar
  `20261129220000` added for managers) registration in that org.
- `/teams/[teamId]`'s manager-only "Invite supporters" section shows
  the current link (or offers to create one) and a supporter count;
  `/invite/[token]` is the public landing page — resolves the token,
  shows "Join `<team>`'s community", and (if already a member) says so
  instead of re-offering to join.
- **Caught a real bug while verifying, the same pattern as the last two
  migrations**: nothing new this time — the three-part verification
  (direct-insert rejection, token-regeneration invalidating the old
  link with a clear error, and the full join → see-own-row →
  manager-sees-supporter → leave → participation-revoked lifecycle)
  passed cleanly on the first real run against the local harness.
- **Closed later (consolidation phase)**: joining now needs the
  manager's approval, and the invite link survives sign-in — see
  "Supporter approval, invite links through sign-in" below.

# Security model — read this before touching auth or payments

**Row Level Security is the real authorization boundary. Anything in the
UI (a hidden button, a client-side role check) is a convenience, never
protection.** Every `lib/orgs.ts`-style "is this user allowed to see
this" helper exists only to decide what renders — the actual enforcement
is the RLS policy or SECURITY DEFINER function underneath it, and that
has been independently tested to reject what the UI never offers in the
first place. Don't let that discipline slip: if you add a new mutation,
ask "what stops an attacker from calling this directly with curl and a
stolen session token" before asking "what does the button do."

**Two deliberate ways business logic can bypass per-row RLS, and when
each is the right tool:**

1. **SECURITY DEFINER SQL functions** (`register_team_for_tournament`,
   `submit_score`, `resolve_score`, `confirm_free_registration`,
   `reserve_registration_for_payment`) — used when a mutation's
   correctness depends on business rules that are awkward or unsafe to
   express as a blanket row policy (atomic capacity checks under
   concurrency, "the submitter can't confirm their own score", "a paid
   tournament can't be confirmed without paying"). Each one re-checks
   authorization itself (`manages_team()` / `administers_tournament()`)
   because being SECURITY DEFINER means it does *not* inherit the
   caller's RLS restrictions automatically — skipping that re-check
   inside the function would be a real hole, not just redundant.
2. **The service-role client** (`lib/supabase/admin.ts`,
   `createAdminClient()`) — used only to perform a system-level
   consequence of an action whose authorization was *already* fully
   checked through a normal RLS-respecting path a moment earlier in the
   same request: `lib/bracket.ts`'s `advanceBracket()` runs only right
   after `resolve_score()` has already confirmed a score, and the Stripe
   webhook runs only after signature verification has already proven the
   event is genuinely from Stripe. Never reach for the service-role
   client as a shortcut around writing a real policy — it has no
   authorization logic of its own, which is exactly why its use has to
   stay confined to these "trusted consequence of something already
   checked" call sites. `bracket_stages` and `webhook_events` have *no*
   authenticated-role write policy at all, specifically so this is the
   only path in.

**Found-and-fixed gaps worth knowing about, so the same mistake doesn't
get reintroduced:** the original `registrations` UPDATE policy let a team
manager set their own registration to *any* status directly, including
`confirmed` — meaning a team could have self-confirmed a paid entry
without ever paying. It's now split: team managers can only self-service
a transition to `withdrawn`; everything else requires a tournament admin
or one of the functions above (see
`20261127250000_tighten_registration_updates.sql`). Similarly, the Stripe
webhook's idempotency check originally treated *any* insert failure
(including a transient network error) as "duplicate, skip" — which would
have silently dropped a real payment confirmation and told Stripe not to
retry. It now only treats a genuine Postgres unique-violation (`23505`)
as a duplicate; anything else returns 500 so Stripe's retry actually
fires, and the idempotency marker is released if processing fails after
being claimed, so the retry can succeed instead of being skipped forever.

# Cache Components conventions

Next 16's Cache Components model is not the pre-16 default-dynamic
behaviour. The rule that matters most here: **any function that reads
the session (directly or via `lib/supabase/server.ts`'s `createClient()`,
which reads cookies internally) is request-time and must be called from
inside a `<Suspense>` boundary**, or the build fails. The established
pattern across this codebase:

- `lib/auth.ts`'s `getCurrentUser()` / `getCurrentMemberships()`, and
  everything else that reads via the per-request Supabase client
  (`lib/teams.ts`, `lib/tournaments.ts`, `lib/fixtures.ts`), are
  deliberately **not** cached at all (no `"use cache"` directive) — just a
  plain async function, dynamic by nature, called from a Server Component
  that sits behind its own `<Suspense fallback=...>`. This was a
  deliberate choice over trying to cache RLS-gated multi-tenant reads:
  getting a cache key/tag wrong on data that must stay tenant-isolated is
  a worse failure mode than "this page isn't as fast as it could be" —
  revisit only with real care, not as a casual optimisation pass.
  `getCurrentUser()`/`getCurrentMemberships()` originally used
  `"use cache: private"` for the session read specifically, on the theory
  that it's safe to cache in the browser since it's scoped to one user —
  but once tested against a real Supabase project, that logged a genuine
  error ("Next.js encountered the unstable value Date.now() while
  prerendering") on every single request in production, because
  supabase-js's own session-loading internals call `Date.now()`, which
  Cache Components treats as unstable inside any `"use cache"` boundary.
  Removed rather than worked around — not worth fighting a third-party
  library's internals to keep a cache that was silently falling back to
  dynamic rendering anyway every time it ran.
- A dynamic route segment (`params` as a Promise) is *also* a
  request-time API under Cache Components — even reading `params` has to
  happen inside a Suspense boundary, not just the data fetch that follows
  it. See the nested-Suspense structure in
  `app/tournaments/[orgSlug]/[tournamentSlug]/page.tsx` for the pattern:
  one outer boundary around the `params` + tournament lookup, a nested
  one around the session-dependent registration panel underneath it.
- Known cosmetic gap: a `notFound()` call inside a nested Suspense
  boundary renders the correct not-found UI but the HTTP status code can
  come back 200 instead of 404, because the response has already started
  streaming with a 200 before the boundary resolves. Not fixed — would
  need trading away instant-navigation streaming for that route, which
  hasn't seemed worth it yet for an internal tool, but matters if/when
  SEO or strict HTTP semantics are needed on public tournament pages.
- `middleware.ts` doesn't exist here — Next 16 renamed the convention to
  `proxy.ts` (`src/proxy.ts`), exporting a `proxy()` function instead of
  `middleware()`. Don't recreate a `middleware.ts` file out of habit.

# Data model

Core tables (all in `supabase/migrations/20261127180000_core_schema.sql`
unless noted): `organisations`, `platform_admins`, `profiles`,
`memberships` (org-scoped roles: `org_admin`, `tournament_admin`,
`volunteer`, `referee`, `club_admin` — a user with no membership row is
just a spectator, including anonymous visitors), `teams` /
`team_contacts` / `team_managers` (contact details are split from the
public team record specifically so a tournament page can list team names
without exposing a parent/manager's personal details — see
"Safeguarding" below), `tournaments`, `competitions`, `pitches`,
`registrations`, `rosters`, `payments`, `fixtures`, `scores`, `notices`,
`audit_log`. Later migrations add: `bracket_stages` (knockout bracket
progression state, `20261127220000`), `webhook_events` (Stripe idempotency,
`20261127240000`), `push_subscriptions` (`20261129100000`), `promotions`
(`20261129150000`), and the community platform's `posts`, `comments`,
`reactions`, `polls`, `poll_options`, `poll_votes`, `reports`, `blocks`
(`20261129210000` — see "Community platform" above).

**Registration lifecycle**: `pending` → (`confirmed` directly for a free
tournament, or `reserved` while a paid tournament's Checkout Session is
open) → `confirmed` once paid, or `waitlisted` if the tournament was full
at registration time, or `cancelled` (an expired, unpaid reservation,
swept lazily — see below) / `withdrawn` (self-service). Fixture
generation only considers `confirmed` registrations.

**Capacity and reservation expiry are enforced in SQL, not in the app.**
`register_team_for_tournament()` locks the tournament row and does the
capacity count + insert in one transaction specifically so concurrent
registrations can't oversell a tournament — this was verified with a real
concurrency test (20 simultaneous connections racing for 5 spots produced
exactly 5 `pending` + 15 `waitlisted`, not an approximation). There is no
background job sweeping expired `reserved` registrations; the same
function sweeps *its own tournament's* expired reservations to
`cancelled` every time it runs, which is correct under the same row lock
but means an expired reservation only actually clears on the next
registration attempt for that tournament, not the instant it expires.

**Fixtures and brackets**: `fixtures`/`scores` are deliberately generic
(`round` and `group_label` are free text) — they store whatever shape a
competition's format produced, they don't encode one bracket format
themselves. Round-robin fixtures are fully determined at generation time
(every match's opponents are known immediately, no dependency chain) and
written once. Knockout fixtures are not: a later round starts as
"TBD vs TBD" and gets filled in as earlier rounds are confirmed, via
`bracket_stages` storing `brackets-manager`'s own serialized state per
competition and `lib/bracket.ts`'s `advanceBracket()` rehydrating it,
feeding in a confirmed result, and syncing whichever matches just became
resolvable back into `fixtures`. **Single elimination only** — double
elimination's winner/loser-bracket crossover and grand-final-reset logic
has not been verified against the real library the way everything else
here has (see the round-robin and knockout generation commits for what
*was* verified: participant-id-to-seeding-order mapping, bye handling,
round labelling, an actual 8-team and 5-team play-through including an
upset). Don't add double elimination support without doing the same
level of verification first — it is genuinely easy to get the
loser-bracket routing subtly wrong.

A knockout match that ends level with no penalty result recorded is
**not** auto-resolved — `advanceBracket()` refuses to guess a winner and
leaves the bracket un-advanced rather than silently picking a side. If an
admin directly edits a confirmed score afterwards (the organiser-override
path, `adminSetScore` in `fixtures/actions.ts`) to add a penalty result,
that re-runs `advanceBracket()` too, so the bracket does advance — this
was previously a known gap but is now fixed and verified (a standalone
script reproducing "tie recorded, then a later override call with the
penalty-decided result" confirms the winner propagates into the next
round exactly as a normal first-time confirm would).

# How migrations get verified

Every migration in this repo has been applied against a throwaway local
Postgres 16 instance (`pg_ctlcluster 16 main start`, a disposable
database, a hand-rolled minimal stand-in for Supabase's `auth.users` /
`auth.uid()`) and exercised with real queries run `set role authenticated`
with a session variable standing in for the JWT claim, *not* just
eyeballed as SQL text. This has caught real bugs before they'd have
reached a live project — most notably the registration self-confirm hole
and the webhook idempotency bug described above, both found by testing
the actual authorization behaviour, not by code review alone. Keep doing
this for new migrations: write the policy or function, then write a
short scenario script that proves both the allowed case and the rejected
case, the same way `register_team_for_tournament`'s concurrency test or
the knockout bracket's full play-through were verified. A migration that
"looks right" and a migration that has been shown to reject what it
should reject are not the same thing.

**One real blind spot this local harness had**: this session's test
setup granted `authenticated` a blanket `select, insert, update, delete
on all tables` once, for convenience, before testing anything — which
quietly masked a real gap for weeks of work. **A Supabase project with
the Data API enabled does not grant table access just because a
migration creates a table with RLS policies.** RLS only restricts rows
once a base SQL-level `GRANT` already allows the operation at all; most
tables in this schema had RLS policies but no corresponding `GRANT ...
to authenticated` until `20261128091741`/`20261128100000` added them,
found only once a real Supabase project was actually tested against
(something this sandbox's network policy never allowed doing directly —
it took a parallel session with that access to catch it). **Any new
table needs an explicit `GRANT` for `authenticated` covering whatever
operations its RLS policies are meant to allow, or it will work in this
local harness and fail outright on a real project** — don't rely on the
local harness's blanket grant as a stand-in for checking this.

**Live checks from a cloud sandbox need the proxy.** Node's `fetch`
ignores `HTTPS_PROXY` by default, so a plain `npm run start` here
cannot reach Supabase — every query fails with `fetch failed`, and
pages fall back to their "couldn't load" states while still returning
HTTP 200. Smoke tests reported earlier in this file as "against the
real project" only proved the app ran, not that it read live data.
Start the server with
`NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt npm run start -- -p 3100`
(the Supabase host is on the environment's allowlist), and check
rendered content with Playwright rather than curl — most pages stream
their data inside Suspense, so curl can't tell a loaded page from a
fallback.

# Safeguarding

This platform will eventually handle youth and junior team data. Known,
deliberate design choices so far: team contact details (name/email/phone)
live in `team_contacts`, a separate table from the public `teams` record,
with its own RLS restricted to the team's own managers and that
tournament's admins — never public, even though team *names* are.

**Per-competition result suppression (done,
`20261129240000_competition_level_result_suppression.sql`)** closes the
gap this section used to flag: `tournaments.suppress_public_results`
was tournament-wide only, so a tournament running a junior competition
alongside open-age ones (exactly churches-cup's own shape) couldn't
suppress just the junior results. `competitions.suppress_public_results`
is now a nullable per-competition override — null inherits the
tournament's own flag, `true`/`false` overrides it either direction —
read via `coalesce(competition override, tournament default)` in the
`fixtures`/`scores` SELECT policies (replacing the tournament-only
check those policies used before). `competitions.age_category` is a
free-text label alongside it (e.g. "U12"), informational only — the
boolean is what actually drives visibility, not string-matching
against this field. Managed from the tournament admin page: set at
competition creation, or cycle inherit → hidden → public afterwards via
a button next to each competition (`cycleCompetitionSuppression` in
`admin/actions.ts`).

**Caught a real bug while verifying this, the same way the team
profiles migration caught one**: the first draft assumed the new
`competitions` columns needed no new `anon` grant since they're
"organiser-only inputs" — wrong, because a plain RLS policy's `USING`
clause is evaluated with the EXECUTING role's own column privileges,
not definer privileges. Without `grant select
(suppress_public_results, age_category) on competitions to anon`,
`anon`'s read of `fixtures`/`scores` failed outright with "permission
denied for table competitions" — not a silently-wrong row count, an
outright error, but still only caught by actually running the policy
as `anon`, not by reading it as SQL text. Fixed and re-verified from a
clean database with a two-competition scenario (one suppressed, one
not, in the same public tournament): `anon` sees only the public one's
fixture/score and its `competition_id`; flipping the tournament's own
default to suppressed leaves the explicitly-public-overridden
competition still visible; a signed-in org admin always sees both
regardless.

**Junior scorer display + suppression-bypass fix (done,
`20261129290000_junior_safeguarding.sql`)** closes both halves of
the gap this section used to flag:

1. **The suppression bypass was wider than it needed to be.** The
   fixtures/scores SELECT policies' role branch bypassed
   `suppress_public_results` entirely for ANY org member with the
   volunteer/referee/club_admin role — not just org_admin/
   tournament_admin, who actually administer the tournament and write
   scores. A volunteer with no connection whatsoever to a specific
   suppressed junior competition could still see its full fixtures/
   scores (including full scorer names) via that bypass. Narrowed so
   only org_admin/tournament_admin bypass suppression; volunteer/
   referee/club_admin now follow the same "not suppressed" rule a
   public visitor does — while still keeping the one thing that
   bypass branch legitimately exists for, seeing a PRIVATE
   tournament's fixtures/scores at all (a private tournament has no
   `is_public` fallback, so without some role-based branch a
   volunteer helping run one could see nothing). Verified locally with
   a four-way scenario: `anon` is correctly blocked from a suppressed
   public competition; a volunteer with only a broad org membership
   (no closer connection to that competition) is now ALSO blocked from
   it — the bug this closes — while still seeing a different, private,
   non-suppressed tournament's fixtures; an org_admin still sees
   everything regardless of suppression; a total outsider sees
   neither.
2. **First names only for junior scorers, built.** New
   `competitions.is_junior` (an explicit admin-set flag — not a
   string-match against the free-text `age_category`, which stays
   purely informational per this section's own existing note), toggled
   at competition creation or afterwards via a button on the admin
   tournament page, same pattern as the suppression cycle button.
   `lib/fixtures.ts` carries it through as `FixtureWithTeams.isJunior`;
   `components/match-card.tsx`'s `scorerSummary()` truncates each
   scorer name to its first word ONLY in this read-only display
   function. **Deliberately not done at the data layer** (not in
   `getFixtures()`'s returned data, not in the stored `scores` row):
   the score-EDIT form (`fixture-controls.tsx`) reads
   `fixture.score.scorers1/2` directly to pre-fill itself, and
   truncating there would have meant re-saving a junior score silently
   replaced the real full name with just a first name — a real
   data-loss risk that was caught by tracing the edit form's own data
   source before writing this, not by testing after the fact.
   `anon`'s existing column-restricted grant on `competitions`
   (already flagged elsewhere in this file as something new columns
   always need) got the same `grant select (is_junior)` addition this
   session has added for every prior new column on that table.

Rosters themselves already have no `anon` grant at all (junior player
names were never public there to begin with) and the roster PAGE is
already gated to just the team's own manager/tournament admins — the
leak was always specifically the cross-team-visible scorer list on the
match centre, which is what both fixes above target.

# Business rules worth knowing before changing related code

- Entry fee of 0 means a free tournament; `confirm_free_registration()`
  explicitly refuses to run on anything with `entry_fee_cents > 0`, and
  `reserve_registration_for_payment()` explicitly refuses to run on
  anything with `entry_fee_cents = 0` — these are intentionally mutually
  exclusive checks, not an oversight if you're wondering why both exist.
- `register_team_for_tournament()` takes a `p_channel` parameter
  (`'website'` or `'app'`) distinguishing app-exclusive early access from
  general website registration, per the brief's requirement that app
  users get a registration head start. The mobile app doesn't exist yet,
  so this is currently always called with `'website'` — the plumbing is
  ready for the app's priority window, the window itself has no real
  user yet.
- Group-stage team distribution (`lib/scheduling.ts`'s
  `splitIntoGroups()`) is a simple round-robin split by array index. It
  does **not** implement "avoid teams from the same club in the same
  group" — deferred deliberately, flagged in code, not forgotten.
- The Stripe platform fee (`PLATFORM_FEE_BPS` in `lib/payments.ts`) is a
  placeholder value, not a pricing decision — don't treat its current
  number as meaningful.

## Post deletion + photo storage cleanup

There was previously no real "delete my own post" UI at all — only
`moderate_post()`'s soft removal (status = 'removed', restorable),
gated to org moderators. The `posts` table's own "authors delete
their own posts" and "org moderators delete any post in their org"
RLS policies (both from `20261129210000_community_foundation.sql`)
already existed and already worked, just with nothing in the app
calling them — found by reading the schema, not by it being reported
as broken.

- `deletePostAction(postId, imageUrl)` (`app/community/actions.ts`) —
  a real, permanent `DELETE`. Uses `.delete().eq("id", postId)
  .select("id")` rather than just checking for an error: a Postgres
  `DELETE` that matches zero rows (RLS silently rejected it) is NOT an
  error, so checking only `error` would have cleaned up a photo even
  when nothing was actually deleted. Only when the returned `data`
  genuinely contains the deleted row does it also remove the photo
  from storage — closing the "uploaded files are never deleted" gap
  flagged when photo upload was first built.
- `communityPhotoPathFromUrl()` parses our own bucket's public-URL
  shape (`.../storage/v1/object/public/community-photos/<path>`) back
  into a storage path; anything else (a pasted external URL, a photo
  in some other bucket) is left alone, there's nothing of ours to
  clean up. Doesn't itself re-check whose folder it is — the DELETE
  still goes through `storage.objects`' own RLS (requires the path's
  top-level folder to equal the caller's `auth.uid()` —
  `20261129280000_community_photo_storage.sql`), so a forged
  `image_url` pointing at someone else's upload is rejected by that
  policy, not by this string match.
- A new `DeletePostButton` (shared) appears twice: for the post's own
  author, on ANY status (not gated on being a moderator at all — RLS
  is the real gate); and for an org moderator, only after they've
  already soft-removed a post, as a deliberate second step so the
  common "hide it, maybe restore later" case stays one click and
  permanent deletion isn't the default button offered.
- **Deliberately NOT changed**: `moderate_post()`'s soft removal never
  touches storage — a removed post can still be restored later
  (`moderate_post(id, 'published')`), so deleting its photo at that
  point would silently break restoration.
- **Verified locally**: a total outsider's delete attempt affects zero
  rows (confirmed via `DELETE 0`, not just "no error"); the post's own
  author deletes it successfully; an org admin deletes a DIFFERENT
  post they didn't author, via the moderator policy, also
  successfully — the same three cases `deletePostAction`'s own
  row-count check relies on. `communityPhotoPathFromUrl()`'s parsing
  verified standalone against a real public-URL shape, an unrelated
  external URL, and `null`.

# Tournament types + Playing Sessions (scheduling redesign, slice 1)

Creating a tournament now starts with a choice of three types
(`/orgs/[orgSlug]/admin/tournaments/new` with no `?type=` shows the
picker):

- **1-day** (`single_day`) — the existing create form and flow,
  unchanged. It's what the organiser knows best, so nothing about it
  was altered beyond a hidden `tournamentType` field. Every tournament
  that existed before this migration defaults to `single_day`.
- **Multi-day** (`multi_day`) — the form swaps Starts/Ends for a list
  of playing days (date + from/until each, at least two). The
  tournament's own `starts_at`/`ends_at` are derived from the
  earliest/latest day, and re-derived whenever a day is added or
  removed later (`syncMultiDayRange` in `admin/actions.ts`).
- **Weekly** (`weekly`) — a season start/end plus any set of weekdays
  (one night or all seven — the organiser explicitly asked for no cap
  beyond "just select the days"), each with its own hours.

`20261129300000_tournament_types_playing_sessions.sql` adds
`tournaments.tournament_type` and a `playing_sessions` table — one row
per date (multi-day) or per weekday (weekly), exactly one of
`session_date`/`weekday` set (check constraint), unique per tournament,
finish after start. RLS mirrors `notices`: readable wherever the
tournament is, managed by `administers_tournament()`. `anon` got both a
`playing_sessions` grant and `tournament_type` added to its
column-restricted `tournaments` grant. **Apply this migration before
deploying the code** — `getTournamentBySlug()` now selects
`tournament_type`, so without the column every tournament page fails
to load.

- `lib/playing-sessions.ts` — pure, import-free parsing/validation
  (`parsePlayingSessions`, `parseSessionRow`, `describeSession`),
  covered by `tests/playing-sessions.test.mjs`.
- `createTournament` inserts the tournament with `.select("id")`, then
  its sessions; if the sessions insert fails it deletes the tournament
  again so a resubmit doesn't hit the duplicate-name check.
- Admin tournament page: a "Playing days"/"Playing nights" section
  (list, remove, add) for multi-day/weekly, and the type in the header.
  `addPlayingSession` takes the type from the server-loaded tournament,
  never the form.
- The create form's session rows persist to sessionStorage (same
  remount-after-failed-submit reason as the rest of that form), read
  via `useSyncExternalStore` so a restored draft can't cause a
  hydration mismatch.
- **Verified locally**: default type for pre-existing rows, duplicate
  weekday/date rejected, date+weekday together rejected, backwards
  times rejected, unknown type rejected, outsider can read but not
  insert/delete, anon reads a published tournament's sessions but not a
  draft's, tournament delete cascades. (The local auth stub errors when
  `anon` runs after `reset "test.current_user_id"` — it casts `''` to
  uuid; real `auth.uid()` returns null. Run anon checks in a fresh
  session.)

## Slice 2 — stage sessions, allocation and one scheduling engine

`20261130100000_session_allocation.sql` adds `playing_sessions.venue`,
`playing_session_pitches` (no rows = all pitches), `competition_sessions`
(no rows = any session), `competitions.session_allocation`
(`flexible` | `fixed` | `rotating` | `manual`, default `flexible`) and
`competition_group_sessions` (fixed group nights). Read by org members,
written by tournament admins; every policy's WITH CHECK also requires
the session, pitch and competition to belong to the **same**
tournament — verified that an admin of two tournaments still can't
cross-link them.

`lib/session-scheduler.ts` is the single engine (pure, tested in
`tests/session-scheduler.test.mjs`):

- `expandSessions()` turns sessions into dated windows — weekly
  sessions on every matching weekday of the season, dated sessions on
  their own date — in the tournament's time zone, skipping
  clock-change gaps and any `excludedDates` (the parameter exists for
  slice 4; nothing passes it yet).
- `scheduleAcrossSessions()` places fixtures earliest-first on each
  window's slot grid (window start + n × (match + turnaround)):
  pitch turnaround, team recovery, optional max games per team per
  window, round order (a group's round N kicks off no earlier than its
  round N−1; a knockout round waits for the whole previous round to
  finish plus recovery), the stage's allowed sessions, fixed group
  nights, and rotation (`(group index + round − 1) mod n` over the
  stage's sessions sorted by id). What can't fit is returned with a
  reason instead of throwing; anything depending on an unfitted earlier
  round is held back rather than played out of order.
- Known simplification: the slot grid is anchored to the window start,
  so a knockout round that becomes free at 21:20 waits for the 22:00
  slot rather than starting at 21:20.

Admin page (multi-day/weekly only for now): each session gets a
"Venue & pitches" editor; a new "Schedule from playing sessions"
section per competition sets its sessions/mode/group nights and runs
`scheduleFromSessions` — **preview** returns the proposed calendar and
the unfittable games; **publish** recomputes from the database (never
trusts a client-sent preview) and saves via `applySchedule`. Games with
a recorded score never move; already-timed games only move with
"reschedule" ticked; everything else scheduled in the tournament is
worked around. A stage fed by groups (`advance_from_position_*`) or a
feeder knockout starts after the feeding matches end plus recovery,
and refuses until those are scheduled. Nothing is ever placed in the
past. A 1-day tournament with no session rows is treated as one window
(its date + Date & timings start/end) inside the same action, but its
admin page still shows the existing bulk schedulers, unchanged.

**Not verified in a signed-in browser yet** — the engine and RLS are
tested; the preview/publish round trip needs a test organiser account.

## Weekly fees and open-ended seasons

Decided with the organiser: multi-day (weekend) tournaments are
unchanged. Weekly tournaments take **no end date at creation** —
`parsePlayingSessions` now requires only a season start and always
returns `endsAt: null` for weekly. `scheduleFromSessions` looks 365
days ahead from the season start for windows, and on publish sets
`ends_at` to the local date of the tournament's last scheduled fixture
(recomputed on every publish, so a later playoff stage moves it on).

`20261130110000_weekly_fees.sql` adds `tournaments.match_fee_cents`
(anon-readable). For weekly tournaments the existing entry fee is
presented as a **non-refundable deposit to hold a team's place**, still
paid online at registration through the unchanged Stripe path; the
match fee is per team per game, **displayed only and paid on the
night** — nothing in the payments code reads it, deliberately (online
per-match charging would need saved cards, failures and refunds).
Shown on the create form, the public tournament page and discovery
cards. **Apply the migration before deploying**: discovery and
tournament pages select `match_fee_cents` and fail without it.

**Not done yet — later slices of this same model, not separate
engines**: a finals-night rule *within* one knockout competition (today the
final shares its competition's sessions — put it on its own night by
limiting that competition to the finals session, or a separate
competition); team availability; a minimum games per evening;
excluded dates UI; postponements and catch-up sessions; moving 1-day
tournaments onto this engine in the UI and retiring the old bulk
schedulers. The "Date & timings" form still shows for every type and can
change a multi-day tournament's start/end independently of its playing
days until slice 2 reconciles the two.

# Consolidation phase — preparing for a closed beta with real team managers

Having built out the core platform (tournaments, community, push,
PWA), the current phase is deliberately NOT new features — it's
reviewing and hardening what already exists before real Churches Cup
team managers use it. Decisions already made (so later work doesn't
need to re-litigate them):

- **Photo consent**: no new consent-management UI — relying on
  whatever photo consent Ambassadors FC already collects at team
  registration elsewhere. Nothing to build here specifically.
- **Membership approval/revocation scope**: team invite-link
  supporters only (`team_supporters`/`team_invite_links`,
  `20261129250000`) — NOT org-level role revocation. A manager should
  be able to approve a join request before it grants community
  access (currently instant on following the link), and remove an
  existing supporter.
- **Personalised feed**: stays the single `/community` feed — posts
  from teams the viewer follows or manages are surfaced/prioritised
  within it, nothing hidden, no separate tab.
- **App-exclusive early registration**: explicitly OUT of scope for
  this phase. `register_team_for_tournament()`'s `p_channel` plumbing
  stays as infrastructure-only until a real native app exists — see
  "Business rules worth knowing" above. Don't build a PWA-detection
  stand-in for this without being asked again.

Slices closed so far this phase: junior scorer display + the
suppression-bypass RLS fix, post deletion + photo storage cleanup
(above), and notice/post deletion sync, invite links through sign-in
and supporter approval (below). Still to come: the
personalised feed, and a real-browser/mobile/registration/payment/
multi-tenant testing pass (this sandbox has Playwright + a pre-
installed Chromium available, finally closing the "never exercised
against a real browser" gap repeated throughout this file — to be
run against a disposable test org, never real Churches Cup data).

# Working conventions

- **Never attempt the whole brief in one slice.** Each piece of work in
  this repo's history has been one coherent, independently-verified
  vertical slice (schema → auth → registration → scheduling → payments),
  committed and pushed on its own, not a sprawling partial
  implementation of everything at once. Keep doing that.
- **Test before trusting, every time, even under time pressure.** Every
  migration has a verification story (see above). Every non-trivial piece
  of third-party library behaviour this codebase depends on
  (`brackets-manager`'s participant-id assignment order, Stripe's
  Checkout Session `expires_at` minimum, the real shape of Stripe's
  Connect API params) was checked against the actual installed
  dependency's source or types before being relied on, not assumed from
  training data or documentation memory — both Next.js 16 and the current
  Stripe SDK have real, easy-to-get-wrong differences from older
  versions.
- Local-only test artifacts (throwaway Postgres databases, scratch SQL/
  JS files used to verify a migration) are never committed — if you add
  a verification script, keep it out of the repo unless it's meant to be
  a lasting test.


## Regional events and fixture recovery

- New tournament creation stores `settings.region` (host country and entry
  currency) and `settings.schedule.timeZone` (IANA identifier). No new schema
  or permission grants. Legacy events retain GB/GBP and Europe/London.
- Currency is fixed at tournament creation and copied by templates; date and
  branding edits preserve it. Checkout and the payment record use the same
  event currency. Only the explicitly listed two-decimal currencies in
  `lib/regions.ts` are currently supported; add other exponents deliberately.
  Host country does not imply the organiser legal entity's Stripe country.
- Group/knockout plans now have independent `groupRestMinutes` and
  `knockoutRestMinutes` (20 minutes by default), measured from final whistle
  to next kickoff, distinct from pitch turnaround. The scheduler fills breaks
  with other ready games or leaves idle slots. It checks team and pitch
  reservations from fixtures outside the selected pass; confirmed games stay
  fixed. Missing lengths on booked fixtures must be supplied first.
- Knockout rounds wait for the previous round's finish plus recovery, including
  TBD participants; knockouts also wait for all scheduled group games. Manual
  edits check recovery, pitch occupancy, event window and knockout feeders.
  Bulk passes reject schedules outside saved dates/start/finish before writes.
- League matchdays use calendar days in the event zone so DST cannot move a
  weekly kickoff by an hour. Display, bulk actions and manual controls use the
  saved event zone; timestamps remain UTC.
- `tests/fixture-spacing.test.mjs` exercises actual brackets-manager group
  pairings, shared/parallel pitches, reservations, TBD knockout rounds, manual
  conflicts and DST. Regional tests verify creation and mocked Stripe currency
  consistency. Real cross-border payments/onboarding are not verified by these
  mocked tests. Full interface translations and national-office onboarding
  remain separate rollout work, not implied by choosing a host country.

## November 29 app review follow-up

`getTeamProfile()` now requests owner columns only after a real signed-in user
has been resolved. Anonymous team reads must stay at `id, name` — querying
`created_by` makes the entire public read fail under existing column grants.
`tests/team-profile-public.test.mjs` covers anonymous, owner and outsider paths.
Junior leaderboards now aggregate identities before first-name display, keeping
raw stored scorer names unchanged. This is display protection only: see the
remaining direct-Data-API scorer-name exposure and missing live-table findings
in README's dated review notes. Do not describe all junior names as private
until database-side exposure has actually been addressed and verified.

## French interface

French (`fr`) is the fifth interface language, alongside English,
Spanish, Albanian and Czech. `src/lib/messages/fr.json` covers every
key in the other dictionaries (the language test now enforces French
too). It is registered in `lib/languages.ts`, the dictionary loader in
`components/request-language.tsx`, the office-settings form/action and
`lib/office-defaults.ts`; `20261130120000_french_language.sql` widens
`organisation_settings.default_language`'s check constraint to allow
`fr`. Browsers sending `Accept-Language: fr…` now get French
automatically. Translations were written by the assistant, not a
native speaker — have a French speaker review before relying on them
for a French audience. Watch for UI phrases split across two `<Text>`
pieces (e.g. the home hero "More than" / "a match."): translate them
so they read naturally when joined, since French elision and word
order don't always survive a literal split.

## Notice/post deletion sync, supporter approval, invite links through sign-in

`20261130130000_notice_post_sync_supporter_approval.sql`:

- **Notices and their mirrored post are deleted together.**
  `notices.post_id` (unique) points at the `tournament_update` post
  `postNotice()` creates; `postNotice` stores it straight after
  `create_post()`. Deleting the post (Community, by its author or an org
  moderator) cascades to the notice through the FK; deleting the notice
  (admin page, or with its tournament) removes the post through the
  `notices_delete_mirrored_post` trigger (SECURITY DEFINER). A
  `notices_check_post_link` trigger only allows linking to the same
  tournament's `tournament_update` post — without it an admin could
  point a notice at someone else's post and have the trigger delete it.
  Notices posted before this were backfilled by matching tournament,
  body and a 2-minute window, one-to-one matches only. Soft removal
  (`moderate_post` → removed) still leaves the notice alone.
- **Supporters need the team manager's approval.**
  `team_supporters.status` (`pending` | `approved`; existing rows stay
  approved), `approved_at`, `approved_by`. `join_team_via_invite()` now
  inserts `pending`; `is_org_participant()` only counts `approved`.
  Approval is only via `approve_team_supporters(team, user | null)`
  (null = approve all), which re-checks `manages_team()` — there is no
  UPDATE grant, so nobody approves themselves. A new delete policy lets
  managers decline or remove a supporter; someone removed can ask again
  and is pending again. The team page's "Invite supporters" card lists
  requests (Approve / Approve all / Decline) and supporters (Remove).
- **Invite links survive sign-in.** `lib/safe-next.ts`'s
  `safeNextPath()` accepts only a same-site path (no `//host`,
  backslashes, control characters or auth pages) and is the only way a
  `?next=` value is ever used. Password sign-in redirects to it
  directly; Google sign-in and email sign-up store it in a 1-hour
  httpOnly `auth_next` cookie (Supabase's redirect allow-list would
  reject a query string on the callback), which `/auth/callback` and
  `/auth/confirm` re-validate and clear. An email confirmation opened
  in another browser lands on the home page. The invite page shows
  "Sign in to join" / "Create an account" with the return path, then
  "Ask to join", then "waiting for approval".

**Verified locally** (fresh DB with all earlier migrations, seeded,
then this one applied): backfill linked the old notice; deleting a
notice removed its post and not an unrelated announcement; deleting
the mirrored post removed the notice; deleting a tournament removed its
mirrored posts; a cross-tournament link was rejected; an admin of
another org deleted nothing. A new supporter is pending and not a
participant; can't approve themselves (function error) or update the
row (permission denied); the manager approves (participant), an
outsider can't remove them, the manager can (no longer a participant);
rejoining is pending again; supporters can still leave. Tests:
`tests/safe-next.test.mjs` and the return-path cases in
`tests/google-auth.test.mjs`. Live: sign-in/sign-up carry a valid
`next` and drop an off-site one. **Not exercised signed in yet** — the
join/approve round trip needs a test account.

