import { PageHeading, Skeleton, EmptyState } from "@/components/ui";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { isPlatformAdmin } from "@/lib/orgs";
import { getAllPromotions } from "@/lib/promotions";
import { togglePromotionActive, deletePromotion } from "./actions";
import { PromotionForm } from "./promotion-form";

export default function PromotionsAdminPage() {
  return (
    <main className="page-container">
      <Suspense fallback={<Skeleton cards={3} />}>
        <PromotionsAdminContent />
      </Suspense>
    </main>
  );
}

function windowLabel(
  startsAt: string | null,
  endsAt: string | null,
): string | null {
  if (!startsAt && !endsAt) return null;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleString("en-GB", {
      timeZone: "Europe/London",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  if (startsAt && endsAt) return `${fmt(startsAt)} – ${fmt(endsAt)}`;
  if (startsAt) return `from ${fmt(startsAt)}`;
  return `until ${fmt(endsAt!)}`;
}

async function PromotionsAdminContent() {
  const allowed = await isPlatformAdmin();
  if (!allowed) notFound();

  const promotions = await getAllPromotions();

  return (
    <>
      <PageHeading
        eyebrow="Platform workspace"
        title="Ambassadors promotions"
        description="Share events, programmes and opportunities across the Ambassadors community."
      />
      <div className="two-column">
        <section className="admin-section">
          <h2>Your promotions</h2>
          <ul className="flex flex-col gap-2">
            {promotions.map((p) => {
              const window = windowLabel(p.startsAt, p.endsAt);
              const toggleAction = togglePromotionActive.bind(
                null,
                p.id,
                !p.isActive,
              );
              const deleteAction = deletePromotion.bind(null, p.id);
              return (
                <li
                  key={p.id}
                  className="flex flex-col gap-1 rounded border border-zinc-200 px-3 py-2 text-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span>
                      <span className="font-medium">{p.title}</span>
                      {!p.isActive && (
                        <span className="ml-2 text-xs text-zinc-400">
                          (disabled)
                        </span>
                      )}
                    </span>
                    <span className="flex gap-2 text-xs">
                      <form action={toggleAction}>
                        <button type="submit" className="underline">
                          {p.isActive ? "Disable" : "Enable"}
                        </button>
                      </form>
                      <form action={deleteAction}>
                        <button
                          type="submit"
                          className="text-red-600 underline"
                        >
                          Delete
                        </button>
                      </form>
                    </span>
                  </div>
                  <p className="text-zinc-600">{p.body}</p>
                  {p.linkUrl && (
                    <p className="text-xs text-zinc-500">Link: {p.linkUrl}</p>
                  )}
                  {window && <p className="text-xs text-zinc-500">{window}</p>}
                </li>
              );
            })}
            {promotions.length === 0 && (
              <li>
                <EmptyState
                  icon="grid"
                  title="Give your community something to discover"
                  description="Create a promotion to feature an event, programme or opportunity on the home screen."
                />
              </li>
            )}
          </ul>
        </section>

        <section className="admin-section">
          <PromotionForm />
        </section>
      </div>
    </>
  );
}
