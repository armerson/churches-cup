"use client";
import { LocalCountry, Text, useT } from "@/components/language-provider";
import { countryName } from "@/lib/regions";
import { useState } from "react";
import type { DiscoverableTournament } from "@/lib/tournaments";
import { TournamentCard } from "./tournament-card";
import { Icon } from "./icons";
import { EmptyState } from "./ui";
export function TournamentBrowser({ tournaments, }: {
    tournaments: DiscoverableTournament[];
}) {
    const t = useT();
    const [country, setCountry] = useState("");
    const countries = [...new Set(tournaments.map((t) => t.region.country))].sort((a, b) => countryName(a).localeCompare(countryName(b)));
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState("All tournaments");
    const filtered = tournaments.filter((t) => (!country || t.region.country === country) &&
        `${t.name} ${t.orgName} ${t.venueName}`
            .toLowerCase()
            .includes(search.toLowerCase()) &&
        (filter === "All tournaments" ||
            (filter === "Registration open" && t.status === "registration_open") ||
            (filter === "In progress" && t.status === "in_progress") ||
            (filter === "Completed" && t.status === "completed")));
    return (<>
      <div className="filter-bar">
        <label className="search-field">
          <span className="sr-only"><Text>{"Search tournaments"}</Text></span>
          <Icon name="search"/>
          <input type="search" placeholder={t("Search tournaments, clubs or venues")} value={search} onChange={(e) => setSearch(e.target.value)} className="w-full"/>
        </label>
        {countries.length > 0 && <label className="country-filter"><span className="sr-only"><Text>{"Host country"}</Text></span><select value={country} onChange={(event) => setCountry(event.target.value)}><option value=""><Text>{"All countries"}</Text></option>{countries.map((code) => <option key={code} value={code}>{<LocalCountry code={code}/>}</option>)}</select></label>}
        <div className="filter-chips" aria-label={t("Filter tournaments")}>
          {[
            "All tournaments",
            "Registration open",
            "In progress",
            "Completed",
        ].map((label) => (<button key={label} onClick={() => setFilter(label)} aria-pressed={filter === label}>
              {<Text>{label}</Text>}
            </button>))}
        </div>
      </div>
      <p className="text-sm muted" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? <Text>{"tournament"}</Text> : <Text>{"tournaments"}</Text>}
      </p>
      {filtered.length ? (<div className="card-grid">
          {filtered.map((t) => (<TournamentCard key={t.id} tournament={t}/>))}
        </div>) : (<EmptyState icon="search" title={<Text>{"No tournaments found"}</Text>} description={<Text>{"Try another search or check back for the next tournament."}</Text>}>
          <button className="button secondary" onClick={() => {
                setSearch("");
                setCountry("");
                setFilter("All tournaments");
            }}><Text>{"Clear filters"}</Text></button>
        </EmptyState>)}
    </>);
}
