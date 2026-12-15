import { type Server } from 'node:http';

import express from 'express';

import { type AgentState, getAgentState, type ReviewSubmissions } from '../utils/agentStatus.js';

import { listSessions, type ReviewSession } from './sessionRegistry.js';

/** A running review with what's waiting in it. */
export type SessionStatus = ReviewSession & {
  /** Threads waiting on the reviewer. */
  yourTurn: number;
  /** Threads waiting on the agent. */
  agentTurn: number;
  agent: AgentState;
  /** Name the agent gave for itself, like "pi" or "claude". */
  agentName?: string;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string;
  /** When the agent last called difit, as an ISO time. */
  agentLastSeen?: string;
  /** False when the review didn't answer. */
  reachable: boolean;
};

type ThreadMessages = { messages?: { author?: string }[] };

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return (await response.json()) as T;
}

/** Gets a review's thread counts and whether its agent is working. If the review doesn't answer, returns it as unreachable. */
export async function getSessionStatus(session: ReviewSession): Promise<SessionStatus> {
  try {
    const [comments, submissions] = await Promise.all([
      getJson<{ threads?: ThreadMessages[] }>(`${session.url}/api/comments-json`),
      getJson<ReviewSubmissions>(`${session.url}/api/review-submissions`),
    ]);
    const threads = comments.threads ?? [];
    const agentTurn = threads.filter((t) => t.messages?.at(-1)?.author?.trim() === 'User').length;
    return {
      ...session,
      yourTurn: threads.length - agentTurn,
      agentTurn,
      agent: getAgentState(submissions),
      ...(submissions.agentName ? { agentName: submissions.agentName } : {}),
      ...(submissions.workingSince ? { workingSince: submissions.workingSince } : {}),
      ...(submissions.agentLastSeen ? { agentLastSeen: submissions.agentLastSeen } : {}),
      reachable: true,
    };
  } catch {
    return { ...session, yourTurn: 0, agentTurn: 0, agent: 'away', reachable: false };
  }
}

/** Starts the hub page, which shows every running review in one window. */
export function startHub(port: number, host: string): Promise<Server> {
  const app = express();
  app.get('/api/sessions', async (_req, res) => {
    res.json(await Promise.all(listSessions().map(getSessionStatus)));
  });
  app.get('/', (_req, res) => {
    res.type('html').send(HUB_PAGE);
  });

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, (error?: Error) =>
      error ? reject(error) : resolve(server),
    );
  });
}

