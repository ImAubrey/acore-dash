import { parseConfigJson } from '../common/configJson.js';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const bytes = value => new TextEncoder().encode(value).length;
const reads = ['u8', 'u16be', 'u16le', 'u32be', 'u32le'];
const hex = value => typeof value === 'string' && /^(?:[a-fA-F0-9]{2}){1,64}$/.test(value);
const boundedList = (value, min, max) => Array.isArray(value) && value.length >= min && value.length <= max;
const keys = (value, required, optional = []) => required.every(key => Object.hasOwn(value, key)) &&
  Object.keys(value).every(key => [...required, ...optional].includes(key));

// Client checks cover the writable subset. The core remains authoritative.
export function validateProtocolExpression(expr, path = 'match', depth = 1) {
  if (depth > 8) return `${path}: expression depth exceeds 8.`;
  if (!record(expr)) return `${path}: expected an expression object.`;
  for (const group of ['all', 'any']) {
    if (keys(expr, [group]) && boundedList(expr[group], 1, 16)) {
      return expr[group].map((item, index) => validateProtocolExpression(item, `${path}.${group}[${index}]`, depth + 1)).find(Boolean) || '';
    }
  }
  if (keys(expr, ['not'])) return validateProtocolExpression(expr.not, `${path}.not`, depth + 1);
  const at = integer(expr.at, 0, 65534);
  if (keys(expr, ['at', 'hex']) && at && hex(expr.hex)) return '';
  if (keys(expr, ['at', 'ascii']) && at && typeof expr.ascii === 'string' && /^[\x01-\x7f]{1,64}$/.test(expr.ascii)) return '';
  if (keys(expr, ['minBytes'], ['maxBytes']) && integer(expr.minBytes, 1, 65535) &&
    (expr.maxBytes === undefined || (integer(expr.maxBytes, expr.minBytes, 65535)))) return '';
  if (keys(expr, ['lengthAt', 'read', 'add']) && integer(expr.lengthAt, 0, 65534) && reads.includes(expr.read) && integer(expr.add, 0, 65535)) return '';
  if (keys(expr, ['at', 'until', 'limit']) && at && integer(expr.until, 0, 255) && integer(expr.limit, 1, 65535)) return '';
  if (keys(expr, ['start', 'lengthAt', 'read', 'limit', 'findHex']) && integer(expr.start, 0, 65534) &&
    integer(expr.lengthAt, 0, 65534) && reads.includes(expr.read) && integer(expr.limit, 1, 65535) && hex(expr.findHex)) return '';
  const readValid = at && reads.includes(expr.read) && (expr.mask === undefined || integer(expr.mask, 0, 4294967295));
  if (keys(expr, ['at', 'read', 'eq'], ['mask']) && readValid && integer(expr.eq, 0, 4294967295)) return '';
  if (keys(expr, ['at', 'read', 'in'], ['mask']) && readValid && boundedList(expr.in, 1, 16) && expr.in.every(item => integer(item, 0, 4294967295))) return '';
  if (keys(expr, ['at', 'read', 'range'], ['mask']) && readValid && boundedList(expr.range, 2, 2) &&
    expr.range.every(item => integer(item, 0, 4294967295)) && expr.range[0] <= expr.range[1]) return '';
  return `${path}: invalid fields or limits. Use a supported match expression; domain, IP, actions, decoder, emit and from are not writable.`;
}

