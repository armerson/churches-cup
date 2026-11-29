import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { test } from "node:test";
import ts from "typescript";

const exports = {};
vm.runInNewContext(
  ts.transpileModule(readFileSync(new URL("../src/lib/playing-sessions.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText,
  { exports, Date, FormData, Number, Set },
);
const ps = exports;

function form(rows, key) {
  const data = new FormData();
  for (const [k, start, end] of rows) {
    data.append(key, k);
    data.append("sessionStart", start);
    data.append("sessionEnd", end);
  }
  return data;
}

test("single-day tournaments create no sessions and keep their dates as entered", () => {
  const r = ps.parsePlayingSessions("single_day", new FormData(), "2027-06-12", null);
  assert.equal(r.error, null);
  assert.equal(r.sessions.length, 0);
  assert.equal(r.startsAt, "2027-06-12");
  assert.equal(r.endsAt, null);
});

test("multi-day derives the tournament's dates from its playing days", () => {
  const r = ps.parsePlayingSessions(
    "multi_day",
    form([["2027-06-13", "10:00", "16:00"], ["2027-06-12", "09:00", "17:00"]], "sessionDate"),
    null,
    null,
  );
  assert.equal(r.error, null);
  assert.equal(r.startsAt, "2027-06-12");
  assert.equal(r.endsAt, "2027-06-13");
  assert.equal(r.sessions.length, 2);
});

test("multi-day rejects fewer than two days, repeated days and impossible dates", () => {
  assert.match(ps.parsePlayingSessions("multi_day", form([["2027-06-12", "09:00", "17:00"]], "sessionDate"), null, null).error, /at least two/);
  assert.match(
    ps.parsePlayingSessions("multi_day", form([["2027-06-12", "09:00", "17:00"], ["2027-06-12", "18:00", "20:00"]], "sessionDate"), null, null).error,
    /only be listed once/,
  );
  assert.match(
    ps.parsePlayingSessions("multi_day", form([["2027-02-30", "09:00", "17:00"], ["2027-03-01", "09:00", "17:00"]], "sessionDate"), null, null).error,
    /valid date/,
  );
});

test("weekly allows any number of distinct weekdays, each with its own hours", () => {
  const allWeek = [1, 2, 3, 4, 5, 6, 7].map((d) => [String(d), "18:00", "22:00"]);
  const r = ps.parsePlayingSessions("weekly", form(allWeek, "sessionWeekday"), "2027-09-01", "2028-05-31");
  assert.equal(r.error, null);
  assert.equal(r.sessions.length, 7);

  const mixed = ps.parsePlayingSessions(
    "weekly",
    form([["2", "19:00", "21:00"], ["4", "18:30", "22:00"]], "sessionWeekday"),
    "2027-09-01",
    "2028-05-31",
  );
  // JSON, not deepEqual: arrays built inside the vm context have a
  // different Array prototype, which strict deep-equality rejects.
  assert.equal(
    JSON.stringify(mixed.sessions.map((s) => [s.weekday, s.startTime, s.endTime])),
    JSON.stringify([[2, "19:00", "21:00"], [4, "18:30", "22:00"]]),
  );
});

test("weekly needs a season start but no end date, and rejects a repeated weekday", () => {
  const rows = form([["2", "19:00", "21:00"], ["2", "19:00", "21:00"]], "sessionWeekday");
  assert.match(ps.parsePlayingSessions("weekly", rows, "2027-09-01", null).error, /only be listed once/);
  const one = () => form([["2", "19:00", "21:00"]], "sessionWeekday");
  assert.match(ps.parsePlayingSessions("weekly", one(), null, null).error, /season start/);
  // The end is set later from the published schedule, so any end date
  // submitted at creation is ignored.
  const r = ps.parsePlayingSessions("weekly", one(), "2027-09-01", "2028-05-31");
  assert.equal(r.error, null);
  assert.equal(r.endsAt, null);
});

test("every session needs valid times that finish after they start; fully blank rows are ignored", () => {
  assert.match(ps.parseSessionRow("weekly", "3", "21:00", "19:00").error, /after its start/);
  assert.match(ps.parseSessionRow("weekly", "3", "25:00", "26:00").error, /start and finish/);
  assert.match(ps.parseSessionRow("weekly", "8", "19:00", "21:00").error, /valid day/);
  const r = ps.parsePlayingSessions(
    "weekly",
    form([["3", "19:00", "21:00"], ["", "", ""]], "sessionWeekday"),
    "2027-09-01",
    "2028-05-31",
  );
  assert.equal(r.error, null);
  assert.equal(r.sessions.length, 1);
});

test("creation choices keep one-day dates on one day and multi-day events to two or three playing days", () => {
  assert(ps.parsePlayingSessions("single_day",new FormData(),"2027-06-12","2027-06-13").error);
  const days=n=>form(Array.from({length:n},(_,i)=>["2027-06-"+(12+i),"09:00","17:00"]),"sessionDate");
  assert.equal(ps.parsePlayingSessions("multi_day",days(3),null,null).error,null);
  assert(ps.parsePlayingSessions("multi_day",days(4),null,null).error);
});
