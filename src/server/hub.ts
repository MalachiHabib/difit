import { type Server } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import express from 'express';

import { type AgentState, getAgentState, type ReviewSubmissions } from '../utils/agentStatus.js';

import { listSessions, type ReviewSession } from './sessionRegistry.js';
import { readUserConfig } from './user-config.js';

/** A running review with what's waiting in it. */
export type SessionStatus = ReviewSession & {
  /** How many comment threads the review has. */
  threads: number;
  agent: AgentState;
  /** Name the agent gave for itself, like "pi" or "claude". */
  agentName?: string;
  /** When the agent started on the current send, as an ISO time. */
  workingSince?: string;
  /** When the agent last called reins, as an ISO time. */
  agentLastSeen?: string;
  /** False when the review didn't answer. */
  reachable: boolean;
};

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return (await response.json()) as T;
}

/** Gets a review's thread counts and whether its agent is working. If the review doesn't answer, returns it as unreachable. */
export async function getSessionStatus(session: ReviewSession): Promise<SessionStatus> {
  try {
    const [comments, submissions] = await Promise.all([
      getJson<{ threads?: unknown[] }>(`${session.url}/api/comments-json`),
      getJson<ReviewSubmissions>(`${session.url}/api/review-submissions`),
    ]);
    return {
      ...session,
      threads: comments.threads?.length ?? 0,
      agent: getAgentState(submissions),
      ...(submissions.agentName ? { agentName: submissions.agentName } : {}),
      ...(submissions.workingSince ? { workingSince: submissions.workingSince } : {}),
      ...(submissions.agentLastSeen ? { agentLastSeen: submissions.agentLastSeen } : {}),
      reachable: true,
    };
  } catch {
    return { ...session, threads: 0, agent: 'away', reachable: false };
  }
}

/** Holds the logo and favicon. The same path works from `src/server` and `dist/server`. */
const PUBLIC_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public');

/** Starts the hub page, which shows every running review in one window. */
export function startHub(port: number, host: string): Promise<Server> {
  const app = express();
  app.get('/api/sessions', async (_req, res) => {
    res.json(await Promise.all(listSessions().map(getSessionStatus)));
  });
  app.get('/', async (_req, res) => {
    const config = await readUserConfig();
    const appearance = config.client.appearance as { theme?: unknown } | undefined;
    const theme = ['light', 'dark'].includes(String(appearance?.theme))
      ? String(appearance?.theme)
      : 'auto';
    res.type('html').send(hubPage(theme));
  });

  app.use(express.static(PUBLIC_DIR));

  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, (error?: Error) =>
      error ? reject(error) : resolve(server),
    );
  });
}

const PANEL_CLOSE_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m16 15-3-3 3-3"/></svg>';
const PANEL_OPEN_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/><path d="m14 9 3 3-3 3"/></svg>';
const EXTERNAL_ICON =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>';

/** Builds the hub page in the reviewer's reins theme. If the theme is auto, follows the system. */
function hubPage(theme: string): string {
  return HUB_PAGE.replace('data-theme="auto"', `data-theme="${theme}"`)
    .replace('%PANEL_CLOSE%', PANEL_CLOSE_ICON)
    .replace('%PANEL_OPEN%', PANEL_OPEN_ICON)
    .replace('%EXTERNAL%', EXTERNAL_ICON);
}

