import Image from "next/image";
import { getActivePromotions } from "@/lib/promotions";
import { safeImageUrl } from "@/lib/branding";
import { SectionHeading } from "./ui";
export async function Promotions() {
  const promotions = await getActivePromotions();
  if (!promotions.length) return null;
  return (
    <section>
      <SectionHeading title="More from Ambassadors" />
      <div className="card-grid">
        {promotions.map((p) => {
          const image = safeImageUrl(p.imageUrl);
          const link = safeImageUrl(p.linkUrl);
          const content = (
            <>
              {image && (
                <Image
                  src={image}
                  alt=""
                  width={600}
                  height={300}
                  unoptimized
                  className="promotion-image"
                />
              )}
              <div className="promotion-copy">
                <h3>{p.title}</h3>
                <p>{p.body}</p>
                {link && <span className="promotion-link">Find out more</span>}
              </div>
            </>
          );
          return link ? (
            <a className="card promotion-card" key={p.id} href={link}>
              {content}
            </a>
          ) : (
            <article className="card promotion-card" key={p.id}>
              {content}
            </article>
          );
        })}
      </div>
    </section>
  );
}
