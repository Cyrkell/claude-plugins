// Approvals from your phone: Claude Code's PermissionRequest hook (hooks/hooks.json). When Claude Code
// is about to ask your permission for an action, this asks on your Cyrkell relay instead: you get an
// alert and answer Approve or Deny on your phone or the dashboard, within 10 minutes. With approvals
// off, or with no answer (the relay cannot be reached, nobody answers in time), it prints nothing, and
// Claude Code asks at the computer as usual. Node.js 20 or later, no dependencies.
//
// The key comes from Claude Code's credential store through the environment (CLAUDE_PLUGIN_OPTION_KEY),
// goes to your relay only as an Authorization header, and is never printed.

import os from 'node:os';
import path from 'node:path';

const env = process.env;
const TTL_S = 600; // how long the owner has to answer: the relay's most
const WAIT_S = 25; // how long each read waits for the answer
const GRACE_MS = 3_000;
const LIMIT_MS = 630_000; // the longest this runs, inside the hook's 660-second timeout
const ON = /^(?:true|1|yes|on)$/i;

const say = (text) => process.stderr.write(`Cyrkell approvals: ${text}\n`);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = (value) => (typeof value === 'string' ? value : value === undefined || value === null ? '' : JSON.stringify(value));
// What the relay keeps of a request's details (approvals.js DETAIL_MAX). More is cut, and the relay is told, so the
// request is shown as cut and cannot be approved from the phone. The one line is sent up to the same length: the relay
// shortens it, and checks that the details show all of it.
const DETAIL_MAX = 8000;
let wasCut = false;
const cut = (value, max) => {
  if (value.length <= max) return value;
  wasCut = true;
  return `${value.slice(0, max)}…`;
};

/** The relay's REST address from the plugin's relay_url (which ends with /mcp), or null if it is not one. */
function restBase(relayUrl) {
  let url;
  try {
    url = new URL(String(relayUrl ?? '').trim());
  } catch {
    return null;
  }
  // The key never travels in clear: https, or http to this computer only.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
  return url.origin + url.pathname.replace(/\/+$/, '').replace(/\/mcp(?:\/.*)?$/, '');
}

/** A file's path as the owner needs it: relative inside the project, with ~ for the home folder outside it. */
function where(file, cwd) {
  const f = text(file);
  if (!f) return '';
  const rel = cwd && path.isAbsolute(f) ? path.relative(cwd, f) : '';
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel;
  const home = os.homedir();
  return home && f.startsWith(home + path.sep) ? `~${f.slice(home.length)}` : f;
}

/** What the owner decides on: one line (the command, the file, the address) and the details, with every field the tool was given. */
function describe(tool, input, cwd) {
  const what = describeFields(tool, input, cwd);
  // Fields not shown above (a timeout, a sandbox setting) are listed too, first: the owner approves all of it.
  const shown = new Set(SHOWN[tool] ?? Object.keys(input));
  const extra = Object.entries(input).filter(([k]) => !shown.has(k));
  if (extra.length) what.detail = [`Also set: ${extra.map(([k, v]) => `${k}: ${text(v)}`).join('; ')}`, what.detail].filter(Boolean).join('\n\n');
  return what;
}

// The fields describeFields shows for each tool.
const SHOWN = {
  Bash: ['command', 'description'],
  Edit: ['file_path', 'old_string', 'new_string', 'replace_all'],
  MultiEdit: ['file_path', 'edits'],
  Write: ['file_path', 'content'],
  NotebookEdit: ['notebook_path', 'cell_id', 'new_source'],
  WebFetch: ['url', 'prompt'],
  WebSearch: ['query'],
  Read: ['file_path'],
  Glob: ['pattern', 'path'],
  Grep: ['pattern', 'path'],
  Task: ['description', 'prompt'],
  Agent: ['description', 'prompt'],
};

function describeFields(tool, input, cwd) {
  const file = where(input.file_path ?? input.notebook_path, cwd);
  const within = input.path ? ` in ${where(input.path, cwd)}` : '';
  switch (tool) {
    case 'Bash':
      // The command first, so a long description never pushes it out of what is shown.
      return { summary: text(input.command), detail: [text(input.command), input.description ? `# ${text(input.description)}` : ''].filter(Boolean).join('\n\n') };
    case 'Edit':
      return { summary: file, detail: `Replace${input.replace_all ? ' (every match)' : ''}:\n${text(input.old_string)}\n\nWith:\n${text(input.new_string)}` };
    case 'MultiEdit': {
      const edits = Array.isArray(input.edits) ? input.edits : [];
      return { summary: `${file} (${edits.length} changes)`, detail: edits.map((e) => `Replace${e?.replace_all ? ' (every match)' : ''}:\n${text(e?.old_string)}\n\nWith:\n${text(e?.new_string)}`).join('\n\n') };
    }
    case 'Write':
      return { summary: file, detail: text(input.content) };
    case 'NotebookEdit':
      return { summary: `${file}${input.cell_id ? ` (cell ${text(input.cell_id)})` : ''}`, detail: text(input.new_source) };
    case 'WebFetch':
      return { summary: text(input.url), detail: text(input.prompt) };
    case 'WebSearch':
      return { summary: text(input.query), detail: '' };
    case 'Read':
      return { summary: file, detail: '' };
    case 'Glob':
    case 'Grep':
      return { summary: `${text(input.pattern)}${within}`, detail: '' };
    case 'Task':
    case 'Agent':
      return { summary: text(input.description), detail: text(input.prompt) };
    default:
      return { summary: JSON.stringify(input), detail: JSON.stringify(input, null, 2) };
  }
}

