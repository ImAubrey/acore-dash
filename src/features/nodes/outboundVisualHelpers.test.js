import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOL_FIELD_GROUPS,
  appendOutboundArrayItem,
  blackholeResponseToArray,
  blackholeResponseToLegacy,
  changeOutboundProtocol,
  coerceOutboundFieldValue,
  formatOutboundValue,
  getLegacyEndpointArrayPath,
  getOutboundFieldValue,
  getPathValue,
  getProtocolGroups,
  isSupportedOutboundProtocol,
  parseOutboundValue,
  removeOutboundArrayItem,
  setPathValue,
  updateOutboundArrayItem,
  updateOutboundField,
  validateBlackholeResponseArray,
  validateTimeOutbounds
} from './outboundVisualHelpers.js';

test('blackhole response conversion preserves legacy fields and assigns an explicit proto', () => {
  const legacy = {
    type: 'http-302',
    redirect_url: 'https://example.com/',
    extension: { keep: true }
  };
  const responses = blackholeResponseToArray(legacy);
  assert.deepEqual(responses, [{ ...legacy, proto: 'http' }]);
  assert.deepEqual(blackholeResponseToLegacy(responses), legacy);

  assert.equal(blackholeResponseToArray({ type: 'tls-40' })[0].proto, 'tls');
  assert.equal(blackholeResponseToArray({ type: 'icmp-echo-request' })[0].proto, 'icmp');
  assert.equal(blackholeResponseToArray({ type: 'none' })[0].proto, 'tcp');
});

test('blackhole response arrays require safe unique proto selectors', () => {
  assert.equal(validateBlackholeResponseArray([{ proto: 'http', type: 'http-204' }]), '');
  assert.match(validateBlackholeResponseArray([]), /at least one/);
  assert.match(validateBlackholeResponseArray([{ type: 'none' }]), /specify proto/);
  assert.match(validateBlackholeResponseArray([{ proto: 'http tls', type: 'none' }]), /invalid proto/);
  assert.match(validateBlackholeResponseArray([
    { proto: 'HTTP', type: 'http-204' },
    { proto: 'http', type: 'http-403' }
  ]), /Duplicate proto/);
});

test('parses only outbound objects and reports useful JSON errors', () => {
  const parsed = parseOutboundValue('{"tag":"direct","protocol":"freedom"}');
  assert.equal(parsed.error, '');
  assert.equal(parsed.outbound.tag, 'direct');
  assert.match(parseOutboundValue('[1,2]').error, /must be an object/);
  assert.match(parseOutboundValue('{').error, /Invalid outbound JSON/);
});

test('path updates preserve unknown sibling and extension fields', () => {
  const original = {
    tag: 'proxy',
    extension: { untouched: true },
    settings: { address: 'old.example', customOption: { enabled: true } }
  };
  const updated = setPathValue(original, ['settings', 'address'], 'new.example');

  assert.equal(updated.settings.address, 'new.example');
  assert.deepEqual(updated.settings.customOption, { enabled: true });
  assert.deepEqual(updated.extension, { untouched: true });
  assert.equal(original.settings.address, 'old.example');
  assert.equal(setPathValue(original, ['__proto__', 'polluted'], true), original);
  assert.equal({}.polluted, undefined);
});

test('field updates coerce common visual input types without dropping unknown data', () => {
  const outbound = { settings: { custom: 42 } };
  const withPort = updateOutboundField(outbound, {
    path: ['settings', 'port'],
    type: 'integer'
  }, '443');
  const withAddresses = updateOutboundField(withPort, {
    path: ['settings', 'address'],
    type: 'list'
  }, '10.0.0.1/32\nfd00::1/128');

  assert.equal(withPort.settings.port, 443);
  assert.deepEqual(withAddresses.settings.address, ['10.0.0.1/32', 'fd00::1/128']);
  assert.equal(withAddresses.settings.custom, 42);
  assert.match(formatOutboundValue(withAddresses), /"custom": 42/);
});

test('array helpers update endpoints immutably and preserve unknown endpoint fields', () => {
  const outbound = {
    settings: {
      vnext: [{ address: 'a.example', port: 443, custom: 'keep' }]
    }
  };
  const updated = updateOutboundArrayItem(
    outbound,
    ['settings', 'vnext'],
    0,
    ['address'],
    'b.example'
  );
  const appended = appendOutboundArrayItem(updated, ['settings', 'vnext'], { address: 'c.example' });
  const removed = removeOutboundArrayItem(appended, ['settings', 'vnext'], 0);

  assert.equal(updated.settings.vnext[0].custom, 'keep');
  assert.equal(outbound.settings.vnext[0].address, 'a.example');
  assert.equal(appended.settings.vnext.length, 2);
  assert.equal(removed.settings.vnext[0].address, 'c.example');
  assert.equal(getPathValue(updated, ['settings', 'vnext', 0, 'address']), 'b.example');
});

