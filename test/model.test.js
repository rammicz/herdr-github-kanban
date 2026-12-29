import test from "node:test";
import assert from "node:assert/strict";
import { ago, board, columnOf, isRepo, locate, move, parseRemote, repoChoices, toCard } from "../mods/github-kanban/model.js";

const node = (number, labels = [], more = {}) => ({
  number, title: `Issue ${number}`, url: `https://github.com/o/r/issues/${number}`, state: "OPEN", updatedAt: "2026-01-01T00:00:00Z",
  labels: { nodes: labels.map((name) => ({ name })) }, ...more,
});
const card = (...a) => toCard(node(...a), "o/r");
const titles = (b) => b.columns.map((c) => c.title);
const numbers = (b, key) => b.columns.find((c) => c.key === key)?.cards.map((c) => c.number);

test("reads owner/name from every remote form, GitHub only", () => {
  for (const url of ["https://github.com/o/r.git", "https://github.com/o/r", "https://user:tok@github.com/o/r.git\n", "git@github.com:o/r.git", "ssh://git@github.com/o/r.git", "ssh://git@github.com:22/o/r"])
    assert.equal(parseRemote(url), "o/r", url);
  assert.equal(parseRemote("https://github.com/o/my.repo.git"), "o/my.repo");
  for (const url of ["https://gitlab.com/o/r.git", "https://notgithub.com/o/r", "https://evil.com/github.com/o/r", "", undefined]) assert.equal(parseRemote(url), null);
});

test("status labels choose the column; missing, unknown and conflicting ones need triage", () => {
  assert.equal(columnOf(card(1, ["status:in-progress"]), true), "in-progress");
  assert.equal(columnOf(card(1, []), true), "triage");
  assert.equal(columnOf(card(1, ["status:whatever"]), true), "triage");
  assert.equal(columnOf(card(1, ["status:done"]), true), "triage");
  assert.equal(columnOf(card(1, ["status:ready", "status:blocked"]), true), "triage");
});

test("label spelling doesn't matter", () => {
  for (const label of ["status:in-progress", "status: in progress", "Status: In Progress", "status:in_progress"])
    assert.equal(columnOf(card(1, [label]), true), "in-progress", label);
  const c = card(1, ["Epic", "Deferred", "Bug", "Priority: P1", "Queue: Dev"]);
  assert.deepEqual([c.epic, c.deferred, c.kinds, c.priority, c.queues], [true, true, ["bug"], 1, ["Dev"]]);
});

test("closing wins over labels", () => {
  assert.equal(columnOf(card(1, ["status:ready"], { state: "CLOSED", stateReason: "COMPLETED" }), true), "done");
  assert.equal(columnOf(card(1, [], { state: "CLOSED", stateReason: null }), true), "done");
  assert.equal(columnOf(card(1, [], { state: "CLOSED", stateReason: "NOT_PLANNED" }), true), "cancelled");
});

test("a repo without status labels gets Open and Done", () => {
  assert.deepEqual(titles(board([card(1), card(2, ["bug"])])), ["Open", "Done"]);
});

test("optional columns show only with cards", () => {
  assert.deepEqual(titles(board([card(1, ["status:ready"])])), ["Ready", "In progress", "Blocked", "Review", "Done"]);
  assert.ok(titles(board([card(1, ["status:waiting"])])).includes("Waiting"));
});

test("sorts by priority in both label spellings, then newest", () => {
  const b = board([
    card(1, ["status:ready"]), card(2, ["status:ready", "priority: P2"]), card(3, ["status:ready", "priority:P0"]),
    card(4, ["status:ready", "priority: P2"], { updatedAt: "2026-02-01T00:00:00Z" }),
  ]);
  assert.deepEqual(numbers(b, "ready"), [3, 4, 2, 1]);
});

