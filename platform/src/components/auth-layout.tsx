import type { ReactNode } from "react";
export function AuthLayout({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <main className="auth-page">
      <aside className="auth-story">
        <p className="eyebrow">Ambassadors Tournaments</p>
        <h2>
          Be part of
          <br />
          something more.
        </h2>
        <p>
          One community, connected through football.
          <br />
          Your next matchday starts here.
        </p>
      </aside>
      <div className="auth-content">
        <div>
          <p className="eyebrow">Welcome to the team</p>
          <h1>{title}</h1>
          {description && <p className="muted text-sm mt-3">{description}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
