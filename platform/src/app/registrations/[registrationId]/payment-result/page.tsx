import { Text } from "@/components/language-provider";
import Link from "next/link";
import { Skeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
type Props = {
    params: Promise<{
        registrationId: string;
    }>;
    searchParams: Promise<{
        status?: string;
    }>;
};
export default function PaymentResultPage({ params, searchParams }: Props) {
    return (<main className="page-container narrow">
      <section className="card outcome-card">
        <Icon name="shield"/>
        <Suspense fallback={<Skeleton cards={1}/>}>
          <Result params={params} searchParams={searchParams}/>
        </Suspense>
        <Link href="/matchday" className="button"><Text>{"Return to matchday"}</Text></Link>
      </section>
    </main>);
}
async function Result({ params, searchParams }: Props) {
    const { registrationId } = await params;
    const { status: redirectStatus } = await searchParams;
    const supabase = await createClient();
    const { data: registration } = await supabase
        .from("registrations")
        .select("status")
        .eq("id", registrationId)
        .maybeSingle();
    if (!registration)
        notFound();
    if (registration.status === "confirmed") {
        return (<>
        <h1 className="text-xl font-semibold"><Text>{"Payment received"}</Text></h1>
        <p className="text-sm text-zinc-500"><Text>{"Your registration is confirmed."}</Text></p>
      </>);
    }
    if (redirectStatus === "cancelled") {
        return (<>
        <h1 className="text-xl font-semibold"><Text>{"Payment cancelled"}</Text></h1>
        <p className="text-sm text-zinc-500"><Text>{"Your spot is still reserved for a little while \u2014 you can try paying again from your team’s registration."}</Text></p>
      </>);
    }
    // Stripe's webhook can take a few seconds to arrive after the browser
    // redirect — this isn't necessarily a failure, just not confirmed yet.
    return (<>
      <h1 className="text-xl font-semibold"><Text>{"Processing payment\u2026"}</Text></h1>
      <p className="text-sm text-zinc-500"><Text>{"This can take a few seconds. Refresh this page shortly if it doesn’t update."}</Text></p>
    </>);
}
