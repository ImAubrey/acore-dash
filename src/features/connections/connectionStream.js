// Applies acore's connection stream, /connections/stream?delta=1.
//
// A full message is the whole table, the same JSON as /connections, tagged
// {"type":"full","seq":S}. A delta names the message it continues ("base")
// and carries the new totals, the groups added or changed ("connections",
// headers without details), the removed group IDs ("removed"), the added or
// changed details by group ("details") and the removed detail IDs
// ("removedDetails"). Kernels without deltas ignore the parameter and send
// untagged snapshots; those are kept as they are, and no delta can follow one.
//
// The state keeps groups and details by ID and rebuilds the table in the
// kernel's order when it is read: details by lastSeen text, newest first,
// then ID; groups by their newest detail, to the nanosecond, then ID. A group
// that did not change keeps its object and its place, and only the groups
// that changed are sorted again. A message that does not continue the state
// empties it, so a half-applied table is never read; the next full message
// starts it again.
//
// The rules are those of the kernel's own client in its tests
// (go-main/app/metrics/connections_stream_test.go, deltaClient), which also
// writes connectionStream.fixture.json, replayed by the tests here.

const FULL_FIELDS = new Set(['type', 'seq', 'connections']);
const DELTA_FIELDS = new Set(['type', 'seq', 'base', 'connections', 'removed', 'details', 'removedDetails']);

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const compareText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const compareDetails = (a, b) => compareText(b.lastSeen ?? '', a.lastSeen ?? '') || compareText(a.id, b.id);

export const isConnectionStreamFrame = (value) => isObject(value) && (value.type === 'full' || value.type === 'delta');

export function createConnectionStreamState() {
  return {
    seq: null,
    plain: null,
    top: {},
    groups: new Map(),
    owner: new Map(),
    order: [],
    stale: new Set(),
    reorder: false
  };
}

function reset(state) {
  Object.assign(state, createConnectionStreamState());
}

function fields(message, skip) {
  const out = {};
  for (const [key, value] of Object.entries(message)) {
    if (!skip.has(key)) out[key] = value;
  }
  return out;
}

// lastSeen is RFC 3339 with up to nine fraction digits; Date keeps only
// milliseconds, so the fraction is compared on its own.
const RFC3339 = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?(Z|[+-]\d\d:\d\d)$/;
const NEVER = { ms: Number.MIN_SAFE_INTEGER, ns: 0 };
const secondsCache = new Map();
const instants = new WeakMap();

function parseInstant(text) {
  const match = typeof text === 'string' ? RFC3339.exec(text) : null;
  if (!match) {
    const ms = typeof text === 'string' ? Date.parse(text) : NaN;
    return Number.isFinite(ms) ? { ms, ns: 0 } : NEVER;
  }
  const second = match[1] + match[3];
  let ms = secondsCache.get(second);
  if (ms === undefined) {
    if (secondsCache.size >= 1024) secondsCache.clear();
    ms = Date.parse(second);
    secondsCache.set(second, ms);
  }
  if (!Number.isFinite(ms)) return NEVER;
  return { ms, ns: match[2] ? Number(match[2].padEnd(9, '0')) : 0 };
}

// Details never change in place, so each is parsed once.
function instantOf(detail) {
  let instant = instants.get(detail);
  if (!instant) {
    instant = parseInstant(detail.lastSeen);
    instants.set(detail, instant);
  }
  return instant;
}

function lastActiveOf(entry) {
  if (entry.last === null) {
    let last = NEVER;
    for (const detail of entry.details.values()) {
      const at = instantOf(detail);
      if (at.ms > last.ms || (at.ms === last.ms && at.ns > last.ns)) last = at;
    }
    entry.last = last;
  }
  return entry.last;
}

function compareEntries(a, b) {
  const la = lastActiveOf(a);
  const lb = lastActiveOf(b);
  return lb.ms - la.ms || lb.ns - la.ns || compareText(a.id, b.id);
}

const newEntry = (id, header) => ({
  id, header, details: new Map(), view: null, last: null, stale: false, removed: false
});

function applyFull(state, message) {
  const groups = message.connections ?? [];
  if (!Number.isSafeInteger(message.seq) || !Array.isArray(groups)) return false;
  const next = createConnectionStreamState();
  for (const group of groups) {
    if (!isObject(group) || typeof group.id !== 'string' || next.groups.has(group.id)) return false;
    const { details, ...header } = group;
    if (details != null && !Array.isArray(details)) return false;
    const entry = newEntry(group.id, header);
    for (const detail of details ?? []) {
      if (!isObject(detail) || typeof detail.id !== 'string' || next.owner.has(detail.id)) return false;
      entry.details.set(detail.id, detail);
      next.owner.set(detail.id, entry);
    }
    // The message is the table, in the kernel's order already.
    entry.view = group;
    next.groups.set(group.id, entry);
    next.order.push(entry);
  }
  next.seq = message.seq;
  next.top = fields(message, FULL_FIELDS);
  Object.assign(state, next);
  return true;
}

