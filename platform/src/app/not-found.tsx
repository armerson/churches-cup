import { Text } from "@/components/language-provider";
import Link from "next/link";
import { EmptyState } from "@/components/ui";
export default function NotFound() {
    return (<main className="page-container narrow">
      <EmptyState icon="search" title={<Text>{"This page is off the pitch"}</Text>} description={<Text>{"The page may have moved, or you may need to sign in with an account that has access."}</Text>}>
        <div className="flex gap-3">
          <Link href="/tournaments" className="button"><Text>{"Explore tournaments"}</Text></Link>
          <Link href="/account" className="button secondary"><Text>{"Your account"}</Text></Link>
        </div>
      </EmptyState>
    </main>);
}
