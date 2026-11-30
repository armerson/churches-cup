"use client";
import { Text, useT } from "@/components/language-provider";
import { approveSupporterAction, createOrRegenerateInviteAction, removeSupporterAction } from "./actions";
import type { TeamInvite, TeamSupporter } from "@/lib/team-profile";
// siteUrl is read client-side purely for display (building the
// shareable link text) — NEXT_PUBLIC_* env vars are inlined at build
// time, same as everywhere else this app reads one client-side.
export function InviteSection({ teamId, invite }: {
    teamId: string;
    invite: TeamInvite | null;
}) {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
    const boundAction = createOrRegenerateInviteAction.bind(null, teamId);
    const link = invite?.token ? `${siteUrl}/invite/${invite.token}` : null;
    const supporters = invite?.supporters ?? [];
    const pending = supporters.filter((s) => s.status === "pending");
    const approved = supporters.filter((s) => s.status === "approved");
    return (<section className="card flex flex-col gap-3">
      <h2 className="font-medium"><Text>{"Invite supporters"}</Text></h2>
      <p className="text-sm text-zinc-500"><Text>{"Share this link with players, parents and supporters who aren't registered managers. You approve each person before they join this team's community (announcements, photos, team updates). They get no squad or schedule editing rights."}</Text></p>
      {link && <p className="rounded border border-zinc-200 bg-zinc-50 px-2 py-1 font-mono text-xs break-all">{link}</p>}
      <form action={boundAction}>
        <button type="submit" className="button secondary w-fit">
          {link ? <Text>{"Regenerate link (invalidates the old one)"}</Text> : <Text>{"Create invite link"}</Text>}
        </button>
      </form>

      {pending.length > 0 && (<div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-medium"><Text values={[pending.length]}>{"Waiting for approval ({0})"}</Text></h3>
            {pending.length > 1 && (<form action={approveSupporterAction.bind(null, teamId, null)}>
                <button type="submit" className="button secondary text-xs"><Text>{"Approve all"}</Text></button>
              </form>)}
          </div>
          <ul className="flex flex-col gap-1 text-sm">
            {pending.map((s) => (<SupporterRow key={s.userId} teamId={teamId} supporter={s}/>))}
          </ul>
        </div>)}

      <div className="flex flex-col gap-2">
        <h3 className="text-sm font-medium"><Text values={[approved.length]}>{"Supporters ({0})"}</Text></h3>
        {approved.length === 0 ? (<p className="text-xs text-zinc-500"><Text>{"No supporters yet."}</Text></p>) : (<ul className="flex flex-col gap-1 text-sm">
            {approved.map((s) => (<SupporterRow key={s.userId} teamId={teamId} supporter={s}/>))}
          </ul>)}
      </div>
    </section>);
}
function SupporterRow({ teamId, supporter }: {
    teamId: string;
    supporter: TeamSupporter;
}) {
    const t = useT();
    const isPending = supporter.status === "pending";
    return (<li className="flex items-center justify-between gap-2 rounded border border-zinc-200 px-2 py-1">
      <span>{supporter.name ?? <Text>{"Unnamed supporter"}</Text>}</span>
      <span className="flex items-center gap-3">
        {isPending && (<form action={approveSupporterAction.bind(null, teamId, supporter.userId)}>
            <button type="submit" className="text-xs font-semibold text-blue-800 underline"><Text>{"Approve"}</Text></button>
          </form>)}
        <form action={removeSupporterAction.bind(null, teamId, supporter.userId)} onSubmit={(e) => {
            if (!isPending && !window.confirm(t("Remove this supporter from the team's community? They can ask to join again with the invite link.")))
                e.preventDefault();
        }}>
          <button type="submit" className="text-xs text-red-600 underline">{isPending ? <Text>{"Decline"}</Text> : <Text>{"Remove"}</Text>}</button>
        </form>
      </span>
    </li>);
}