test("epics and deferred are counted but hidden until asked for", () => {
  const cards = [card(1, ["status:ready"]), card(2, ["epic"]), card(3, ["deferred", "status:ready", "queue:dev"])];
  const b = board(cards);
  assert.deepEqual(numbers(b, "ready"), [1]);
  assert.equal(b.parked, 2);
  assert.deepEqual(b.queues, []);
  const all = board(cards, { showParked: true });
  assert.deepEqual(numbers(all, "ready"), [1, 3]);
  assert.deepEqual(numbers(all, "epic"), [2]);
});

test("filters by queue and by every typed word", () => {
  const cards = [card(1, ["status:ready", "queue:dev"]), card(2, ["status:ready", "queue:qa", "bug"]), card(12, ["status:ready", "queue:qa"])];
  assert.deepEqual(board(cards).queues, [{ name: "qa", count: 2 }, { name: "dev", count: 1 }]);
  assert.deepEqual(numbers(board(cards, { queue: "qa" }), "ready"), [2, 12]);
  assert.deepEqual(numbers(board(cards, { query: "issue bug" }), "ready"), [2]);
  assert.deepEqual(numbers(board(cards, { query: "#12" }), "ready"), [12]);
});

test("lists open blockers only, naming other repos", () => {
  const c = card(1, ["status:blocked"], { blockedBy: { nodes: [
    { number: 5, state: "OPEN", url: "https://github.com/o/r/issues/5" },
    { number: 6, state: "CLOSED", url: "https://github.com/o/r/issues/6" },
    { number: 7, state: "OPEN", url: "https://github.com/o/other/issues/7" },
  ] } });
  assert.deepEqual(c.blockers, ["#5", "o/other#7"]);
});

test("arrows step over empty columns and stay inside", () => {
  const cols = [[1, 2, 3], [], [4]].map((numbers) => ({ cards: numbers.map((number) => ({ number })) }));
  assert.equal(move(cols, null, "down"), 1);
  assert.equal(move(cols, 3, "down"), 3);
  assert.equal(move(cols, 1, "up"), 1);
  assert.equal(move(cols, 3, "right"), 4);
  assert.equal(move(cols, 4, "right"), 4);
  assert.equal(move(cols, 4, "left"), 1);
  assert.equal(move([{ cards: [] }], null, "down"), null);
});

test("selection follows its issue when the cards are reordered", () => {
  const cols = (...numbers) => [{ cards: numbers.map((number) => ({ number })) }];
  assert.deepEqual(locate(cols(1, 2), 2), { col: 0, row: 1 });
  assert.deepEqual(locate(cols(2, 1), 2), { col: 0, row: 0 });
  assert.equal(locate(cols(1), 2), null);
  assert.equal(move(cols(5, 1), 2, "down"), 5); // gone from the board: start over
});

test("lists open repos first and offers a typed owner/repo", () => {
  const names = (query) => repoChoices(["o/open"], ["o/open", "o/mine"], query).map((r) => r.name);
  assert.deepEqual(names(""), ["o/open", "o/mine"]);
  assert.deepEqual(names("MINE"), ["o/mine"]);
  assert.deepEqual(names("O/Mine"), ["o/mine"]);
  assert.deepEqual(names(" other/repo "), ["other/repo"]);
  assert.deepEqual(names("nothing"), []);
});

test("recognizes owner/repo", () => {
  assert.ok(isRepo("o/my.repo-1"));
  for (const text of ["/", "r", "o/", "o/r/x", "o/r --flag"]) assert.equal(isRepo(text), false, text);
});

test("ages, from ISO text or milliseconds", () => {
  const now = Date.parse("2026-01-03T00:00:00Z");
  assert.equal(ago("2026-01-02T23:55:00Z", now), "5m");
  assert.equal(ago("2026-01-02T20:00:00Z", now), "4h");
  assert.equal(ago("2026-01-01T00:00:00Z", now), "2d");
  assert.equal(ago(now - 60_000, now), "1m");
  assert.equal(ago(now + 60_000, now), "0m");
});
