const API_BASE = 'acore_ui_api_base';
const LEGACY_KEY = 'acore_ui_access_key';
const SERVER_STATES = 'acore_ui_server_states';
const HISTORY = 'acore_ui_metrics_panels';
const HISTORY_LIMIT = 12;

function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readLegacyHistory(cookies) {
  const prefix = HISTORY + '=';
  const entry = cookies?.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix));
  if (!entry) return [];
  // Expire the original root cookie even if its contents cannot be decoded.
  cookies.cookie = prefix + '; Max-Age=0; path=/; SameSite=Lax';
  try {
    const items = parse(decodeURIComponent(entry.slice(prefix.length)));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export function splitPanelAddress(address) {
  const raw = String(address || '').trim();
  const separator = raw.indexOf('?');
  if (separator < 0) return { base: raw };
  const params = new URLSearchParams(raw.slice(separator + 1));
  if (!params.has('access_key')) return { base: raw };
  const key = params.get('access_key');
  params.delete('access_key');
  const query = params.toString();
  return { base: raw.slice(0, separator) + (query ? '?' + query : ''), key };
}

// Only the address and refresh preference cross a page reload. Keep an explicit
// empty key for a child panel so it cannot inherit its parent's credentials.
export function createMetricsPanels({ storage, cookies, normalizeBase, serverId, normalizeRefresh }) {
  const keys = new Map();
  const getKey = base => keys.get(serverId(base)) || '';
  function setKey(base, value) {
    const key = String(value || '').trim();
    keys.set(serverId(base), key);
    return key;
  }

  function requestKey(requestId) {
    let longest = '';
    for (const id of keys.keys()) {
      if (id.length <= longest.length) continue;
      if (requestId === id || requestId.startsWith(id + '/') || requestId.startsWith(id + '?')) {
        longest = id;
      }
    }
    return keys.get(longest) || '';
  }

  function metadata(item) {
    const base = normalizeBase(splitPanelAddress(item?.base || item?.apiBase).base);
    if (!base) return null;
    const interval = item.connRefreshInterval ?? item.connRefresh ?? item.refreshInterval ?? item.refresh;
    return { id: base, base, connRefreshInterval: normalizeRefresh(interval) };
  }

  function save(name, data) {
    if (!Object.keys(data).length) {
      storage?.removeItem(name);
      return;
    }
    const serialized = JSON.stringify(data);
    if (storage?.getItem(name) !== serialized) storage?.setItem(name, serialized);
  }

  // Older tabs can write the legacy format again. Whitelist preferences on
  // every write, but import credentials only when first opening the page.
  function readPanels(importKeys = false) {
    const current = splitPanelAddress(storage?.getItem(API_BASE));
    if (current.key !== undefined) {
      storage.setItem(API_BASE, current.base);
      if (importKeys) setKey(current.base, current.key);
    }
    const cookieItems = readLegacyHistory(cookies);
    const stored = parse(storage?.getItem(HISTORY));
    const items = Array.isArray(stored) ? stored : [];
    const history = new Map();
    for (const item of [...items, ...cookieItems]) {
      if (!item || !(item.base || item.apiBase)) continue;
      const entry = metadata(item);
      if (!entry || history.has(entry.id)) continue;
      history.set(entry.id, entry);
      const value = item.key ?? item.accessKey ?? item.access_key ?? splitPanelAddress(item.base || item.apiBase).key;
      if (importKeys && !keys.has(serverId(entry.base))) setKey(entry.base, value);
    }

    const legacy = storage?.getItem(LEGACY_KEY);
    storage?.removeItem(LEGACY_KEY);
    if (importKeys && legacy != null) setKey(undefined, legacy);

    const states = parse(storage?.getItem(SERVER_STATES));
    const preferences = Object.create(null);
    for (const [address, state] of Object.entries(states || {})) {
      if (!state || typeof state !== 'object' || Array.isArray(state)) continue;
      const { base, key } = splitPanelAddress(address);
      const value = state.accessKey ?? state.key ?? state.access_key ?? key;
      if (importKeys && (value !== undefined || !keys.has(serverId(base)))) setKey(base, value);
      if (state.connRefreshInterval !== undefined) {
        preferences[serverId(base)] = { connRefreshInterval: normalizeRefresh(state.connRefreshInterval) };
      }
    }
    return { history: [...history.values()], preferences };
  }

  function persist({ history, preferences }) {
    save(SERVER_STATES, preferences);
    const next = history.slice(0, HISTORY_LIMIT);
    save(HISTORY, next);
    return next;
  }

  let history = persist(readPanels(true));

  function remember(base, connRefreshInterval) {
    const entry = metadata({ base, connRefreshInterval });
    if (!entry) return history;
    const data = readPanels();
    const index = data.history.findIndex(item => item.id === entry.id);
    if (index < 0) data.history.unshift(entry);
    else data.history[index] = entry;
    history = persist(data);
    return history;
  }

  function forget(base) {
    setKey(base, '');
    const data = readPanels();
    delete data.preferences[serverId(base)];
    data.history = data.history.filter(item => serverId(item.base) !== serverId(base));
    history = persist(data);
    return history;
  }

  function setRefresh(base, interval) {
    const data = readPanels();
    data.preferences[serverId(base)] = { connRefreshInterval: normalizeRefresh(interval) };
    history = persist(data);
  }

  return { getKey, setKey, requestKey, setRefresh, history: () => history, remember, forget };
}
