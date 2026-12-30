const object = (value) => value && typeof value === 'object' && !Array.isArray(value);
const number = (value) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

// Keep only display fields; never keep the config, command line or credentials.
export function readEbpfConfig(response) {
  if (!object(response?.main) || response.foundMain === false) return null;
  const config = response.main.ebpfTproxy;
  if (config === undefined) return { enabled: false, dryRun: false, observerOnly: false, profiles: 0 };
  if (!object(config) || (config.enabled !== undefined && typeof config.enabled !== 'boolean')) return null;
  return {
    enabled: config.enabled === true,
    dryRun: config.dryRun === true,
    observerOnly: config.observerOnly === true,
    profiles: Array.isArray(config.profiles) ? config.profiles.length : 0
  };
}

function readEbpfRuntime(report) {
  if (report == null) return null;
  const mode = object(report) ? report.mode : null;
  if (mode !== 'tc') {
    return { mode: ['observer', 'dryRun', 'external', 'skLookup', 'none', 'multiple'].includes(mode) ? mode : 'unknown' };
  }

  // Every row is required. Dropping a malformed hook could turn a partial report green.
  const seen = new Set();
  const encoder = new TextEncoder();
  const hooks = Array.from(Array.isArray(report.hooks) ? report.hooks : [], (row) => {
    if (!object(row)) return { status: 'unknown' };
    const { interface: name, direction, status, programId } = row;
    // Linux interface names fit in IFNAMSIZ including the trailing NUL.
    if (typeof name !== 'string' || !name || name.length > 15 || name === '.' || name === '..'
      || /[\s/:\p{C}]/u.test(name) || encoder.encode(name).length > 15 || !['ingress', 'egress'].includes(direction)) {
      return { status: 'unknown' };
    }
    const key = `${name}:${direction}`;
    const hook = { interface: name, direction };
    if (seen.has(key)) return { ...hook, status: 'unknown' };
    seen.add(key);
    if (status === 'attached' && Number.isSafeInteger(programId) && programId > 0) {
      return { ...hook, status, programId };
    }
    return { ...hook, status: ['missing', 'replaced', 'pending'].includes(status) ? status : 'unknown' };
  });
  const status = hooks.length && hooks.every((hook) => hook.status === 'attached') ? 'attached'
    : hooks.some((hook) => hook.status === 'missing' || hook.status === 'replaced') ? 'incomplete'
    : hooks.length && !hooks.some((hook) => hook.status === 'unknown') ? 'pending' : 'unknown';
  return { mode, status, hooks };
}

function readHandover(rows) {
  if (!Array.isArray(rows)) return [];
  const valid = (value) => Number.isSafeInteger(value) && value >= 0;
  return rows.flatMap((row) => {
    if (!object(row) || typeof row.name !== 'string' || !/^g[0-9]+$/.test(row.name)
      || !['yielded', 'draining'].includes(row.state) || !valid(row.remaining)) return [];
    const { name, state, remaining } = row;
    const initial = valid(row.initial) && row.initial > 0 && row.initial >= remaining ? row.initial : null;
    // Keep at least one connection visible even when the result rounds to 100%.
    const percent = initial === null ? null : Math.floor(100 * (initial - remaining) / initial);
    const deadline = typeof row.deadline === 'string' ? Date.parse(row.deadline) : NaN;
    return [{ name, state, remaining, initial, percent, deadline: deadline > 0 ? deadline : null, endable: state === 'draining' && row.endable === true }];
  });
}

export function readRuntimeMetrics(data) {
  if (!object(data) || ![data.memstats, data.runtime, data.tcpEventRelay, data.dnsDatagram, data.ebpfTproxy].some(object)) {
    throw new Error('Runtime metrics unavailable');
  }
  const mem = data.memstats || {};
  const settings = data.runtime || {};
  const sys = number(mem.Sys);
  const released = number(mem.HeapReleased);
  const relay = data.tcpEventRelay;
  const dns = data.dnsDatagram;
  return {
    // Which implementation answers. Only Go's memstats count GC cycles.
    core: settings.garbageCollector === false ? 'Rust' : number(mem.NumGC) !== null ? 'Go' : null,
    handover: readHandover(data.handover),
    ebpfTproxy: readEbpfRuntime(data.ebpfTproxy),
    // The Rust core has no garbage collector and no Go memstats: it reports
    // what the kernel counts for the process.
    memory: settings.garbageCollector === false ? {
      native: true, used: number(mem.rssBytes), peak: number(mem.peakRssBytes), heap: number(mem.anonBytes),
      limit: number(settings.memoryLimit), tasks: number(settings.rust?.activeTasks),
      workers: number(settings.rust?.workerThreads), uptime: number(settings.rust?.uptimeSeconds)
    } : {
      used: sys !== null && released !== null ? Math.max(0, sys - released) : null,
      heap: number(mem.HeapAlloc), stack: number(mem.StackInuse), reserved: sys,
      gcCycles: number(mem.NumGC), gcCPU: number(mem.GCCPUFraction),
      limit: number(settings.memoryLimit), gcPercent: typeof settings.gcPercent === 'number' ? settings.gcPercent : null,
      maxProcs: number(settings.maxProcs)
    },
    relay: object(relay) ? {
      mode: typeof relay.mode === 'string' ? relay.mode : '',
      failed: Boolean(relay.engineError), active: number(relay.engine?.active),
      relayed: number(relay.engine?.relayed), shards: number(relay.engine?.shards)
    } : null,
    dns: object(dns) && object(dns.queries) ? {
      queries: number(dns.queries.total), cached: number(dns.queries.cached),
      forwarded: number(dns.queries.forwarded), sockets: number(dns.queries.sockets)
    } : null
  };
}

export function relayState(relay) {
  if (!relay) return 'unknown';
  if (relay.failed) return 'error';
  // The Rust core always forwards with its own engine.
  if (['on', 'auto(on)', 'tokio'].includes(relay.mode)) return 'enabled';
  if (relay.mode === 'off' || /^auto\(off(?::.*)?\)$/.test(relay.mode)) return 'disabled';
  if (relay.mode === 'meter') return 'meter';
  return 'unknown';
}

// Error bodies are {"error","detail"} JSON from the core, plain text from a proxy.
export function drainError(err) {
  try {
    const body = JSON.parse(err.message);
    return body.detail || body.error || err.message;
  } catch {
    return err.message;
  }
}
