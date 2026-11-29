import { Text } from "@/components/language-provider";
import { getOfficeSettings } from "@/lib/office-settings";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { getOrgIdBySlug, listOrgTournamentTemplates } from "@/lib/tournaments";
import { PageHeading, Skeleton } from "@/components/ui";
import { NewTournamentForm } from "./new-tournament-form";
type Props = {
    params: Promise<{
        orgSlug: string;
    }>;
};
export default function NewTournamentPage({ params }: Props) {
    return (<main className="page-container narrow">
      <Suspense fallback={<Skeleton cards={3}/>}>
        <Gate params={params}/>
      </Suspense>
    </main>);
}
async function Gate({ params }: Props) {
    const { orgSlug } = await params;
    const allowed = await isOrgAdmin(orgSlug);
    if (!allowed) {
        notFound();
    }
    const orgId = await getOrgIdBySlug(orgSlug);
    const [templates, defaults] = await Promise.all([orgId ? listOrgTournamentTemplates(orgId) : [], getOfficeSettings(orgSlug)]);
    return (<>
      <PageHeading eyebrow={<Text>{"Build your next competition"}</Text>} title={<Text>{"Create a tournament"}</Text>} description={<Text>{"Start with the essentials. Add competitions, pitches, scheduling and branding in your tournament workspace."}</Text>}/>
      <div className="form-card tournament-create">
        <NewTournamentForm orgSlug={orgSlug} templates={templates} defaults={defaults}/>
      </div>
    </>);
}
