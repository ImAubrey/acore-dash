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

export function readRuntimeMetrics(data) {
  if (!object(data) || ![data.memstats, data.runtime, data.tcpEventRelay, data.dnsDatagram].some(object)) {
    throw new Error('Runtime metrics unavailable');
  }
  const mem = data.memstats || {};
  const settings = data.runtime || {};
  const sys = number(mem.Sys);
  const released = number(mem.HeapReleased);
  const relay = data.tcpEventRelay;
  const dns = data.dnsDatagram;
  return {
    memory: {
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
  if (relay.mode === 'on' || relay.mode === 'auto(on)') return 'enabled';
  if (relay.mode === 'off' || /^auto\(off(?::.*)?\)$/.test(relay.mode)) return 'disabled';
  if (relay.mode === 'meter') return 'meter';
  return 'unknown';
}
