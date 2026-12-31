// Watches ballot boxes and ibc nodes from outside and tells their keepers
// when one is down, by a GitHub issue that mentions them (GitHub then emails
// them). The issue gets a comment when the trouble changes, a reminder each
// day it lasts, and closes itself when everything answers again.
//
//   node tools/watch/watch.mjs <targets.json>
//
// In a GitHub Actions run (GITHUB_TOKEN, GITHUB_REPOSITORY set) it keeps the
// issues of that repository. Anywhere else it only prints what it sees.
// README.md in this folder says how to set it up and what it learns.
//
// targets.json:
//   { "tell": ["github-login", …],          // mentioned on every outage
//     "targets": [ { "kind": "box" | "node", "name": "box1", "url": "https://…", "keeper": "github-login",
//                    "partner": "name of the other box of its pair" (boxes, optional) }, … ] }
//
// It asks each box only GET /health and each node only GET /ibc/app?action=node_info:
// what anyone may ask. No ballot, vote or person is named in either answer.
import { readFile } from 'node:fs/promises';

const TIMEOUT_MS = 20_000;
const RECHECK_MS = Number(process.env.WATCH_RECHECK_MS ?? 90_000); // a blip is not an outage: look again before telling anyone
const REMIND_S = 24 * 3600;
const UPDATE_TROUBLE_S = 3 * 3600; // an updater looks each hour: one bad hour is not told
const UPDATE_SILENT_S = 24 * 3600; // and one that has said nothing for a day has stopped
const MARK = (url) => `<!-- watch: ${url} -->`;

const trim = (url) => String(url).replace(/\/+$/, '');
const hhmm = (t) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const now = () => Math.floor(Date.now() / 1000);

async function get(url, fetcher) {
  try {
    const res = await fetcher(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON: a web front that answers for a program that does not */ }
    return { status: res.status, json };
  } catch (err) {
    return { status: 0, error: String(err?.name === 'TimeoutError' ? 'no answer in 20 s' : err?.cause?.code ?? err?.cause?.message ?? err?.message ?? err) };
  }
}

/**
 * Looks at one box or node. Returns { problems: [{ code, text }], info }:
 * no problems means it is fine. `code` names the kind of trouble (it decides
 * whether the keepers hear again); `text` says it in words.
 */
