import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { getOrgIdBySlug } from "@/lib/tournaments";
import { getOrgReports, getOrgPendingPosts, getModerationLog } from "@/lib/community";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { resolveReportAction, moderatePendingPostAction } from "./actions";

type Props = { params: Promise<{ orgSlug: string }> };

export default function CommunityModerationPage({ params }: Props) {
  return (
    <main className="page-container">
      <PageHeading
        eyebrow="Organiser workspace"
        title="Community moderation"
        description="Open reports and posts awaiting review for your organisation."
      />
      <Suspense fallback={<Skeleton cards={3} />}>
        <ModerationContent params={params} />
      </Suspense>
    </main>
  );
}

function reportTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Europe/London",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function ModerationContent({ params }: Props) {
  const { orgSlug } = await params;
  if (!(await isOrgAdmin(orgSlug))) notFound();
  const orgId = await getOrgIdBySlug(orgSlug);
  if (!orgId) notFound();

  const [reports, pendingPosts, log] = await Promise.all([
    getOrgReports(orgId),
    getOrgPendingPosts(orgId),
    getModerationLog(orgId),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Awaiting review ({pendingPosts.length})</h2>
        {pendingPosts.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing is waiting for approval.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {pendingPosts.map((post) => {
              const approve = moderatePendingPostAction.bind(null, post.id, orgSlug, "published");
              const remove = moderatePendingPostAction.bind(null, post.id, orgSlug, "removed");
              return (
                <li key={post.id} className="flex flex-col gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
                  <span className="text-xs text-zinc-500">
                    {post.postType} · {post.authorTeamName ?? "an individual"} · {reportTime(post.createdAt)}
                  </span>
                  {post.title && <strong>{post.title}</strong>}
                  {post.body && <p>{post.body}</p>}
                  <div className="flex gap-2 text-xs">
                    <form action={approve}>
                      <button type="submit" className="rounded border border-green-600 px-2 py-0.5 text-green-700">
                        Approve
                      </button>
                    </form>
                    <form action={remove}>
                      <button type="submit" className="rounded border border-red-600 px-2 py-0.5 text-red-700">
                        Remove
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Open reports ({reports.length})</h2>
        {reports.length === 0 ? (
          <EmptyState icon="shield" title="No open reports" description="Reported posts and comments will appear here." />
        ) : (
          <ul className="flex flex-col gap-2">
            {reports.map((report) => {
              const dismiss = resolveReportAction.bind(null, report.id, orgSlug, "dismissed");
              const action = resolveReportAction.bind(null, report.id, orgSlug, "actioned");
              return (
                <li key={report.id} className="flex flex-col gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
                  <span className="text-xs text-zinc-500">
                    Reported {report.targetType} · {reportTime(report.createdAt)}
                  </span>
                  {report.preview && <p className="text-zinc-700">&ldquo;{report.preview}&rdquo;</p>}
                  {report.reason && <p className="text-xs text-zinc-500">Reason: {report.reason}</p>}
                  <div className="flex gap-2 text-xs">
                    <form action={action}>
                      <button type="submit" className="rounded border border-red-600 px-2 py-0.5 text-red-700">
                        Mark actioned
                      </button>
                    </form>
                    <form action={dismiss}>
                      <button type="submit" className="rounded border border-zinc-300 px-2 py-0.5">
                        Dismiss
                      </button>
                    </form>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium">Activity log</h2>
        {log.length === 0 ? (
          <p className="text-sm text-zinc-500">No moderation actions yet.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-xs text-zinc-500">
            {log.map((entry) => (
              <li key={entry.id}>
                {reportTime(entry.createdAt)} · {entry.actorName} {ACTION_LABEL[entry.action] ?? entry.action}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  post_approved: "approved a pending post",
  post_removed: "removed a post",
  post_restored: "restored a post",
  comment_removed: "removed a comment",
  comment_restored: "restored a comment",
  report_actioned: "marked a report as actioned",
  report_dismissed: "dismissed a report",
};