export function validateProtocolDefinitions(definitions, builtins = []) {
  if (!Array.isArray(definitions)) return 'definitions: expected an array.';
  if (bytes(JSON.stringify({ version: '', definitions })) > 4 * 1024 * 1024) return 'definitions: exceeds 4 MiB.';
  const seen = new Set([...builtins, 'custom', 'unknown', 'ech', 'turn', 'socks4', 'socks5', 'http1', 'http2', 'alpn', 'bittorrent-mse', 'splice']);
  for (const [index, definition] of definitions.entries()) {
    const path = `definitions[${index}]`;
    if (!record(definition) || !keys(definition, ['schemaVersion', 'protocol', 'rules'], ['revision'])) return `${path}: only schemaVersion, protocol, revision and rules are allowed.`;
    if (definition.schemaVersion !== 1) return `${path}.schemaVersion: must be 1.`;
    if (typeof definition.protocol !== 'string' || !/^[a-z][a-z0-9-]{0,62}$/.test(definition.protocol)) return `${path}.protocol: use 1–63 lowercase letters, digits or hyphens, starting with a letter.`;
    if (seen.has(definition.protocol) || definition.protocol.startsWith('pcdn')) return `${path}.protocol: duplicate or reserved name (${definition.protocol}).`;
    seen.add(definition.protocol);
    if (definition.revision !== undefined && !integer(definition.revision, 1, 2147483647)) return `${path}.revision: must be 1–2147483647.`;
    if (bytes(JSON.stringify(definition)) > 64 * 1024) return `${path}: exceeds 64 KiB.`;
    if (!boundedList(definition.rules, 1, 16)) return `${path}.rules: use 1–16 rules.`;
    for (const [ruleIndex, rule] of definition.rules.entries()) {
      const rulePath = `${path}.rules[${ruleIndex}]`;
      if (!record(rule)) return `${rulePath}: expected a rule object.`;
      if (keys(rule, ['network', 'match']) && ['tcp', 'udp'].includes(rule.network)) {
        const error = validateProtocolExpression(rule.match, `${rulePath}.match`);
        if (error) return error;
      } else if (keys(rule, ['network', 'sequence']) && rule.network === 'udp' && boundedList(rule.sequence, 2, 8)) {
        for (const [stepIndex, step] of rule.sequence.entries()) {
          const error = validateProtocolExpression(step, `${rulePath}.sequence[${stepIndex}]`);
          if (error) return error;
        }
      } else return `${rulePath}: use {network: "tcp"|"udp", match: {...}} or {network: "udp", sequence: [2–8 expressions]}. Custom decoder, emit and from are unavailable.`;
    }
  }
  return '';
}

export const formatProtocolDefinition = value => JSON.stringify(value, null, 2);

// JSON5.parse alone silently accepts duplicate object keys. Preserve the core's
// duplicate-key checks even when keys use single quotes or escaped identifiers.
function checkDuplicateKeys(text) {
  const tokens = (text.match(/\/\*[\s\S]*?\*\/|\/\/[^\r\n\u2028\u2029]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|[\[\]{}:,]|[^\s\[\]{}:,/]+/g) || [])
    .filter(token => !token.startsWith('//') && !token.startsWith('/*'));
  let cursor = 0;
  const visit = (depth = 0) => {
    if (depth > 24) throw new Error('JSON nesting exceeds 24.');
    const token = tokens[cursor++];
    if (token === '{') {
      const seen = new Set();
      while (tokens[cursor] !== '}') {
        const key = Object.keys(parseConfigJson(`{${tokens[cursor++]}: null}`))[0];
        if (seen.has(key)) throw new Error(`Duplicate JSON key: ${key}`);
        seen.add(key);
        cursor++; // colon
        visit(depth + 1);
        if (tokens[cursor] !== ',') break;
        cursor++;
      }
      cursor++;
    } else if (token === '[') {
      while (tokens[cursor] !== ']') {
        visit(depth + 1);
        if (tokens[cursor] !== ',') break;
        cursor++;
      }
      cursor++;
    }
  };
  visit();
}

export function parseProtocolDraft(texts, builtins = []) {
  let definitions;
  try { definitions = texts.map(text => { const value = parseConfigJson(text); checkDuplicateKeys(text); return value; }); }
  catch (error) { return { definitions: null, error: `Invalid JSON5: ${error.message}` }; }
  return { definitions, error: validateProtocolDefinitions(definitions, builtins) };
}

export const PROTOCOL_EXAMPLES = [
  { label: ['UDP signature', 'UDP 特征'], definition: { schemaVersion: 1, protocol: 'my-udp-protocol', rules: [{ network: 'udp', match: { all: [{ minBytes: 8 }, { at: 0, ascii: 'LAB1' }] } }] } },
  { label: ['TCP signature', 'TCP 特征'], definition: { schemaVersion: 1, protocol: 'my-tcp-protocol', rules: [{ network: 'tcp', match: { at: 0, ascii: 'LAB/1 ' } }] } },
  { label: ['UDP packet sequence', 'UDP 数据包序列'], definition: { schemaVersion: 1, protocol: 'my-udp-sequence', rules: [{ network: 'udp', sequence: [{ at: 0, ascii: 'LAB1' }, { at: 0, ascii: 'LAB2' }] }] } },
  { label: ['OSC bundle', 'OSC bundle'], definition: { schemaVersion: 1, protocol: 'my-osc-bundle', rules: [{ network: 'udp', match: { all: [{ minBytes: 16 }, { at: 0, hex: '2362756e646c6500' }] } }] } }
];

