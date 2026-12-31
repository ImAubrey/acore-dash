import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL_EXAMPLES, describeProtocolRules, formatProtocolDefinition, parseProtocolDraft, protocolOptions,
  readProtocolDefinition, readProtocolName, requestProtocolDefinitions, startFromExample,
  validateProtocolDefinitions, validateProtocolExpression
} from './protocolDefinitions.js';
import { emptyProtocolState, protocolEditorReducer } from './protocolEditorState.js';

const definition = () => structuredClone(PROTOCOL_EXAMPLES[0].definition);
const snapshot = overrides => ({ version: 'v1', definitions: [definition()], active: [definition().protocol], builtins: ['http', 'tls', 'ech:present'], enabled: true, writable: true, ...overrides });

test('all offered examples use the writable subset, including TCP and UDP sequences', () => {
  for (const { definition: item } of PROTOCOL_EXAMPLES) assert.equal(validateProtocolDefinitions([item]), '');
  assert.equal(validateProtocolDefinitions([]), '');
});

test('every schema expression is accepted, including nested combinations', () => {
  const expressions = [
    { at: 0, hex: 'abCD' }, { at: 1, ascii: 'LAB\r\n' }, { minBytes: 1, maxBytes: 12 },
    { lengthAt: 0, read: 'u16be', add: 4 }, { at: 0, until: 0, limit: 512 },
    { at: 1, read: 'u8', eq: 8 }, { at: 0, read: 'u32le', mask: 255, in: [1, 2] },
    { at: 0, read: 'u16le', range: [1, 99] },
    { start: 2, lengthAt: 0, read: 'u8', limit: 64, findHex: 'aabb' },
    { not: { at: 0, hex: 'aabb' } }, { any: [{ at: 0, hex: 'aabb' }, { at: 0, ascii: 'AB' }] }
  ];
  expressions.forEach(item => assert.equal(validateProtocolExpression(item), '', JSON.stringify(item)));
  assert.equal(validateProtocolExpression({ all: expressions }), '');
});

test('definitions reject actions, domains, IPs, trusted-only fields, reserved names and invalid limits', () => {
  for (const field of ['domain', 'ip', 'outboundTag', 'action', 'decoder', 'emit', 'from']) {
    const item = definition();
    item.rules[0][field] = 'forbidden';
    assert.notEqual(validateProtocolDefinitions([item]), '', field);
    const extra = definition(); extra[field] = 'forbidden';
    assert.notEqual(validateProtocolDefinitions([extra]), '', field);
  }
  for (const name of ['http', 'pcdn', 'pcdn-xyp', 'pcdncustom', 'BadName', '!tls', '1test', 'a'.repeat(64)]) {
    assert.notEqual(validateProtocolDefinitions([{ ...definition(), protocol: name }], ['http']), '', name);
  }
  assert.match(validateProtocolDefinitions([definition(), definition()]), /duplicate/);
  for (const change of [{ schemaVersion: 2 }, { revision: 0 }, { rules: [] }, { rules: [{ network: 'tcp', sequence: [{ at: 0, ascii: 'A' }, { at: 0, ascii: 'B' }] }] }]) {
    assert.notEqual(validateProtocolDefinitions([{ ...definition(), ...change }]), '');
  }
  const long = definition(); long.rules = Array.from({ length: 17 }, () => long.rules[0]);
  assert.match(validateProtocolDefinitions([long]), /1–16/);
  const oversized = definition();
  oversized.rules = Array.from({ length: 16 }, () => ({ network: 'udp', match: { all: Array.from({ length: 16 }, () => ({ all: Array(16).fill({ at: 0, ascii: 'A'.repeat(64) }) })) } }));
  assert.match(validateProtocolDefinitions([oversized]), /64 KiB/);
  assert.match(validateProtocolDefinitions(Array(20).fill(oversized)), /4 MiB/);
});

test('expressions reject malformed bytes, mixed variants, invalid read types and excess depth', () => {
  for (const item of [{ at: -1, hex: '00' }, { at: 0, hex: '0' }, { at: 0, ascii: '\0' },
    { at: 0, ascii: '中文' }, { at: 0, ascii: 'A'.repeat(65) }, { minBytes: 12, maxBytes: 1 },
    { at: 0, read: 'u64be', eq: 1 }, { at: 0, read: 'u8', eq: 1, in: [1] },
    { at: 0, read: 'u8', range: [8, 2] }, { all: [] }, { any: Array(17).fill({ minBytes: 1 }) },
    { at: 0, hex: '00', domain: ['example.test'] }]) assert.notEqual(validateProtocolExpression(item), '', JSON.stringify(item));
  let item = { at: 0, hex: '00' };
  for (let i = 0; i < 7; i++) item = { not: item };
  assert.equal(validateProtocolExpression(item), '');
  assert.match(validateProtocolExpression({ not: item }), /depth exceeds 8/);
});

