import { Skeleton } from "@/components/ui";
export default function Loading() {
  return (
    <main className="page-container">
      <Skeleton cards={3} />
    </main>
  );
}