/** The definition a draft text stands for, or null while it cannot be read. */
export function readProtocolDefinition(text) {
  try {
    const value = parseConfigJson(text);
    return record(value) ? value : null;
  } catch {
    return null;
  }
}

export const readProtocolName = text => String(readProtocolDefinition(text)?.protocol || '');

/** An example as the text of a new definition, under a name that is still free. */
export function startFromExample(index, names) {
  const { definition } = PROTOCOL_EXAMPLES[index];
  let protocol = definition.protocol;
  for (let suffix = 2; names.includes(protocol); suffix++) protocol = `${definition.protocol}-${suffix}`;
  return formatProtocolDefinition({ ...definition, protocol });
}

/** The networks a definition looks at (or the protocol it is derived from) and its number of rules. */
export function describeProtocolRules(definition) {
  const rules = Array.isArray(definition?.rules) ? definition.rules.filter(record) : [];
  const networks = rules.map(rule => rule.network ? String(rule.network).toUpperCase() : rule.from && `from ${rule.from}`);
  return { networks: [...new Set(networks.filter(Boolean))], count: rules.length };
}

/** What to tell about a failed request; `t` picks the language. */
export function describeProtocolError(error, t) {
  switch (error.code) {
    case 'unsupported': return t('This core does not support Protocol definitions. Update the connected core to use the editor.', '当前内核不支持 Protocol 定义，请更新连接的内核后使用编辑器。');
    case 'conflict': return t('The configuration changed on the core (409). Your draft is retained. Copy your edits before reloading the latest version.', '内核配置已变更（409）。草稿已保留，请复制修改后再重新加载最新版本。');
    case 'access': return t('Access denied. Check this node’s access key and write permissions.', '访问被拒绝，请检查该节点的访问密钥和写入权限。');
    default: return error.message;
  }
}

export function protocolOptions(snapshot, existing = []) {
  const known = new Set(existing.map(item => item.value));
  return [...existing, ...[...(snapshot?.builtins || []), ...(snapshot?.enabled ? snapshot.active : [])]
    .filter(name => !known.has(name) && known.add(name)).map(value => ({ value, label: value }))];
}

export class ProtocolApiError extends Error {
  constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

export async function requestProtocolDefinitions(url, options = {}, request = fetch) {
  const response = await request(url, { ...options, cache: 'no-store' });
  if ([404, 405, 501].includes(response.status)) throw new ProtocolApiError('This core does not support /config/protocols. Update the connected core.', response.status, 'unsupported');
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { /* Some older cores return the dashboard HTML. */ }
  if (!response.ok) throw new ProtocolApiError([data?.error || data?.message, data?.detail].filter(Boolean).join(': ') || text || response.statusText, response.status,
    response.status === 409 ? 'conflict' : [401, 403].includes(response.status) ? 'access' : 'request');
  if (!contentType.includes('application/json') || !record(data) || typeof data.version !== 'string' ||
    !Array.isArray(data.definitions) || !data.definitions.every(item => record(item) && typeof item.protocol === 'string' && Array.isArray(item.rules)) ||
    !Array.isArray(data.builtins) || !data.builtins.every(item => typeof item === 'string') ||
    !Array.isArray(data.active) || !data.active.every(item => typeof item === 'string') ||
    typeof data.enabled !== 'boolean' || typeof data.writable !== 'boolean' ||
    (data.builtinDefinitions !== undefined && (!Array.isArray(data.builtinDefinitions) || !data.builtinDefinitions.every(item => record(item) && typeof item.protocol === 'string')))) {
    throw new ProtocolApiError('The endpoint did not return protocol definitions. Check the API address and core version.', response.status, 'response');
  }
  return data;
}