test('JSON drafts retain errors, including escaped duplicate keys, without silently normalizing', () => {
  assert.match(parseProtocolDraft(['{']).error, /Invalid JSON/);
  assert.match(parseProtocolDraft(['{"schemaVersion":1,"protocol":"a","protocol":"b","rules":[]}']).error, /Duplicate JSON key/);
  assert.match(parseProtocolDraft(['{"a":1,"\\u0061":2}']).error, /Duplicate JSON key/);
  assert.equal(parseProtocolDraft([formatProtocolDefinition(definition())]).error, '');
  assert.deepEqual(parseProtocolDraft([]).definitions, []);
});

test('rule choices expose server builtins and only active saved custom names', () => {
  const data = snapshot({ definitions: [definition(), { ...definition(), protocol: 'not-active' }] });
  const options = protocolOptions(data, [{ value: 'tls', label: 'TLS' }]);
  assert.deepEqual(options.map(item => item.value), ['tls', 'http', 'ech:present', 'my-udp-protocol']);
  assert.equal(options[0].label, 'TLS');
  assert.ok(!protocolOptions({ ...data, enabled: false }).some(item => item.value === 'my-udp-protocol'));
  assert.deepEqual(protocolOptions(null), []);
});

test('API preserves authentication options, parses detail errors, and distinguishes unsupported/conflict', async () => {
  const data = snapshot({ pending: true, builtinDefinitions: [{ schemaVersion: 1, protocol: 'tls', rules: [{ network: 'tcp', decoder: 'tls@1' }] }] });
  const options = { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Access-Key': 'test-key' }, body: JSON.stringify({ version: 'v1', definitions: [] }) };
  assert.deepEqual(await requestProtocolDefinitions('/config/protocols', options, async (url, sent) => {
    assert.equal(url, '/config/protocols'); assert.deepEqual(sent, { ...options, cache: 'no-store' });
    return Response.json(data);
  }), data);
  for (const status of [404, 405, 501]) await assert.rejects(requestProtocolDefinitions('/config/protocols', {}, async () => new Response('', { status })), error => error.code === 'unsupported');
  await assert.rejects(requestProtocolDefinitions('/config/protocols', {}, async () => Response.json({ error: 'changed', detail: 'use latest version' }, { status: 409 })), error => error.code === 'conflict' && /changed: use latest version/.test(error.message));
  await assert.rejects(requestProtocolDefinitions('/config/protocols', {}, async () => Response.json({ error: 'read only' }, { status: 403 })), error => error.code === 'access');
  for (const response of [new Response('<html>old core</html>'), Response.json({}), Response.json({ ...data, active: [null] })]) {
    await assert.rejects(requestProtocolDefinitions('/config/protocols', {}, async () => response), error => error.code === 'response');
  }
});

test('draft state preserves edits on failure/conflict and only replaces on save/reload/discard', () => {
  const data = snapshot();
  const loaded = protocolEditorReducer(emptyProtocolState, { type: 'loaded', data });
  const second = formatProtocolDefinition({ ...definition(), protocol: 'second' });
  const changed = protocolEditorReducer(loaded, { type: 'edit', texts: [second, ...loaded.texts] });
  assert.equal(changed.dirty, true); assert.equal(changed.snapshot.version, 'v1');
  const conflict = protocolEditorReducer(protocolEditorReducer(changed, { type: 'busy', value: 'save' }), { type: 'error', error: { code: 'conflict' } });
  assert.deepEqual(conflict.texts, changed.texts); assert.equal(conflict.dirty, true); assert.equal(conflict.busy, '');
  const discarded = protocolEditorReducer(conflict, { type: 'discard' });
  assert.equal(discarded.dirty, false); assert.deepEqual(discarded.texts, loaded.texts);
  const restored = protocolEditorReducer(changed, { type: 'edit', texts: loaded.texts });
  assert.equal(restored.dirty, false, 'taking an edit back leaves nothing to save');
  const saved = protocolEditorReducer(changed, { type: 'loaded', data: { ...data, version: 'v2' } });
  assert.equal(saved.snapshot.version, 'v2'); assert.equal(saved.dirty, false);
});

test('new definitions start from an example under a free name', () => {
  const name = PROTOCOL_EXAMPLES[0].definition.protocol;
  assert.equal(readProtocolName(startFromExample(0, [])), name);
  assert.equal(readProtocolName(startFromExample(0, [name, `${name}-2`])), `${name}-3`);
  assert.equal(PROTOCOL_EXAMPLES[0].definition.protocol, name);
});

test('rows name the networks and the rules of a definition, also of a derived or broken one', () => {
  assert.deepEqual(describeProtocolRules({ rules: [{ network: 'tcp' }, { network: 'udp' }, { network: 'udp' }] }), { networks: ['TCP', 'UDP'], count: 3 });
  assert.deepEqual(describeProtocolRules({ rules: [{ from: 'tls' }] }), { networks: ['from tls'], count: 1 });
  assert.deepEqual(describeProtocolRules(undefined), { networks: [], count: 0 });
  assert.equal(readProtocolDefinition('{'), null); assert.equal(readProtocolName('[1]'), '');
});
