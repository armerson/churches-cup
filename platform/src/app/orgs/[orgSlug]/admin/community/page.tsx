import { Text } from "@/components/language-provider";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { getOrgIdBySlug } from "@/lib/tournaments";
import { getOrgReports, getOrgPendingPosts, getModerationLog } from "@/lib/community";
import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { resolveReportAction, moderatePendingPostAction } from "./actions";
type Props = {
    params: Promise<{
        orgSlug: string;
    }>;
    searchParams: Promise<{
        reportsPage?: string;
        pendingPage?: string;
        logPage?: string;
    }>;
};
export default function CommunityModerationPage({ params, searchParams }: Props) {
    return (<main className="page-container">
      <PageHeading eyebrow={<Text>{"Organiser workspace"}</Text>} title={<Text>{"Community moderation"}</Text>} description={<Text>{"Open reports and posts awaiting review for your organisation."}</Text>}/>
      <Suspense fallback={<Skeleton cards={3}/>}>
        <ModerationContent params={params} searchParams={searchParams}/>
      </Suspense>
    </main>);
}
function toPage(value: string | undefined): number {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : 0;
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
async function ModerationContent({ params, searchParams }: Props) {
    const { orgSlug } = await params;
    const sp = await searchParams;
    if (!(await isOrgAdmin(orgSlug)))
        notFound();
    const orgId = await getOrgIdBySlug(orgSlug);
    if (!orgId)
        notFound();
    const reportsPage = toPage(sp.reportsPage);
    const pendingPage = toPage(sp.pendingPage);
    const logPage = toPage(sp.logPage);
    const [reportsResult, pendingResult, logResult] = await Promise.all([
        getOrgReports(orgId, reportsPage),
        getOrgPendingPosts(orgId, pendingPage),
        getModerationLog(orgId, logPage),
    ]);
    const reports = reportsResult.items;
    const pendingPosts = pendingResult.items;
    const log = logResult.items;
    return (<div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="font-medium"><Text>{"Awaiting review"}</Text>{pendingPage > 0 ? <Text values={[pendingPage + 1]}>{" (page {0})"}</Text> : ""}</h2>
        {pendingPosts.length === 0 ? (<p className="text-sm text-zinc-500">
            {pendingPage > 0 ? <Text>{"No more posts waiting for approval."}</Text> : <Text>{"Nothing is waiting for approval."}</Text>}
          </p>) : (<ul className="flex flex-col gap-2">
            {pendingPosts.map((post) => {
                const approve = moderatePendingPostAction.bind(null, post.id, orgSlug, "published");
                const remove = moderatePendingPostAction.bind(null, post.id, orgSlug, "removed");
                return (<li key={post.id} className="flex flex-col gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
                  <span className="text-xs text-zinc-500">
                    {post.postType} · {post.authorTeamName ?? "an individual"} · {reportTime(post.createdAt)}
                  </span>
                  {post.title && <strong>{post.title}</strong>}
                  {post.body && <p>{post.body}</p>}
                  <div className="flex gap-2 text-xs">
                    <form action={approve}>
                      <button type="submit" className="rounded border border-green-600 px-2 py-0.5 text-green-700"><Text>{"Approve"}</Text></button>
                    </form>
                    <form action={remove}>
                      <button type="submit" className="rounded border border-red-600 px-2 py-0.5 text-red-700"><Text>{"Remove"}</Text></button>
                    </form>
                  </div>
                </li>);
            })}
          </ul>)}
        <PageLinks sp={sp} field="pendingPage" page={pendingPage} hasMore={pendingResult.hasMore}/>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium"><Text>{"Open reports"}</Text>{reportsPage > 0 ? <Text values={[reportsPage + 1]}>{" (page {0})"}</Text> : ""}</h2>
        {reports.length === 0 ? (<EmptyState icon="shield" title={<Text>{"No open reports"}</Text>} description={<Text>{"Reported posts and comments will appear here."}</Text>}/>) : (<ul className="flex flex-col gap-2">
            {reports.map((report) => {
                const dismiss = resolveReportAction.bind(null, report.id, orgSlug, "dismissed");
                const action = resolveReportAction.bind(null, report.id, orgSlug, "actioned");
                return (<li key={report.id} className="flex flex-col gap-2 rounded border border-zinc-200 px-3 py-2 text-sm">
                  <span className="text-xs text-zinc-500"><Text>{"Reported"}</Text>{report.targetType} · {reportTime(report.createdAt)}
                  </span>
                  {report.preview && <p className="text-zinc-700"><Text>{"\u201C"}</Text>{report.preview}<Text>{"\u201D"}</Text></p>}
                  {report.reason && <p className="text-xs text-zinc-500"><Text>{"Reason: "}</Text>{report.reason}</p>}
                  <div className="flex gap-2 text-xs">
                    <form action={action}>
                      <button type="submit" className="rounded border border-red-600 px-2 py-0.5 text-red-700"><Text>{"Mark actioned"}</Text></button>
                    </form>
                    <form action={dismiss}>
                      <button type="submit" className="rounded border border-zinc-300 px-2 py-0.5"><Text>{"Dismiss"}</Text></button>
                    </form>
                  </div>
                </li>);
            })}
          </ul>)}
        <PageLinks sp={sp} field="reportsPage" page={reportsPage} hasMore={reportsResult.hasMore}/>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-medium"><Text>{"Activity log"}</Text>{logPage > 0 ? <Text values={[logPage + 1]}>{" (page {0})"}</Text> : ""}</h2>
        {log.length === 0 ? (<p className="text-sm text-zinc-500"><Text>{"No moderation actions yet."}</Text></p>) : (<ul className="flex flex-col gap-1 text-xs text-zinc-500">
            {log.map((entry) => (<li key={entry.id}>
                {reportTime(entry.createdAt)} · {entry.actorName} {ACTION_LABEL[entry.action] ?? entry.action}
              </li>))}
          </ul>)}
        <PageLinks sp={sp} field="logPage" page={logPage} hasMore={logResult.hasMore}/>
      </section>
    </div>);
}
// Preserves the other two lists' page params when linking to the next/
// previous page of this one, so moving through the activity log (say)
// doesn't reset which page of open reports is showing.
function PageLinks({ sp, field, page, hasMore, }: {
    sp: {
        reportsPage?: string;
        pendingPage?: string;
        logPage?: string;
    };
    field: "reportsPage" | "pendingPage" | "logPage";
    page: number;
    hasMore: boolean;
}) {
    if (page === 0 && !hasMore)
        return null;
    const hrefFor = (target: number) => {
        const params = new URLSearchParams();
        if (sp.reportsPage)
            params.set("reportsPage", sp.reportsPage);
        if (sp.pendingPage)
            params.set("pendingPage", sp.pendingPage);
        if (sp.logPage)
            params.set("logPage", sp.logPage);
        if (target > 0)
            params.set(field, String(target));
        else
            params.delete(field);
        const qs = params.toString();
        return qs ? `?${qs}` : "?";
    };
    return (<div className="flex gap-3 text-xs">
      {page > 0 && (<Link href={hrefFor(page - 1)} className="underline"><Text>{"Previous"}</Text></Link>)}
      {hasMore && (<Link href={hrefFor(page + 1)} className="underline"><Text>{"Next"}</Text></Link>)}
    </div>);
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