function applyDelta(state, message) {
  const headers = message.connections ?? [];
  const removed = message.removed ?? [];
  const changed = message.details ?? {};
  const removedDetails = message.removedDetails ?? [];
  if (state.seq === null || message.base !== state.seq ||
      !Number.isSafeInteger(message.seq) || message.seq <= message.base ||
      !Array.isArray(headers) || !Array.isArray(removed) || !isObject(changed) || !Array.isArray(removedDetails)) {
    return false;
  }
  const touch = (entry) => {
    if (entry.stale) return;
    entry.stale = true;
    state.stale.add(entry);
  };
  const detach = (id) => {
    const entry = state.owner.get(id);
    if (!entry) return;
    state.owner.delete(id);
    entry.details.delete(id);
    touch(entry);
  };
  // IDs the state never held were opened and closed between two messages
  // this client received; there is nothing to remove.
  for (const id of removedDetails) detach(String(id));
  for (const id of removed) {
    const entry = state.groups.get(String(id));
    if (!entry) continue;
    for (const detail of entry.details.keys()) {
      if (state.owner.get(detail) === entry) state.owner.delete(detail);
    }
    state.groups.delete(entry.id);
    state.stale.delete(entry);
    entry.removed = true;
    state.reorder = true;
  }
  for (const group of headers) {
    if (!isObject(group) || typeof group.id !== 'string') return false;
    const { details, ...header } = group;
    let entry = state.groups.get(group.id);
    if (!entry) {
      entry = newEntry(group.id, header);
      state.groups.set(group.id, entry);
    } else {
      entry.header = header;
    }
    touch(entry);
  }
  for (const [id, list] of Object.entries(changed)) {
    const entry = state.groups.get(id);
    // Details only ever come for a group the client holds or is sent.
    if (!entry || !Array.isArray(list)) return false;
    for (const detail of list) {
      if (!isObject(detail) || typeof detail.id !== 'string') return false;
      const previous = state.owner.get(detail.id);
      if (previous && previous !== entry) detach(detail.id);
      entry.details.set(detail.id, detail);
      state.owner.set(detail.id, entry);
    }
    touch(entry);
  }
  // The kernel drops a group with its last detail.
  for (const entry of state.stale) {
    if (entry.details.size === 0) return false;
  }
  state.seq = message.seq;
  state.top = fields(message, DELTA_FIELDS);
  return true;
}

// Applies one parsed stream message. Untagged messages are snapshots from a
// kernel without deltas and replace the state. Returns false, and empties the
// state, when a delta does not continue the state or a message is malformed;
// the caller then reconnects, or waits for the next full message.
export function applyConnectionStreamMessage(state, message) {
  let applied = false;
  if (message?.type === 'full') applied = applyFull(state, message);
  else if (message?.type === 'delta') applied = applyDelta(state, message);
  else if (isObject(message) && message.type === undefined) {
    reset(state);
    state.plain = message;
    applied = true;
  }
  if (!applied) reset(state);
  return applied;
}

// Returns the table the state holds, as /connections would return it, or null
// while it holds none. Groups that changed get new objects; the others keep
// theirs. Each call returns a new top-level object and list.
export function readConnectionStream(state) {
  if (state.plain) return state.plain;
  if (state.seq === null) return null;
  if (state.stale.size > 0 || state.reorder) {
    const kept = state.order.filter((entry) => !entry.removed && !entry.stale);
    const moved = [...state.stale];
    state.stale.clear();
    for (const entry of moved) {
      entry.stale = false;
      entry.last = null;
      entry.view = { ...entry.header, details: [...entry.details.values()].sort(compareDetails) };
    }
    moved.sort(compareEntries);
    const order = [];
    let i = 0;
    let j = 0;
    while (i < kept.length && j < moved.length) {
      order.push(compareEntries(kept[i], moved[j]) < 0 ? kept[i++] : moved[j++]);
    }
    while (i < kept.length) order.push(kept[i++]);
    while (j < moved.length) order.push(moved[j++]);
    state.order = order;
    state.reorder = false;
  }
  return { ...state.top, connections: state.order.map((entry) => entry.view) };
}
