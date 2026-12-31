const toTag = (value) => String(value || '').trim();

// A freedom outbound with a list of source addresses runs as one outbound per
// tagged source. The console shows them as children of the configured one.
const createSourceChildren = (outbound) => {
  const parentTag = toTag(outbound?.tag);
  const protocol = toTag(outbound?.protocol).toLowerCase();
  if (!parentTag || !Array.isArray(outbound?.sendThrough)) return [];
  if (protocol !== 'freedom' && protocol !== 'direct') return [];
  const seen = new Set([parentTag]);
  return outbound.sendThrough.flatMap((source, index) => {
    const tag = toTag(source?.tag);
    if (!tag || seen.has(tag)) return [];
    seen.add(tag);
    return [{
      key: `source:${parentTag}:${tag}:${index}`,
      tag,
      configIndex: -1,
      isChild: true,
      outbound: {
        protocol: outbound.protocol,
        tag,
        sendThrough: typeof source.v4 === 'string' ? source.v4 : '',
        sendThrough6: typeof source.v6 === 'string' ? source.v6 : '',
        streamSettings: outbound.streamSettings || null,
        settings: outbound.settings || null,
        proxySettings: outbound.proxySettings || null,
        mux: outbound.mux || null,
        targetStrategy: outbound.targetStrategy || '',
        tcpConcurrent: outbound.tcpConcurrent,
        tcpConcurrentTimeout: outbound.tcpConcurrentTimeout,
        parentTag
      },
      children: []
    }];
  });
};

/** Configured outbounds in their order, then those that only exist at runtime. */
export const listDisplayOutbounds = (configOutbounds, runtimeOutbounds) => {
  const known = new Set();
  const configured = (configOutbounds || []).map((outbound, index) => {
    const tag = toTag(outbound?.tag);
    const children = createSourceChildren(outbound);
    [tag, ...children.map((child) => child.tag)].forEach((name) => known.add(name));
    return {
      key: tag ? `config:${tag}:${index}` : `config-index:${index}`,
      tag,
      configIndex: index,
      isChild: false,
      outbound,
      children
    };
  });
  const runtimeTags = new Set((runtimeOutbounds || []).map((outbound) => toTag(outbound?.tag)));
  const runtimeOnly = [...runtimeTags]
    .filter((tag) => tag && !known.has(tag))
    .sort((a, b) => a.localeCompare(b))
    .map((tag) => ({ key: `runtime:${tag}`, tag, configIndex: -1, isChild: false, outbound: null, children: [] }));
  return [...configured, ...runtimeOnly];
};
