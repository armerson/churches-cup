"use client";
import { useState } from "react";
import type { DiscoverableTournament } from "@/lib/tournaments";
import { TournamentCard } from "./tournament-card";
import { Icon } from "./icons";
import { EmptyState } from "./ui";
export function TournamentBrowser({
  tournaments,
}: {
  tournaments: DiscoverableTournament[];
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All tournaments");
  const filtered = tournaments.filter(
    (t) =>
      `${t.name} ${t.orgName} ${t.venueName}`
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "All tournaments" ||
        (filter === "Registration open" && t.status === "registration_open") ||
        (filter === "In progress" && t.status === "in_progress") ||
        (filter === "Completed" && t.status === "completed")),
  );
  return (
    <>
      <div className="filter-bar">
        <label className="search-field">
          <span className="sr-only">Search tournaments</span>
          <Icon name="search" />
          <input
            type="search"
            placeholder="Search tournaments, clubs or venues"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full"
          />
        </label>
        <div className="filter-chips" aria-label="Filter tournaments">
          {[
            "All tournaments",
            "Registration open",
            "In progress",
            "Completed",
          ].map((label) => (
            <button
              key={label}
              onClick={() => setFilter(label)}
              aria-pressed={filter === label}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className="text-sm muted" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? "tournament" : "tournaments"}
      </p>
      {filtered.length ? (
        <div className="card-grid">
          {filtered.map((t) => (
            <TournamentCard key={t.id} tournament={t} />
          ))}
        </div>
      ) : (
        <EmptyState
          icon="search"
          title="No tournaments found"
          description="Try another search or check back for the next tournament."
        >
          <button
            className="button secondary"
            onClick={() => {
              setSearch("");
              setFilter("All tournaments");
            }}
          >
            Clear filters
          </button>
        </EmptyState>
      )}
    </>
  );
}
