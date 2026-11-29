import Link from "next/link";
import { Text } from "@/components/language-provider";
import { getOfficeSettings } from "@/lib/office-settings";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isOrgAdmin } from "@/lib/orgs";
import { getOrgIdBySlug, listOrgTournamentTemplates } from "@/lib/tournaments";
import { parseTournamentType, TOURNAMENT_TYPE_LABEL, type TournamentType } from "@/lib/playing-sessions";
import { PageHeading, Skeleton } from "@/components/ui";
import { NewTournamentForm } from "./new-tournament-form";

type Props = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ type?: string }>;
};

const TYPE_DESCRIPTION: Record<TournamentType, string> = {
  single_day: "Everything happens on one day — groups, knockouts and finals. The setup you already know.",
  multi_day: "Played across several days, e.g. a weekend or a festival week. Set the hours for each day.",
  weekly: "A league or cup played on set days each week across a season — one night or several.",
};

export default function NewTournamentPage({ params, searchParams }: Props) {
  return (
    <main className="page-container narrow">
      <Suspense fallback={<Skeleton cards={3} />}>
        <Gate params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Gate({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { type } = await searchParams;
  const allowed = await isOrgAdmin(orgSlug);
  if (!allowed) {
    notFound();
  }

  const tournamentType = parseTournamentType(type);
  if (!tournamentType) {
    return (
      <>
        <PageHeading
          eyebrow={<Text>{"Build your next competition"}</Text>}
          title={<Text>{"Create a tournament"}</Text>}
          description={<Text>{"What kind of tournament is it? You can add competitions, pitches and scheduling afterwards."}</Text>}
        />
        <ul className="flex flex-col gap-3">
          {(Object.keys(TYPE_DESCRIPTION) as TournamentType[]).map((t) => (
            <li key={t}>
              <Link href={`?type=${t}`} className="quick-action">
                <span>
                  <strong><Text>{TOURNAMENT_TYPE_LABEL[t]}</Text></strong>
                  <small><Text>{TYPE_DESCRIPTION[t]}</Text></small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </>
    );
  }

  const orgId = await getOrgIdBySlug(orgSlug);
  const [templates, defaults] = await Promise.all([
    orgId ? listOrgTournamentTemplates(orgId) : [],
    getOfficeSettings(orgSlug),
  ]);

  return (
    <>
      <PageHeading
        eyebrow={<Text>{TOURNAMENT_TYPE_LABEL[tournamentType]}</Text>}
        title={<Text>{"Create a tournament"}</Text>}
        description={<Text>{"Start with the essentials. Add competitions, pitches, scheduling and branding in your tournament workspace."}</Text>}
      />
      <Link href="?" className="mb-3 inline-block text-sm underline">
        <Text>{"← Choose a different tournament type"}</Text>
      </Link>
      <div className="form-card tournament-create">
        <NewTournamentForm orgSlug={orgSlug} templates={templates} defaults={defaults} tournamentType={tournamentType} />
      </div>
    </>
  );
}