const HUB_PAGE = `<!doctype html>
<html lang="en" data-theme="auto">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="/favicon.svg">
<title>reins hub</title>
<style>
  :root, [data-theme="light"] {
    color-scheme: light;
    --bg: #ffffff; --panel: #f6f8fa; --raised: #f1f3f4; --border: #d1d9e0;
    --text: #24292f; --muted: #656d76; --faint: #8c959f;
    --accent: #1f883d; --warning: #bf8700; --danger: #cf222e;
  }
  [data-theme="dark"] {
    color-scheme: dark;
    --bg: #0d1117; --panel: #161b22; --raised: #21262d; --border: #30363d;
    --text: #f0f6fc; --muted: #8b949e; --faint: #6e7681;
    --accent: #238636; --warning: #d29922; --danger: #da3633;
  }
  @media (prefers-color-scheme: dark) {
    [data-theme="auto"] {
      color-scheme: dark;
      --bg: #0d1117; --panel: #161b22; --raised: #21262d; --border: #30363d;
      --text: #f0f6fc; --muted: #8b949e; --faint: #6e7681;
      --accent: #238636; --warning: #d29922; --danger: #da3633;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; height: 100vh; display: flex; font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; background: var(--bg); color: var(--text); }
  button { font: inherit; color: inherit; }

  aside { width: 300px; flex-shrink: 0; display: flex; flex-direction: column; border-right: 1px solid var(--border); background: var(--panel); transition: width 0.3s ease-in-out; overflow: hidden; }
  aside header { height: 45px; flex-shrink: 0; display: flex; align-items: center; gap: 8px; padding: 0 8px 0 16px; border-bottom: 1px solid var(--border); }
  /* A mask, so the logo takes the page's theme and not the system's. */
  .logo { flex-shrink: 0; height: 20px; aspect-ratio: 235.1 / 76; background: currentColor; -webkit-mask: url(/logo.svg) center / contain no-repeat; mask: url(/logo.svg) center / contain no-repeat; }
  .heading { font-size: 14px; font-weight: 600; white-space: nowrap; }
  #count { font-size: 12px; color: var(--muted); background: var(--raised); border-radius: 999px; padding: 0 8px; line-height: 20px; }
  #count:empty { display: none; }
  #toggle { margin-left: auto; display: flex; padding: 6px; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer; }
  #toggle:hover { background: var(--raised); color: var(--text); }

  #list { flex: 1; overflow-y: auto; }
  .card { position: relative; display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid var(--border); padding: 12px 12px 12px 18px; background: transparent; cursor: pointer; }
  .card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; background: var(--hue); }
  .card:hover { background: var(--raised); }
  .card.selected { background: color-mix(in srgb, var(--hue) 12%, var(--bg)); }
  .card.selected::before { width: 6px; }
  .branch { display: flex; align-items: center; gap: 6px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--muted); min-width: 0; }
  .branch span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .branch b { color: var(--text); font-weight: 600; }
  .title { font-size: 13px; font-weight: 600; margin-top: 4px; }
  .desc { color: var(--muted); font-size: 12px; margin-top: 2px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .pills { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; }
  .pill { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 8px; border-radius: 999px; border: 1px solid var(--border); font-size: 11px; color: var(--muted); background: var(--bg); white-space: nowrap; }
  .pill .dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
  .pill.working { border-color: var(--hue); color: var(--text); background: color-mix(in srgb, var(--hue) 15%, var(--bg)); }
  .pill.working .dot { background: var(--hue); animation: pulse 1.2s ease-in-out infinite; }
  .pill.listening .dot { background: var(--accent); }
  .pill.away .dot { background: var(--warning); }
  .pill.down { color: var(--danger); }
  .pill.you { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
  .meta { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 11px; color: var(--faint); }
  .meta a { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; color: var(--muted); text-decoration: none; opacity: 0; transition: opacity 0.15s; }
  .card:hover .meta a, .card.selected .meta a { opacity: 1; }
  .meta a:hover { color: var(--text); }

  .mini { display: none; }
  body.collapsed aside { width: 52px; }
  body.collapsed aside header { padding: 0; justify-content: center; }
  body.collapsed .logo, body.collapsed .heading, body.collapsed #count, body.collapsed .full { display: none; }
  body.collapsed #toggle { margin: 0; }
  body.collapsed .card { padding: 8px 0; display: flex; justify-content: center; }
  body.collapsed .card::before { width: 3px; }
  body.collapsed .mini { display: block; position: relative; }
  .avatar { width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; color: #fff; background: var(--hue); text-transform: uppercase; }
  .mini .status { position: absolute; right: -3px; bottom: -3px; width: 10px; height: 10px; border-radius: 50%; border: 2px solid var(--panel); background: var(--faint); }
  .mini .status.working { background: var(--hue); animation: pulse 1.2s ease-in-out infinite; }
  .mini .status.listening { background: var(--accent); }
  .mini .status.away { background: var(--warning); }
  .mini .status.down { background: var(--danger); }
  .mini .count { position: absolute; right: -6px; top: -6px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 999px; background: var(--accent); color: #fff; font-size: 10px; font-weight: 600; line-height: 16px; text-align: center; }

  main { flex: 1; position: relative; }
  main iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: none; background: var(--bg); }
  main iframe.shown { display: block; }
  .empty { height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: var(--muted); }
  .empty strong { color: var(--text); font-size: 15px; }
  .empty code { background: var(--panel); border: 1px solid var(--border); padding: 2px 6px; border-radius: 4px; font-size: 12px; }

  /* A phone has room for the list alone: a tap opens the review, and Back returns here. */
  @media (max-width: 767px) {
    aside { width: 100%; border: 0; zoom: 1.25; }
    .meta a { display: none; }
    main:not(:has(#empty[style*=flex])) { display: none; }
    body:has(#empty[style*=flex]) aside { display: none; }
  }
</style>
</head>
<body>
<aside>
  <header><span class="logo" role="img" aria-label="reins"></span><span class="heading">Reviews</span><span id="count"></span><button id="toggle" type="button"></button></header>
  <div id="list"></div>
</aside>
<main id="frames"><div class="empty" id="empty"><strong>No reviews running</strong><span>Each review you start with <code>reins</code> shows up here.</span></div></main>
<script>
  const list = document.getElementById('list');
  const frames = document.getElementById('frames');
  const empty = document.getElementById('empty');
  const count = document.getElementById('count');
  const isPhone = matchMedia('(max-width: 767px)').matches;
  const frameByUrl = new Map();
  let selected = decodeURIComponent(location.hash.slice(1)) || null;

  // The list collapses to a rail of coloured squares with status dots, and remembers that.
  const toggle = document.getElementById('toggle');
  function setCollapsed(collapsed) {
    document.body.classList.toggle('collapsed', collapsed);
    toggle.innerHTML = collapsed ? '%PANEL_OPEN%' : '%PANEL_CLOSE%';
    toggle.title = collapsed ? 'Expand the list' : 'Collapse the list';
    localStorage.setItem('reins-hub-collapsed', collapsed ? '1' : '');
  }
  if (isPhone) toggle.remove();
  else setCollapsed(localStorage.getItem('reins-hub-collapsed') === '1');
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

  // Treat localhost and 127.0.0.1 as the same host, so a review's link still lands on it.
  function normalizeUrl(url) {
    try {
      const parsed = new URL(url);
      const host = parsed.hostname === '127.0.0.1' ? 'localhost' : parsed.hostname;
      return host + ':' + parsed.port;
    } catch {
      return url;
    }
  }

  function select(url) {
    selected = url;
    location.hash = encodeURIComponent(url);
    ensureFrame(url);
    for (const [frameUrl, frame] of frameByUrl) frame.classList.toggle('shown', frameUrl === url);
    for (const card of list.children) card.classList.toggle('selected', card.dataset.url === url);
  }

  function statusOf(session) {
    if (!session.reachable) return { kind: 'down', text: 'Not answering' };
    if (session.agent === 'working') return { kind: 'working', text: 'Working' + (session.workingSince ? ' · ' + since(session.workingSince) : '') };
    if (session.agent === 'listening') return { kind: 'listening', text: 'Waiting' };
    return { kind: 'away', text: 'Away' };
  }

  function card(session) {
    const button = el('button', 'card');
    button.type = 'button';
    button.dataset.url = session.url;
    const branchName = session.branch || session.title || 'review';
    button.style.setProperty('--hue', 'hsl(' + (session.hue ?? hueOf((session.repoName || '') + ':' + branchName)) + ', 70%, 50%)');
    const status = statusOf(session);

    const full = el('div', 'full');
    const branch = el('div', 'branch');
    const branchText = el('span');
    if (session.repoName) branchText.append(session.repoName + ' / ');
    branchText.append(el('b', '', branchName));
    branch.append(branchText);
    full.append(branch);
    if (session.title) full.append(el('div', 'title', session.title));
    if (session.description) full.append(el('div', 'desc', session.description));

    const pills = el('div', 'pills');
    const statusPill = el('span', 'pill ' + status.kind);
    statusPill.append(el('span', 'dot'), status.text);
    pills.append(statusPill);
    if (session.threads) pills.append(el('span', 'pill', session.threads + (session.threads === 1 ? ' comment' : ' comments')));
    full.append(pills);

    const meta = el('div', 'meta');
    meta.append(el('span', '', ':' + session.port + ' · started ' + since(session.startedAt) + ' ago'));
    const open = el('a');
    open.innerHTML = 'Open in tab %EXTERNAL%';
    open.href = session.url;
    open.target = '_blank';
    open.addEventListener('click', (event) => event.stopPropagation());
    meta.append(open);
    full.append(meta);
    button.append(full);

    const mini = el('div', 'mini');
    const leaf = branchName.split('/').pop() || branchName;
    mini.append(el('div', 'avatar', leaf.replace(/^[^a-z0-9]+/i, '').slice(0, 2)));
    mini.append(el('span', 'status ' + status.kind));
    button.append(mini);

    button.title = [(session.repoName ? session.repoName + ' / ' : '') + branchName, session.title, status.text]
      .filter(Boolean)
      .join(' · ');
    button.addEventListener('click', () => {
      // From another device, "localhost" in a review's link would be that device.
      if (isPhone) location.href = 'http://' + location.hostname + ':' + session.port;
      else select(session.url);
    });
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
    count.textContent = sessions.length ? String(sessions.length) : '';
    empty.style.display = sessions.length ? 'none' : 'flex';
    if (isPhone) return;
    const urls = new Set(sessions.map((session) => session.url));
    for (const session of sessions) ensureFrame(session.url, session.pid);
    for (const [url, frame] of frameByUrl) {
      if (!urls.has(url)) {
        frame.remove();
        frameByUrl.delete(url);
      }
    }
    if (sessions.length) {
      const match =
        sessions.find((session) => session.url === selected) ||
        sessions.find((session) => normalizeUrl(session.url) === normalizeUrl(selected));
      select(match ? match.url : sessions[0].url);
    }
  }

  refresh();
  setInterval(refresh, 3000);
</script>
</body>
</html>`;
