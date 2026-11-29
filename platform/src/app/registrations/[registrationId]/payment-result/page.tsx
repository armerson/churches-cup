import Link from "next/link";
import { Skeleton } from "@/components/ui";
import { Icon } from "@/components/icons";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ registrationId: string }>;
  searchParams: Promise<{ status?: string }>;
};

export default function PaymentResultPage({ params, searchParams }: Props) {
  return (
    <main className="page-container narrow">
      <section className="card outcome-card">
        <Icon name="shield" />
        <Suspense fallback={<Skeleton cards={1} />}>
          <Result params={params} searchParams={searchParams} />
        </Suspense>
        <Link href="/matchday" className="button">
          Return to matchday
        </Link>
      </section>
    </main>
  );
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

  if (!registration) notFound();

  if (registration.status === "confirmed") {
    return (
      <>
        <h1 className="text-xl font-semibold">Payment received</h1>
        <p className="text-sm text-zinc-500">Your registration is confirmed.</p>
      </>
    );
  }

  if (redirectStatus === "cancelled") {
    return (
      <>
        <h1 className="text-xl font-semibold">Payment cancelled</h1>
        <p className="text-sm text-zinc-500">
          Your spot is still reserved for a little while — you can try paying
          again from your team&rsquo;s registration.
        </p>
      </>
    );
  }

  // Stripe's webhook can take a few seconds to arrive after the browser
  // redirect — this isn't necessarily a failure, just not confirmed yet.
  return (
    <>
      <h1 className="text-xl font-semibold">Processing payment…</h1>
      <p className="text-sm text-zinc-500">
        This can take a few seconds. Refresh this page shortly if it
        doesn&rsquo;t update.
      </p>
    </>
  );
}