/** One request to the relay: { ok, data }, or { ok: false, error, retry }. No error carries the key. */
async function call(base, key, method, route, body, timeoutMs = 15_000) {
  const scrub = (value) => String(value).split(key).join('[key]');
  try {
    const res = await fetch(base + route, {
      method,
      headers: { authorization: `Bearer ${key}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      // Only the relay that was configured answers: a redirect elsewhere is an error, never an answer.
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const json = await res.json().catch(() => null);
    if (res.ok && json?.ok) return { ok: true, data: json.data };
    return { ok: false, error: scrub(json?.error ?? `your workspace answered HTTP ${res.status}.`), retry: res.status >= 500 || res.status === 429 };
  } catch (error) {
    return { ok: false, error: `your workspace could not be reached (${scrub(error?.cause?.code ?? error?.name ?? 'error')}).`, retry: true };
  }
}

const decide = (decision) => process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }));

async function readInput() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

async function main() {
  if (!ON.test(env.CLAUDE_PLUGIN_OPTION_APPROVALS ?? '')) return; // off: Claude Code asks as usual
  let input;
  try {
    input = await readInput();
  } catch {
    return;
  }
  if (input?.hook_event_name !== 'PermissionRequest') return;
  const base = restBase(env.CLAUDE_PLUGIN_OPTION_RELAY_URL);
  const key = String(env.CLAUDE_PLUGIN_OPTION_KEY ?? '').trim();
  if (!base || !key) return say("approvals are on, but your workspace's address or key is missing: /plugin configure cyrkell@cyrkell-plugins sets them.");
  const role = String(env.CLAUDE_PLUGIN_OPTION_ROLE ?? '').trim() || 'claude-code';
  const tool = text(input.tool_name) || 'a tool';
  const what = describe(tool, input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {}, text(input.cwd));
  const started = Date.now();
  const asked = await call(base, key, 'POST', '/api/v1/approvals', {
    as: role,
    tool,
    // The relay replaces anything that looks like a credential before it keeps or shows these.
    summary: cut(what.summary.trim() || tool, DETAIL_MAX),
    detail: cut(what.detail, DETAIL_MAX),
    cwd: input.cwd ? path.basename(text(input.cwd)) : '',
    expires_in: TTL_S,
    cut: wasCut,
  });
  if (!asked.ok) return say(`${asked.error} Answer here instead.`);
  const id = text(asked.data.id);
  const deadline = started + Math.min(LIMIT_MS, (Number(asked.data.expires_in) || TTL_S) * 1000 + GRACE_MS);
  while (Date.now() < deadline) {
    const at = Date.now();
    const wait = Math.max(1, Math.min(WAIT_S, Math.ceil((deadline - at) / 1000)));
    const read = await call(base, key, 'GET', `/api/v1/approvals/${encodeURIComponent(id)}?as=${encodeURIComponent(role)}&wait=${wait}`, null, (wait + 15) * 1000);
    if (read.ok) {
      const { status, note } = read.data;
      // Only this request's own answer counts: another id, or another expiry for the same id (a relay
      // restored to an earlier time can give an id again), is not an answer to it.
      if (text(read.data.id) !== id || (asked.data.expires && read.data.expires && read.data.expires !== asked.data.expires)) {
        return say(`the workspace answered for another request than ${id}. Answer here instead.`);
      }
      if (status === 'allowed') return decide({ behavior: 'allow' });
      if (status === 'denied') return decide({ behavior: 'deny', message: `Denied from Cyrkell by the owner${note ? `: ${text(note)}` : '.'}` });
      if (status !== 'pending') return say(`${id} expired without an answer. Answer here instead.`);
    } else if (!read.retry) {
      return say(`${read.error} Answer here instead.`);
    }
    // An answer that came back at once (a restart, a refusal to wait) is not asked again at once.
    if (Date.now() - at < 1_000) await sleep(read.ok ? 1_000 : 3_000);
  }
  say(`${id} got no answer in time. Answer here instead.`);
}

// Exit once what was printed is out, so nothing (an idle connection) keeps Claude Code waiting.
main()
  .catch((error) => say(`stopped (${error?.name ?? 'error'}). Answer here instead.`))
  .finally(() => process.stderr.write('', () => process.stdout.write('', () => process.exit(0))));
