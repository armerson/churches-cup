import { Suspense } from "react";
import { getCommunityFeed, type CommunityPost } from "@/lib/community";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";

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

function PostCard({ post }: { post: CommunityPost }) {
  return (
    <li className="card community-post">
      <div className="flex flex-wrap items-center gap-2 text-xs muted">
        <span className="eyebrow">{POST_TYPE_LABEL[post.postType] ?? post.postType}</span>
        <span>· {post.orgName}</span>
        {post.tournamentName && <span>· {post.tournamentName}</span>}
        {post.authorTeamName && <span>· {post.authorTeamName}</span>}
        <span>· {postDate(post.createdAt)}</span>
      </div>
      {post.title && <h3>{post.title}</h3>}
      {post.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- author-entered external URL, not a local/optimizable asset
        <img src={post.imageUrl} alt="" className="community-post-image" />
      )}
      {post.body && <p>{post.body}</p>}
    </li>
  );
}

export default function CommunityPage() {
  return (
    <main className="page-container">
      <PageHeading
        eyebrow="Football. Faith. Community."
        title="Community"
        description="Announcements, tournament updates and news from Ambassadors — year-round, not just on matchday."
      />
      <Suspense fallback={<Skeleton cards={4} />}>
        <CommunityFeed />
      </Suspense>
    </main>
  );
}

async function CommunityFeed() {
  const posts = await getCommunityFeed();

  if (posts.length === 0) {
    return (
      <EmptyState
        icon="bell"
        title="Nothing here yet"
        description="Announcements and updates from your tournaments will appear here. Sign in and join a team to see your organisation's community."
      />
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </ul>
  );
}