const HUB_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>difit hub</title>
<style>
  :root { color-scheme: light dark; --bg: #ffffff; --panel: #f6f8fa; --border: #d0d7de; --text: #1f2328; --muted: #656d76; --accent: #0969da; }
  @media (prefers-color-scheme: dark) { :root { --bg: #0d1117; --panel: #161b22; --border: #30363d; --text: #e6edf3; --muted: #8b949e; --accent: #4493f8; } }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; display: flex; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--text); }
  aside { width: 320px; flex-shrink: 0; display: flex; flex-direction: column; border-right: 1px solid var(--border); background: var(--panel); transition: width 0.15s; }
  aside header { padding: 10px 8px 10px 16px; font-weight: 600; border-bottom: 1px solid var(--border); display: flex; align-items: center; gap: 8px; }
  #count { color: var(--muted); font-weight: 400; margin-left: auto; }
  #toggle { border: 1px solid var(--border); border-radius: 6px; background: transparent; color: var(--muted); font: inherit; width: 28px; height: 28px; cursor: pointer; }
  #toggle:hover { color: var(--text); }
  .mini { display: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--border); }
  .dot.working { background: var(--hue); }
  .dot.listening { background: #3fb950; }
  .dot.away { background: #d29922; }
  .dot.down { background: #f85149; }
  .mini .you { font-size: 10px; font-weight: 600; color: #d29922; }
  body.collapsed aside { width: 32px; }
  body.collapsed aside header { padding: 8px 0; justify-content: center; }
  body.collapsed #toggle { width: 22px; height: 22px; padding: 0; font-size: 12px; }
  body.collapsed .name, body.collapsed #count, body.collapsed .branch, body.collapsed .title, body.collapsed .desc, body.collapsed .badges, body.collapsed .meta { display: none; }
  body.collapsed .card { padding: 10px 0; border-left-width: 4px; }
  body.collapsed .mini { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  #list { overflow-y: auto; flex: 1; }
  .card { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--border); border-left: 6px solid var(--hue); padding: 10px 12px; background: transparent; color: inherit; font: inherit; cursor: pointer; }
  .card:hover { background: color-mix(in srgb, var(--hue) 8%, transparent); }
  .card.selected { background: color-mix(in srgb, var(--hue) 18%, transparent); }
  .branch { font-family: ui-monospace, Menlo, monospace; font-size: 12px; color: var(--muted); word-break: break-all; }
  .branch b { color: var(--text); }
  .title { font-weight: 600; margin-top: 3px; }
  .desc { color: var(--muted); font-size: 12px; margin-top: 2px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .badges { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
  .badge { font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--border); color: var(--muted); }
  .badge.you { border-color: #d29922; color: #d29922; }
  .badge.working { border-color: var(--hue); background: var(--hue); color: #fff; font-weight: 600; }
  .badge.listening { border-color: #3fb950; color: #3fb950; }
  .badge.away { border-color: #d29922; color: #d29922; }
  .card.working { animation: working-glow 1.6s ease-in-out infinite; }
  @keyframes working-glow { 0%, 100% { box-shadow: inset 0 0 0 2px transparent; } 50% { box-shadow: inset 0 0 0 2px var(--hue); } }
  .badge.down { border-color: #f85149; color: #f85149; }
  .meta { display: flex; justify-content: space-between; color: var(--muted); font-size: 11px; margin-top: 6px; }
  .meta a { color: var(--accent); text-decoration: none; }
  main { flex: 1; position: relative; }
  main iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: none; background: var(--bg); }
  main iframe.shown { display: block; }
  .empty { padding: 40px; color: var(--muted); }
  .empty code { background: var(--panel); padding: 2px 6px; border-radius: 4px; }
</style>
</head>
<body>
<aside>
  <header><span class="name">difit hub</span><span id="count"></span><button id="toggle"></button></header>
  <div id="list"></div>
</aside>
<main id="frames"><div class="empty" id="empty">No reviews running. Each <code>difit</code> review you start shows up here.</div></main>
<script>
  const list = document.getElementById('list');
  const frames = document.getElementById('frames');
  const empty = document.getElementById('empty');
  const count = document.getElementById('count');
  const frameByUrl = new Map();
  let selected = decodeURIComponent(location.hash.slice(1)) || null;

  // The sidebar collapses to a rail of colours and status dots, and remembers that.
  const toggle = document.getElementById('toggle');
  function setCollapsed(collapsed) {
    document.body.classList.toggle('collapsed', collapsed);
    toggle.textContent = collapsed ? '»' : '«';
    toggle.title = collapsed ? 'Expand the list' : 'Collapse the list';
    localStorage.setItem('difit-hub-collapsed', collapsed ? '1' : '');
  }
  setCollapsed(localStorage.getItem('difit-hub-collapsed') === '1');
  toggle.addEventListener('click', () => setCollapsed(!document.body.classList.contains('collapsed')));

  // The same colour as the review's own banner.
  function hueOf(text) {
    let hash = 0;
    for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) | 0;
    return Math.abs(hash) % 360;
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function since(iso) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
    if (seconds < 60) return seconds + 's';
    const minutes = Math.round(seconds / 60);
    return minutes < 60 ? minutes + 'm' : Math.round(minutes / 60) + 'h';
  }

  // Every review loads up front, so its comments reach its server and switching is instant.
  // A review restarted on the same port gets a fresh frame, so the old page can't write its
  // threads into the new run.
  function ensureFrame(url, pid) {
    const existing = frameByUrl.get(url);
    if (existing && (pid === undefined || existing.dataset.pid === String(pid))) return;
    existing?.remove();
    const frame = document.createElement('iframe');
    frame.src = url;
    if (pid !== undefined) frame.dataset.pid = String(pid);
    if (url === selected) frame.classList.add('shown');
    frames.appendChild(frame);
    frameByUrl.set(url, frame);
  }

  function select(url) {
    selected = url;
    location.hash = encodeURIComponent(url);
    ensureFrame(url);
    for (const [frameUrl, frame] of frameByUrl) frame.classList.toggle('shown', frameUrl === url);
    for (const card of list.children) card.classList.toggle('selected', card.dataset.url === url);
  }

  function card(session) {
    const agentName = session.agentName || 'agent';
    const button = el('button', 'card');
    button.dataset.url = session.url;
    button.style.setProperty('--hue', 'hsl(' + hueOf((session.repoName || '') + ':' + (session.branch || session.title || '')) + ', 70%, 50%)');
    const branch = el('div', 'branch');
    if (session.repoName) branch.append(session.repoName + ' / ');
    branch.append(el('b', '', session.branch || 'review'));
    button.append(branch);
    if (session.title) button.append(el('div', 'title', session.title));
    if (session.description) button.append(el('div', 'desc', session.description));
    const badges = el('div', 'badges');
    if (!session.reachable) badges.append(el('span', 'badge down', 'not answering'));
    if (session.reachable && session.agent === 'working') {
      button.classList.add('working');
      badges.append(el('span', 'badge working', agentName + ' working' + (session.workingSince ? ' · ' + since(session.workingSince) : '')));
    }
    if (session.reachable && session.agent === 'listening') badges.append(el('span', 'badge listening', agentName + ' listening'));
    if (session.reachable && session.agent === 'away') {
      const away = session.agentName ? session.agentName + ' away' + (session.agentLastSeen ? ' · seen ' + since(session.agentLastSeen) + ' ago' : '') : 'no agent';
      badges.append(el('span', 'badge away', away));
    }
    if (session.yourTurn) badges.append(el('span', 'badge you', session.yourTurn + ' your turn'));
    if (session.agentTurn) badges.append(el('span', 'badge', session.agentTurn + ' with agent'));
    button.append(badges);
    const mini = el('div', 'mini');
    mini.append(el('span', 'dot ' + (session.reachable ? session.agent : 'down')));
    if (session.yourTurn) mini.append(el('span', 'you', String(session.yourTurn)));
    button.append(mini);
    button.title = [(session.repoName ? session.repoName + ' / ' : '') + (session.branch || ''), session.title]
      .filter(Boolean)
      .join(' · ');
    const meta = el('div', 'meta');
    meta.append(el('span', '', ':' + session.port + ' · ' + since(session.startedAt)));
    const open = el('a', '', 'open in tab ↗');
    open.href = session.url;
    open.target = '_blank';
    open.addEventListener('click', (event) => event.stopPropagation());
    meta.append(open);
    button.append(meta);
    button.addEventListener('click', () => select(session.url));
    return button;
  }

  async function refresh() {
    let sessions = [];
    try {
      sessions = await (await fetch('/api/sessions')).json();
    } catch {
      return;
    }
    list.replaceChildren(...sessions.map(card));
    count.textContent = sessions.length ? sessions.length + ' running' : '';
    empty.style.display = sessions.length ? 'none' : 'block';
    const urls = new Set(sessions.map((session) => session.url));
    for (const session of sessions) ensureFrame(session.url, session.pid);
    for (const [url, frame] of frameByUrl) {
      if (!urls.has(url)) {
        frame.remove();
        frameByUrl.delete(url);
      }
    }
    if (sessions.length) select(urls.has(selected) ? selected : sessions[0].url);
  }

  refresh();
  setInterval(refresh, 3000);
</script>
</body>
</html>`;
