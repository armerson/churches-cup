import { Text } from "@/components/language-provider";
import { Suspense } from "react";
import { getCommunityFeed, getPostableOrgs, getMyPostableTeams, type CommunityPost, } from "@/lib/community";
import { getCurrentUser } from "@/lib/auth";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { NewPostForm } from "./new-post-form";
import { ReactionBar, CommentSection, ModerationControls, ReportButton, BlockButton, PollCard, DeletePostButton } from "./post-controls";
const POST_TYPE_LABEL: Record<string, string> = {
    announcement: "Announcement",
    tournament_update: "Tournament update",
    photo: "Photo",
    team_update: "Team update",
    testimony: "Testimony",
    ministry: "Ministry",
    poll: "Poll",
};
function postDate(iso: string): string {
    return new Date(iso).toLocaleString("en-GB", {
        timeZone: "Europe/London",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
    });
}
function PostCard({ post, myUserId }: {
    post: CommunityPost;
    myUserId: string | null;
}) {
    const isAuthor = myUserId != null && myUserId === post.authorUserId;
    return (<li className="card community-post">
      <div className="flex flex-wrap items-center gap-2 text-xs muted">
        <span className="eyebrow">{<Text>{POST_TYPE_LABEL[post.postType] ?? post.postType}</Text>}</span>
        <span>· {post.orgName}</span>
        {post.tournamentName && <span>· {post.tournamentName}</span>}
        <span>· {post.authorTeamName ?? post.authorName}</span>
        <span>· {postDate(post.createdAt)}</span>
        {post.status === "pending_review" && <span className="text-amber-600"><Text>{"\u00B7 Pending review"}</Text></span>}
        {post.status === "removed" && <span className="text-red-600"><Text>{"\u00B7 Removed"}</Text></span>}
      </div>
      {post.title && <h3>{post.title}</h3>}
      {post.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- author-entered external URL, not a local/optimizable asset
        <img src={post.imageUrl} alt="" className="community-post-image"/>)}
      {post.body && <p>{post.body}</p>}
      {post.status === "published" && post.poll && <PollCard poll={post.poll} canVote={myUserId != null}/>}
      {post.status === "published" && (<>
          <ReactionBar postId={post.id} counts={post.reactionCounts} myReaction={post.myReaction}/>
          <CommentSection postId={post.id} comments={post.comments} myUserId={myUserId} isModerator={post.isModerator}/>
        </>)}
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          {post.status !== "pending_review" && !isAuthor && myUserId && <ReportButton postId={post.id}/>}
          {!isAuthor && myUserId && post.authorUserId && <BlockButton userId={post.authorUserId}/>}
          {/* The author's own permanent delete — distinct from a
            moderator's soft "Remove"/restore below, which this isn't
            gated on being a moderator for at all (RLS's "authors
            delete their own posts" policy is the real gate). */}
          {isAuthor && <DeletePostButton postId={post.id} imageUrl={post.imageUrl}/>}
        </div>
        {post.isModerator && <ModerationControls postId={post.id} status={post.status} imageUrl={post.imageUrl}/>}
      </div>
    </li>);
}
export default function CommunityPage() {
    return (<main className="page-container">
      <PageHeading eyebrow={<Text>{"Football. Faith. Community."}</Text>} title={<Text>{"Community"}</Text>} description={<Text>{"Announcements, tournament updates and news from Ambassadors \u2014 year-round, not just on matchday."}</Text>}/>
      <Suspense fallback={<Skeleton cards={4}/>}>
        <CommunityContent />
      </Suspense>
    </main>);
}
async function CommunityContent() {
    const [posts, orgs, teams, user] = await Promise.all([
        getCommunityFeed(),
        getPostableOrgs(),
        getMyPostableTeams(),
        getCurrentUser(),
    ]);
    return (<div className="flex flex-col gap-4">
      <NewPostForm orgs={orgs} teams={teams}/>
      {posts.length === 0 ? (<EmptyState icon="bell" title={<Text>{"Nothing here yet"}</Text>} description={<Text>{"Announcements and updates from your tournaments will appear here. Sign in and join a team to see your organisation's community."}</Text>}/>) : (<ul className="flex flex-col gap-3">
          {posts.map((post) => (<PostCard key={post.id} post={post} myUserId={user?.id ?? null}/>))}
        </ul>)}
    </div>);
}
