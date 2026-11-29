import { Text } from "@/components/language-provider";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canManageOffice, getOfficeSettings } from "@/lib/office-settings";
import { PageHeading, Skeleton } from "@/components/ui";
import { OfficeSettingsForm } from "./office-settings-form";
import { ConnectStripeButton } from "../stripe/connect-stripe-button";
type Props = {
    params: Promise<{
        orgSlug: string;
    }>;
};
export default function OfficeSettingsPage({ params }: Props) {
    return <main className="page-container narrow"><Suspense fallback={<Skeleton cards={3}/>}><Settings params={params}/></Suspense></main>;
}
async function Settings({ params }: Props) {
    const { orgSlug } = await params;
    if (!(await canManageOffice(orgSlug)))
        notFound();
    const settings = await getOfficeSettings(orgSlug);
    return <>
    <PageHeading eyebrow={<Text>{"National office"}</Text>} title={<Text>{"Office & payments"}</Text>} description={<Text>{"Set your legal organisation and local defaults, then complete payment onboarding securely with Stripe."}</Text>}/>
    <section className="form-card"><OfficeSettingsForm orgSlug={orgSlug} settings={settings}/></section>
    <section className="card stack"><h2><Text>{"Local entry payments"}</Text></h2><p><Text>{"Each national office completes its own verification and adds its bank account on Stripe. Availability is checked for your legal country before creating an account. Free tournaments do not need Stripe."}</Text></p><ConnectStripeButton orgSlug={orgSlug}/><Link className="button secondary" href={`/orgs/${orgSlug}/admin`}><Text>{"Back to organiser overview"}</Text></Link></section>
  </>;
}
