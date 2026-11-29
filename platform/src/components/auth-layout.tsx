import { Text } from "@/components/language-provider";
import type { ReactNode } from "react";
export function AuthLayout({ title, description, children, }: {
    title: ReactNode;
    description?: ReactNode;
    children: ReactNode;
}) {
    return (<main className="auth-page">
      <aside className="auth-story">
        <p className="eyebrow">Ambassadors Tournaments</p>
        <h2><Text>{"Be part of"}</Text><br /><Text>{"something more."}</Text></h2>
        <p><Text>{"One community, connected through football."}</Text><br /><Text>{"Your next matchday starts here."}</Text></p>
      </aside>
      <div className="auth-content">
        <div>
          <p className="eyebrow"><Text>{"Welcome to the team"}</Text></p>
          <h1>{title}</h1>
          {description && <p className="muted text-sm mt-3">{description}</p>}
        </div>
        {children}
      </div>
    </main>);
}
