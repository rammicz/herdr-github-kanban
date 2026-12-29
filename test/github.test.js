import test from "node:test";
import assert from "node:assert/strict";
import { app } from "./herdr-stub.js";

const { loadCards, myRepos, openRepos, repoHere } = await import("../mods/github-kanban/github.js");

const ok = (value) => ({ code: 0, stdout: typeof value === "string" ? value : JSON.stringify(value), stderr: "" });

/** Answers issue queries from `total` open issues and one closed one; returns the calls made. */
function fakeGitHub(total) {
  const calls = [];
  app.exec = async (command, args) => {
    const fields = Object.fromEntries(args.filter((_, i) => args[i - 1] === "-f").map((f) => [f.slice(0, f.indexOf("=")), f.slice(f.indexOf("=") + 1)]));
    calls.push({ command, args, fields });
    const issue = (number, state) => ({ number, title: "", url: "", state, updatedAt: "2026-01-01T00:00:00Z" });
    if (fields.query.includes("states:CLOSED")) return ok({ data: { repository: { issues: { nodes: [issue(9999, "CLOSED")] } } } });
    const from = Number(fields.cursor ?? 0);
    const to = Math.min(from + 100, total);
    return ok({ data: { repository: { issues: {
      totalCount: total,
      pageInfo: { hasNextPage: to < total, endCursor: String(to) },
      nodes: Array.from({ length: to - from }, (_, i) => issue(from + i + 1, "OPEN")),
    } } } });
  };
  return calls;
}

test("reads every page of open issues and the closed ones", async () => {
  const calls = fakeGitHub(250);
  const { cards, openTotal } = await loadCards("o/123");
  assert.equal(cards.filter((c) => !c.closed).length, 250);
  assert.deepEqual(cards.filter((c) => c.closed).map((c) => c.number), [9999]);
  assert.equal(openTotal, null);
  assert.equal(calls.length, 4);
  assert.ok(calls.every((c) => c.command === "gh" && c.fields.owner === "o" && c.fields.name === "123"));
});

test("stops after 500 open issues and says how many there are", async () => {
  const calls = fakeGitHub(1234);
  const { cards, openTotal } = await loadCards("o/r");
  assert.equal(cards.filter((c) => !c.closed).length, 500);
  assert.equal(openTotal, 1234);
  assert.equal(calls.length, 6);
});

test("handles a repo without issues", async () => {
  fakeGitHub(0);
  assert.equal((await loadCards("o/r")).cards.length, 1);
});

test("only ever sends queries", async () => {
  const calls = fakeGitHub(1);
  await loadCards("o/r");
  assert.ok(calls.every((c) => c.fields.query.startsWith("query(")));
});

test("passes on the first line of gh's error", async () => {
  app.exec = async () => ({ code: 1, stdout: "", stderr: "gh: not found\nmore\n" });
  await assert.rejects(myRepos(), { message: "gh: not found" });
  app.exec = async () => ({ code: 4, stdout: "", stderr: "" });
  await assert.rejects(myRepos(), { message: "gh exited with 4" });
  app.exec = async () => { throw new Error("no such program"); };
  await assert.rejects(myRepos(), { message: "Could not run gh: no such program" });
});

/** Two spaces, one on another machine. `remotes` maps "machine:folder" to a git remote. */
function fakeSpaces(remotes) {
  app.spaces = [
    { id: "s1", machine: null, active: true, tabs: [{ id: "t1" }] },
    { id: "s2", machine: "vps", active: false, tabs: [{ id: "t2" }] },
  ];
  app.panes = [{ tab: "t1", cwd: "/a" }, { tab: "t1", cwd: "/b" }, { tab: "t2", cwd: "/a" }, { tab: "t2", cwd: null }];
  app.exec = async (_command, _args, { cwd, on }) => {
    const remote = remotes[`${on ?? "local"}:${cwd}`];
    if (remote === "unreachable") throw new Error(remote);
    return remote ? ok(`${remote}\n`) : { code: 2, stdout: "", stderr: "no remote" };
  };
}

test("prefers the focused terminal's repo, read on its own machine", async () => {
  fakeSpaces({ "local:/a": "https://github.com/o/local", "vps:/a": "git@github.com:o/remote.git" });
  app.focused = { space: "s2", cwd: "/a" };
  assert.equal(await repoHere(), "o/remote");
  app.focused = { space: "s1", cwd: "/a" };
  assert.equal(await repoHere(), "o/local");
});

test("falls back to another terminal in the space, then to nothing", async () => {
  fakeSpaces({ "local:/b": "https://github.com/o/b" });
  app.focused = { space: "s1", cwd: "/a" };
  assert.equal(await repoHere(), "o/b");
  app.focused = null; // nothing focused: the active space
  assert.equal(await repoHere(), "o/b");
  fakeSpaces({ "local:/a": "unreachable", "local:/b": "https://gitlab.com/o/b" });
  assert.equal(await repoHere(), null);
  app.spaces = [];
  assert.equal(await repoHere(), null);
});

test("lists the repos of all terminals once, sorted", async () => {
  fakeSpaces({ "local:/a": "https://github.com/o/z", "local:/b": "https://github.com/o/a", "vps:/a": "https://github.com/o/z" });
  assert.deepEqual(await openRepos(), ["o/a", "o/z"]);
});
