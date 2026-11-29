"use client";
import { Text } from "@/components/language-provider";
import { createOrRegenerateInviteAction } from "./actions";
import type { TeamInvite } from "@/lib/team-profile";
// siteUrl is read client-side purely for display (building the
// shareable link text) — NEXT_PUBLIC_* env vars are inlined at build
// time, same as everywhere else this app reads one client-side.
export function InviteSection({ teamId, invite }: {
    teamId: string;
    invite: TeamInvite | null;
}) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    const boundAction = createOrRegenerateInviteAction.bind(null, teamId);
    const link = invite ? `${siteUrl}/invite/${invite.token}` : null;
    return (<section className="card flex flex-col gap-2">
      <h2 className="font-medium"><Text>{"Invite supporters"}</Text></h2>
      <p className="text-sm text-zinc-500"><Text>{"Share this link with players, parents and supporters who aren't registered managers \u2014 anyone who follows it joins this team's community (announcements, photos, team updates), with no squad or schedule editing rights."}</Text></p>
      {link && (<>
          <p className="rounded border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs break-all">{link}</p>
          <p className="text-xs text-zinc-500">
            {invite!.supporterCount}<Text>{" supporter"}</Text>{invite!.supporterCount === 1 ? "" : <Text>{"s"}</Text>}<Text>{"joined so far."}</Text></p>
        </>)}
      <form action={boundAction}>
        <button type="submit" className="button secondary w-fit">
          {link ? <Text>{"Regenerate link (invalidates the old one)"}</Text> : <Text>{"Create invite link"}</Text>}
        </button>
      </form>
    </section>);
}
