// Reads issues and repos with the `gh` CLI on this computer, so it uses the
// login that's already there. Queries only: nothing here changes GitHub.
import { exec, focused, panes, spaces } from "herdr";
import { parseRemote, toCard } from "./model.js";

const PAGE = 100; // GitHub's limit
const MAX_PAGES = 5; // keeps a refresh of a huge repo short and within the rate limit
const RECENT_CLOSED = 40;

const FIELDS = "number title url state updatedAt labels(first:30){nodes{name}} assignees(first:3){nodes{login}}";

const OPEN = `query($owner:String!,$name:String!,$cursor:String){repository(owner:$owner,name:$name){
  issues(first:${PAGE},after:$cursor,states:OPEN,orderBy:{field:UPDATED_AT,direction:DESC}){
    totalCount pageInfo{hasNextPage endCursor}
    nodes{${FIELDS} blockedBy(first:10){nodes{number state url}}}}}}`;

const CLOSED = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){
  issues(first:${RECENT_CLOSED},states:CLOSED,orderBy:{field:UPDATED_AT,direction:DESC}){
    nodes{${FIELDS} closedAt stateReason}}}}`;

async function gh(args) {
  let result;
  try {
    result = await exec("gh", args, { timeout: 60_000 });
  } catch (e) {
    throw new Error(`Could not run gh: ${e?.message ?? e}`);
  }
  if (result.code !== 0) throw new Error(result.stderr.trim().split("\n")[0] || `gh exited with ${result.code}`);
  return JSON.parse(result.stdout);
}

async function queryIssues(query, variables) {
  // -f, not -F: a repo called "123" must stay a string.
  const fields = Object.entries({ query, ...variables }).flatMap(([key, value]) => ["-f", `${key}=${value}`]);
  return (await gh(["api", "graphql", ...fields])).data.repository.issues;
}

async function openIssues(repo) {
  const nodes = [];
  let page;
  for (let i = 0; i < MAX_PAGES && (!page || page.pageInfo.hasNextPage); i++) {
    page = await queryIssues(OPEN, page ? { ...repo, cursor: page.pageInfo.endCursor } : repo);
    nodes.push(...page.nodes);
  }
  return { nodes, more: page.pageInfo.hasNextPage, total: page.totalCount };
}

/**
 * A repo's open issues and its recently updated closed ones, as cards.
 * `openTotal` is set only when the repo has more open issues than were read.
 */
export async function loadCards(fullName) {
  const [owner, name] = fullName.split("/");
  const [open, closed] = await Promise.all([openIssues({ owner, name }), queryIssues(CLOSED, { owner, name })]);
  return {
    cards: [...open.nodes, ...closed.nodes].map((node) => toCard(node, fullName)),
    openTotal: open.more ? open.total : null,
  };
}

/** The signed-in person's own repos. */
export async function myRepos() {
  const repos = await gh(["repo", "list", "--limit", "100", "--no-archived", "--json", "nameWithOwner"]);
  return repos.map((r) => r.nameWithOwner);
}

/** The GitHub repo checked out in a folder on a machine, or null. */
async function repoAt(cwd, machine) {
  try {
    const result = await exec("git", ["remote", "get-url", "origin"], { cwd, on: machine, timeout: 8_000 });
    return result.code === 0 ? parseRemote(result.stdout) : null;
  } catch {
    return null; // the folder is gone, git is missing or the machine is unreachable
  }
}

/** The repos checked out in these folders, in the same order, each once. */
async function reposIn(folders, machine) {
  const found = await Promise.all([...new Set(folders.filter(Boolean))].map((cwd) => repoAt(cwd, machine)));
  return [...new Set(found.filter(Boolean))];
}

const foldersOf = (space) => {
  const tabs = new Set(space.tabs.map((t) => t.id));
  return panes().filter((p) => tabs.has(p.tab)).map((p) => p.cwd);
};

/** The focused terminal's repo, else one from another terminal in its space, else null. */
export async function repoHere() {
  const focus = focused();
  const space = spaces().find((s) => s.id === focus?.space) ?? spaces().find((s) => s.active);
  if (!space) return null;
  return (await reposIn([focus?.cwd, ...foldersOf(space)], space.machine))[0] ?? null;
}

/** Repos checked out in any open terminal, sorted. */
export async function openRepos() {
  const found = await Promise.all(spaces().map((s) => reposIn(foldersOf(s), s.machine)));
  return [...new Set(found.flat())].sort();
}
