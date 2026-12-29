// Everything the board decides without drawing: which repo, which column, which
// order. No imports, so node can test it (test/model.test.js).

// Labels are the source of truth: an open issue's one `status:*` label is its
// column. A closed issue is Done or Cancelled whatever its labels say.
// `optional` columns are drawn only when they hold cards.
export const COLUMNS = [
  { key: "open", title: "Open", color: "accent", optional: true },
  { key: "epic", title: "Epics", color: "ansi5", optional: true },
  { key: "triage", title: "Needs triage", color: "ansi5", optional: true },
  { key: "ready", title: "Ready", color: "accent" },
  { key: "in-progress", title: "In progress", color: "working" },
  { key: "waiting", title: "Waiting", color: "ansi3", optional: true },
  { key: "blocked", title: "Blocked", color: "blocked" },
  { key: "review", title: "Review", color: "ansi6" },
  { key: "done", title: "Done", color: "done", closed: true },
  { key: "cancelled", title: "Cancelled", color: "dim", optional: true, closed: true },
];

const OPEN_STATUSES = new Set(["ready", "in-progress", "waiting", "blocked", "review"]);
const CANCELLED_REASONS = new Set(["NOT_PLANNED", "DUPLICATE"]);
const KINDS = new Set(["bug", "feature", "enhancement", "task", "documentation"]);
const NO_PRIORITY = 9; // sorts after P0-P4

/** Whether text has the form "owner/name". */
export const isRepo = (text) => /^[\w.-]+\/[\w.-]+$/.test(text);

/** "owner/name" from a git remote URL, or null when it isn't on github.com. */
export function parseRemote(url) {
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/\s]+@)?(?:www\.)?github\.com(?::\d+)?[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec((url ?? "").trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

/** One GraphQL issue node as a card. */
export function toCard(node, repo) {
  const labels = (node.labels?.nodes ?? []).map((l) => l.name.trim());
  const names = labels.map((l) => l.toLowerCase());
  const priority = names.map((l) => /^priority:\s*p(\d)$/.exec(l)?.[1]).find(Boolean);
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    closed: node.state === "CLOSED",
    stateReason: node.stateReason ?? null,
    at: node.closedAt ?? node.updatedAt,
    // "status: In Progress" and "status:in-progress" are the same status.
    statuses: valuesOf("status", names).map((s) => s.replace(/[\s_]+/g, "-")),
    queues: valuesOf("queue", labels),
    priority: priority === undefined ? null : Number(priority),
    epic: names.includes("epic"),
    deferred: names.includes("deferred"),
    kinds: names.filter((l) => KINDS.has(l)),
    assignees: (node.assignees?.nodes ?? []).map((a) => a.login),
    blockers: (node.blockedBy?.nodes ?? []).filter((b) => b?.state === "OPEN").map((b) => blockerName(b, repo)),
  };
}

/** The values of `<prefix>:<value>` labels. */
function valuesOf(prefix, labels) {
  const pattern = new RegExp(`^${prefix}:\\s*(.+)$`, "i");
  return labels.map((l) => pattern.exec(l)?.[1]).filter(Boolean);
}

function blockerName(blocker, repo) {
  const owner = /github\.com\/([^/]+\/[^/]+)\//.exec(blocker.url ?? "")?.[1];
  const elsewhere = owner && owner.toLowerCase() !== repo.toLowerCase();
  return `${elsewhere ? owner : ""}#${blocker.number}`;
}

/** The key of the column a card belongs in. `labelled`: the repo uses status:* labels. */
export function columnOf(card, labelled) {
  if (card.closed) return CANCELLED_REASONS.has(card.stateReason) ? "cancelled" : "done";
  if (card.epic && !card.statuses.length) return "epic";
  if (!labelled) return "open";
  return card.statuses.length === 1 && OPEN_STATUSES.has(card.statuses[0]) ? card.statuses[0] : "triage";
}

const isParked = (card) => card.epic || card.deferred;

const newestFirst = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
const urgentFirst = (a, b) => (a.priority ?? NO_PRIORITY) - (b.priority ?? NO_PRIORITY) || newestFirst(a, b);

function matches(card, words) {
  const priority = card.priority === null ? "" : `p${card.priority}`;
  const text = [`#${card.number}`, card.title, ...card.queues, ...card.kinds, ...card.assignees, priority].join(" ").toLowerCase();
  return words.every((w) => text.includes(w));
}

/** Open cards per queue, largest first. */
function countQueues(cards) {
  const counts = new Map();
  for (const name of cards.filter((c) => !c.closed).flatMap((c) => c.queues)) counts.set(name, (counts.get(name) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

/** Columns with their cards, plus the counts the header shows. */
export function board(cards, { query = "", queue = null, showParked = false } = {}) {
  const labelled = cards.some((c) => !c.closed && c.statuses.length);
  const active = cards.filter((c) => showParked || !isParked(c));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = active.filter((c) => (!queue || c.queues.includes(queue)) && matches(c, words));

  const byColumn = new Map(COLUMNS.map((c) => [c.key, []]));
  for (const c of shown) byColumn.get(columnOf(c, labelled)).push(c);
  const alwaysDrawn = (c) => (labelled ? !c.optional : c.key === "open" || c.key === "done");

  return {
    columns: COLUMNS
      .map((c) => ({ ...c, cards: byColumn.get(c.key).sort(c.closed ? newestFirst : urgentFirst) }))
      .filter((c) => c.cards.length || alwaysDrawn(c)),
    queues: countQueues(active),
    parked: cards.filter((c) => !c.closed && isParked(c)).length,
    open: shown.filter((c) => !c.closed).length,
  };
}

/** Where an issue is on the board as {col, row}, or null when it isn't shown. */
export function locate(columns, number) {
  for (const [col, { cards }] of columns.entries()) {
    const row = cards.findIndex((c) => c.number === number);
    if (row >= 0) return { col, row };
  }
  return null;
}

/**
 * The issue number an arrow key selects, or null on an empty board. Selection
 * is by number, so it stays on its issue when a refresh reorders the cards.
 */
export function move(columns, number, key) {
  const filled = columns.filter((c) => c.cards.length);
  const at = locate(filled, number);
  if (!at) return filled[0]?.cards[0].number ?? null;
  const within = (length, i) => Math.max(0, Math.min(i, length - 1));
  const col = within(filled.length, at.col + ({ left: -1, right: 1 }[key] ?? 0));
  const { cards } = filled[col];
  return cards[within(cards.length, at.row + ({ up: -1, down: 1 }[key] ?? 0))].number;
}

/** The repos to choose from: open in a terminal first, then the person's own, then what they typed. */
export function repoChoices(open, mine, query) {
  const typed = query.trim();
  const same = (name) => name.toLowerCase() === typed.toLowerCase();
  const rows = [
    ...open.map((name) => ({ name, note: "open here" })),
    ...mine.filter((name) => !open.includes(name)).map((name) => ({ name, note: "" })),
  ].filter((r) => r.name.toLowerCase().includes(typed.toLowerCase()));
  if (isRepo(typed) && !rows.some((r) => same(r.name))) rows.push({ name: typed, note: "go to" });
  return rows;
}

/** Time since a date (ISO text or milliseconds), such as "5m", "4h" or "2d". */
export function ago(since, now) {
  const minutes = Math.max(0, Math.round((now - new Date(since).getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}
