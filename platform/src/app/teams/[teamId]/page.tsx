import { RoundName, Text } from "@/components/language-provider";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getTeamProfile, getTeamHistory, getTeamInvite } from "@/lib/team-profile";
import { PageHeading, Skeleton, TeamCrest, StatusBadge } from "@/components/ui";
import { FollowButton } from "./follow-button";
import { EditProfileForm } from "./edit-profile-form";
import { InviteSection } from "./invite-section";
type Props = {
    params: Promise<{
        teamId: string;
    }>;
};
export default function TeamProfilePage({ params }: Props) {
    return (<main className="page-container narrow">
      <Suspense fallback={<Skeleton cards={2}/>}>
        <TeamProfileContent params={params}/>
      </Suspense>
    </main>);
}
async function TeamProfileContent({ params }: Props) {
    const { teamId } = await params;
    const profile = await getTeamProfile(teamId);
    if (!profile)
        notFound();
    const [history, invite] = await Promise.all([
        getTeamHistory(teamId),
        profile.canEdit ? getTeamInvite(teamId) : Promise.resolve(null),
    ]);
    const championships = history.filter((h) => h.isChampion);
    return (<>
      <PageHeading eyebrow={<Text values={[profile.followerCount]}>{profile.followerCount === 1 ? "{0} follower" : "{0} followers"}</Text>} title={profile.name} description={profile.bio ?? undefined} action={<FollowButton teamId={profile.teamId} isFollowing={profile.isFollowing}/>}/>

      <section className="card flex items-center gap-4">
        {profile.crestUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- manager-entered external URL, not a local/optimizable asset
        <img src={profile.crestUrl} alt={`${profile.name} crest`} className="h-16 w-16 rounded object-cover"/>) : (<TeamCrest name={profile.name}/>)}
        <div className="text-sm text-zinc-500">
          {profile.foundedYear && <p><Text>{"Founded "}</Text>{profile.foundedYear}</p>}
          {profile.homeVenue && <p>{profile.homeVenue}</p>}
        </div>
      </section>

      {championships.length > 0 && (<section className="flex flex-wrap gap-2">
          {championships.map((c) => (<span key={c.tournamentId} className="rounded-full border border-amber-400 bg-amber-50 px-3 py-1 text-xs text-amber-800"><Text>{"\uD83C\uDFC6 Champions \u2014 "}</Text>{c.tournamentName}
            </span>))}
        </section>)}

      <section className="flex flex-col gap-2">
        <h2 className="font-medium"><Text>{"Tournament history"}</Text></h2>
        {history.length === 0 ? (<p className="text-sm text-zinc-500"><Text>{"No tournaments played yet."}</Text></p>) : (<ul className="flex flex-col gap-2">
            {history.map((h) => (<li key={h.tournamentId} className="flex items-center justify-between gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
                <span>
                  <strong>{h.tournamentName}</strong>
                  <span className="block text-xs text-zinc-500">
                    {h.orgName}
                    {h.deepestRound && <> · {h.isChampion ? <Text>{"Winners"}</Text> : <><Text>{"Reached "}</Text><RoundName value={h.deepestRound}/></>}</>}
                  </span>
                </span>
                <StatusBadge status={h.tournamentStatus}/>
              </li>))}
          </ul>)}
      </section>

      {profile.canEdit && <InviteSection teamId={profile.teamId} invite={invite}/>}
      {profile.canEdit && <EditProfileForm profile={profile}/>}
    </>);
}