test('detects legacy endpoint arrays and maps protocol aliases', () => {
  assert.deepEqual(
    getLegacyEndpointArrayPath({ settings: { vnext: [] } }, 'vless'),
    ['settings', 'vnext']
  );
  assert.deepEqual(
    getLegacyEndpointArrayPath({ settings: { servers: [] } }, 'shadowsocks'),
    ['settings', 'servers']
  );
  assert.equal(getLegacyEndpointArrayPath({ settings: {} }, 'vless'), null);
  assert.equal(getProtocolGroups('direct'), PROTOCOL_FIELD_GROUPS.freedom);
  assert.equal(getProtocolGroups('block'), PROTOCOL_FIELD_GROUPS.blackhole);
  assert.equal(getProtocolGroups('hy2'), PROTOCOL_FIELD_GROUPS.hysteria);
  const preConnectPath = (settings) => getProtocolGroups('vless', { settings })
    .flatMap((group) => group.fields)
    .find((field) => field.label === 'Pre-connect count').path.join('.');
  assert.equal(preConnectPath({}), 'settings.testpre');
  assert.equal(preConnectPath({ testpre: 2 }), 'settings.testpre');
  assert.equal(preConnectPath({ preConn: 0 }), 'settings.preConn');
  assert.equal(isSupportedOutboundProtocol('VLESS'), true);
  assert.equal(isSupportedOutboundProtocol('hysteria2'), true);
  assert.equal(isSupportedOutboundProtocol('custom-extension'), false);
  assert.equal(isSupportedOutboundProtocol(''), false);
});

test('protocol schemas cover requested settings and mark secrets as password fields', () => {
  const required = [
    'blackhole', 'freedom', 'dns', 'socks', 'http', 'vmess',
    'vless', 'trojan', 'shadowsocks', 'wireguard', 'hysteria'
  ];
  required.forEach((protocol) => assert.ok(PROTOCOL_FIELD_GROUPS[protocol]?.length, protocol));

  const fieldFor = (protocol, suffix) => PROTOCOL_FIELD_GROUPS[protocol]
    .flatMap((group) => group.fields)
    .find((field) => field.path.join('.').endsWith(suffix));

  assert.equal(fieldFor('socks', 'settings.pass').type, 'password');
  assert.equal(fieldFor('trojan', 'settings.password').type, 'password');
  assert.equal(fieldFor('shadowsocks', 'settings.password').type, 'password');
  assert.equal(fieldFor('wireguard', 'settings.secretKey').type, 'password');
  assert.equal(fieldFor('hysteria', 'hysteriaSettings.auth').type, 'password');
  assert.ok(fieldFor('blackhole', 'settings.response.delay'));
  assert.ok(fieldFor('blackhole', 'settings.response.icmp'));
  assert.ok(fieldFor('wireguard', 'settings.address'));
});

test('NTP uses flat IPv4 settings, a socket egress and one system sync owner', () => {
  const node = changeOutboundProtocol({
    protocol: 'vless', tag: 'clock', settings: { id: 'discard' },
    streamSettings: { security: 'tls', sockopt: { dialerProxy: 'wan' } }
  }, 'ntp');
  assert.ok(isSupportedOutboundProtocol('ntp'));
  assert.deepEqual(node.settings, { address: '162.159.200.1', port: 4460, systemSync: false });
  assert.deepEqual(node.streamSettings, { sockopt: { dialerProxy: 'wan' } });
  assert.equal(getProtocolGroups('ntp')[0].fields[2].label, 'Set the system clock');
  const enabled = { ...node, settings: { ...node.settings, systemSync: true } };
  const second = { ...enabled, tag: 'second' };
  assert.equal(validateTimeOutbounds([node, second]), '');
  assert.match(validateTimeOutbounds([enabled, second]), /clock, second/);
  assert.match(validateTimeOutbounds([{ ...enabled, sendThrough: [{ tag: 'a' }, { tag: 'b' }] }]), /clock, a, b/);
  assert.match(validateTimeOutbounds([{ ...node, settings: {address: 'time.cloudflare.com'} }]), /IPv4/);
  assert.match(validateTimeOutbounds([{ ...node, settings: {address: '::1'} }]), /IPv4/);
});

test('a field that is cleared leaves the outbound, also a switch that was off', () => {
  const outbound = { streamSettings: { network: 'raw', axpath: false, sockopt: { mark: 7 } } };
  const axpath = { path: ['streamSettings', 'axpath'], type: 'boolean' };
  assert.deepEqual(updateOutboundField(outbound, axpath, undefined).streamSettings, { network: 'raw', sockopt: { mark: 7 } });
  assert.equal(updateOutboundField(outbound, axpath, true).streamSettings.axpath, true);
  assert.equal(coerceOutboundFieldValue(false, 'boolean'), false);
  const group = { id: 'pair' };
  assert.equal(coerceOutboundFieldValue(group, 'object'), group);
});

test('an outbound with AXPath as its network moves to the switch when it is touched', () => {
  const axpath = { path: ['streamSettings', 'axpath'], type: 'boolean' };
  const legacy = { protocol: 'vless', streamSettings: { network: 'axpath', security: 'reality' } };
  assert.equal(getOutboundFieldValue(legacy, axpath), true);
  assert.deepEqual(updateOutboundField(legacy, axpath, true).streamSettings, { network: 'raw', security: 'reality', axpath: true });
  assert.deepEqual(updateOutboundField(legacy, axpath, undefined).streamSettings, { network: 'raw', security: 'reality' });
  assert.equal(legacy.streamSettings.network, 'axpath');
});