export async function look(target, fetcher = fetch) {
  const url = trim(target.url);
  const problems = [];
  if (target.kind === 'node') {
    const r = await get(`${url}/ibc/app?action=node_info`, fetcher);
    if (r.status === 0) problems.push({ code: 'away', text: `does not answer (${r.error})` });
    else if (r.status !== 200 || !Number.isInteger(r.json?.apiVersion)) problems.push({ code: `http-${r.status}`, text: `answers HTTP ${r.status}, not the node's own reply` });
    return { problems, info: r.json?.apiVersion ? `speaks API ${r.json.apiVersion}${r.json.minApiVersion ? ` (from ${r.json.minApiVersion})` : ''}` : '' };
  }
  const r = await get(`${url}/health`, fetcher);
  const h = r.json;
  if (r.status === 0) {
    problems.push({ code: 'away', text: `does not answer (${r.error})` });
  } else if (!h || typeof h !== 'object') {
    problems.push({ code: `http-${r.status}`, text: r.status === 502 ? 'answers HTTP 502: the web front is up, the box program behind it is not' : `answers HTTP ${r.status}, not the box's own reply` });
  } else if (h.start === 'failed') {
    // A box that could not start says why (box.mjs, standIn) and tries again each minute.
    problems.push({ code: 'start', text: `cannot start: ${String(h.reason ?? 'its log says why')}` });
  } else {
    if (h.node && h.node !== 'ok') problems.push({ code: 'node', text: `cannot reach its node (${h.node})` });
    // Its ibc client and its node's API version (box.mjs, clientFits): "refused" stops the box at its
    // next restart, "behind" at a later node upgrade. Both are told while the box still works.
    if (typeof h.client === 'string' && h.client.startsWith('refused')) problems.push({ code: 'client-refused', text: `will stop at its next restart: ${h.client.replace(/^refused: /, '')}` });
    else if (typeof h.client === 'string' && h.client.startsWith('behind')) problems.push({ code: 'client-behind', text: `has an ibc client older than its node: ${h.client.replace(/^behind: /, '')}` });
    if (h.beacon && h.beacon !== 'ok') problems.push({ code: 'beacon', text: `its drand daemon is ${h.beacon}: one of the stewards' daemons may be down` });
    if (h.count && h.count !== 'ok') problems.push({ code: 'count', text: 'its last count of a closed vote failed; the reason is in its log' });
    if (h.ledger && h.ledger !== 'ok') problems.push({ code: 'ledger', text: 'could not put ballots on the ledger when it last tried: they are lost if that lasts until the vote closes' });
    if (Number(h.dropped) > 0) problems.push({ code: `dropped ${Number(h.dropped)}`, text: `let go of ${Number(h.dropped)} ballot${Number(h.dropped) === 1 ? '' : 's'} that it could not put on the ledger, since it last started (a restart, when no vote is open, sets this back to 0)` });
    if (Array.isArray(h.set_aside) && h.set_aside.length > 0) problems.push({ code: 'set-aside', text: `could not read ${h.set_aside.length} of its own files when it started and set ${h.set_aside.length === 1 ? 'it' : 'them'} aside; its folder has ${h.set_aside.length === 1 ? 'it' : 'them'}` });
    if (h.pair && h.pair !== 'ok') problems.push({ code: 'pair', text: 'holds sealed ballots it could not pass on to its partner box' });
    for (const [peer, state] of Object.entries(h.peers ?? {})) {
      if (state !== 'ok') problems.push({ code: `peer ${peer} ${state}`, text: `says its partner ${peer} is ${state === 'down' ? 'down' : `${state}: voters' devices cannot use the pair for that vote`}` });
    }
    // What its updater last did (tools/ballot-box/release/updater.mjs). A release waiting its 48 hours, or for its
    // partner, is no trouble; one that was rolled back is, and so is one held back by votes for two weeks, one that
    // goes on failing (`since`: a bad hour passes by itself), and an updater that no longer runs at all.
    const u = h.update && typeof h.update === 'object' ? h.update : null;
    if (u?.status === 'rolled back') problems.push({ code: `update-rolled-back ${u.refused ?? ''}`, text: `went back to ${u.version ?? 'its previous release'} by itself: release ${u.refused ?? '?'} did not come up healthy` });
    const lasts = u && !(Number.isFinite(u.since) && Number.isFinite(u.at) && u.at - u.since < UPDATE_TROUBLE_S);
    if (u?.status === 'refused' && lasts) problems.push({ code: `update-refused ${u.next ?? ''}`, text: `refused release ${u.next ?? '?'}, which fails its check before it goes in (it is checked again each hour): ${String(u.message ?? 'its log says why').slice(0, 300)}` });
    if (u?.status === 'error' && lasts) problems.push({ code: 'update-error', text: `cannot update itself: ${String(u.message ?? 'its log says why').slice(0, 300)}` });
    // A box that was itself off until a moment ago has an old report for good reason.
    const freshBox = Number.isFinite(h.started_at) && now() - h.started_at < 2 * 3600;
    if (Number.isFinite(u?.at) && now() - u.at > UPDATE_SILENT_S && !freshBox) problems.push({ code: 'update-silent', text: `has an updater that last ran at ${hhmm(u.at)} and has stopped: new releases do not reach it (on the server: systemctl status gloki-box-update.timer gloki-box-update.service)` });
    if (Array.isArray(u?.held_back) && u.held_back.length > 0 && u.status !== 'rolled back' && u.status !== 'refused') problems.push({ code: `update-held-back ${u.held_back.join(',')}`, text: `stays on ${u.version ?? 'its release'}: it rolled back release ${u.held_back.join(', ')}, and waits for a later one` });
    if (u?.status === 'held by votes') problems.push({ code: 'update-held', text: `has not installed release ${u.next ?? '?'} for two weeks because a vote was always running` });
    if (problems.length === 0 && h.ok !== true) problems.push({ code: 'not-ok', text: 'says it is not ok' });
  }
  const serving = h && typeof h.serving === 'number' ? h.serving : null;
  const version = h && typeof h.version === 'string' ? h.version : null;
  const info = [serving !== null ? `carries ${serving} ballot contract${serving === 1 ? '' : 's'}` : '', version ? `runs box ${version}` : ''].filter(Boolean).join(', ');
  return { problems, serving, version, info };
}

/**
 * Two boxes of a pair are asked to carry the same votes. One that carries none
 * while its partner carries some missed at least one: its /health cannot show
 * that, and a box from before the partner check (box.mjs, `peers`) does not
 * say it of its partner. A target names its partner by name ("partner").
 */
function comparePairs(targets, seen) {
  for (const t of targets) {
    const partner = t.kind === 'box' && t.partner && targets.find((o) => o.name === t.partner);
    if (!partner) continue;
    const mine = seen.get(t);
    const theirs = seen.get(partner);
    if (mine.serving === 0 && theirs.serving > 0) {
      mine.problems.push({ code: 'carries-none', text: `carries no ballot contract while its partner ${partner.name} carries ${theirs.serving}: it missed a vote's set-up, and ballots cannot go sealed through the pair for that vote` });
    }
  }
}

/** Looks at every target, and again after a pause at those that were not fine. */
export async function lookAtAll(targets, { fetcher = fetch, recheckMs = RECHECK_MS } = {}) {
  const seen = new Map();
  for (const t of targets) seen.set(t, await look(t, fetcher));
  const troubled = targets.filter((t) => seen.get(t).problems.length > 0);
  if (troubled.length > 0 && recheckMs > 0) {
    await new Promise((r) => setTimeout(r, recheckMs));
    for (const t of troubled) seen.set(t, await look(t, fetcher));
  }
  comparePairs(targets, seen);
  return seen;
}

// ─── Telling the keepers ─────────────────────────────────────────────────────

const keyOf = (problems) => problems.map((p) => p.code).sort().join(' | ');
const marker = (body, name) => body?.match(new RegExp(`<!-- ${name}: (.*?) -->`))?.[1] ?? null;
const setMarker = (body, name, value) => {
  const line = `<!-- ${name}: ${value} -->`;
  return marker(body, name) === null ? `${body}\n${line}` : body.replace(new RegExp(`<!-- ${name}: .*? -->`), line);
};
const mentions = (logins) => [...new Set(logins.filter(Boolean))].map((l) => `@${l}`).join(' ');

function whatToDo(target) {
  if (target.kind === 'node') {
    return [
      'On the server: is the node program running, and what does its log say in the last minutes?',
      'People who sign in through this node cannot act in Gloki until it answers. Ballot boxes on this node cannot hand ballots in.',
    ];
  }
  return [
    'On the server: `systemctl status ballot-box`, then `journalctl -u ballot-box -n 50` for the reason. "speaks API version" means the node was upgraded and the box\'s ibc client was not: a newer release cures it. Its updater installs one when no vote is open; by hand, see `tools/ballot-box/release/README.md`.',
    'While a box is down, a secret vote cannot be set up through it, and a ballot cannot go sealed through the pair. Votes already set up stay safe; ballots wait on voters\' devices or go to the other box.',
    'tools/ballot-box/README.md in gloki-engage, section "Keeping it alive", has more.',
  ];
}

/** Plans what to do on GitHub from what was seen and the open issues. Pure: returns a list of actions. */
export function plan(config, seen, openIssues, at = now()) {
  const actions = [];
  for (const [target, { problems, info }] of seen) {
    const url = trim(target.url);
    const issue = openIssues.find((i) => i.body?.includes(MARK(url)));
    const said = problems.map((p) => `- ${p.text}`).join('\n');
    const who = mentions([target.keeper, ...(config.tell ?? [])]);
    if (problems.length > 0 && !issue) {
      const body = [
        `**${target.name}** (${url}) ${problems.length === 1 ? problems[0].text : 'has trouble:'}`,
        problems.length === 1 ? '' : said,
        info ? `Last known: ${info}.` : '',
        `Seen at ${hhmm(at)}, and again a minute and a half later.`,
        '',
        '**What to do**',
        ...whatToDo(target).map((s) => `- ${s}`),
        '',
        `${who} This issue gets a comment if the trouble changes, a reminder each day it lasts, and closes itself when ${target.name} answers again.`,
        MARK(url),
        `<!-- key: ${keyOf(problems)} -->`,
        `<!-- reminded: ${at} -->`,
      ].filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n');
      const down = problems.some((p) => p.code === 'away' || p.code.startsWith('http'));
      const title = down ? `${target.name} is down` : `${target.name} ${problems[0].text}`;
      actions.push({ do: 'open', title: title.slice(0, 120), body, assignees: target.keeper ? [target.keeper] : [] });
    } else if (problems.length > 0 && issue) {
      const since = Math.floor(Date.parse(issue.created_at) / 1000);
      if (marker(issue.body, 'key') !== keyOf(problems)) {
        actions.push({ do: 'comment', number: issue.number, body: `Now (${hhmm(at)}):\n${said}` });
        actions.push({ do: 'edit', number: issue.number, body: setMarker(setMarker(issue.body, 'key', keyOf(problems)), 'reminded', at) });
      } else if (at - Number(marker(issue.body, 'reminded') ?? since) >= REMIND_S) {
        actions.push({ do: 'comment', number: issue.number, body: `${who} Still down at ${hhmm(at)}, ${Math.round((at - since) / 3600)} hours after this issue opened:\n${said}` });
        actions.push({ do: 'edit', number: issue.number, body: setMarker(issue.body, 'reminded', at) });
      }
    } else if (issue) {
      const since = Math.floor(Date.parse(issue.created_at) / 1000);
      const hours = (at - since) / 3600;
      actions.push({ do: 'comment', number: issue.number, body: `${target.name} answers again at ${hhmm(at)}${info ? ` (${info})` : ''}, about ${hours < 1 ? `${Math.max(1, Math.round(hours * 60))} minutes` : `${Math.round(hours)} hours`} after this issue opened. Closing.` });
      actions.push({ do: 'close', number: issue.number });
    }
  }
  return actions;
}

async function github(path, { method = 'GET', body } = {}) {
  const api = process.env.GITHUB_API_URL ?? 'https://api.github.com';
  const res = await fetch(`${api}${path}`, {
    method,
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`GitHub ${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return res.status === 204 ? null : res.json();
}

async function carryOut(repo, actions) {
  for (const a of actions) {
    if (a.do === 'open') {
      const made = await github(`/repos/${repo}/issues`, { method: 'POST', body: { title: a.title, body: a.body } });
      // Assigned apart from the opening: an assignee GitHub refuses must not keep the issue from being made.
      if (a.assignees.length > 0) await github(`/repos/${repo}/issues/${made.number}/assignees`, { method: 'POST', body: { assignees: a.assignees } }).catch((err) => console.warn(String(err.message)));
      console.log(`opened #${made.number}: ${a.title}`);
    } else if (a.do === 'comment') {
      await github(`/repos/${repo}/issues/${a.number}/comments`, { method: 'POST', body: { body: a.body } });
      console.log(`commented on #${a.number}`);
    } else if (a.do === 'edit') {
      await github(`/repos/${repo}/issues/${a.number}`, { method: 'PATCH', body: { body: a.body } });
    } else if (a.do === 'close') {
      await github(`/repos/${repo}/issues/${a.number}`, { method: 'PATCH', body: { state: 'closed', state_reason: 'completed' } });
      console.log(`closed #${a.number}`);
    }
  }
}

if (import.meta.url === new URL(process.argv[1] ?? '', 'file:').href) {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: watch.mjs <targets.json>');
    process.exit(2);
  }
  const config = JSON.parse(await readFile(file, 'utf8'));
  const seen = await lookAtAll(config.targets);
  for (const [t, { problems, info }] of seen) console.log(`${t.name}: ${problems.length === 0 ? 'ok' : problems.map((p) => p.text).join('; ')}${info ? ` (${info})` : ''}`);
  const repo = process.env.GITHUB_REPOSITORY;
  if (!process.env.GITHUB_TOKEN || !repo) {
    console.log('no GITHUB_TOKEN and GITHUB_REPOSITORY: nothing is told');
  } else {
    // Only issues this watcher opened: the marker is in their body.
    const open = (await github(`/repos/${repo}/issues?state=open&per_page=100`)).filter((i) => !i.pull_request && i.body?.includes('<!-- watch: '));
    await carryOut(repo, plan(config, seen, open));
  }
}
