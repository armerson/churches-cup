"use client";
import { Text, useT } from "@/components/language-provider";
import { useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { EmptyState } from "./ui";
export type MatchBrowserEntry = {
    id: string;
    search: string;
    competition: string;
    pitch: string;
    mine: boolean;
    content: ReactNode;
};
export function MatchBrowser({ entries }: {
    entries: MatchBrowserEntry[];
}) {
    const t = useT();
    const [search, setSearch] = useState("");
    const [competition, setCompetition] = useState("");
    const [pitch, setPitch] = useState("");
    const [onlyMine, setOnlyMine] = useState(false);
    const competitions = [
        ...new Set(entries.map((e) => e.competition).filter(Boolean)),
    ];
    const pitches = [...new Set(entries.map((e) => e.pitch).filter(Boolean))];
    const filtered = entries.filter((e) => (!onlyMine || e.mine) &&
        (!competition || e.competition === competition) &&
        (!pitch || e.pitch === pitch) &&
        e.search.toLowerCase().includes(search.toLowerCase()));
    return (<div className="stack">
      <div className="match-filter-bar">
        <label className="search-field">
          <span className="sr-only"><Text>{"Find a team or group"}</Text></span>
          <Icon name="search"/>
          <input className="w-full" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("Find a team or group")}/>
        </label>
        {competitions.length > 1 && (<label>
            <span className="sr-only"><Text>{"Competition"}</Text></span>
            <select value={competition} onChange={(e) => setCompetition(e.target.value)}>
              <option value=""><Text>{"All competitions"}</Text></option>
              {competitions.map((c) => (<option key={c}>{c}</option>))}
            </select>
          </label>)}
        {pitches.length > 0 && (<label>
            <span className="sr-only"><Text>{"Pitch"}</Text></span>
            <select value={pitch} onChange={(e) => setPitch(e.target.value)}>
              <option value=""><Text>{"All pitches"}</Text></option>
              {pitches.map((p) => (<option key={p}>{p}</option>))}
            </select>
          </label>)}
      </div>
      <div className="matchday-filter">
        <p className="matchday-hint" role="status">
          {filtered.length} {filtered.length === 1 ? <Text>{"match"}</Text> : <Text>{"matches"}</Text>}
        </p>
        {entries.some((e) => e.mine) && (<label className="matchday-hint flex items-center gap-2">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)}/><Text>{"My team only"}</Text></label>)}
      </div>
      {filtered.length ? (<div className="fixture-grid">
          {filtered.map((e) => (<div key={e.id}>{e.content}</div>))}
        </div>) : (<EmptyState icon="search" title={<Text>{"No matching fixtures"}</Text>} description={<Text>{"Try another team, pitch or competition."}</Text>}>
          <button className="button secondary" onClick={() => {
                setSearch("");
                setCompetition("");
                setPitch("");
                setOnlyMine(false);
            }}><Text>{"Clear filters"}</Text></button>
        </EmptyState>)}
    </div>);
}
